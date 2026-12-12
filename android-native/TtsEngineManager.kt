package ru.vs25.school

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import com.github.csukuangfj.piper.phonemize.piperPhonemizeInitialize
import com.github.csukuangfj.piper.phonemize.piperPhonemizeText
import com.k2fsa.sherpa.onnx.GenerationConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.getOfflineTtsConfig
import java.util.LinkedHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.abs
import kotlin.math.pow

class TtsEngineManager(
    private val context: Context,
    private val onEvent: (type: String, genId: Long, voiceId: String, durationMs: Long?, msg: String?) -> Unit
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

    private val synthCache = object : LinkedHashMap<String, SynthesizedClip>(8, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, SynthesizedClip>?): Boolean {
            return size > 4
        }
    }

    fun preload(voiceId: String, deHiss: Boolean = true, onDone: (Result<Unit>) -> Unit) {
        synthExecutor.execute {
            try {
                synchronized(engineLock) {
                    ensureLoaded(voiceId, deHiss)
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
        stopTrackOnly()

        audioExecutor.execute {
            if (activeGenId.get() != genId) {
                onEvent("cancelled", genId, voiceId, null, null)
                return@execute
            }

            var track: AudioTrack? = null
            try {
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
                    if (attempt == 1) {
                        onEvent("started", genId, voiceId, durMs, null)
                    }

                    var offset = 0
                    val chunk = 4096
                    var writeFailed = false
                    while (offset < pcm16.size && activeGenId.get() == genId) {
                        val count = (pcm16.size - offset).coerceAtMost(chunk)
                        val written = track.write(pcm16, offset, count, AudioTrack.WRITE_BLOCKING)
                        if (written <= 0) {
                            lastErr = "AudioTrack.write returned " + written
                            writeFailed = true
                            break
                        }
                        offset += written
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
                    while (activeGenId.get() == genId && System.currentTimeMillis() < waitDeadline) {
                        val head = try {
                            track.playbackHeadPosition.toLong()
                        } catch (_: Exception) {
                            totalFrames
                        }
                        if (head >= totalFrames) break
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

    fun stop(): Long {
        val gen = -abs(System.nanoTime())
        activeGenId.set(gen)
        stopTrackOnly()
        return gen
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

            // Compensate generation speed so resampling pitch shift keeps original speaking tempo
            val clampedPitch = pitchSemitones.coerceIn(-4f, 4f)
            val pitchRatio = 2.0.pow(clampedPitch / 12.0).toFloat()
            val genSpeed = (speed.coerceIn(0.7f, 1.5f) / pitchRatio).coerceIn(0.6f, 1.9f)

            val cfg = GenerationConfig(
                sid = 0,
                speed = genSpeed,
                phonemeCodepoints = phonemes
            )

            val audio = engine.generateWithConfig("", cfg)
            val pcm16 = AudioDspProcessor.processToPcm16(
                rawSamples = audio.samples,
                sampleRate = sr,
                pitchSemitones = clampedPitch,
                timbre = timbre,
                deHiss = deHiss
            )
            val durMs = ((pcm16.size.toDouble() / sr) * 1000.0).toLong()
            val created = SynthesizedClip(pcm16, sr, durMs)
            synchronized(cacheLock) {
                synthCache[key] = created
            }
            created
        }
        return clip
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
