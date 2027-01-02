package art.vevit.atelier.core

import android.graphics.Bitmap
import android.view.Surface
import java.io.Closeable
import java.nio.ByteBuffer

/** Jádro kreslení v Rustu (`jadro/src/android.rs`). Ukazatele drží jen [DocRef] a [CanvasCore]. */
object Core {
    init {
        System.loadLibrary("atelier_jadro")
    }

    @JvmStatic external fun docNew(title: String): Long
    @JvmStatic external fun docOpen(path: String, id: String?, title: String?): Long
    @JvmStatic external fun docFree(doc: Long)
    @JvmStatic external fun docInfo(doc: Long): String?
    @JvmStatic external fun docWrite(doc: Long, path: String, format: String, scale: Double, transparent: Boolean): Boolean
    @JvmStatic external fun docSize(doc: Long, scale: Double, edge: Double): IntArray?
    @JvmStatic external fun docImage(doc: Long, bitmap: Bitmap, transparent: Boolean): Boolean
    @JvmStatic external fun pngWithXmp(png: ByteArray, artist: String, year: Int): ByteArray?

    @JvmStatic external fun filmNew(doc: Long, edge: Int): Long
    @JvmStatic external fun filmFree(film: Long)
    @JvmStatic external fun filmSize(film: Long): IntArray?
    @JvmStatic external fun filmFrame(film: Long, part: Double, y: ByteBuffer, u: ByteBuffer, v: ByteBuffer, yRow: Int, yStep: Int, uvRow: Int, uvStep: Int): Boolean

    @JvmStatic external fun open(doc: Long, settings: String?, penSeen: Boolean): Long
    @JvmStatic external fun close(app: Long)
    @JvmStatic external fun snapshot(app: Long): Long
    @JvmStatic external fun restore(app: Long, doc: Long)
    @JvmStatic external fun surface(app: Long, surface: Surface?, w: Double, h: Double, density: Double, now: Double)
    @JvmStatic external fun pointer(app: Long, phase: Int, kind: Int, id: Int, buttons: Int, samples: DoubleArray)
    @JvmStatic external fun command(app: Long, json: String, now: Double): Boolean
    @JvmStatic external fun look(app: Long, look: String)
    @JvmStatic external fun frame(app: Long, now: Double): Double
    @JvmStatic external fun version(app: Long): Int
    @JvmStatic external fun state(app: Long): String?
    @JvmStatic external fun overlay(app: Long): FloatArray?
    @JvmStatic external fun trim(app: Long)

    @JvmStatic external fun colorInfo(color: String, paper: String, harmony: String, warm: Boolean, mixWith: String?): String?
    @JvmStatic external fun colorPick(color: String, light: Double, x: Double, y: Double): String?
    @JvmStatic external fun colorName(color: String): String?
    @JvmStatic external fun colorParse(input: String): String?
    @JvmStatic external fun colorWheel(bitmap: Bitmap, light: Double)
    @JvmStatic external fun colorPalette(bitmap: Bitmap, count: Int): String?

    /** Návod v Markdownu jako JSON bloků (`jadro/src/markdown.rs`). */
    @JvmStatic external fun markdown(source: String): String?
}

/** Neměnný snímek kresby v paměti jádra. Po použití se musí zavřít. */
class DocRef(val ptr: Long) : Closeable {
    private var open = ptr != 0L

    /** Delší strana nejvýš [edge] bodů; prázdná kresba nemá rozměr. */
    fun size(scale: Double, edge: Double = 0.0): IntArray? = Core.docSize(ptr, scale, edge)
    fun write(path: String, format: String = "json", scale: Double = 1.0, transparent: Boolean = false) = Core.docWrite(ptr, path, format, scale, transparent)

    fun image(size: IntArray, transparent: Boolean = false): Bitmap {
        val b = Bitmap.createBitmap(size[0], size[1], Bitmap.Config.ARGB_8888)
        check(Core.docImage(ptr, b, transparent)) { "Obrázek se nepodařilo vytvořit." }
        return b
    }

    override fun close() {
        if (open) Core.docFree(ptr)
        open = false
    }

    companion object {
        fun open(path: String, id: String? = null, title: String? = null): DocRef? = Core.docOpen(path, id, title).takeIf { it != 0L }?.let(::DocRef)
    }
}
