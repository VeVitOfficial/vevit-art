package art.vevit.atelier.draw

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.os.Build
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.widget.FrameLayout
import art.vevit.atelier.core.CanvasCore

/** Plocha plátna: obraz zapisuje jádro přímo do okna, pomocné čáry se kreslí nad ním. Vstup jde rovnou do jádra. */
@SuppressLint("ViewConstructor")
class CanvasHost(context: Context) : FrameLayout(context), SurfaceHolder.Callback {
    private val picture = SurfaceView(context)
    private val marks = Marks(context)
    private val density get() = resources.displayMetrics.density
    private var core: CanvasCore? = null
    private var ready = false

    /** Mezerník drží posun plátna myší. */
    var panning = false

    /** Dotyk plátna, na telefonu zavírá panel. */
    var onTouch: () -> Unit = {}

    init {
        addView(picture)
        addView(marks)
        picture.holder.addCallback(this)
        contentDescription = "Plátno"
    }

    fun show(next: CanvasCore?) {
        if (core === next) return
        if (ready) core?.detach()
        core = next
        attach()
    }

    fun overlay(shapes: FloatArray) = marks.show(shapes)

    private fun attach() {
        if (ready && picture.width > 0) core?.attach(picture.holder.surface, picture.width, picture.height, density)
    }

    /** Jiný displej (skládací telefon, externí monitor) může mít stejnou velikost a jinou hustotu. */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        attach()
    }

    override fun surfaceCreated(holder: SurfaceHolder) = Unit
    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        // Velikost okna si po prvním připojení hlídá jádro samo, tahle je vždy velikost pohledu.
        ready = true
        attach()
    }
    override fun surfaceDestroyed(holder: SurfaceHolder) {
        ready = false
        core?.detach()
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        val core = core ?: return true
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                if (e.actionMasked == MotionEvent.ACTION_DOWN) {
                    // Vzorky hned, jak je displej naměří, ne až se snímkem: čára se drží hrotu.
                    requestUnbufferedDispatch(e)
                    onTouch()
                }
                send(core, CanvasCore.DOWN, e, e.actionIndex)
            }
            MotionEvent.ACTION_MOVE -> repeat(e.pointerCount) { send(core, CanvasCore.MOVE, e, it) }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> {
                // Systém poznal dlaň až dodatečně.
                val palm = Build.VERSION.SDK_INT >= 33 && e.flags and MotionEvent.FLAG_CANCELED != 0
                send(core, if (palm) CanvasCore.CANCEL else CanvasCore.UP, e, e.actionIndex)
            }
            MotionEvent.ACTION_CANCEL -> repeat(e.pointerCount) { send(core, CanvasCore.CANCEL, e, it) }
        }
        return true
    }

    override fun onHoverEvent(e: MotionEvent): Boolean {
        core?.let { send(it, if (e.actionMasked == MotionEvent.ACTION_HOVER_EXIT) CanvasCore.LEAVE else CanvasCore.HOVER, e, 0) }
        return true
    }

    override fun onGenericMotionEvent(e: MotionEvent): Boolean {
        if (e.actionMasked != MotionEvent.ACTION_SCROLL) return super.onGenericMotionEvent(e)
        core?.command(
            "wheel", "x" to e.x / density, "y" to e.y / density,
            "dx" to -e.getAxisValue(MotionEvent.AXIS_HSCROLL) * 60.0, "dy" to -e.getAxisValue(MotionEvent.AXIS_VSCROLL) * 60.0,
            "zoom" to (e.metaState and KeyEvent.META_CTRL_ON != 0 || e.isFromSource(android.view.InputDevice.SOURCE_MOUSE)),
        )
        return true
    }

    private fun send(core: CanvasCore, phase: Int, e: MotionEvent, i: Int) {
        val tool = e.getToolType(i)
        val kind = when (tool) {
            MotionEvent.TOOL_TYPE_STYLUS, MotionEvent.TOOL_TYPE_ERASER -> CanvasCore.PEN
            MotionEvent.TOOL_TYPE_MOUSE -> CanvasCore.MOUSE
            else -> CanvasCore.TOUCH
        }
        val b = e.buttonState
        var buttons = 0
        if (tool == MotionEvent.TOOL_TYPE_ERASER) buttons = buttons or CanvasCore.ERASER_END
        if (kind != CanvasCore.TOUCH && b and (MotionEvent.BUTTON_STYLUS_PRIMARY or MotionEvent.BUTTON_SECONDARY) != 0) buttons = buttons or CanvasCore.SECONDARY
        if (b and MotionEvent.BUTTON_TERTIARY != 0 || panning) buttons = buttons or CanvasCore.MIDDLE
        val old = if (phase == CanvasCore.MOVE) e.historySize else 0
        val out = DoubleArray((old + 1) * 5)
        for (k in 0..old) {
            val now = k == old
            val at = k * 5
            out[at] = (if (now) e.getX(i) else e.getHistoricalX(i, k)) / density.toDouble()
            out[at + 1] = (if (now) e.getY(i) else e.getHistoricalY(i, k)) / density.toDouble()
            out[at + 2] = (if (now) e.getPressure(i) else e.getHistoricalPressure(i, k)).toDouble()
            out[at + 3] = (if (now) e.getAxisValue(MotionEvent.AXIS_TILT, i) else e.getHistoricalAxisValue(MotionEvent.AXIS_TILT, i, k)).toDouble()
            out[at + 4] = (if (now) e.eventTime else e.getHistoricalEventTime(k)).toDouble()
        }
        core.pointer(phase, kind, e.getPointerId(i), buttons, out)
    }

    /** Vodítka, výběr a kurzor štětce z jádra: [druh, r, g, b, a, tloušťka, přerušovaná, data…]. */
    private class Marks(context: Context) : View(context) {
        private var shapes = FloatArray(0)
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private val path = Path()
        private val dash = DashPathEffect(floatArrayOf(6f, 4f), 0f)

        init {
            importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        }

        fun show(next: FloatArray) {
            shapes = next
            invalidate()
        }

        override fun onDraw(canvas: Canvas) {
            val s = shapes
            val d = resources.displayMetrics.density
            canvas.scale(d, d)
            var i = 0
            while (i + 7 < s.size) {
                val kind = s[i].toInt()
                paint.color = Color.argb((s[i + 4] * 255).toInt(), (s[i + 1] * 255).toInt(), (s[i + 2] * 255).toInt(), (s[i + 3] * 255).toInt())
                paint.strokeWidth = s[i + 5]
                paint.pathEffect = if (s[i + 6] > 0) dash else null
                paint.style = Paint.Style.STROKE
                i += 7
                when (kind) {
                    1 -> {
                        val n = s[i++].toInt() * 4
                        canvas.drawLines(s, i, n, paint)
                        i += n
                    }
                    2 -> {
                        val n = s[i].toInt()
                        val closed = s[i + 1] > 0
                        i += 2
                        path.rewind()
                        repeat(n) { k -> if (k == 0) path.moveTo(s[i], s[i + 1]) else path.lineTo(s[i + k * 2], s[i + k * 2 + 1]) }
                        if (closed) path.close()
                        canvas.drawPath(path, paint)
                        i += n * 2
                    }
                    else -> {
                        if (s[i + 3] > 0) paint.style = Paint.Style.FILL
                        canvas.drawCircle(s[i], s[i + 1], s[i + 2], paint)
                        i += 4
                    }
                }
            }
        }
    }
}
