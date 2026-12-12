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
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.pow

class TtsEngineManager(
    private val context: Context,
    private val onEvent: (type: String, genId: Long, voiceId: String, durationMs: Long?, msg: String?) -> Unit
) {
    private val executor = Executors.newSingleThreadExecutor()
    private val activeGenId = AtomicLong(0)
    private var activeVoiceId = ""
    private var activeDeHiss = true
    private var tts: OfflineTts? = null
    private var phonemizerReady = false

    @Volatile
    private var currentTrack: AudioTrack? = null

    fun preload(voiceId: String, deHiss: Boolean = true, onDone: (Result<Unit>) -> Unit) {
        executor.execute {
            try {
                ensureLoaded(voiceId, deHiss)
                onDone(Result.success(Unit))
            } catch (e: Exception) {
                Vs25Logger.log(context, "ERROR", "TTS", "Preload failed", e.stackTraceToString())
                onDone(Result.failure(e))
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

        executor.execute {
            if (activeGenId.get() != genId) {
                onEvent("cancelled", genId, voiceId, null, null)
                return@execute
            }

            var track: AudioTrack? = null
            try {
                ensureLoaded(voiceId, deHiss)
                val engine = tts ?: throw IllegalStateException("OfflineTts is null")
                val sr = engine.sampleRate()
                val phonemes = phonemize(text)
                if (phonemes.isEmpty()) {
                    throw IllegalStateException("Phonemizer returned 0 sentences")
                }
                if (activeGenId.get() != genId) {
                    onEvent("cancelled", genId, voiceId, null, null)
                    return@execute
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
                if (activeGenId.get() != genId) {
                    onEvent("cancelled", genId, voiceId, null, null)
                    return@execute
                }

                val pcm16 = AudioDspProcessor.processToPcm16(
                    rawSamples = audio.samples,
                    sampleRate = sr,
                    pitchSemitones = clampedPitch,
                    timbre = timbre,
                    deHiss = deHiss
                )
                if (pcm16.isEmpty()) {
                    val msg = "Sherpa-ONNX returned 0 audio frames"
                    Vs25Logger.log(context, "ERROR", "TTS", msg, text.take(60))
                    onEvent("error", genId, voiceId, null, msg)
                    return@execute
                }

                val minBuf = AudioTrack.getMinBufferSize(
                    sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT
                )
                val bufBytes = (minBuf.coerceAtLeast(8192)) * 2
                track = AudioTrack(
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
                currentTrack = track
                val playStartMs = System.currentTimeMillis()
                track.play()
                onEvent("started", genId, voiceId, null, null)

                val totalFrames = pcm16.size.toLong()
                var offset = 0
                val chunk = 4096
                while (offset < pcm16.size && activeGenId.get() == genId) {
                    val count = (pcm16.size - offset).coerceAtMost(chunk)
                    val written = track.write(pcm16, offset, count, AudioTrack.WRITE_BLOCKING)
                    if (written <= 0) break
                    offset += written
                }

                // Append short silence tail so Android AudioTrack drains the final syllable cleanly
                if (activeGenId.get() == genId) {
                    val tailFrames = (sr * 160 / 1000).coerceAtLeast(1024)
                    val silence = ShortArray(tailFrames)
                    track.write(silence, 0, silence.size, AudioTrack.WRITE_BLOCKING)
                }

                if (activeGenId.get() != genId) {
                    releaseTrack(track)
                    onEvent("cancelled", genId, voiceId, null, null)
                    return@execute
                }

                val durMs = ((totalFrames.toDouble() / sr) * 1000.0).toLong()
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

                Vs25Logger.log(
                    context,
                    "INFO",
                    "TTS",
                    "Played PCM16 frames=$totalFrames sr=$sr durMs=$durMs pitch=$clampedPitch timbre=$timbre deHiss=$deHiss"
                )

                releaseTrack(track)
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
        val gen = -kotlin.math.abs(System.nanoTime())
        activeGenId.set(gen)
        stopTrackOnly()
        return gen
    }

    fun release() {
        activeGenId.set(-kotlin.math.abs(System.nanoTime()))
        stopTrackOnly()
        tts?.release()
        tts = null
        executor.shutdownNow()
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

    private fun stopTrackOnly() {
        val track = currentTrack ?: return
        currentTrack = null
        try {
            track.pause()
            track.flush()
            track.release()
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
