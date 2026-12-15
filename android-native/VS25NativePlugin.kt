package ru.vs25.school

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

@CapacitorPlugin(name = "VS25Native")
class VS25NativePlugin : Plugin() {
    private lateinit var ttsManager: TtsEngineManager
    private lateinit var securePrefs: SecurePrefsHelper
    private var debugServer: DebugHttpServer? = null

    override fun load() {
        securePrefs = SecurePrefsHelper(context)
        ttsManager = TtsEngineManager(
            context,
            onEvent = { type, genId, voiceId, durationMs, msg ->
                val data = JSObject().put("type", type).put("generationId", genId).put("voiceId", voiceId)
                if (durationMs != null) data.put("durationMs", durationMs)
                if (msg != null) data.put("message", msg)
                notifyListeners("ttsEvent", data)
            },
            onProgress = { genId, voiceId, positionMs, fraction ->
                val data = JSObject()
                    .put("type", "progress")
                    .put("generationId", genId)
                    .put("voiceId", voiceId)
                    .put("durationMs", positionMs)
                    .put("progress", fraction.toDouble())
                notifyListeners("ttsEvent", data)
            }
        )
        debugServer = DebugHttpServer.start(context) { cmd -> handleCommand(cmd) }
        Vs25Logger.log(context, "INFO", "Plugin", "VS25NativePlugin loaded, debug server on :17342")
    }

    private fun handleCommand(cmd: Map<String, String>): String {
        return when (cmd["cmd"]) {
            "state" -> """{"ok":true,"app":"VS25","lastLog":${lastLogLine()}}"""
            "clear" -> { File(context.filesDir, "vs25_debug.log").delete(); """{"ok":true}""" }
            else -> """{"ok":true,"cmd":${cmd["cmd"] ?: "unknown"}}"""
        }
    }

    private fun lastLogLine(): String {
        val f = File(context.filesDir, "vs25_debug.log")
        if (!f.exists()) return "\"\""
        val last = f.readLines().lastOrNull() ?: ""
        return "\"${last.replace("\\", "\\\\").replace("\"", "\\\"")}\""
    }

    @PluginMethod fun initTts(call: PluginCall) {
        val voiceId = call.getString("voiceId") ?: "irina"
        val deHiss = call.getBoolean("deHiss") ?: true
        ttsManager.preload(voiceId, deHiss) { r ->
            if (r.isSuccess) call.resolve(JSObject().put("ready", true).put("voiceId", voiceId))
            else call.reject("TTS init failed", r.exceptionOrNull() as? Exception)
        }
    }

    @PluginMethod fun speak(call: PluginCall) {
        val text = call.getString("text") ?: return call.reject("Missing text")
        val voiceId = call.getString("voiceId") ?: "irina"
        val speed = (call.getDouble("speed") ?: 1.0).toFloat()
        val pitch = (call.getDouble("pitchSemitones") ?: 0.0).toFloat()
        val timbre = (call.getDouble("timbre") ?: 0.0).toFloat()
        val deHiss = call.getBoolean("deHiss") ?: true
        val genId = (call.data.opt("generationId") as? Number)?.toLong() ?: System.currentTimeMillis()
        call.resolve(JSObject().put("queued", true).put("generationId", genId))
        ttsManager.speak(text, voiceId, speed, pitch, timbre, deHiss, genId)
    }

    @PluginMethod fun preloadPhrase(call: PluginCall) {
        val text = call.getString("text") ?: run { call.resolve(); return }
        val voiceId = call.getString("voiceId") ?: "irina"
        val speed = (call.getDouble("speed") ?: 1.0).toFloat()
        val pitch = (call.getDouble("pitchSemitones") ?: 0.0).toFloat()
        val timbre = (call.getDouble("timbre") ?: 0.0).toFloat()
        val deHiss = call.getBoolean("deHiss") ?: true
        ttsManager.preloadPhrase(text, voiceId, speed, pitch, timbre, deHiss)
        call.resolve()
    }

    @PluginMethod fun stopTts(call: PluginCall) {
        val gen = ttsManager.stop()
        notifyListeners("ttsEvent", JSObject().put("type", "cancelled").put("generationId", gen))
        call.resolve()
    }

    /** Freeze the AudioTrack in place (no flush) — lesson pause resumes mid-phrase. */
    @PluginMethod fun pauseTts(call: PluginCall) {
        ttsManager.pausePlayback()
        call.resolve()
    }

    @PluginMethod fun resumeTts(call: PluginCall) {
        ttsManager.resumePlayback()
        call.resolve()
    }

    @PluginMethod fun log(call: PluginCall) {
        val level = call.getString("level") ?: "INFO"
        val scope = call.getString("scope") ?: "JS"
        val message = call.getString("message") ?: ""
        val detail = call.getString("detail") ?: ""
        Vs25Logger.log(context, level, scope, message, detail)
        call.resolve()
    }

    @PluginMethod fun getLogs(call: PluginCall) {
        val n = call.getInt("n") ?: 200
        val f = File(context.filesDir, "vs25_debug.log")
        val arr = JSArray()
        if (f.exists()) f.readLines().takeLast(n).forEach { arr.put(it) }
        call.resolve(JSObject().put("lines", arr))
    }

    @PluginMethod fun startDebugServer(call: PluginCall) {
        if (debugServer != null) { call.resolve(JSObject().put("already", true)); return }
        debugServer = DebugHttpServer.start(context) { cmd -> handleCommand(cmd) }
        call.resolve(JSObject().put("ok", debugServer != null))
    }

    @PluginMethod fun stopDebugServer(call: PluginCall) {
        debugServer?.stop(); debugServer = null; call.resolve()
    }

    @PluginMethod fun saveBackupToDownloads(call: PluginCall) {
        val fileName = call.getString("fileName") ?: return call.reject("Missing fileName")
        val content = call.getString("content") ?: return call.reject("Missing content")
        val mimeType = call.getString("mimeType") ?: "application/json"
        try {
            val (uri, path) = BackupStorageHelper.saveToDownloads(context, fileName, content, mimeType)
            call.resolve(JSObject().put("uri", uri).put("path", path))
        } catch (e: Exception) { call.reject("Backup write failed: ${e.message}", e) }
    }

    @PluginMethod fun setSecret(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Missing key")
        securePrefs.set(key, call.getString("value") ?: ""); call.resolve()
    }

    @PluginMethod fun getSecret(call: PluginCall) {
        call.resolve(JSObject().put("value", securePrefs.get(call.getString("key") ?: "")))
    }

    override fun handleOnDestroy() {
        debugServer?.stop(); ttsManager.release(); super.handleOnDestroy()
    }
}
