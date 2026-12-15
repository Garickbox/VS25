package ru.vs25.school

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.util.Log
import com.github.csukuangfj.piper.phonemize.piperPhonemizeInitialize
import com.github.csukuangfj.piper.phonemize.piperPhonemizeText
import com.k2fsa.sherpa.onnx.GenerationConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.getOfflineTtsConfig
import java.util.LinkedHashMap
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.abs
import kotlin.math.pow

class TtsEngineManager(
    private val context: Context,
    private val onEvent: (type: String, genId: Long, voiceId: String, durationMs: Long?, msg: String?) -> Unit,
    private val onProgress: (genId: Long, voiceId: String, positionMs: Long, fraction: Float) -> Unit = { _, _, _, _ -> }
) {
    private data class SynthesizedClip(val pcm16: ShortArray, val sampleRate: Int, val durMs: Long)

    private val audioExecutor = Executors.newSingleThreadExecutor()
    private val synthExecutor = Executors.newSingleThreadExecutor()
    private val engineLock = Any()
    private val cacheLock = Any()
    private val activeGenId = AtomicLong(0)
    private var activeVoiceId = ""
    private var activeDeHiss = true
    private var tts: OfflineTts? = null
    private var phonemizerReady = false

    @Volatile
    private var currentTrack: AudioTrack? = null

    // True pause/resume: AudioTrack.pause() freezes the playback head without
    // flush(), the WRITE_BLOCKING writer thread stays blocked on the full
    // buffer, and play() continues exactly where playback stopped. This
    // replaces the old stop+replay-from-zero behaviour on lesson pause.
    @Volatile
    private var playbackPaused = false

    @Volatile
    private var pauseStartedAtMs = 0L

    @Volatile
    private var pausedAccumMs = 0L

    // LRU of synthesized clips. Each clip is ~0.5 MB per 10s of speech, so
    // 24 entries (~1-3 MB typical) comfortably cover look-ahead preloading
    // of the next phrases in a slide.
    private val synthCache = object : LinkedHashMap<String, SynthesizedClip>(32, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, SynthesizedClip>?): Boolean {
            return size > 24
        }
    }

    fun preload(voiceId: String, deHiss: Boolean = true, onDone: (Result<Unit>) -> Unit) {
        synthExecutor.execute {
            try {
                synchronized(engineLock) {
                    ensureLoaded(voiceId, deHiss)
                }
                // Warm the synthesis path itself (first generateWithConfig can cost seconds).
                try {
                    synthesizeClip("Проверка звука.", voiceId, 1f, 0f, 0f, deHiss)
                } catch (e: Exception) {
                    Vs25Logger.log(context, "WARN", "TTS", "Preload warm phrase skipped", e.message ?: "")
                }
                onDone(Result.success(Unit))
            } catch (e: Exception) {
                Vs25Logger.log(context, "ERROR", "TTS", "Preload failed", e.stackTraceToString())
                onDone(Result.failure(e))
            }
        }
    }

    fun preloadPhrase(
        text: String,
        voiceId: String,
        speed: Float,
        pitchSemitones: Float,
        timbre: Float,
        deHiss: Boolean
    ) {
        if (text.isBlank()) return
        val key = cacheKey(text, voiceId, speed, pitchSemitones, timbre, deHiss)
        synchronized(cacheLock) {
            if (synthCache.containsKey(key)) return
        }
        synthExecutor.execute {
            try {
                synthesizeClip(text, voiceId, speed, pitchSemitones, timbre, deHiss)
            } catch (e: Exception) {
                Vs25Logger.log(context, "WARN", "TTS", "Preload phrase skipped", e.message ?: "")
            }
        }
    }

    fun speak(
        text: String,
        voiceId: String,
        speed: Float,
        pitchSemitones: Float,
        timbre: Float,
        deHiss: Boolean,
        genId: Long
    ) {
        activeGenId.set(genId)
        playbackPaused = false
        pauseStartedAtMs = 0L
        pausedAccumMs = 0L
        stopTrackOnly()

        audioExecutor.execute {
            if (activeGenId.get() != genId) {
                onEvent("cancelled", genId, voiceId, null, null)
                return@execute
            }

            var track: AudioTrack? = null
            try {
                val _t0 = System.currentTimeMillis()
                try {
                    if (tryStreamSpeak(text, voiceId, speed, pitchSemitones, timbre, deHiss, genId, _t0)) {
                        return@execute
                    }
                } catch (e: Exception) {
                    Vs25Logger.log(context, "WARN", "TTS", "Streaming path failed, falling back to whole clip", e.message ?: "")
                }
                val clip = synthesizeClip(text, voiceId, speed, pitchSemitones, timbre, deHiss)
                if (activeGenId.get() != genId) {
                    onEvent("cancelled", genId, voiceId, null, null)
                    return@execute
                }
                if (clip.pcm16.isEmpty()) {
                    val msg = "Sherpa-ONNX returned 0 audio frames"
                    Vs25Logger.log(context, "ERROR", "TTS", msg, text.take(60))
                    onEvent("error", genId, voiceId, null, msg)
                    return@execute
                }

                val sr = clip.sampleRate
                val pcm16 = clip.pcm16
                val durMs = clip.durMs
                val totalFrames = pcm16.size.toLong()

                var attempt = 0
                var playedOk = false
                var lastErr = "AudioTrack init failed"

                while (attempt < 2 && activeGenId.get() == genId && !playedOk) {
                    attempt++
                    track = buildAudioTrack(sr)
                    if (track.state != AudioTrack.STATE_INITIALIZED) {
                        lastErr = "AudioTrack uninitialized state=" + track.state
                        releaseTrack(track)
                        track = null
                        Thread.sleep(60)
                        continue
                    }

                    currentTrack = track
                    val playStartMs = System.currentTimeMillis()
                    track.play()
                    // Pause requested during synthesis: freeze right away so
                    // resumePlayback() continues from the very first frame.
                    if (playbackPaused && activeGenId.get() == genId) {
                        try {
                            track.pause()
                        } catch (_: Exception) {
                        }
                    }
                    if (attempt == 1) {
                        onEvent("started", genId, voiceId, durMs, null)
                    }

                    var offset = 0
                    val chunk = 4096
                    var writeFailed = false
                    var lastWriteProgressAt = 0L
                    val estBufferFrames = AudioTrack.getMinBufferSize(
                        sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT
                    ).coerceAtLeast(8192).toLong()
                    while (offset < pcm16.size && activeGenId.get() == genId) {
                        val count = (pcm16.size - offset).coerceAtMost(chunk)
                        val written = track.write(pcm16, offset, count, AudioTrack.WRITE_BLOCKING)
                        if (written <= 0) {
                            lastErr = "AudioTrack.write returned " + written
                            writeFailed = true
                            break
                        }
                        offset += written
                        // Approximate the playback head: what was written minus
                        // what still sits in the hardware buffer. Throttled to
                        // ~8 events/sec — enough for sub-phrase cue sync.
                        val nowMs = System.currentTimeMillis()
                        if (nowMs - lastWriteProgressAt >= 120 && totalFrames > 0) {
                            lastWriteProgressAt = nowMs
                            val playedEst = (offset - estBufferFrames).coerceIn(0, totalFrames)
                            onProgress(
                                genId, voiceId,
                                (playedEst * 1000 / sr).coerceIn(0, durMs),
                                (playedEst.toFloat() / totalFrames.toFloat()).coerceIn(0f, 0.98f)
                            )
                        }
                    }

                    if (writeFailed && offset == 0 && attempt == 1 && activeGenId.get() == genId) {
                        Vs25Logger.log(context, "WARN", "TTS", "Retrying AudioTrack after write failure", lastErr)
                        releaseTrack(track)
                        track = null
                        Thread.sleep(60)
                        continue
                    }

                    if (writeFailed && activeGenId.get() == genId) {
                        releaseTrack(track)
                        track = null
                        Vs25Logger.log(context, "ERROR", "TTS", lastErr, text.take(60))
                        onEvent("error", genId, voiceId, null, lastErr)
                        return@execute
                    }

                    // Append short silence tail so Android AudioTrack drains the final syllable cleanly
                    if (activeGenId.get() == genId) {
                        val tailFrames = (sr * 160 / 1000).coerceAtLeast(1024)
                        val silence = ShortArray(tailFrames)
                        track.write(silence, 0, silence.size, AudioTrack.WRITE_BLOCKING)
                    }

                    if (activeGenId.get() != genId) {
                        releaseTrack(track)
                        track = null
                        onEvent("cancelled", genId, voiceId, null, null)
                        return@execute
                    }

                    val waitDeadline = playStartMs + durMs + 650L
                    var lastHeadProgressAt = 0L
                    while (activeGenId.get() == genId) {
                        if (playbackPaused) {
                            // Frozen mid-phrase: neither the head nor the
                            // deadline moves until resumePlayback().
                            Thread.sleep(20)
                            continue
                        }
                        val head = try {
                            track.playbackHeadPosition.toLong()
                        } catch (_: Exception) {
                            totalFrames
                        }
                        val nowMs = System.currentTimeMillis()
                        if (nowMs - lastHeadProgressAt >= 120 && totalFrames > 0) {
                            lastHeadProgressAt = nowMs
                            onProgress(
                                genId, voiceId,
                                (head * 1000 / sr).coerceIn(0, durMs),
                                (head.toFloat() / totalFrames.toFloat()).coerceIn(0f, 1f)
                            )
                        }
                        if (head >= totalFrames) break
                        if (nowMs >= waitDeadline + pausedAccumMs) break
                        Thread.sleep(20)
                    }

                    try {
                        track.stop()
                    } catch (_: Exception) {
                    }
                    releaseTrack(track)
                    track = null
                    playedOk = true
                }

                if (!playedOk) {
                    if (activeGenId.get() != genId) {
                        onEvent("cancelled", genId, voiceId, null, null)
                    } else {
                        Vs25Logger.log(context, "ERROR", "TTS", lastErr, text.take(60))
                        onEvent("error", genId, voiceId, null, lastErr)
                    }
                    return@execute
                }

                Vs25Logger.log(
                    context,
                    "INFO",
                    "TTS",
                    "Played PCM16 frames=$totalFrames sr=$sr durMs=$durMs pitch=$pitchSemitones timbre=$timbre deHiss=$deHiss"
                )

                if (activeGenId.get() == genId) {
                    onEvent("completed", genId, voiceId, durMs, null)
                } else {
                    onEvent("cancelled", genId, voiceId, null, null)
                }
            } catch (e: Exception) {
                releaseTrack(track)
                Vs25Logger.log(context, "ERROR", "TTS", "Speak error", e.stackTraceToString())
                onEvent("error", genId, voiceId, null, e.message ?: "TTS error")
            }
        }
    }

    /**
     * Streaming playback: synthesize sentence-by-sentence on a producer thread
     * while this thread writes chunks to AudioTrack. First sound starts after
     * the FIRST sentence only (~1s) instead of after the whole phrase (~15s).
     * Returns true when handled (started/completed/cancelled/error emitted),
     * false when the caller should fall back to the whole-clip path
     * (cached clip, single sentence, or failure before first chunk).
     */
    private fun tryStreamSpeak(
        text: String,
        voiceId: String,
        speed: Float,
        pitchSemitones: Float,
        timbre: Float,
        deHiss: Boolean,
        genId: Long,
        t0: Long
    ): Boolean {
        val key = cacheKey(text, voiceId, speed, pitchSemitones, timbre, deHiss)
        synchronized(cacheLock) {
            if (synthCache.containsKey(key)) return false
        }
        lateinit var sentences: Array<IntArray>
        var sr = 0
        try {
            synchronized(engineLock) {
                ensureLoaded(voiceId, deHiss)
                sentences = phonemize(text)
                sr = (tts ?: return false).sampleRate()
            }
        } catch (e: Exception) {
            return false
        }
        if (sentences.size < 2 || sr <= 0) return false
        val totalPh = sentences.sumOf { it.size }
        val queue = LinkedBlockingQueue<SynthesizedClip>(1)
        val doneSentinel = SynthesizedClip(ShortArray(0), sr, 0)
        val prodError = AtomicReference<Exception?>(null)
        val producer = Thread {
            try {
                for (sent in sentences) {
                    if (activeGenId.get() != genId) break
                    val clip = synchronized(engineLock) {
                        ensureLoaded(voiceId, deHiss)
                        renderLocked(arrayOf(sent), speed, pitchSemitones, timbre, deHiss)
                    }
                    var placed = false
                    while (!placed && activeGenId.get() == genId) {
                        placed = queue.offer(clip, 100, TimeUnit.MILLISECONDS)
                    }
                    if (!placed) break
                }
            } catch (e: Exception) {
                prodError.set(e)
            } finally {
                var placed = false
                while (!placed && activeGenId.get() == genId) {
                    placed = queue.offer(doneSentinel, 100, TimeUnit.MILLISECONDS)
                }
            }
        }
        producer.isDaemon = true
        producer.start()

        var first: SynthesizedClip? = null
        while (first == null) {
            if (activeGenId.get() != genId) {
                onEvent("cancelled", genId, voiceId, null, null)
                return true
            }
            first = queue.poll(100, TimeUnit.MILLISECONDS)
            if (first == null && prodError.get() != null && !producer.isAlive) {
                Vs25Logger.log(context, "WARN", "TTS", "Stream producer failed before first chunk, fallback whole", prodError.get()?.message ?: "")
                return false
            }
            if (first === doneSentinel) return false
        }
        val firstChunkMs = System.currentTimeMillis() - t0
        Log.i("VS25TTS", "stream firstChunkMs=$firstChunkMs sentences=${sentences.size} text=${text.take(40)}")
        val estTotalMs = if (sentences[0].isNotEmpty() && totalPh > 0) {
            (first.durMs * totalPh / sentences[0].size).coerceAtLeast(first.durMs)
        } else first.durMs
        val estTotalFrames = (estTotalMs * sr / 1000).coerceAtLeast(1)

        var track: AudioTrack? = null
        var attempt = 0
        while (attempt < 2 && track == null && activeGenId.get() == genId) {
            attempt++
            val t = buildAudioTrack(sr)
            if (t.state != AudioTrack.STATE_INITIALIZED) {
                releaseTrack(t)
                Thread.sleep(60)
            } else {
                track = t
            }
        }
        if (track == null) {
            if (activeGenId.get() != genId) {
                onEvent("cancelled", genId, voiceId, null, null)
                return true
            }
            return false
        }
        currentTrack = track
        track.play()
        if (playbackPaused && activeGenId.get() == genId) {
            try { track.pause() } catch (_: Exception) {}
        }
        onEvent("started", genId, voiceId, estTotalMs, null)

        val assembled = mutableListOf<ShortArray>()
        var writtenFrames = 0L
        var writeFailed = false
        var lastErr = "stream write failed"
        var lastProgAt = 0L
        var cur: SynthesizedClip? = first
        while (cur != null && cur !== doneSentinel && activeGenId.get() == genId) {
            assembled.add(cur.pcm16)
            var offset = 0
            while (offset < cur.pcm16.size && activeGenId.get() == genId) {
                if (playbackPaused) {
                    Thread.sleep(20)
                    continue
                }
                val count = (cur.pcm16.size - offset).coerceAtMost(4096)
                val w = track.write(cur.pcm16, offset, count, AudioTrack.WRITE_BLOCKING)
                if (w <= 0) {
                    writeFailed = true
                    lastErr = "AudioTrack.write returned $w"
                    break
                }
                offset += w
                writtenFrames += w
                val nowMs = System.currentTimeMillis()
                if (nowMs - lastProgAt >= 120) {
                    lastProgAt = nowMs
                    val playedEst = (writtenFrames - sr / 4).coerceIn(0, estTotalFrames)
                    onProgress(genId, voiceId, (playedEst * 1000 / sr).coerceIn(0, estTotalMs), (playedEst.toFloat() / estTotalFrames.toFloat()).coerceIn(0f, 0.98f))
                }
            }
            if (writeFailed || activeGenId.get() != genId) break
            cur = null
            while (cur == null && activeGenId.get() == genId) {
                cur = queue.poll(100, TimeUnit.MILLISECONDS)
                if (cur == null && prodError.get() != null && !producer.isAlive) break
            }
        }
        if (activeGenId.get() != genId) {
            releaseTrack(track)
            onEvent("cancelled", genId, voiceId, null, null)
            return true
        }
        if (writeFailed) {
            releaseTrack(track)
            Vs25Logger.log(context, "ERROR", "TTS", lastErr, text.take(60))
            onEvent("error", genId, voiceId, null, lastErr)
            return true
        }
        val realDurMs = writtenFrames * 1000 / sr
        try {
            val tail = ShortArray((sr * 160 / 1000).coerceAtLeast(1024))
            track.write(tail, 0, tail.size, AudioTrack.WRITE_BLOCKING)
        } catch (_: Exception) {}
        val deadline = System.currentTimeMillis() + realDurMs + 3000
        while (activeGenId.get() == genId) {
            if (playbackPaused) {
                Thread.sleep(20)
                continue
            }
            val head = try { track.playbackHeadPosition.toLong() } catch (_: Exception) { writtenFrames }
            if (head >= writtenFrames) break
            if (System.currentTimeMillis() > deadline) break
            Thread.sleep(20)
        }
        releaseTrack(track)
        if (activeGenId.get() == genId) {
            try {
                val totalSize = assembled.sumOf { it.size }
                val all = ShortArray(totalSize)
                var off = 0
                assembled.forEach { System.arraycopy(it, 0, all, off, it.size); off += it.size }
                synchronized(cacheLock) { synthCache[key] = SynthesizedClip(all, sr, realDurMs) }
            } catch (_: Exception) {}
            Log.i("VS25TTS", "stream completedMs=$realDurMs firstChunkMs=$firstChunkMs")
            onEvent("completed", genId, voiceId, realDurMs, null)
        } else {
            onEvent("cancelled", genId, voiceId, null, null)
        }
        return true
    }

    fun stop(): Long {
        val gen = -abs(System.nanoTime())
        activeGenId.set(gen)
        playbackPaused = false
        pauseStartedAtMs = 0L
        stopTrackOnly()
        return gen
    }

    /** Freeze playback in place. Safe to call when nothing is playing. */
    fun pausePlayback() {
        if (activeGenId.get() < 0) return
        if (playbackPaused) return
        playbackPaused = true
        pauseStartedAtMs = System.currentTimeMillis()
        try {
            currentTrack?.pause()
        } catch (_: Exception) {
        }
    }

    /** Continue exactly where pausePlayback() froze the track. */
    fun resumePlayback() {
        if (!playbackPaused) return
        val now = System.currentTimeMillis()
        if (pauseStartedAtMs > 0) {
            pausedAccumMs += (now - pauseStartedAtMs).coerceAtLeast(0)
        }
        pauseStartedAtMs = 0L
        playbackPaused = false
        try {
            currentTrack?.play()
        } catch (_: Exception) {
        }
    }

    fun release() {
        activeGenId.set(-abs(System.nanoTime()))
        stopTrackOnly()
        synchronized(engineLock) {
            tts?.release()
            tts = null
        }
        synchronized(cacheLock) {
            synthCache.clear()
        }
        synthExecutor.shutdownNow()
        audioExecutor.shutdownNow()
    }

    private fun buildAudioTrack(sr: Int): AudioTrack {
        val minBuf = AudioTrack.getMinBufferSize(
            sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT
        )
        val bufBytes = (minBuf.coerceAtLeast(8192)) * 2
        return AudioTrack(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build(),
            AudioFormat.Builder()
                .setSampleRate(sr)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build(),
            bufBytes,
            AudioTrack.MODE_STREAM,
            AudioManager.AUDIO_SESSION_ID_GENERATE
        )
    }

    private fun cacheKey(
        text: String,
        voiceId: String,
        speed: Float,
        pitchSemitones: Float,
        timbre: Float,
        deHiss: Boolean
    ): String {
        val sp = ((speed * 100f).toInt())
        val pt = ((pitchSemitones * 10f).toInt())
        val tm = ((timbre * 10f).toInt())
        return "$voiceId|$sp|$pt|$tm|$deHiss|$text"
    }

    private fun synthesizeClip(
        text: String,
        voiceId: String,
        speed: Float,
        pitchSemitones: Float,
        timbre: Float,
        deHiss: Boolean
    ): SynthesizedClip {
        val key = cacheKey(text, voiceId, speed, pitchSemitones, timbre, deHiss)
        synchronized(cacheLock) {
            synthCache[key]?.let { return it }
        }

        val clip = synchronized(engineLock) {
            synchronized(cacheLock) {
                synthCache[key]?.let { return@synchronized it }
            }
            ensureLoaded(voiceId, deHiss)
            val engine = tts ?: throw IllegalStateException("OfflineTts is null")
            val sr = engine.sampleRate()
            val phonemes = phonemize(text)
            if (phonemes.isEmpty()) {
                throw IllegalStateException("Phonemizer returned 0 sentences")
            }

            val created = renderLocked(phonemes, speed, pitchSemitones, timbre, deHiss)
            synchronized(cacheLock) {
                synthCache[key] = created
            }
            created
        }
        return clip
    }

    /** Render one phoneme array to PCM. Caller must hold engineLock and have called ensureLoaded. */
    private fun renderLocked(
        phonemes: Array<IntArray>,
        speed: Float,
        pitchSemitones: Float,
        timbre: Float,
        deHiss: Boolean
    ): SynthesizedClip {
        val engine = tts ?: throw IllegalStateException("OfflineTts is null")
        val sr = engine.sampleRate()
        // Compensate generation speed so resampling pitch shift keeps original speaking tempo
        val clampedPitch = pitchSemitones.coerceIn(-4f, 4f)
        val pitchRatio = 2.0.pow(clampedPitch / 12.0).toFloat()
        val genSpeed = (speed.coerceIn(0.7f, 1.5f) / pitchRatio).coerceIn(0.6f, 1.9f)
        val cfg = GenerationConfig(sid = 0, speed = genSpeed, phonemeCodepoints = phonemes)
        val audio = engine.generateWithConfig("", cfg)
        val pcm16 = AudioDspProcessor.processToPcm16(
            rawSamples = audio.samples,
            sampleRate = sr,
            pitchSemitones = clampedPitch,
            timbre = timbre,
            deHiss = deHiss
        )
        val durMs = ((pcm16.size.toDouble() / sr) * 1000.0).toLong()
        return SynthesizedClip(pcm16, sr, durMs)
    }

    private fun ensureLoaded(voiceId: String, deHiss: Boolean) {
        if (!phonemizerReady) {
            piperPhonemizeInitialize(context.applicationContext)
            phonemizerReady = true
            Vs25Logger.log(context, "INFO", "TTS", "piperPhonemizeInitialize OK")
        }
        if (tts != null && activeVoiceId == voiceId && activeDeHiss == deHiss) return

        tts?.release()
        tts = null
        val (dir, model) = when (voiceId) {
            "ruslan" -> "tts/vits-piper-ru_RU-ruslan-medium" to "ru_RU-ruslan-medium.onnx"
            else -> "tts/vits-piper-ru_RU-irina-medium" to "ru_RU-irina-medium.onnx"
        }
        val cfg = getOfflineTtsConfig(modelDir = dir, modelName = model)
            ?: throw IllegalStateException("Invalid OfflineTtsConfig for $voiceId")
        try { cfg.model.numThreads = 4 } catch (_: Exception) {}

        // Lower VITS noiseScale/noiseScaleW to remove INT8 breath/hiss floor at source
        if (deHiss) {
            cfg.model.vits.noiseScale = 0.34f
            cfg.model.vits.noiseScaleW = 0.55f
        } else {
            cfg.model.vits.noiseScale = 0.667f
            cfg.model.vits.noiseScaleW = 0.8f
        }

        val engine = OfflineTts(assetManager = context.assets, config = cfg)
        tts = engine
        activeVoiceId = voiceId
        activeDeHiss = deHiss
        Vs25Logger.log(
            context,
            "INFO",
            "TTS",
            "Loaded Piper voice=$voiceId sr=${engine.sampleRate()} deHiss=$deHiss"
        )
    }

    private fun phonemize(text: String): Array<IntArray> {
        val modelLang = tts?.lang()?.takeIf { it.isNotBlank() } ?: "ru"
        val res = piperPhonemizeText(text, modelLang)
            ?: throw RuntimeException("piperPhonemizeText failed for lang=$modelLang")
        return try {
            Array(res.numSentences) { i -> res.getPhonemes(i) }
        } finally {
            res.close()
        }
    }

    // Only pause/flush from caller threads; audioExecutor owns track.release() to prevent concurrent AudioTrack release races
    private fun stopTrackOnly() {
        val track = currentTrack ?: return
        try {
            track.pause()
            track.flush()
        } catch (_: Exception) {
        }
    }

    private fun releaseTrack(track: AudioTrack?) {
        if (track == null) return
        if (currentTrack === track) currentTrack = null
        try {
            track.release()
        } catch (_: Exception) {
        }
    }
}
