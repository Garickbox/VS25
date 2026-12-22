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

data class TtsEngineInfo(val packageName: String, val label: String, val isDefault: Boolean)
data class TtsVoiceInfo(val name: String, val locale: String, val quality: Int, val isNetwork: Boolean, val enginePackage: String)

/**
 * Системный Android TextToSpeech (принцип @Voice):
 * подхватывает RuVoice / Silero, RHVoice, Google Offline, Vocalizer без Sherpa-ONNX и 5800 Hz фильтра.
 * Сохраняет контракт onEvent/onProgress для OpenMAICPlayer и DebugHttpServer.
 */
class TtsEngineManager(
    private val context: Context,
    private val onEvent: (type: String, genId: Long, voiceId: String, durationMs: Long?, msg: String?) -> Unit,
    private val onProgress: (genId: Long, voiceId: String, positionMs: Long, fraction: Float) -> Unit
) {
    private val activeGenId = AtomicLong(0)
    private val uttToGen = ConcurrentHashMap<String, Long>()
    private val uttStartedAt = ConcurrentHashMap<String, Long>()
    private val uttVoice = ConcurrentHashMap<String, String>()
    private val uttText = ConcurrentHashMap<String, String>()

    @Volatile private var tts: TextToSpeech? = null
    @Volatile private var ready = false
    @Volatile private var currentEnginePkg: String? = null
    @Volatile private var currentVoiceName: String? = null
    @Volatile private var paused = false
    @Volatile private var lastGenId: Long = 0
    @Volatile private var lastRangeStart: Int = 0
    @Volatile private var lastText: String = ""
    @Volatile private var lastSpeed: Float = 1.0f
    @Volatile private var lastPitch: Float = 1.0f
    @Volatile private var lastVoiceName: String? = null

    fun listEngines(onResult: (List<TtsEngineInfo>) -> Unit) {
        ensureEngine(currentEnginePkg) { engine, _ ->
            if (engine == null) { onResult(emptyList()); return@ensureEngine }
            val defPkg = engine.defaultEngine ?: ""
            onResult(engine.engines.map { TtsEngineInfo(it.name, it.label.ifBlank { it.name }, it.name == defPkg) })
        }
    }

    fun listVoices(enginePkg: String? = null, onResult: (List<TtsVoiceInfo>) -> Unit) {
        val target = enginePkg?.takeIf { it.isNotBlank() } ?: currentEnginePkg
        ensureEngine(target) { engine, _ ->
            if (engine == null) { onResult(emptyList()); return@ensureEngine }
            val pkg = currentEnginePkg ?: engine.defaultEngine ?: ""
            val voices = try {
                engine.voices.orEmpty()
                    .filter { it.locale.language.equals("ru", true) || it.locale.language.equals("en", true) }
                    .sortedWith(
                        compareByDescending<Voice> { it.locale.language.equals("ru", true) }
                            .thenBy { it.isNetworkConnectionRequired }
                            .thenByDescending { it.quality }
                            .thenBy { it.name }
                    )
                    .map { TtsVoiceInfo(it.name, it.locale.toLanguageTag(), it.quality, it.isNetworkConnectionRequired, pkg) }
            } catch (_: Exception) { emptyList() }
            onResult(voices)
        }
    }

    fun preload(voiceId: String, @Suppress("UNUSED_PARAMETER") deHiss: Boolean, enginePkg: String? = null, onDone: (Result<Unit>) -> Unit) {
        ensureEngine(enginePkg) { engine, err ->
            if (engine == null) {
                onDone(Result.failure(err ?: IllegalStateException("Системный TTS недоступен")))
                return@ensureEngine
            }
            applyVoice(engine, voiceId)
            onDone(Result.success(Unit))
        }
    }

    /** Совместимость с прежним вызовом preloadPhrase из OpenMAICPlayer. */
    fun preloadPhrase(
        @Suppress("UNUSED_PARAMETER") text: String,
        @Suppress("UNUSED_PARAMETER") voiceId: String,
        @Suppress("UNUSED_PARAMETER") speed: Float,
        @Suppress("UNUSED_PARAMETER") pitchSemitones: Float,
        @Suppress("UNUSED_PARAMETER") timbre: Float,
        @Suppress("UNUSED_PARAMETER") deHiss: Boolean
    ) { /* Системный TTS не требует предварительного рендера PCM. */ }

    fun speak(
        text: String,
        voiceId: String,
        speed: Float,
        pitchSemitones: Float,
        @Suppress("UNUSED_PARAMETER") timbre: Float,
        @Suppress("UNUSED_PARAMETER") deHiss: Boolean,
        genId: Long,
        enginePkg: String? = null
    ) = synchronized(this) {
        paused = false
        lastGenId = genId
        lastText = text
        lastRangeStart = 0
        lastSpeed = speed
        lastPitch = Math.pow(2.0, (pitchSemitones.coerceIn(-4f, 4f) / 12.0)).toFloat()
        lastVoiceName = voiceId
        activeGenId.set(genId)
        enqueueSpeech(text, voiceId, speed, lastPitch, genId, enginePkg)
    }

    private fun enqueueSpeech(text: String, voiceId: String?, speed: Float, pitchLinear: Float, genId: Long, enginePkg: String?) {
        ensureEngine(enginePkg) { engine, err ->
            if (activeGenId.get() != genId) {
                onEvent("cancelled", genId, voiceId ?: "system", null, null)
                return@ensureEngine
            }
            if (engine == null) {
                onEvent("error", genId, voiceId ?: "system", null, err?.message ?: "Ошибка инициализации TTS")
                return@ensureEngine
            }
            applyVoice(engine, voiceId)
            engine.setSpeechRate(speed.coerceIn(0.7f, 1.8f))
            engine.setPitch(pitchLinear.coerceIn(0.6f, 1.6f))
            val uttId = "vs25_$genId"
            uttToGen[uttId] = genId
            uttStartedAt[uttId] = System.currentTimeMillis()
            uttVoice[uttId] = currentVoiceName ?: voiceId ?: "system"
            uttText[uttId] = text
            val params = Bundle().apply { putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, uttId) }
            val rc = engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, uttId)
            if (rc != TextToSpeech.SUCCESS) {
                cleanupUtt(uttId)
                onEvent("error", genId, voiceId ?: "system", null, "TTS speak error ($rc)")
            }
        }
    }

    fun pausePlayback() {
        if (paused) return
        paused = true
        try { tts?.stop() } catch (_: Exception) {}
    }

    fun resumePlayback() {
        if (!paused) return
        paused = false
        val rest = if (lastRangeStart in 1 until lastText.length) lastText.substring(lastRangeStart).trim() else lastText
        if (rest.isNotBlank() && lastGenId > 0) {
            enqueueSpeech(rest, lastVoiceName, lastSpeed, lastPitch, lastGenId, currentEnginePkg)
        }
    }

    fun stop(): Long = synchronized(this) {
        paused = false
        val gen = activeGenId.incrementAndGet()
        try { tts?.stop() } catch (_: Exception) {}
        uttToGen.clear(); uttStartedAt.clear(); uttVoice.clear(); uttText.clear()
        gen
    }

    fun release() {
        stop()
        try { tts?.shutdown() } catch (_: Exception) {}
        tts = null; ready = false
    }

    private fun cleanupUtt(id: String) {
        uttToGen.remove(id); uttStartedAt.remove(id); uttVoice.remove(id); uttText.remove(id)
    }

    private fun applyVoice(engine: TextToSpeech, voiceName: String?) {
        val desired = voiceName?.takeIf { it.isNotBlank() && it != "irina" && it != "ruslan" && it != "system" }
        if (desired != null) {
            val found = try { engine.voices?.firstOrNull { it.name == desired } } catch (_: Exception) { null }
            if (found != null) {
                engine.voice = found
                currentVoiceName = found.name
                return
            }
        }
        try { engine.language = Locale("ru", "RU") } catch (_: Exception) {}
        currentVoiceName = engine.voice?.name ?: "system"
    }

    private fun ensureEngine(requestedPkg: String?, onReady: (TextToSpeech?, Exception?) -> Unit) {
        val pkg = requestedPkg?.takeIf { it.isNotBlank() }
        val existing = tts
        if (existing != null && ready && (pkg == null || pkg == currentEnginePkg)) {
            onReady(existing, null)
            return
        }
        if (existing != null && pkg != null && pkg != currentEnginePkg) {
            try { existing.stop(); existing.shutdown() } catch (_: Exception) {}
            tts = null; ready = false
        }
        val listener = TextToSpeech.OnInitListener { status ->
            val engine = tts
            if (status == TextToSpeech.SUCCESS && engine != null) {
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
                        val gen = uttToGen[id] ?: return
                        val text = uttText[id] ?: ""
                        val estMs = (text.length * 72L / lastSpeed.coerceAtLeast(0.7f)).toLong().coerceAtLeast(800L)
                        uttStartedAt[id] = System.currentTimeMillis()
                        onEvent("started", gen, uttVoice[id] ?: "system", estMs, null)
                    }
                    override fun onRangeStart(utteranceId: String?, start: Int, end: Int, frame: Int) {
                        val id = utteranceId ?: return
                        val gen = uttToGen[id] ?: return
                        val textLen = (uttText[id]?.length ?: 1).coerceAtLeast(1)
                        lastRangeStart = start.coerceAtLeast(0)
                        val elapsed = (System.currentTimeMillis() - (uttStartedAt[id] ?: System.currentTimeMillis())).coerceAtLeast(0)
                        val frac = (end.toFloat() / textLen.toFloat()).coerceIn(0f, 1f)
                        onProgress(gen, uttVoice[id] ?: "system", elapsed, frac)
                    }
                    override fun onDone(utteranceId: String?) {
                        val id = utteranceId ?: return
                        if (paused) return
                        val gen = uttToGen.remove(id) ?: return
                        val dur = (System.currentTimeMillis() - (uttStartedAt.remove(id) ?: System.currentTimeMillis())).coerceAtLeast(0)
                        val v = uttVoice.remove(id) ?: "system"
                        uttText.remove(id)
                        onEvent("completed", gen, v, dur, null)
                    }
                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) {
                        val id = utteranceId ?: return
                        val gen = uttToGen[id] ?: return
                        val v = uttVoice[id] ?: "system"
                        cleanupUtt(id)
                        onEvent("error", gen, v, null, "Ошибка синтеза речи")
                    }
                    override fun onStop(utteranceId: String?, interrupted: Boolean) {
                        val id = utteranceId ?: return
                        if (paused) return
                        val gen = uttToGen[id] ?: return
                        val v = uttVoice[id] ?: "system"
                        cleanupUtt(id)
                        onEvent("cancelled", gen, v, null, null)
                    }
                })
                ready = true
                currentEnginePkg = pkg ?: engine.defaultEngine
                Vs25Logger.log(context, "INFO", "TTS", "System TTS ready", currentEnginePkg ?: "")
                onReady(engine, null)
            } else {
                ready = false
                onReady(null, IllegalStateException("TextToSpeech init status=$status"))
            }
        }
        try {
            tts = if (pkg != null) TextToSpeech(context.applicationContext, listener, pkg)
                  else TextToSpeech(context.applicationContext, listener)
        } catch (e: Exception) { onReady(null, e) }
    }
}
