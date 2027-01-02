package art.vevit.atelier.draw

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import art.vevit.atelier.core.Core
import art.vevit.atelier.core.ToolSetting
import art.vevit.atelier.ui.C
import art.vevit.atelier.ui.Ic
import art.vevit.atelier.ui.Icon
import art.vevit.atelier.ui.Txt
import art.vevit.atelier.ui.hex
import art.vevit.atelier.ui.percent
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.sin

class Tool(val id: String, val label: String, val icon: Ic, val key: Char)

val TOOLS = listOf(
    Tool("pen", "Pero", Ic.Pen, 'P'), Tool("pencil", "Tužka", Ic.Pencil, 'T'), Tool("ink", "Štětec", Ic.Ink, 'B'), Tool("marker", "Fix", Ic.Marker, 'F'),
    Tool("water", "Akvarel", Ic.Water, 'W'), Tool("air", "Airbrush", Ic.Air, 'R'), Tool("fill", "Plocha", Ic.Fill, 'V'), Tool("eraser", "Guma", Ic.Eraser, 'E'),
    Tool("select", "Výběr", Ic.Select, 'S'), Tool("nudge", "Postrčit", Ic.Nudge, 'N'),
)
fun tool(id: String) = TOOLS.first { it.id == id }

private const val SIZE_MIN = 0.5
private const val SIZE_MAX = 600.0

/** Velikost na posuvníku logaritmicky: rozdíl 1 a 2 bodů je vidět víc než 400 a 401. */
fun sizeToSlider(s: Double) = ln(s / SIZE_MIN) / ln(SIZE_MAX / SIZE_MIN)
fun sliderToSize(t: Double): Double {
    val s = SIZE_MIN * (SIZE_MAX / SIZE_MIN).pow(t.coerceIn(0.0, 1.0))
    return if (s < 10) Math.round(s * 10) / 10.0 else Math.round(s).toDouble()
}
fun number(v: Double) = (if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()).replace('.', ',')

private const val OUT = 116f
private const val MID = 72f
private const val IN = 33f

private enum class Knob(val label: String) { Size("Velikost"), Opacity("Krytí"), Smooth("Hladkost") }

private fun part(k: Knob, s: ToolSetting) = when (k) { Knob.Size -> sizeToSlider(s.size); Knob.Opacity -> s.opacity; Knob.Smooth -> s.smooth }
private fun with(k: Knob, s: ToolSetting, v: Double): ToolSetting {
    val t = v.coerceIn(0.0, 1.0)
    val r = Math.round(t * 100) / 100.0
    return when (k) { Knob.Size -> s.copy(size = sliderToSize(t)); Knob.Opacity -> s.copy(opacity = maxOf(0.05, r)); Knob.Smooth -> s.copy(smooth = r) }
}

/**
 * Kolo nástrojů: po obvodu nástroje, uvnitř velikost, krytí a vyhlazení (tažením nahoru a dolů), uprostřed barva.
 * Všechno je na dosah palce ruky, která zrovna nedrží pero.
 */
