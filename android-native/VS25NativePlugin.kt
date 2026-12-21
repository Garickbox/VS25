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

@CapacitorPlugin(name = "VS25Native")
class VS25NativePlugin : Plugin() {
    private lateinit var ttsManager: TtsEngineManager
    private lateinit var securePrefs: SecurePrefsHelper

    override fun load() {
        securePrefs = SecurePrefsHelper(context)
        ttsManager = TtsEngineManager(context) { type, genId, voiceId, durationMs, msg, rangeStart, rangeEnd ->
            val data = JSObject()
                .put("type", type)
                .put("generationId", genId)
                .put("voiceId", voiceId)
            if (durationMs != null) data.put("durationMs", durationMs)
            if (msg != null) data.put("message", msg)
            if (rangeStart != null) data.put("rangeStart", rangeStart)
            if (rangeEnd != null) data.put("rangeEnd", rangeEnd)
            notifyListeners("ttsEvent", data)
        }
        Vs25Logger.log(context, "INFO", "Plugin", "VS25NativePlugin loaded (System TTS + SAF vs25)")
    }

    @PluginMethod
    fun listTtsEngines(call: PluginCall) {
        ttsManager.listEngines { engines ->
            val arr = JSArray()
            engines.forEach {
                arr.put(
                    JSObject()
                        .put("packageName", it.packageName)
                        .put("label", it.label)
                        .put("isDefault", it.isDefault)
                )
            }
            call.resolve(JSObject().put("engines", arr))
        }
    }

    @PluginMethod
    fun listTtsVoices(call: PluginCall) {
        val enginePkg = call.getString("enginePackage")
        ttsManager.listVoices(enginePkg) { voices ->
            val arr = JSArray()
            voices.forEach {
                arr.put(
                    JSObject()
                        .put("name", it.name)
                        .put("locale", it.locale)
                        .put("quality", it.quality)
                        .put("isNetwork", it.isNetwork)
                        .put("enginePackage", it.enginePackage)
                )
            }
            call.resolve(JSObject().put("voices", arr))
        }
    }

    @PluginMethod
    fun initTts(call: PluginCall) {
        val voiceId = call.getString("voiceId")
        val enginePkg = call.getString("enginePackage")
        ttsManager.preload(voiceId, enginePkg) { res ->
            if (res.isSuccess) {
                call.resolve(JSObject().put("ready", true).put("voiceId", voiceId ?: "system"))
            } else {
                call.reject("TTS init failed", res.exceptionOrNull() as? Exception)
            }
        }
    }

    @PluginMethod
    fun speak(call: PluginCall) {
        val text = call.getString("text") ?: return call.reject("Missing text")
        val voiceId = call.getString("voiceId")
        val enginePkg = call.getString("enginePackage")
        val speed = (call.getDouble("speed") ?: 1.0).toFloat()
        val pitchSemitones = (call.getDouble("pitchSemitones") ?: 0.0).toFloat()
        val pitchLinear = Math.pow(2.0, (pitchSemitones.coerceIn(-4f, 4f) / 12.0)).toFloat()
        val genId = call.getLong("generationId") ?: System.currentTimeMillis()
        call.resolve(JSObject().put("queued", true).put("generationId", genId))
        ttsManager.speak(text, voiceId, enginePkg, speed, pitchLinear, genId)
    }

    @PluginMethod
    fun stopTts(call: PluginCall) {
        val gen = ttsManager.stop()
        notifyListeners("ttsEvent", JSObject().put("type", "cancelled").put("generationId", gen))
        call.resolve()
    }

    @PluginMethod
    fun pickVs25Folder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
        startActivityForResult(call, intent, "onVs25FolderPicked")
    }

    @ActivityCallback
    private fun onVs25FolderPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.reject("Выбор папки отменён")
            return
        }
        val uri = result.data?.data ?: return call.reject("Пустой URI папки")
        BackupStorageHelper.saveTreeUri(context, uri)
        val scan = BackupStorageHelper.scanVs25Folder(context)
        call.resolve(JSObject.fromJSONObject(scan))
    }

    @PluginMethod
    fun scanVs25Folder(call: PluginCall) {
        try {
            val scan = BackupStorageHelper.scanVs25Folder(context)
            call.resolve(JSObject.fromJSONObject(scan))
        } catch (e: Exception) {
            call.reject("Ошибка сканирования папки vs25: ${e.message}", e)
        }
    }

    @PluginMethod
    fun readVs25Asset(call: PluginCall) {
        val uri = call.getString("uri") ?: return call.reject("Missing uri")
        val asBase64 = call.getBoolean("base64") ?: false
        try {
            val content = if (asBase64) {
                BackupStorageHelper.readFileBase64ByUri(context, uri)
            } else {
                BackupStorageHelper.readFileByUri(context, uri)
            }
            call.resolve(JSObject().put("content", content))
        } catch (e: Exception) {
            call.reject("Ошибка чтения файла: ${e.message}", e)
        }
    }

    @PluginMethod
    fun saveVs25Package(call: PluginCall) {
        val fileName = call.getString("fileName") ?: return call.reject("Missing fileName")
        val content = call.getString("content") ?: return call.reject("Missing content")
        val mimeType = call.getString("mimeType") ?: "application/json"
        try {
            val (uri, path) = BackupStorageHelper.saveToVs25Folder(context, fileName, content, mimeType)
            call.resolve(JSObject().put("uri", uri).put("path", path))
        } catch (e: Exception) {
            call.reject("Ошибка записи в Download/vs25: ${e.message}", e)
        }
    }

    @PluginMethod
    fun saveBackupToDownloads(call: PluginCall) {
        val fileName = call.getString("fileName") ?: return call.reject("Missing fileName")
        val content = call.getString("content") ?: return call.reject("Missing content")
        val mimeType = call.getString("mimeType") ?: "application/json"
        try {
            val (uri, path) = BackupStorageHelper.saveToDownloads(context, fileName, content, mimeType, "vs25")
            Vs25Logger.log(context, "INFO", "Backup", "Saved to Downloads/vs25", path)
            call.resolve(JSObject().put("uri", uri).put("path", path))
        } catch (e: Exception) {
            Vs25Logger.log(context, "ERROR", "Backup", "Save failed", e.message ?: "")
            call.reject("Backup write failed: ${e.message}", e)
        }
    }

    @PluginMethod
    fun saveImageToGallery(call: PluginCall) {
        val fileName = call.getString("fileName") ?: return call.reject("Missing fileName")
        val base64Png = call.getString("base64Png") ?: return call.reject("Missing base64Png")
        try {
            val (uri, path) = BackupStorageHelper.savePngToGallery(context, fileName, base64Png)
            Vs25Logger.log(context, "INFO", "Gallery", "Saved conspect PNG", path)
            call.resolve(JSObject().put("uri", uri).put("path", path))
        } catch (e: Exception) {
            Vs25Logger.log(context, "ERROR", "Gallery", "PNG save failed", e.message ?: "")
            call.reject("Gallery write failed: ${e.message}", e)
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
