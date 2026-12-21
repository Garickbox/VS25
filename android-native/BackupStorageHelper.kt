package ru.vs25.school

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.documentfile.provider.DocumentFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

object BackupStorageHelper {
    private const val PREF_NAME = "vs25_storage_prefs"
    private const val KEY_TREE_URI = "vs25_folder_tree_uri"

    fun saveTreeUri(context: Context, uri: Uri) {
        try {
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            context.contentResolver.takePersistableUriPermission(uri, flags)
        } catch (_: Exception) {}
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
            .edit().putString(KEY_TREE_URI, uri.toString()).apply()
    }

    fun getSavedTreeUri(context: Context): Uri? {
        val raw = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE).getString(KEY_TREE_URI, null) ?: return null
        return try { Uri.parse(raw) } catch (_: Exception) { null }
    }

    /** Сканирует /storage/emulated/0/Download/vs25 через SAF (.json, .vs25.zip, .zip, .html, .glb). */
    fun scanVs25Folder(context: Context): JSONObject {
        val out = JSONObject()
        val items = JSONArray()
        val treeUri = getSavedTreeUri(context)
        if (treeUri != null) {
            val root = DocumentFile.fromTreeUri(context, treeUri)
            if (root != null && root.exists() && root.isDirectory) {
                out.put("uri", treeUri.toString())
                out.put("displayName", root.name ?: "vs25")
                scanDocRecursive(root, "", items, 0)
                out.put("files", items)
                return out
            }
        }
        out.put("uri", "").put("displayName", "").put("files", items)
        return out
    }

    private fun scanDocRecursive(dir: DocumentFile, prefix: String, items: JSONArray, depth: Int) {
        if (depth > 3) return
        for (doc in dir.listFiles()) {
            val name = doc.name ?: continue
            val rel = if (prefix.isEmpty()) name else "$prefix/$name"
            if (doc.isDirectory) {
                scanDocRecursive(doc, rel, items, depth + 1)
            } else {
                val lower = name.lowercase()
                if (lower.endsWith(".json") || lower.endsWith(".vs25.zip") || lower.endsWith(".zip") || lower.endsWith(".html") || lower.endsWith(".glb")) {
                    items.put(JSONObject().put("name", name).put("relativePath", rel).put("uri", doc.uri.toString()).put("size", doc.length()).put("lastModified", doc.lastModified()))
                }
            }
        }
    }

    fun readFileByUri(context: Context, uriString: String): String =
        context.contentResolver.openInputStream(Uri.parse(uriString))?.use { it.readBytes().toString(Charsets.UTF_8) }
            ?: throw IllegalStateException("Не удалось прочитать файл из Download/vs25")

    fun readFileBase64ByUri(context: Context, uriString: String): String {
        val bytes = context.contentResolver.openInputStream(Uri.parse(uriString))?.use { it.readBytes() }
            ?: throw IllegalStateException("Не удалось прочитать бинарный файл из Download/vs25")
        return Base64.encodeToString(bytes, Base64.NO_WRAP)
    }

    fun saveToVs25Folder(context: Context, fileName: String, content: String, mimeType: String): Pair<String, String> {
        val treeUri = getSavedTreeUri(context)
        if (treeUri != null) {
            val root = DocumentFile.fromTreeUri(context, treeUri)
            if (root != null && root.exists() && root.isDirectory) {
                val target = root.findFile(fileName) ?: root.createFile(mimeType, fileName)
                    ?: throw IllegalStateException("Не удалось создать $fileName в папке vs25")
                context.contentResolver.openOutputStream(target.uri, "wt")?.use { it.write(content.toByteArray(Charsets.UTF_8)) }
                    ?: throw IllegalStateException("Не удалось записать $fileName")
                return target.uri.toString() to "Download/vs25/$fileName"
            }
        }
        return saveToDownloads(context, fileName, content, mimeType, "vs25")
    }

    fun saveToDownloads(
        context: Context,
        fileName: String,
        content: String,
        mimeType: String,
        subFolder: String = "VS25_Backups"
    ): Pair<String, String> {
        val relativePath = Environment.DIRECTORY_DOWNLOADS + "/$subFolder"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, relativePath)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IllegalStateException("MediaStore insert failed")
            resolver.openOutputStream(uri)?.use { it.write(content.toByteArray(Charsets.UTF_8)) } ?: throw IllegalStateException("Cannot open OutputStream")
            values.clear(); values.put(MediaStore.Downloads.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            return uri.toString() to "$relativePath/$fileName"
        }
        val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), subFolder)
        if (!dir.exists()) dir.mkdirs()
        val file = File(dir, fileName)
        file.writeText(content, Charsets.UTF_8)
        return Uri.fromFile(file).toString() to file.absolutePath
    }
}
