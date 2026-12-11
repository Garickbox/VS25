package ru.vs25.school

import android.content.Context
import fi.iki.elonen.NanoHTTPD
import java.io.File

class DebugHttpServer(
    private val context: Context,
    private val port: Int = 8080,
    private val onCommand: (Map<String, String>) -> String
) : NanoHTTPD(port) {

    private val startTs = System.currentTimeMillis()

    override fun serve(session: IHTTPSession): Response {
        val uri = session.uri
        val params = session.parameters
        val q = params.mapValues { it.value.firstOrNull() ?: "" }
        return try {
            when {
                uri == "/api/health" -> json(200, healthJson())
                uri == "/api/logs" -> json(200, logsJson(q["n"]?.toIntOrNull() ?: 200))
                uri == "/api/state" -> json(200, onCommand(mapOf("cmd" to "state")))
                uri == "/api/command" && session.method == Method.POST -> {
                    val body = parseBody(session)
                    json(200, onCommand(body))
                }
                uri == "/api/clear-logs" && session.method == Method.POST -> {
                    val f = File(context.filesDir, "vs25_debug.log")
                    if (f.exists()) f.delete()
                    json(200, """{"ok":true}""")
                }
                else -> json(404, """{"error":"not found","path":"$uri"}""")
            }
        } catch (e: Exception) {
            json(500, """{"error":"${esc(e.message ?: "unknown")}"}""")
        }
    }

    private fun parseBody(s: IHTTPSession): Map<String, String> {
        val map = HashMap<String, String>()
        val buf = HashMap<String, String>()
        try { s.parseBody(buf) } catch (_: Exception) {}
        buf["postData"]?.let { raw ->
            raw.split("&").forEach { pair ->
                val (k, v) = pair.split("=", limit = 2).let { it[0] to (it.getOrNull(1) ?: "") }
                map[java.net.URLDecoder.decode(k, "UTF-8")] = java.net.URLDecoder.decode(v, "UTF-8")
            }
        }
        s.parameters.forEach { (k, v) -> map[k] = v.firstOrNull() ?: "" }
        return map
    }

    private fun healthJson(): String {
        val uptime = (System.currentTimeMillis() - startTs) / 1000
        return """{"ok":true,"app":"VS25","port":$port,"uptimeSec":$uptime,"ts":${System.currentTimeMillis()}}"""
    }

    private fun logsJson(n: Int): String {
        val f = File(context.filesDir, "vs25_debug.log")
        if (!f.exists()) return """{"lines":[],"count":0}"""
        val all = f.readLines()
        val tail = if (all.size > n) all.takeLast(n) else all
        val arr = tail.joinToString(",") { "\"${esc(it)}\"" }
        return """{"count":${tail.size},"total":${all.size},"lines":[$arr]}"""
    }

    private fun json(code: Int, body: String): Response =
        newFixedLengthResponse(Response.Status.lookup(code) ?: Response.Status.OK, "application/json", body)

    private fun esc(s: String): String = s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "").replace("\t", " ")

    companion object {
        fun start(context: Context, onCommand: (Map<String, String>) -> String): DebugHttpServer? = try {
            val s = DebugHttpServer(context, onCommand = onCommand)
            s.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
            Vs25Logger.log(context, "INFO", "DebugServer", "Started on :8080")
            s
        } catch (e: Exception) {
            Vs25Logger.log(context, "ERROR", "DebugServer", "Start failed", e.message ?: "")
            null
        }
    }
}
