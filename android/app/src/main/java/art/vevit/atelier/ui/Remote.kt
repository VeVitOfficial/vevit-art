package art.vevit.atelier.ui

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import art.vevit.atelier.App
import art.vevit.atelier.data.ApiError
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest

/** Obrázky z internetu: v paměti a v mezipaměti zařízení, ať se při rolování nestahují znovu. */
object Remote {
    private lateinit var app: App
    private lateinit var dir: File
    private val memory = object : LruCache<String, ImageBitmap>((Runtime.getRuntime().maxMemory() / 8).toInt()) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
    }
    private val lines = Semaphore(4)
    private const val DISK = 80L shl 20

    fun init(a: App) {
        app = a
        dir = File(a.cacheDir, "obrazky")
    }

    fun clear() {
        memory.evictAll()
        dir.deleteRecursively()
    }

    /** Podpis v adrese se každou chvíli mění, obrázek zůstává stejný. */
    fun key(url: String): String {
        val path = url.substringBefore('?')
        if (url.startsWith("/")) return path
        val rest = url.substringAfter('?', "").split('&').filter { it.isNotEmpty() && it.substringBefore('=') !in setOf("ex", "is", "hm") }
        return if (rest.isEmpty()) path else "$path?${rest.joinToString("&")}"
    }

    fun ready(url: String, edge: Int): ImageBitmap? = memory["${key(url)}@$edge"]

    /** Delší strana bude zhruba [edge] bodů, nejvýš dvojnásobek. */
    suspend fun load(url: String, edge: Int): ImageBitmap? {
        if (!url.startsWith("/") && !url.startsWith("https://")) return null
        ready(url, edge)?.let { return it }
        return withContext(Dispatchers.IO) {
            lines.withPermit {
                try {
                    val file = File(dir, hash(key(url)))
                    val bytes = if (file.isFile) file.also { it.setLastModified(System.currentTimeMillis()) }.readBytes() else app.api.image(url).also { keep(file, it) }
                    decode(bytes, edge)?.also { memory.put("${key(url)}@$edge", it) }
                } catch (_: ApiError) {
                    null
                } catch (_: java.io.IOException) {
                    null
                } catch (_: OutOfMemoryError) {
                    null
                }
            }
        }
    }

    private fun decode(bytes: ByteArray, edge: Int): ImageBitmap? {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
        o.inSampleSize = Integer.highestOneBit((maxOf(o.outWidth, o.outHeight) / edge).coerceAtLeast(1))
        o.inJustDecodeBounds = false
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)?.asImageBitmap()
    }

    private fun keep(file: File, bytes: ByteArray) {
        dir.mkdirs()
        val part = File(dir, "${file.name}.${System.nanoTime()}")
        part.writeBytes(bytes)
        part.renameTo(file)
        val all = dir.listFiles().orEmpty().sortedByDescending { it.lastModified() }
        var sum = 0L
        for (f in all) {
            sum += f.length()
            if (sum > DISK) f.delete()
        }
    }

    private fun hash(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
}

/** Obrázek z internetu. Než se načte, drží místo; když to nejde, ukáže [otherwise]. */
@Composable
fun RemoteImage(
    url: String, label: String?, modifier: Modifier = Modifier, edge: Int = 1200, fit: ContentScale = ContentScale.Fit, back: Color = C.now.deep, otherwise: @Composable () -> Unit = {},
) = key(Remote.key(url), edge) { // jiná adresa začne od prázdna, jinak by do načtení svítil předchozí obrázek
    val found by produceState(Remote.ready(url, edge) to false) {
        if (value.first == null || Remote.ready(url, edge) !== value.first) value = Remote.load(url, edge).let { it to (it == null) }
    }
    val image = found.first
    Box(modifier.background(if (image == null) back else Color.Transparent).then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier), Alignment.Center) {
        if (image != null) Image(image, null, Modifier.matchParentSize(), contentScale = fit) else if (found.second) otherwise()
    }
}

/** Kolečko s fotkou, nebo prvním písmenem jména. */
@Composable
fun Avatar(name: String, url: String?, modifier: Modifier = Modifier, back: Color = C.now.deep) = Box(modifier, Alignment.Center) {
    val letter: @Composable () -> Unit = { Txt(name.codePoints().findFirst().let { if (it.isPresent) String(Character.toChars(it.asInt)).uppercase() else "" }, weight = FontWeight.SemiBold) }
    if (url == null) Box(Modifier.matchParentSize().background(back), Alignment.Center) { letter() }
    else RemoteImage(url, null, Modifier.matchParentSize(), 96, ContentScale.Crop, back, letter)
}
