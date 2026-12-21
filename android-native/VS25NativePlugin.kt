package ru.vs25.school

import android.app.Activity
import android.content.Intent
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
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
        Vs25Logger.log(context, "INFO", "Plugin", "VS25NativePlugin loaded (System TTS + SAF vs25, debug :17342)")
    }

    private fun handleCommand(cmd: Map<String, String>): String = when (cmd["cmd"]) {
        "state" -> """{"ok":true,"app":"VS25","lastLog":${lastLogLine()}}"""
        "clear" -> { File(context.filesDir, "vs25_debug.log").delete(); """{"ok":true}""" }
        else -> """{"ok":true,"cmd":${cmd["cmd"] ?: "unknown"}}"""
    }

    private fun lastLogLine(): String {
        val f = File(context.filesDir, "vs25_debug.log")
        if (!f.exists()) return "\"\""
        val last = f.readLines().lastOrNull() ?: ""
        return "\"${last.replace("\\", "\\\\").replace("\"", "\\\"")}\""
    }

    @PluginMethod fun listTtsEngines(call: PluginCall) {
        ttsManager.listEngines { list ->
            val arr = JSArray()
            list.forEach { arr.put(JSObject().put("packageName", it.packageName).put("label", it.label).put("isDefault", it.isDefault)) }
            call.resolve(JSObject().put("engines", arr))
        }
    }

    @PluginMethod fun listTtsVoices(call: PluginCall) {
        ttsManager.listVoices(call.getString("enginePackage")) { list ->
            val arr = JSArray()
            list.forEach { arr.put(JSObject().put("name", it.name).put("locale", it.locale).put("quality", it.quality).put("isNetwork", it.isNetwork).put("enginePackage", it.enginePackage)) }
            call.resolve(JSObject().put("voices", arr))
        }
    }

    @PluginMethod fun initTts(call: PluginCall) {
        val voiceId = call.getString("voiceId") ?: "system"
        val deHiss = call.getBoolean("deHiss") ?: false
        val enginePkg = call.getString("enginePackage")
        ttsManager.preload(voiceId, deHiss, enginePkg) { r ->
            if (r.isSuccess) call.resolve(JSObject().put("ready", true).put("voiceId", voiceId))
            else call.reject("TTS init failed", r.exceptionOrNull() as? Exception)
        }
    }

    @PluginMethod fun speak(call: PluginCall) {
        val text = call.getString("text") ?: return call.reject("Missing text")
        val voiceId = call.getString("voiceId") ?: "system"
        val enginePkg = call.getString("enginePackage")
        val speed = (call.getDouble("speed") ?: 1.0).toFloat()
        val pitch = (call.getDouble("pitchSemitones") ?: 0.0).toFloat()
        val timbre = (call.getDouble("timbre") ?: 0.0).toFloat()
        val deHiss = call.getBoolean("deHiss") ?: false
        val genId = (call.data.opt("generationId") as? Number)?.toLong() ?: System.currentTimeMillis()
        call.resolve(JSObject().put("queued", true).put("generationId", genId))
        ttsManager.speak(text, voiceId, speed, pitch, timbre, deHiss, genId, enginePkg)
    }

    @PluginMethod fun preloadPhrase(call: PluginCall) {
        val text = call.getString("text") ?: run { call.resolve(); return }
        ttsManager.preloadPhrase(text, call.getString("voiceId") ?: "system", 1f, 0f, 0f, false)
        call.resolve()
    }

    @PluginMethod fun stopTts(call: PluginCall) {
        val gen = ttsManager.stop()
        notifyListeners("ttsEvent", JSObject().put("type", "cancelled").put("generationId", gen))
        call.resolve()
    }

    @PluginMethod fun pauseTts(call: PluginCall) { ttsManager.pausePlayback(); call.resolve() }
    @PluginMethod fun resumeTts(call: PluginCall) { ttsManager.resumePlayback(); call.resolve() }

    @PluginMethod fun pickVs25Folder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
        startActivityForResult(call, intent, "onVs25FolderPicked")
    }

    @ActivityCallback private fun onVs25FolderPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) { call.reject("Выбор папки отменён"); return }
        val uri = result.data?.data ?: return call.reject("Пустой URI папки")
        BackupStorageHelper.saveTreeUri(context, uri)
        call.resolve(JSObject.fromJSONObject(BackupStorageHelper.scanVs25Folder(context)))
    }

    @PluginMethod fun scanVs25Folder(call: PluginCall) {
        try { call.resolve(JSObject.fromJSONObject(BackupStorageHelper.scanVs25Folder(context))) }
        catch (e: Exception) { call.reject("Ошибка сканирования vs25: ${e.message}", e) }
    }

    @PluginMethod fun readVs25Asset(call: PluginCall) {
        val uri = call.getString("uri") ?: return call.reject("Missing uri")
        val asBase64 = call.getBoolean("base64") ?: false
        try {
            val content = if (asBase64) BackupStorageHelper.readFileBase64ByUri(context, uri)
                          else BackupStorageHelper.readFileByUri(context, uri)
            call.resolve(JSObject().put("content", content))
        } catch (e: Exception) { call.reject("Ошибка чтения файла: ${e.message}", e) }
    }

    @PluginMethod fun saveVs25Package(call: PluginCall) {
        val fileName = call.getString("fileName") ?: return call.reject("Missing fileName")
        val content = call.getString("content") ?: return call.reject("Missing content")
        val mimeType = call.getString("mimeType") ?: "application/json"
        try {
            val (uri, path) = BackupStorageHelper.saveToVs25Folder(context, fileName, content, mimeType)
            call.resolve(JSObject().put("uri", uri).put("path", path))
        } catch (e: Exception) { call.reject("Ошибка записи в Download/vs25: ${e.message}", e) }
    }

    @PluginMethod fun log(call: PluginCall) {
        Vs25Logger.log(context, call.getString("level") ?: "INFO", call.getString("scope") ?: "JS", call.getString("message") ?: "", call.getString("detail") ?: "")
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

    @PluginMethod fun stopDebugServer(call: PluginCall) { debugServer?.stop(); debugServer = null; call.resolve() }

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

    override fun handleOnDestroy() { debugServer?.stop(); ttsManager.release(); super.handleOnDestroy() }
}
