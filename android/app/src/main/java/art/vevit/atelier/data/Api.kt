package art.vevit.atelier.data

import art.vevit.atelier.BuildConfig
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

class ApiError(message: String, val status: Int) : Exception(message)

class RemoteDrawing(val id: String, val title: String, val rev: Int, val thumb: String?, val updated: Long)
class RemoteFile(val url: String, val path: String, val rev: Int, val title: String, val thumb: String?)

/** Účet na webu. Oddělené rozhraní, aby šlo odesílání a střety verzí otestovat bez internetu. */
interface Remote {
    fun list(): List<RemoteDrawing>
    fun open(id: String): RemoteFile?
    fun upload(id: String, file: ByteArray): String
    fun commit(id: String, title: String, thumb: String?, base: Int, path: String): Int
    fun download(url: String): ByteArray
    fun delete(id: String)
}

class Api(private val token: () -> String?) : Remote {
    fun call(path: String, method: String = "GET", body: JSONObject? = null, timeout: Int = 15_000): JSONObject {
        val (status, bytes) = send(BuildConfig.WEB + path, method, body?.toString()?.toByteArray(), "application/json", token(), timeout)
        val data = runCatching { JSONObject(String(bytes)) }.getOrNull()
        if (status !in 200..299) throw ApiError(data?.optString("error")?.ifEmpty { null } ?: "Něco se nepovedlo. Zkus to prosím znovu.", status)
        return data ?: throw ApiError("Server odpověděl nečekaně. Zkus to prosím za chvíli.", status)
    }

    override fun list(): List<RemoteDrawing> {
        val all = call("/api/studio/drawings").getJSONArray("drawings")
        return List(all.length()) {
            val d = all.getJSONObject(it)
            RemoteDrawing(d.getString("id"), d.getString("title"), d.getInt("rev"), d.text("thumb"), time(d.getString("updated_at")))
        }
    }

    override fun open(id: String): RemoteFile? = open(id, 15_000)
    fun open(id: String, timeout: Int): RemoteFile? = try {
        call("/api/studio/drawings/$id", timeout = timeout).let { RemoteFile(it.getString("url"), it.getString("path"), it.getInt("rev"), it.getString("title"), it.text("thumb")) }
    } catch (e: ApiError) {
        if (e.status == 404) null else throw e
    }

    override fun upload(id: String, file: ByteArray): String {
        val up = call("/api/studio/drawings/$id/upload", "POST", JSONObject().put("bytes", file.size))
        // Podepsaná adresa úložiště: token účtu tam nepatří.
        val (status, _) = send(up.getString("url"), "PUT", file, "application/gzip", null, 60_000)
        if (status !in 200..299) throw ApiError("Kresbu se nepodařilo nahrát do účtu.", status)
        return up.getString("path")
    }

    override fun commit(id: String, title: String, thumb: String?, base: Int, path: String): Int =
        call("/api/studio/drawings/$id", "PUT", JSONObject().put("title", title).put("thumb", thumb ?: JSONObject.NULL).put("base", base).put("path", path)).getInt("rev")

    override fun download(url: String): ByteArray {
        val (status, bytes) = send(url, "GET", null, null, null, 60_000)
        if (status !in 200..299) throw ApiError("Kresbu se nepodařilo stáhnout z účtu.", status)
        return bytes
    }

    override fun delete(id: String) {
        call("/api/studio/drawings/$id", "DELETE")
    }

    private fun send(url: String, method: String, body: ByteArray?, type: String?, token: String?, timeout: Int): Pair<Int, ByteArray> {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = minOf(timeout, 10_000)
            c.readTimeout = timeout
            c.instanceFollowRedirects = false
            c.setRequestProperty("User-Agent", "VeVitAtelier/${BuildConfig.VERSION_NAME} (Android)")
            token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", type)
                c.setFixedLengthStreamingMode(body.size)
                c.outputStream.use { it.write(body) }
            }
            val status = c.responseCode
            val out = ByteArrayOutputStream()
            (if (status < 400) c.inputStream else c.errorStream)?.use { it.copyTo(out) }
            return status to out.toByteArray()
        } catch (e: IOException) {
            throw ApiError("Chybí připojení k internetu.", 0)
        } finally {
            c.disconnect()
        }
    }

    private fun JSONObject.text(key: String) = if (isNull(key)) null else getString(key)
    private fun time(iso: String) = runCatching { java.time.OffsetDateTime.parse(iso).toInstant().toEpochMilli() }.getOrDefault(0)
}
