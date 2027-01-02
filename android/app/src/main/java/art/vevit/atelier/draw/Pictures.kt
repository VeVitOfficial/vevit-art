package art.vevit.atelier.draw

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.util.Base64
import art.vevit.atelier.data.ApiError
import art.vevit.atelier.data.Picture
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

object Pictures {
    /** Obrázek ze souboru zmenšený na [edge] a správně otočený. */
    fun read(context: Context, uri: Uri, edge: Int): Bitmap {
        val raw = if (Build.VERSION.SDK_INT >= 28) {
            ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
                val k = minOf(1.0, edge / max(info.size.width, info.size.height).toDouble())
                d.setTargetSize((info.size.width * k).roundToInt().coerceAtLeast(1), (info.size.height * k).roundToInt().coerceAtLeast(1))
                d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            }
        } else {
            val open = { context.contentResolver.openInputStream(uri)!! }
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            open().use { BitmapFactory.decodeStream(it, null, o) }
            o.inJustDecodeBounds = false
            o.inSampleSize = max(1, Integer.highestOneBit(max(o.outWidth, o.outHeight) / edge))
            val b = open().use { BitmapFactory.decodeStream(it, null, o) } ?: error("nečitelný obrázek")
            val turn = when (open().use { ExifInterface(it) }.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) { 3 -> 180f; 6 -> 90f; 8 -> 270f; else -> 0f }
            val k = minOf(1f, edge / max(b.width, b.height).toFloat())
            Bitmap.createBitmap(b, 0, 0, b.width, b.height, Matrix().apply { postScale(k, k); postRotate(turn) }, true)
        }
        return if (raw.config == Bitmap.Config.ARGB_8888) raw else raw.copy(Bitmap.Config.ARGB_8888, false)
    }

    /** Obrázek do kresby jako data URL, stejně jako na webu. */
    fun dataUrl(context: Context, uri: Uri): String {
        val out = ByteArrayOutputStream()
        @Suppress("DEPRECATION")
        read(context, uri, 1600).compress(if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP, 88, out)
        return "data:image/webp;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    private val WEB = listOf("image/jpeg", "image/png", "image/webp")

    /** Obrázek k odeslání na web. Malý a v podporovaném formátu jde beze změny, jiný se zmenší na [edge] a převede na JPEG. */
    fun forUpload(context: Context, uri: Uri, max: Int, edge: Int): Picture {
        val type = context.contentResolver.getType(uri) ?: ""
        try {
            if (type in WEB) {
                val bytes = context.contentResolver.openInputStream(uri)!!.use { it.upTo(max + 1) }
                if (bytes.size <= max) return Picture(bytes, type)
            }
            val b = read(context, uri, edge)
            return Picture(jpeg(b, max), "image/jpeg").also { b.recycle() }
        } catch (e: Exception) {
            throw ApiError("Tenhle obrázek se nepodařilo otevřít.", 0)
        }
    }

    /** JPEG na bílém podkladu, který se vejde do [max] bajtů. */
    fun jpeg(b: Bitmap, max: Int): ByteArray {
        var k = 1f
        while (true) {
            val w = (b.width * k).roundToInt().coerceAtLeast(1)
            val h = (b.height * k).roundToInt().coerceAtLeast(1)
            val flat = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            Canvas(flat).run {
                drawColor(Color.WHITE)
                drawBitmap(b, null, Rect(0, 0, w, h), Paint(Paint.FILTER_BITMAP_FLAG))
            }
            val out = ByteArrayOutputStream().also { flat.compress(Bitmap.CompressFormat.JPEG, 90, it) }
            flat.recycle()
            if (out.size() <= max || max(w, h) < 500) return out.toByteArray()
            k *= 0.75f
        }
    }

    private fun java.io.InputStream.upTo(max: Int): ByteArray {
        val out = ByteArrayOutputStream()
        val part = ByteArray(16_384)
        while (out.size() < max) {
            val n = read(part)
            if (n < 0) break
            out.write(part, 0, n)
        }
        return out.toByteArray()
    }
}
