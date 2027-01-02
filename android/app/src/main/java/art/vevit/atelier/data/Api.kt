package art.vevit.atelier.data

import art.vevit.atelier.BuildConfig
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/** [data] je celá odpověď serveru, třeba s názvem pole, kterého se chyba týká. */
class ApiError(message: String, val status: Int, val data: JSONObject? = null) : Exception(message)

class RemoteDrawing(val id: String, val title: String, val rev: Int, val thumb: String?, val updated: Long)
class RemoteFile(val url: String, val path: String, val rev: Int, val title: String, val thumb: String?)

class Picture(val bytes: ByteArray, val type: String)

fun JSONObject.text(key: String): String? = if (isNull(key)) null else getString(key)
fun <T> JSONObject.each(key: String, make: (JSONObject) -> T): List<T> = optJSONArray(key)?.let { a -> List(a.length()) { make(a.getJSONObject(it)) } }.orEmpty()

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
        return answer(send(BuildConfig.WEB + path, method, body?.toString()?.toByteArray(), "application/json", token(), timeout))
    }

    /** Formulář se souborem, jak ho posílá prohlížeč. */
    fun form(path: String, fields: Map<String, String>, file: Picture?): JSONObject {
        val line = "atelier-${UUID.randomUUID()}"
        val out = ByteArrayOutputStream()
        val put = { s: String -> out.write(s.toByteArray()) }
        for ((k, v) in fields) put("--$line\r\nContent-Disposition: form-data; name=\"$k\"\r\n\r\n$v\r\n")
        if (file != null) {
            put("--$line\r\nContent-Disposition: form-data; name=\"image\"; filename=\"obrazek\"\r\nContent-Type: ${file.type}\r\n\r\n")
            out.write(file.bytes)
            put("\r\n")
        }
        put("--$line--\r\n")
        return answer(send(BuildConfig.WEB + path, "POST", out.toByteArray(), "multipart/form-data; boundary=$line", token(), 60_000))
    }

    /** Nahraje obrázek do portfolia. Server ho zmenší, opatří vodoznakem a vrátí jeho popis s adresou náhledu. */
    fun portfolioImage(p: Picture): JSONObject {
        val up = call("/api/studio/portfolio/upload", "POST", JSONObject().put("type", p.type).put("size", p.bytes.size))
        val (status, _) = send(up.getString("url"), "PUT", p.bytes, p.type, null, 60_000)
        if (status !in 200..299) throw ApiError("Nahrání obrázku se přerušilo.", status)
        return call("/api/studio/portfolio/process", "POST", JSONObject().put("path", up.getString("path")), 60_000)
    }

    /** Obrázek k zobrazení: z webu Ateliéru (adresa od `/`, s tokenem), nebo odjinud (bez něj). */
    fun image(url: String): ByteArray {
        val own = url.startsWith("/")
        val (status, bytes) = send(if (own) BuildConfig.WEB + url else url, "GET", null, null, if (own) token() else null, 30_000, 30 shl 20)
        if (status !in 200..299) throw ApiError("Obrázek se nepodařilo načíst.", status)
        return bytes
    }

    private fun answer(got: Pair<Int, ByteArray>): JSONObject {
        val (status, bytes) = got
        val data = runCatching { JSONObject(String(bytes)) }.getOrNull()
        if (status !in 200..299) throw ApiError(data?.optString("error")?.ifEmpty { null } ?: "Něco se nepovedlo. Zkus to prosím znovu.", status, data)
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

    private fun send(url: String, method: String, body: ByteArray?, type: String?, token: String?, timeout: Int, limit: Int = Int.MAX_VALUE): Pair<Int, ByteArray> {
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
            (if (status < 400) c.inputStream else c.errorStream)?.use {
                val part = ByteArray(16_384)
                while (true) {
                    val n = it.read(part)
                    if (n < 0) break
                    if (out.size() + n > limit) throw IOException("příliš velká odpověď")
                    out.write(part, 0, n)
                }
            }
            return status to out.toByteArray()
        } catch (e: IOException) {
            throw ApiError("Chybí připojení k internetu.", 0)
        } finally {
            c.disconnect()
        }
    }

    private fun time(iso: String) = runCatching { java.time.OffsetDateTime.parse(iso).toInstant().toEpochMilli() }.getOrDefault(0)
}
