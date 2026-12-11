package ru.vs25.school

import android.content.Context
import android.util.Log
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object Vs25Logger {
    private const val TAG = "VS25"
    private const val LOG_FILE = "vs25_debug.log"
    private const val MAX_BYTES = 200_000L

    @Synchronized
    fun log(context: Context, level: String, scope: String, message: String, detail: String = "") {
        val line = buildString {
            append(SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.US).format(Date()))
            append(" [").append(level).append("] [").append(scope).append("] ")
            append(message)
            if (detail.isNotBlank()) append(" | ").append(detail)
        }

        when (level) {
            "ERROR" -> Log.e(TAG, line)
            "WARN" -> Log.w(TAG, line)
            else -> Log.i(TAG, line)
        }

        try {
            val file = File(context.filesDir, LOG_FILE)
            if (file.exists() && file.length() > MAX_BYTES) {
                val backup = File(context.filesDir, "$LOG_FILE.old")
                if (backup.exists()) backup.delete()
                file.renameTo(backup)
            }
            file.appendText(line + "\n", Charsets.UTF_8)
        } catch (_: Exception) {
        }
    }
}
