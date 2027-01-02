package art.vevit.atelier.core

import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.view.Choreographer
import android.view.Surface
import kotlinx.coroutines.CompletableDeferred
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.max

/**
 * Otevřené plátno. Veškerá práce s jádrem běží na jednom vlákně, takže se vstup, příkazy a kreslení
 * nikdy nepředběhnou a rozhraní na kreslení nečeká. Snímky řídí Choreographer: kreslí se jen po změně.
 */
class CanvasCore(doc: DocRef, settings: String?, penSeen: Boolean, private val onState: (DrawState) -> Unit, private val onOverlay: (FloatArray) -> Unit) {
    private val thread = HandlerThread("platno", Process.THREAD_PRIORITY_DISPLAY).apply { start() }
    private val work = Handler(thread.looper)
    private val ui = Handler(Looper.getMainLooper())
    private var app = Core.open(doc.ptr, settings, penSeen)
    private var queued = false
    private var seen = -1
    private var shapes = FloatArray(0)
    private val wake = Runnable { queue() }
    private val frame: Choreographer.FrameCallback = Choreographer.FrameCallback {
        queued = false
        if (app == 0L) return@FrameCallback
        val next = Core.frame(app, now())
        publish()
        work.removeCallbacks(wake)
        if (next >= 0) work.postDelayed(wake, max(0.0, next - now()).toLong() + 1)
    }

    init {
        doc.close()
        work.post { publish() }
    }

    private fun now() = SystemClock.uptimeMillis().toDouble()

    private fun run(job: () -> Unit) {
        work.post {
            if (app != 0L) {
                job()
                queue()
            }
        }
    }

    private fun queue() {
        if (queued) return
        queued = true
        Choreographer.getInstance().postFrameCallback(frame)
    }

    private fun publish() {
        val version = Core.version(app)
        if (version != seen) {
            seen = version
            Core.state(app)?.let { DrawState.parse(JSONObject(it)) }?.let { ui.post { onState(it) } }
        }
        val next = Core.overlay(app) ?: FloatArray(0)
        if (!next.contentEquals(shapes)) {
            shapes = next
            ui.post { onOverlay(next) }
        }
    }

    fun command(name: String, vararg args: Pair<String, Any?>) {
        val json = JSONObject().put("do", name)
        args.forEach { (k, v) -> json.put(k, v) }
        val text = json.toString()
        run { check(Core.command(app, text, now())) { "Jádro nezná příkaz $text" } }
    }

    fun pointer(phase: Int, kind: Int, id: Int, buttons: Int, samples: DoubleArray) = run { Core.pointer(app, phase, kind, id, buttons, samples) }
    fun look(id: String) = run { Core.look(app, id) }
    fun trim() = run { Core.trim(app) }

    fun attach(surface: Surface, w: Int, h: Int, density: Float) =
        run { Core.surface(app, surface, w / density.toDouble(), h / density.toDouble(), density.toDouble(), now()) }

    /** Systém plochu po návratu zruší, proto se čeká, až ji jádro pustí. */
    fun detach() {
        val done = CountDownLatch(1)
        val sent = work.post {
            if (app != 0L) Core.surface(app, null, 0.0, 0.0, 1.0, now())
            done.countDown()
        }
        // Zavřené plátno už plochu pustilo a na nic se nečeká.
        if (sent) done.await(2, TimeUnit.SECONDS)
    }

    /** Snímek kresby po všem, co už je ve frontě. */
    suspend fun snapshot(): DocRef? {
        val out = CompletableDeferred<DocRef?>()
        if (!work.post { out.complete(if (app == 0L) null else DocRef(Core.snapshot(app))) }) out.complete(null)
        return out.await()
    }

    fun restore(doc: DocRef) {
        work.post {
            if (app != 0L) {
                Core.restore(app, doc.ptr)
                queue()
            }
            doc.close()
        }
    }

    fun close() {
        work.post {
            Core.close(app)
            app = 0L
        }
        thread.quitSafely()
    }

    companion object {
        const val DOWN = 0
        const val MOVE = 1
        const val UP = 2
        const val CANCEL = 3
        const val HOVER = 4
        const val LEAVE = 5
        const val TOUCH = 0
        const val PEN = 1
        const val MOUSE = 2
        const val ERASER_END = 1
        const val SECONDARY = 2
        const val MIDDLE = 4
    }
}