@Composable
fun ToolWheel(
    size: Dp, tool: String, color: String, setting: ToolSetting, left: Boolean,
    onTool: (String) -> Unit, onSetting: (ToolSetting) -> Unit, onColor: () -> Unit, onOptions: () -> Unit, onCollapse: () -> Unit,
) {
    val c = C.now
    val unit = size / 240
    val still = tool == "select" // výběr nic nekreslí
    val setNow by rememberUpdatedState(setting)
    val toolNow by rememberUpdatedState(tool)
    val pickTool by rememberUpdatedState { id: String -> if (id == toolNow) onOptions() else onTool(id) }
    val change by rememberUpdatedState(onSetting)
    val options by rememberUpdatedState(onOptions)
    val openColor by rememberUpdatedState(onColor)

    Box(Modifier.size(size)) {
        Box(
            Modifier.fillMaxSize().shadow(8.dp, CircleShape).clip(CircleShape).background(c.paper)
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        down.consume()
                        val k = this.size.width / 240f
                        val dx = down.position.x / k - 120
                        val dy = down.position.y / k - 120
                        val r = hypot(dx, dy)
                        // Úhel od dvanácté hodiny po směru ručiček.
                        val a = ((atan2(dy, dx) * 180 / PI + 90 + 360) % 360)
                        val knob = Knob.entries[((a + 60) % 360 / 120).toInt().coerceIn(0, 2)]
                        val from = part(knob, setNow)
                        var moved = false
                        while (true) {
                            val ch = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                            val up = down.position.y - ch.position.y
                            if (ch.changedToUp()) {
                                when {
                                    moved -> Unit
                                    r < IN -> openColor()
                                    r < MID -> options()
                                    hypot(ch.position.x / k - 120, ch.position.y / k - 120) in MID..130f -> pickTool(TOOLS[((a + 18) % 360 / 36).toInt().coerceIn(0, 9)].id)
                                }
                                ch.consume()
                                break
                            }
                            if (!ch.pressed) break
                            if (r in IN..MID && toolNow != "select") {
                                if (abs(up) > 3.dp.toPx()) moved = true
                                if (moved) change(with(knob, setNow, from + up / 260.dp.toPx()))
                            }
                            ch.consume()
                        }
                    }
                }
                .drawBehind {
                    TOOLS.forEachIndexed { i, t -> segment(MID, OUT + 4, -108f + i * 36, 36f, if (t.id == tool) c.ink else c.paper, c.rule) }
                    repeat(3) { segment(IN, MID, -150f + it * 120, 120f, c.paper, c.rule) }
                    val k = this.size.width / 240
                    drawCircle(hex(color), (IN - 1.5f) * k, center)
                    drawCircle(c.paper, IN * k, center, style = Stroke(3 * k))
                    // Barva stejná jako deska by se jinak ztratila.
                    drawCircle(c.ruleStrong, (IN - 1.5f) * k, center, style = Stroke(1 * k))
                },
        )
        TOOLS.forEachIndexed { i, t ->
            At(unit, (OUT + MID) / 2, -90.0 + i * 36, 40) {
                Box(
                    Modifier.fillMaxSize().semantics {
                        contentDescription = t.label
                        role = Role.Button
                        selected = t.id == tool
                        onClick { pickTool(t.id); true }
                    },
                    Alignment.Center,
                ) { Icon(t.icon, if (t.id == tool) c.paper else c.ink, unit * 24) }
            }
        }
        Knob.entries.forEachIndexed { i, k ->
            val value = part(k, setting)
            val text = if (still) "–" else if (k == Knob.Size) number(setting.size) else percent(value)
            // Spodní dva popisky blíž ke středu, jinak je vybraný nástroj vedle překryje.
            At(unit, listOf(56f, 52f, 50f)[i], listOf(-90.0, 39.0, 140.0)[i], 52) {
                Column(
                    Modifier.fillMaxSize().semantics(mergeDescendants = true) {
                        contentDescription = k.label
                        stateDescription = text
                        progressBarRangeInfo = ProgressBarRangeInfo(value.toFloat(), 0f..1f)
                        setProgress { v -> if (!still) onSetting(with(k, setting, v.toDouble())); !still }
                    },
                    Arrangement.Center, Alignment.CenterHorizontally,
                ) {
                    Txt(text, size = (12 * unit.value).sp, weight = FontWeight.SemiBold, line = (13 * unit.value).sp, max = 1)
                    Txt(k.label, color = c.soft, size = (9 * unit.value).sp, line = (11 * unit.value).sp, max = 1)
                }
            }
        }
        At(unit, 0f, 0.0, 60) {
            Box(
                Modifier.fillMaxSize().semantics {
                    contentDescription = "Barva: ${Core.colorName(color)}"
                    role = Role.Button
                    onClick { onColor(); true }
                },
                Alignment.Center,
            ) { Icon(Ic.Palette, if (hex(color).luminance() > 0.35f) Color(0xFF161616) else Color.White, unit * 20) }
        }
        Box(
            Modifier.align(if (left) Alignment.TopStart else Alignment.TopEnd).offset(if (left) (-6).dp else 6.dp, (-6).dp).size(40.dp).clip(CircleShape)
                .background(c.paper).border(1.dp, c.rule, CircleShape).clickable(role = Role.Button, onClick = onCollapse)
                .semantics { contentDescription = "Zmenšit kolo nástrojů" },
            Alignment.Center,
        ) { Icon(Ic.Close, size = 16.dp) }
    }
}

@Composable
private fun At(unit: Dp, r: Float, deg: Double, size: Int, content: @Composable () -> Unit) {
    val a = deg * PI / 180
    Box(Modifier.offset(unit * (120 + r * cos(a) - size / 2.0).toFloat(), unit * (120 + r * sin(a) - size / 2.0).toFloat()).size(unit * size)) { content() }
}

/** Výseč mezikruží v jednotkách 240 × 240. */
private fun DrawScope.segment(r0: Float, r1: Float, from: Float, sweep: Float, fill: Color, line: Color) {
    val k = size.width / 240
    val p = Path().apply {
        arcTo(Rect(center, r1 * k), from, sweep, true)
        arcTo(Rect(center, r0 * k), from + sweep, -sweep, false)
        close()
    }
    drawPath(p, fill)
    drawPath(p, line, style = Stroke(1 * k))
}

/** Zmenšené kolo: jen aktuální nástroj a barva. */
@Composable
fun MiniWheel(tool: String, color: String, onOpen: () -> Unit) {
    val c = C.now
    Box(Modifier.size(62.dp)) {
        Box(
            Modifier.size(60.dp).shadow(8.dp, CircleShape).clip(CircleShape).background(c.paper).border(1.dp, c.rule, CircleShape)
                .clickable(role = Role.Button, onClick = onOpen).semantics { contentDescription = "Otevřít kolo nástrojů" },
            Alignment.Center,
        ) { Icon(tool(tool).icon) }
        Box(Modifier.align(Alignment.BottomEnd).size(22.dp).background(hex(color), CircleShape).border(2.dp, c.paper, CircleShape))
    }
}
