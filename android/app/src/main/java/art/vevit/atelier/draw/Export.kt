package art.vevit.atelier.draw

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.annotation.RequiresApi
import androidx.core.content.FileProvider
import art.vevit.atelier.core.Core
import art.vevit.atelier.core.DocRef
import kotlinx.coroutines.ensureActive
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.text.Normalizer
import java.time.Year
import kotlin.coroutines.coroutineContext
import kotlin.math.max

enum class Format(val id: String, val label: String, val mime: String) {
    Png("png", "PNG", "image/png"), Psd("psd", "PSD s vrstvami", "image/vnd.adobe.photoshop"), Svg("svg", "SVG", "image/svg+xml")
}

/** Soubory z kresby. Vznikají v mezipaměti aplikace a odtud jdou do galerie nebo do sdílení. */
object Export {
    fun fileName(title: String, ext: String) =
        "${Normalizer.normalize(title, Normalizer.Form.NFC).replace(Regex("[^\\p{L}\\p{N} _-]+"), "").trim().ifEmpty { "kresba" }}.$ext"

    private fun target(context: Context, name: String): File {
        val dir = File(context.cacheDir, "export")
        // Starší exporty už nikdo nepotřebuje; čerstvé může ještě číst aplikace, se kterou se sdílely.
        dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 3_600_000 }?.forEach { it.delete() }
        dir.mkdirs()
        return File(dir, name)
    }

    fun picture(context: Context, doc: DocRef, title: String, format: Format, scale: Int, transparent: Boolean, artist: String, mark: Boolean): File {
        val out = target(context, fileName(title, format.id))
        if (format != Format.Png) {
            if (!doc.write(out.path, format.id, scale.toDouble(), transparent)) throw IOException("Soubor se nepodařilo vytvořit.")
            return out
        }
        val size = doc.size(scale.toDouble()) ?: throw IOException("Plátno je prázdné.")
        val image = try {
            doc.image(size, transparent)
        } catch (e: OutOfMemoryError) {
            throw IOException("Na takhle velký obrázek nemá zařízení dost paměti. Zkus menší zvětšení.")
        }
        if (mark) watermark(image, "© $artist · vevit.art")
        val png = ByteArrayOutputStream().also { image.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
        image.recycle()
        // Autor a zákaz použití pro trénování AI přímo v souboru.
        out.writeBytes(Core.pngWithXmp(png, artist, Year.now().value) ?: throw IOException("Soubor se nepodařilo vytvořit."))
        return out
    }

    /** JPEG na papíře, delší strana [edge] bodů a nejvýš [max] bajtů: pro Discord a portfolio. */
    fun jpeg(doc: DocRef, edge: Int, max: Int, mark: String?): ByteArray {
        val size = doc.size(64.0, edge.toDouble()) ?: throw IOException("Plátno je prázdné.")
        val image = doc.image(size)
        if (mark != null) watermark(image, mark)
        return Pictures.jpeg(image, max).also { image.recycle() }
    }

    private fun watermark(b: Bitmap, text: String) {
        val size = max(14f, max(b.width, b.height) * 0.018f)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size; textAlign = Paint.Align.RIGHT; isFakeBoldText = true }
        val x = b.width - size
        val y = b.height - size
        Canvas(b).run {
            p.style = Paint.Style.STROKE
            p.strokeWidth = size / 7
            p.color = Color.argb(140, 0, 0, 0)
            drawText(text, x, y, p)
            p.style = Paint.Style.FILL
            p.color = Color.argb(235, 255, 255, 255)
            drawText(text, x, y, p)
        }
    }

    /** Uloží soubor do galerie (obrázek, video) nebo mezi stažené. */
    @RequiresApi(29)
    fun toDevice(context: Context, file: File, mime: String): String {
        val album = "VeVit Ateliér"
        val (where, dir, text) = when {
            mime == Format.Png.mime -> Triple(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, "${Environment.DIRECTORY_PICTURES}/$album", "Uloženo do galerie, album $album.")
            mime.startsWith("video/") -> Triple(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, "${Environment.DIRECTORY_MOVIES}/$album", "Video je v galerii, album $album.")
            else -> Triple(MediaStore.Downloads.EXTERNAL_CONTENT_URI, "${Environment.DIRECTORY_DOWNLOADS}/$album", "Uloženo mezi stažené soubory, složka $album.")
        }
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, file.name)
            put(MediaStore.MediaColumns.MIME_TYPE, mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, dir)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val r = context.contentResolver
        val uri = r.insert(where, values) ?: throw IOException("Soubor se nepodařilo uložit.")
        try {
            (r.openOutputStream(uri) ?: throw IOException("Soubor se nepodařilo uložit.")).use { out -> file.inputStream().use { it.copyTo(out) } }
            r.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        } catch (e: IOException) {
            r.delete(uri, null, null)
            throw IOException("Soubor se nepodařilo uložit. Zkontroluj volné místo.")
        }
        return text
    }

    val canSave get() = Build.VERSION.SDK_INT >= 29

    fun share(context: Context, file: File, mime: String) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val send = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = android.content.ClipData.newRawUri(null, uri)
        context.startActivity(Intent.createChooser(send, null))
    }

    /**
     * Video postupu: tahy se kreslí znovu v pořadí, jak vznikly. Jde o tahy, které v kresbě zůstaly;
     * smazané a vrácené kroky v něm nejsou.
     */
    suspend fun film(context: Context, doc: DocRef, title: String, count: Int, progress: (Int) -> Unit): File {
        val out = target(context, fileName("$title postup", "mp4"))
        val film = Core.filmNew(doc.ptr, 1280)
        if (film == 0L) throw IOException("Plátno je prázdné.")
        var codec: MediaCodec? = null
        var muxer: MediaMuxer? = null
        var done = false
        try {
            val (w, h) = Core.filmSize(film)!!
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
                setInteger(MediaFormat.KEY_BIT_RATE, 8_000_000)
                setInteger(MediaFormat.KEY_FRAME_RATE, FPS)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
                setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709)
                setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED)
                setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO)
            }
            codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            muxer = MediaMuxer(out.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val moving = (FPS * (count / 12.0).coerceIn(6.0, 30.0)).toInt()
            val total = moving + FPS * 9 / 10 // hotová kresba chvíli zůstane
            val info = MediaCodec.BufferInfo()
            var track = -1
            var next = 0
            while (true) {
                coroutineContext.ensureActive()
                if (next <= total) {
                    val i = codec.dequeueInputBuffer(5_000)
                    if (i >= 0) {
                        val time = next * 1_000_000L / FPS
                        if (next == total) codec.queueInputBuffer(i, 0, 0, time, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        else {
                            val image = codec.getInputImage(i) ?: throw IOException("Zařízení neumí vytvořit video.")
                            val (y, u, v) = image.planes
                            val ok = Core.filmFrame(film, minOf(1.0, next / moving.toDouble()), y.buffer, u.buffer, v.buffer, y.rowStride, y.pixelStride, u.rowStride, u.pixelStride)
                            if (!ok) throw IOException("Video se nepodařilo vytvořit.")
                            codec.queueInputBuffer(i, 0, w * h * 3 / 2, time, 0)
                            progress(next * 100 / total)
                        }
                        next++
                    }
                }
                val o = codec.dequeueOutputBuffer(info, if (next > total) 10_000 else 0)
                if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    track = muxer.addTrack(codec.outputFormat)
                    muxer.start()
                } else if (o >= 0) {
                    if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) muxer.writeSampleData(track, codec.getOutputBuffer(o)!!, info)
                    codec.releaseOutputBuffer(o, false)
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
                }
            }
            muxer.stop()
            done = true
            return out
        } catch (e: IllegalStateException) {
            // MediaCodec.CodecException i špatný stav kodeku; zrušení korutiny má projít dál.
            if (e is java.util.concurrent.CancellationException) throw e
            throw IOException("Video se na tomhle zařízení nepodařilo vytvořit.", e)
        } finally {
            runCatching { codec?.stop() }
            codec?.release()
            runCatching { muxer?.release() }
            Core.filmFree(film)
            if (!done) out.delete()
        }
    }

    private const val FPS = 30
}
