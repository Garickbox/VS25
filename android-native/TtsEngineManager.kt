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
                Vs25Logger.log(context, "ERROR", "TTS", "Preload failed", e.message ?: "")
                onDone(Result.failure(e))
            }
        }
    }

    fun speak(text: String, voiceId: String, speed: Float, genId: Long) {
        activeGenId.set(genId)
        stopTrackOnly()

        executor.execute {
            if (activeGenId.get() != genId) return@execute
            try {
                ensureLoaded(voiceId)
                val engine = tts ?: return@execute
                val sr = engine.sampleRate()

                val minBuf = AudioTrack.getMinBufferSize(
                    sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT
                )
                val track = AudioTrack(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build(),
                    AudioFormat.Builder()
                        .setSampleRate(sr)
                        .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                    minBuf.coerceAtLeast(4096),
                    AudioTrack.MODE_STREAM,
                    AudioManager.AUDIO_SESSION_ID_GENERATE
                )
                currentTrack = track
                track.play()
                onEvent("started", genId, voiceId, null, null)

                val phonemes = phonemize(text)
                val cfg = GenerationConfig(
                    sid = 0,
                    speed = speed.coerceIn(0.7f, 1.5f),
                    phonemeCodepoints = phonemes
                )

                val audio = engine.generateWithConfigAndCallback(text, cfg) { samples ->
                    if (activeGenId.get() != genId) 0 else {
                        track.write(samples, 0, samples.size, AudioTrack.WRITE_BLOCKING)
                        1
                    }
                }

                if (activeGenId.get() == genId) {
                    val durMs = ((audio.samples.size.toDouble() / sr) * 1000.0).toLong()
                    track.stop()
                    track.release()
                    if (currentTrack === track) currentTrack = null
                    onEvent("completed", genId, voiceId, durMs, null)
                } else {
                    track.release()
                    if (currentTrack === track) currentTrack = null
                    onEvent("cancelled", genId, voiceId, null, null)
                }
            } catch (e: Exception) {
                Vs25Logger.log(context, "ERROR", "TTS", "Speak error", e.message ?: "")
                onEvent("error", genId, voiceId, null, e.message)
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
        tts = OfflineTts(assetManager = context.assets, config = cfg)
        activeVoiceId = voiceId
        Vs25Logger.log(context, "INFO", "TTS", "Loaded Piper voice", voiceId)
    }

    private fun phonemize(text: String): Array<IntArray> {
        val res = piperPhonemizeText(text, "ru") ?: throw RuntimeException("piperPhonemizeText failed")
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
}
