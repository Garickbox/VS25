package ru.vs25.school

import android.content.Context
import android.content.pm.ApplicationInfo
import fi.iki.elonen.NanoHTTPD
import java.io.File

class DebugHttpServer(
    private val context: Context,
    private val port: Int = 17342,
    private val onCommand: (Map<String, String>) -> String
) : NanoHTTPD(port) {

    private val startTs = System.currentTimeMillis()

    override fun serve(session: IHTTPSession): Response {
        val uri = session.uri
        val q = session.parameters.mapValues { it.value.firstOrNull() ?: "" }
        return try {
            when {
                uri == "/api/health" -> json(healthJson())
                uri == "/api/logs" -> json(logsJson(q["n"]?.toIntOrNull() ?: 200))
                uri == "/api/state" -> json(onCommand(mapOf("cmd" to "state")))
                uri == "/api/command" && session.method == Method.POST -> {
                    val body = HashMap<String, String>()
                    val buf = HashMap<String, String>()
                    try { session.parseBody(buf) } catch (_: Exception) {}
                    buf["postData"]?.split("&")?.forEach { pair ->
                        val parts = pair.split("=", limit = 2)
                        body[java.net.URLDecoder.decode(parts[0], "UTF-8")] = java.net.URLDecoder.decode(parts.getOrElse(1) { "" }, "UTF-8")
                    }
                    json(onCommand(body))
                }
                uri == "/api/clear-logs" -> { File(context.filesDir, "vs25_debug.log").delete(); json("""{"ok":true}""") }
                else -> newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", """{"error":"not found"}""")
            }
        } catch (e: Exception) {
            newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", """{"error":"${esc(e.message ?: "")}"}""")
        }
    }

    private fun healthJson(): String {
        val up = (System.currentTimeMillis() - startTs) / 1000
        return """{"ok":true,"app":"VS25","port":$port,"uptimeSec":$up,"ts":${System.currentTimeMillis()}}"""
    }

    private fun logsJson(n: Int): String {
        val f = File(context.filesDir, "vs25_debug.log")
        if (!f.exists()) return """{"lines":[],"count":0}"""
        val all = f.readLines()
        val tail = if (all.size > n) all.takeLast(n) else all
        return """{"count":${tail.size},"total":${all.size},"lines":[${tail.joinToString(",") { "\"${esc(it)}\"" }}]}"""
    }

    private fun json(body: String): Response = newFixedLengthResponse(Response.Status.OK, "application/json", body)
    private fun esc(s: String): String = s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "").replace("\t", " ")

    companion object {
        private fun isDebuggable(context: Context): Boolean =
            (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0

        fun start(context: Context, onCommand: (Map<String, String>) -> String): DebugHttpServer? = if (!isDebuggable(context)) {
            null
        } else try {
            val s = DebugHttpServer(context, onCommand = onCommand)
            s.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
            Vs25Logger.log(context, "INFO", "DebugServer", "Started on :17342")
            s
        } catch (e: Exception) {
            Vs25Logger.log(context, "ERROR", "DebugServer", "Start failed", e.message ?: "")
            null
        }
    }
}
