package ru.vs25.school

import android.content.Context
import android.media.AudioAttributes
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

data class TtsEngineInfo(
    val packageName: String,
    val label: String,
    val isDefault: Boolean
)

data class TtsVoiceInfo(
    val name: String,
    val locale: String,
    val quality: Int,
    val isNetwork: Boolean,
    val enginePackage: String
)

/**
 * Системный Android TextToSpeech (принцип @Voice / DeepApk):
 * подхватывает все установленные офлайн-движки (RuVoice / Silero, RHVoice,
 * Google Offline, Vocalizer) без жёсткого 5800 Hz фильтра и лишних .onnx моделей в APK.
 * Отдаёт посимвольный прогресс onRangeStart для синхронизации анимаций с речью.
 */
class TtsEngineManager(
    private val context: Context,
    private val onEvent: (
        type: String,
        genId: Long,
        voiceId: String,
        durationMs: Long?,
        msg: String?,
        rangeStart: Int?,
        rangeEnd: Int?
    ) -> Unit
) {
    private val activeGenId = AtomicLong(0)
    private val utteranceToGen = ConcurrentHashMap<String, Long>()
    private val utteranceStartedAt = ConcurrentHashMap<String, Long>()
    private val utteranceVoice = ConcurrentHashMap<String, String>()

    @Volatile
    private var tts: TextToSpeech? = null

    @Volatile
    private var ready = false

    @Volatile
    private var currentEnginePkg: String? = null

    @Volatile
    private var currentVoiceName: String? = null

    fun listEngines(onResult: (List<TtsEngineInfo>) -> Unit) {
        ensureEngine(currentEnginePkg) { engine, _ ->
            if (engine == null) {
                onResult(emptyList())
                return@ensureEngine
            }
            val defaultPkg = engine.defaultEngine ?: ""
            val list = engine.engines.map {
                TtsEngineInfo(
                    packageName = it.name,
                    label = it.label.ifBlank { it.name },
                    isDefault = it.name == defaultPkg
                )
            }
            onResult(list)
        }
    }

    fun listVoices(enginePkg: String? = null, onResult: (List<TtsVoiceInfo>) -> Unit) {
        val targetPkg = enginePkg?.takeIf { it.isNotBlank() } ?: currentEnginePkg
        ensureEngine(targetPkg) { engine, _ ->
            if (engine == null) {
                onResult(emptyList())
                return@ensureEngine
            }
            val pkg = currentEnginePkg ?: engine.defaultEngine ?: ""
            val voices = try {
                engine.voices.orEmpty()
                    .filter { it.locale.language.equals("ru", ignoreCase = true) || it.locale.language.equals("en", ignoreCase = true) }
                    .sortedWith(
                        compareByDescending<Voice> { it.locale.language.equals("ru", ignoreCase = true) }
                            .thenBy { it.isNetworkConnectionRequired }
                            .thenByDescending { it.quality }
                            .thenBy { it.name }
                    )
                    .map {
                        TtsVoiceInfo(
                            name = it.name,
                            locale = it.locale.toLanguageTag(),
                            quality = it.quality,
                            isNetwork = it.isNetworkConnectionRequired,
                            enginePackage = pkg
                        )
                    }
            } catch (_: Exception) {
                emptyList()
            }
            onResult(voices)
        }
    }

    fun preload(
        voiceName: String?,
        enginePkg: String? = null,
        onDone: (Result<Unit>) -> Unit
    ) {
        ensureEngine(enginePkg) { engine, err ->
            if (engine == null) {
                onDone(Result.failure(err ?: IllegalStateException("Системный TTS недоступен")))
                return@ensureEngine
            }
            applyVoice(engine, voiceName)
            onDone(Result.success(Unit))
        }
    }

    fun speak(
        text: String,
        voiceName: String?,
        enginePkg: String?,
        speed: Float,
        pitch: Float,
        genId: Long
    ) {
        activeGenId.set(genId)
        ensureEngine(enginePkg) { engine, err ->
                if (activeGenId.get() != genId) {
                    onEvent("cancelled", genId, voiceName ?: "", null, null, null, null)
                    return@ensureEngine
                }
                if (engine == null) {
                    onEvent(
                        "error",
                        genId,
                        voiceName ?: "",
                        null,
                        err?.message ?: "Не удалось инициализировать системный TTS",
                        null,
                        null
                    )
                    return@ensureEngine
                }

                applyVoice(engine, voiceName)
                engine.setSpeechRate(speed.coerceIn(0.6f, 2.0f))
                engine.setPitch(pitch.coerceIn(0.5f, 1.8f))

                val uttId = "vs25_$genId"
                utteranceToGen[uttId] = genId
                utteranceStartedAt[uttId] = System.currentTimeMillis()
                utteranceVoice[uttId] = currentVoiceName ?: voiceName ?: "system"

                val params = Bundle().apply {
                    putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, uttId)
                }
                val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, uttId)
                if (result != TextToSpeech.SUCCESS) {
                    utteranceToGen.remove(uttId)
                    utteranceStartedAt.remove(uttId)
                    utteranceVoice.remove(uttId)
                    onEvent("error", genId, voiceName ?: "system", null, "TTS speak error ($result)", null, null)
                }
        }
    }

    fun stop(): Long {
        val gen = activeGenId.incrementAndGet()
        try {
            tts?.stop()
        } catch (_: Exception) {
        }
        utteranceToGen.clear()
        utteranceStartedAt.clear()
        utteranceVoice.clear()
        return gen
    }

    fun release() {
        activeGenId.incrementAndGet()
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (_: Exception) {
        }
        tts = null
        ready = false
        utteranceToGen.clear()
        utteranceStartedAt.clear()
        utteranceVoice.clear()
    }

    private fun applyVoice(engine: TextToSpeech, voiceName: String?) {
        val desired = voiceName?.takeIf { it.isNotBlank() && it != "irina" && it != "ruslan" }
        if (desired != null) {
            val match = try {
                engine.voices?.firstOrNull { it.name == desired }
            } catch (_: Exception) {
                null
            }
            if (match != null) {
                engine.voice = match
                currentVoiceName = match.name
                return
            }
        }
        try {
            engine.language = Locale("ru", "RU")
        } catch (_: Exception) {
        }
        currentVoiceName = engine.voice?.name
    }

    private fun ensureEngine(
        requestedPkg: String?,
        onReady: (TextToSpeech?, Exception?) -> Unit
    ) {
        val normalized = requestedPkg?.takeIf { it.isNotBlank() }
        val existing = tts
        if (existing != null && ready && (normalized == null || normalized == currentEnginePkg)) {
            onReady(existing, null)
            return
        }

        if (existing != null && normalized != null && normalized != currentEnginePkg) {
            try {
                existing.stop()
                existing.shutdown()
            } catch (_: Exception) {
            }
            tts = null
            ready = false
        }

        val listener = TextToSpeech.OnInitListener { status ->
            if (status == TextToSpeech.SUCCESS) {
                val engine = tts
                if (engine != null) {
                    engine.setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    )
                    engine.language = Locale("ru", "RU")
                    engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {
                            val id = utteranceId ?: return
                            val gen = utteranceToGen[id] ?: return
                            val v = utteranceVoice[id] ?: "system"
                            utteranceStartedAt[id] = System.currentTimeMillis()
                            onEvent("started", gen, v, null, null, 0, 0)
                        }

                        override fun onRangeStart(
                            utteranceId: String?,
                            start: Int,
                            end: Int,
                            frame: Int
                        ) {
                            val id = utteranceId ?: return
                            val gen = utteranceToGen[id] ?: return
                            val v = utteranceVoice[id] ?: "system"
                            onEvent("range", gen, v, null, null, start, end)
                        }

                        override fun onDone(utteranceId: String?) {
                            val id = utteranceId ?: return
                            val gen = utteranceToGen.remove(id) ?: return
                            val started = utteranceStartedAt.remove(id) ?: System.currentTimeMillis()
                            val v = utteranceVoice.remove(id) ?: "system"
                            val dur = (System.currentTimeMillis() - started).coerceAtLeast(0)
                            onEvent("completed", gen, v, dur, null, null, null)
                        }

                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) {
                            val id = utteranceId ?: return
                            val gen = utteranceToGen.remove(id) ?: return
                            utteranceStartedAt.remove(id)
                            val v = utteranceVoice.remove(id) ?: "system"
                            onEvent("error", gen, v, null, "Ошибка синтеза речи", null, null)
                        }

                        override fun onStop(utteranceId: String?, interrupted: Boolean) {
                            val id = utteranceId ?: return
                            val gen = utteranceToGen.remove(id) ?: return
                            utteranceStartedAt.remove(id)
                            val v = utteranceVoice.remove(id) ?: "system"
                            onEvent("cancelled", gen, v, null, null, null, null)
                        }
                    })
                    ready = true
                    currentEnginePkg = normalized ?: engine.defaultEngine
                    Vs25Logger.log(context, "INFO", "TTS", "System TTS ready", currentEnginePkg ?: "")
                    onReady(engine, null)
                } else {
                    onReady(null, IllegalStateException("TTS engine is null"))
                }
            } else {
                ready = false
                onReady(null, IllegalStateException("TextToSpeech init status=$status"))
            }
        }

        try {
            tts = if (normalized != null) {
                TextToSpeech(context.applicationContext, listener, normalized)
            } else {
                TextToSpeech(context.applicationContext, listener)
            }
        } catch (e: Exception) {
            onReady(null, e)
        }
    }
}
