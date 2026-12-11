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

class TtsEngineManager(
    private val context: Context,
    private val onEvent: (type: String, genId: Long, voiceId: String, durationMs: Long?, msg: String?) -> Unit
) {
    private val executor = Executors.newSingleThreadExecutor()
    private val activeGenId = AtomicLong(0)
    private var activeVoiceId = ""
    private var tts: OfflineTts? = null
    private var phonemizerReady = false

    @Volatile
    private var currentTrack: AudioTrack? = null

    fun preload(voiceId: String, onDone: (Result<Unit>) -> Unit) {
        executor.execute {
            try {
                ensureLoaded(voiceId)
                onDone(Result.success(Unit))
            } catch (e: Exception) {
                Vs25Logger.log(context, "ERROR", "TTS", "Preload failed", e.stackTraceToString())
                onDone(Result.failure(e))
            }
        }
    }

    fun speak(text: String, voiceId: String, speed: Float, genId: Long) {
        activeGenId.set(genId)
        stopTrackOnly()

        executor.execute {
            if (activeGenId.get() != genId) {
                onEvent("cancelled", genId, voiceId, null, null)
                return@execute
            }

            var track: AudioTrack? = null
            try {
                ensureLoaded(voiceId)
                val engine = tts ?: throw IllegalStateException("OfflineTts is null")
                val sr = engine.sampleRate()
                val phonemes = phonemize(text)
                if (phonemes.isEmpty()) {
                    throw IllegalStateException("Phonemizer returned 0 sentences for text")
                }
                if (activeGenId.get() != genId) {
                    onEvent("cancelled", genId, voiceId, null, null)
                    return@execute
                }

                val minBuf = AudioTrack.getMinBufferSize(
                    sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT
                )
                val bufBytes = (minBuf.coerceAtLeast(8192)) * 4
                track = AudioTrack(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build(),
                    AudioFormat.Builder()
                        .setSampleRate(sr)
                        .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                    bufBytes,
                    AudioTrack.MODE_STREAM,
                    AudioManager.AUDIO_SESSION_ID_GENERATE
                )
                currentTrack = track
                track.play()
                onEvent("started", genId, voiceId, null, null)

                val cfg = GenerationConfig(
                    sid = 0,
                    speed = speed.coerceIn(0.7f, 1.5f),
                    phonemeCodepoints = phonemes
                )

                var totalFramesWritten = 0L
                val audio = engine.generateWithConfigAndCallback("", cfg) { samples ->
                    if (activeGenId.get() != genId) {
                        0
                    } else {
                        var offset = 0
                        while (offset < samples.size && activeGenId.get() == genId) {
                            val written = track.write(
                                samples,
                                offset,
                                samples.size - offset,
                                AudioTrack.WRITE_BLOCKING
                            )
                            if (written <= 0) break
                            offset += written
                            totalFramesWritten += written
                        }
                        if (activeGenId.get() == genId) 1 else 0
                    }
                }

                val finalFrames = totalFramesWritten.coerceAtLeast(audio.samples.size.toLong())
                if (activeGenId.get() != genId) {
                    releaseTrack(track)
                    onEvent("cancelled", genId, voiceId, null, null)
                    return@execute
                }

                if (finalFrames <= 0L) {
                    releaseTrack(track)
                    val msg = "Sherpa-ONNX returned 0 audio frames"
                    Vs25Logger.log(context, "ERROR", "TTS", msg, text.take(60))
                    onEvent("error", genId, voiceId, null, msg)
                    return@execute
                }

                val durMs = ((finalFrames.toDouble() / sr) * 1000.0).toLong()
                Vs25Logger.log(context, "INFO", "TTS", "Generated speech frames=$finalFrames sr=$sr durMs=$durMs")

                // Drain MODE_STREAM buffer before releasing so the end of the phrase is not cut off
                try {
                    track.stop()
                } catch (_: Exception) {
                }

                val waitDeadline = System.currentTimeMillis() + durMs + 1500L
                while (activeGenId.get() == genId && System.currentTimeMillis() < waitDeadline) {
                    val head = try {
                        track.playbackHeadPosition.toLong()
                    } catch (_: Exception) {
                        finalFrames
                    }
                    if (head >= finalFrames) break
                    Thread.sleep(25)
                }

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
        val gen = activeGenId.incrementAndGet()
        stopTrackOnly()
        return gen
    }

    fun release() {
        activeGenId.incrementAndGet()
        stopTrackOnly()
        tts?.release()
        tts = null
        executor.shutdownNow()
    }

    private fun ensureLoaded(voiceId: String) {
        if (!phonemizerReady) {
            piperPhonemizeInitialize(context.applicationContext)
            phonemizerReady = true
            Vs25Logger.log(context, "INFO", "TTS", "piperPhonemizeInitialize OK")
        }
        if (tts != null && activeVoiceId == voiceId) return

        tts?.release()
        tts = null
        val (dir, model) = when (voiceId) {
            "ruslan" -> "tts/vits-piper-ru_RU-ruslan-medium" to "ru_RU-ruslan-medium.onnx"
            else -> "tts/vits-piper-ru_RU-irina-medium" to "ru_RU-irina-medium.onnx"
        }
        val cfg = getOfflineTtsConfig(modelDir = dir, modelName = model)
            ?: throw IllegalStateException("Invalid OfflineTtsConfig for $voiceId")
        val engine = OfflineTts(assetManager = context.assets, config = cfg)
        tts = engine
        activeVoiceId = voiceId
        Vs25Logger.log(
            context,
            "INFO",
            "TTS",
            "Loaded Piper voice=$voiceId sr=${engine.sampleRate()} lang=${engine.lang()}"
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
