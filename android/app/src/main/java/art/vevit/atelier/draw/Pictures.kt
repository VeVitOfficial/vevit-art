package art.vevit.atelier.draw

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.util.Base64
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
}
