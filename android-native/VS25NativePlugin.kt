package ru.vs25.school

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "VS25Native")
class VS25NativePlugin : Plugin() {
    private lateinit var ttsManager: TtsEngineManager
    private lateinit var securePrefs: SecurePrefsHelper

    override fun load() {
        securePrefs = SecurePrefsHelper(context)
        ttsManager = TtsEngineManager(context) { type, genId, voiceId, durationMs, msg ->
            val data = JSObject()
                .put("type", type)
                .put("generationId", genId)
                .put("voiceId", voiceId)
            if (durationMs != null) data.put("durationMs", durationMs)
            if (msg != null) data.put("message", msg)
            notifyListeners("ttsEvent", data)
        }
        Vs25Logger.log(context, "INFO", "Plugin", "VS25NativePlugin loaded")
    }

    @PluginMethod
    fun initTts(call: PluginCall) {
        val voiceId = call.getString("voiceId") ?: "irina"
        val deHiss = call.getBoolean("deHiss") ?: true
        ttsManager.preload(voiceId, deHiss) { res ->
            if (res.isSuccess) call.resolve(JSObject().put("ready", true).put("voiceId", voiceId))
            else call.reject("TTS init failed", res.exceptionOrNull() as? Exception)
        }
    }

    @PluginMethod
    fun speak(call: PluginCall) {
        val text = call.getString("text") ?: return call.reject("Missing text")
        val voiceId = call.getString("voiceId") ?: "irina"
        val speed = (call.getDouble("speed") ?: 1.0).toFloat()
        val pitchSemitones = (call.getDouble("pitchSemitones") ?: 0.0).toFloat()
        val timbre = (call.getDouble("timbre") ?: 0.0).toFloat()
        val deHiss = call.getBoolean("deHiss") ?: true
        val genId = call.getLong("generationId") ?: System.currentTimeMillis()
        call.resolve(JSObject().put("queued", true).put("generationId", genId))
        ttsManager.speak(text, voiceId, speed, pitchSemitones, timbre, deHiss, genId)
    }

    @PluginMethod
    fun stopTts(call: PluginCall) {
        val gen = ttsManager.stop()
        notifyListeners("ttsEvent", JSObject().put("type", "cancelled").put("generationId", gen))
        call.resolve()
    }

    @PluginMethod
    fun saveBackupToDownloads(call: PluginCall) {
        val fileName = call.getString("fileName") ?: return call.reject("Missing fileName")
        val content = call.getString("content") ?: return call.reject("Missing content")
        val mimeType = call.getString("mimeType") ?: "application/json"
        try {
            val (uri, path) = BackupStorageHelper.saveToDownloads(context, fileName, content, mimeType)
            Vs25Logger.log(context, "INFO", "Backup", "Saved to Downloads", path)
            call.resolve(JSObject().put("uri", uri).put("path", path))
        } catch (e: Exception) {
            Vs25Logger.log(context, "ERROR", "Backup", "Save failed", e.message ?: "")
            call.reject("Backup write failed: ${e.message}", e)
        }
    }

    @PluginMethod
    fun setSecret(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Missing key")
        val value = call.getString("value") ?: return call.reject("Missing value")
        securePrefs.set(key, value)
        call.resolve()
    }

    @PluginMethod
    fun getSecret(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Missing key")
        call.resolve(JSObject().put("value", securePrefs.get(key)))
    }

    @PluginMethod
    fun removeSecret(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Missing key")
        securePrefs.remove(key)
        call.resolve()
    }

    @PluginMethod
    fun writeLog(call: PluginCall) {
        val level = call.getString("level") ?: "INFO"
        val scope = call.getString("scope") ?: "JS"
        val message = call.getString("message") ?: ""
        val detail = call.getString("detail") ?: ""
        Vs25Logger.log(context, level, scope, message, detail)
        call.resolve()
    }

    override fun handleOnDestroy() {
        ttsManager.release()
        super.handleOnDestroy()
    }
}
