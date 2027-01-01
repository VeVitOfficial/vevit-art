package art.vevit.atelier.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun Txt(
    text: String, modifier: Modifier = Modifier, color: Color = LocalText.current.color, size: TextUnit = 15.sp, weight: FontWeight = FontWeight.Normal,
    line: TextUnit = size * 1.45f, max: Int = Int.MAX_VALUE, style: TextStyle = LocalText.current,
) = BasicText(text, modifier, style.copy(color = color, fontSize = size, fontWeight = weight, lineHeight = line), overflow = TextOverflow.Ellipsis, maxLines = max)

@Composable
fun Title(text: String, size: TextUnit = 20.sp, modifier: Modifier = Modifier) =
    Txt(text, modifier.semantics { heading() }, size = size, weight = FontWeight.Medium, line = size * 1.2f, style = LocalText.current.copy(fontFamily = Serif))

@Composable
fun H3(text: String) = Txt(text, Modifier.padding(top = 8.dp).semantics { heading() }, weight = FontWeight.SemiBold)

@Composable
fun Note(text: String) = Txt(text, color = C.now.soft, size = 13.sp)

/** Plovoucí deska nad plátnem. */
@Composable
fun Modifier.surface(): Modifier = clip(Shape).background(C.now.paper).border(1.dp, C.now.rule, Shape)

/** Zachytí dotyky, aby kousek vedle tlačítka nekreslil na plátno pod panelem. */
fun Modifier.solid(): Modifier = pointerInput(Unit) { detectTapGestures { } }

@Composable
fun IconBtn(icon: Ic, label: String, on: Boolean = false, enabled: Boolean = true, size: Int = 22, width: Int = 44, tint: Color? = null, onClick: () -> Unit) {
    Box(
        Modifier.size(width.dp, 44.dp).clip(Shape).alpha(if (enabled) 1f else 0.35f).clickable(enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label; selected = on },
        Alignment.Center,
    ) { Icon(icon, tint ?: if (on) C.now.accent else C.now.ink, size.dp) }
}

@Composable
fun TextBtn(text: String, label: String, onClick: () -> Unit) {
    Box(Modifier.size(44.dp).clip(Shape).clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = label }, Alignment.Center) { Txt(text, size = 20.sp) }
}

@Composable
fun Chip(text: String, icon: Ic? = null, pressed: Boolean = false, enabled: Boolean = true, height: Int = 44, strong: Boolean = true, onClick: () -> Unit) {
    val c = C.now
    val ink = if (pressed) c.paper else c.ink
    Row(
        Modifier.alpha(if (enabled) 1f else 0.35f).heightIn(min = height.dp).clip(Shape).background(if (pressed) c.ink else Color.Transparent)
            .border(1.dp, if (pressed) c.ink else if (strong) c.ruleStrong else c.rule, Shape)
            .clickable(enabled, role = Role.Button, onClick = onClick).semantics { selected = pressed }.padding(horizontal = if (strong) 14.dp else 12.dp),
        Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
        icon?.let { Icon(it, ink, 18.dp) }
        Txt(text, color = ink, size = 14.sp, weight = if (strong) FontWeight.SemiBold else FontWeight.Medium)
    }
}

@Composable
fun Button(text: String, icon: Ic? = null, ghost: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) {
    val c = C.now
    val ink = if (ghost) c.ink else c.paper
    Row(
        Modifier.alpha(if (enabled) 1f else 0.35f).heightIn(min = 48.dp).clip(Shape).background(if (ghost) Color.Transparent else c.accent)
            .border(1.dp, if (ghost) c.ruleStrong else c.accent, Shape).clickable(enabled, role = Role.Button, onClick = onClick).padding(horizontal = 20.dp),
        Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
        icon?.let { Icon(it, ink, 18.dp) }
        Txt(text, color = ink, weight = FontWeight.SemiBold)
    }
}

@Composable
fun Link(text: String, color: Color = LocalText.current.color, onClick: () -> Unit) {
    Box(Modifier.heightIn(min = 44.dp).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 4.dp), Alignment.Center) {
        Txt(text, color = color, size = 14.sp, weight = FontWeight.SemiBold, style = LocalText.current.copy(textDecoration = TextDecoration.Underline))
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> Pills(options: List<Pair<T, String>>, value: T, onChange: (T) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        options.forEach { (id, text) -> Chip(text, pressed = id == value, height = 40, strong = false) { onChange(id) } }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Wrap(content: @Composable RowScope.() -> Unit) =
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }

@Composable
fun Toggle(label: String, hint: String? = null, checked: Boolean, onChange: (Boolean) -> Unit) {
    val c = C.now
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(checked, role = Role.Switch, onValueChange = onChange), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Txt(label, size = 14.sp, weight = FontWeight.SemiBold)
            hint?.let { Txt(it, color = c.faint, size = 13.sp) }
        }
        Box(Modifier.size(44.dp, 26.dp).clip(CircleShape).background(if (checked) c.accent else c.ruleStrong).padding(3.dp), if (checked) Alignment.CenterEnd else Alignment.CenterStart) {
            Box(Modifier.size(20.dp).background(c.paper, CircleShape))
        }
    }
}

/** Posuvník 0–1. Táhne se vodorovně, svislý pohyb nechá rolovat panel. */
@Composable
fun Slider(value: Float, label: String, text: String, track: Brush? = null, onDone: () -> Unit = {}, onChange: (Float) -> Unit) {
    val c = C.now
    var width by remember { mutableFloatStateOf(1f) }
    var at by remember { mutableFloatStateOf(0f) }
    val change by rememberUpdatedState(onChange)
    val done by rememberUpdatedState(onDone)
    val knob = 22.dp
    Box(
        Modifier.fillMaxWidth().height(40.dp).onSizeChanged { width = it.width.toFloat() }
            .semantics {
                contentDescription = label
                stateDescription = text
                progressBarRangeInfo = ProgressBarRangeInfo(value.coerceIn(0f, 1f), 0f..1f)
                setProgress { v -> change(v.coerceIn(0f, 1f)); done(); true }
            }
            .pointerInput(Unit) { detectTapGestures { change(part(it.x, width, knob.toPx())); done() } }
            .draggable(
                rememberDraggableState { at += it; change(part(at, width, 0f)) }, Orientation.Horizontal,
                onDragStarted = { at = it.x }, onDragStopped = { done() },
            )
            .drawBehind {
                val r = knob.toPx() / 2
                val y = size.height / 2
                val x = r + value.coerceIn(0f, 1f) * (size.width - 2 * r)
                val h = if (track != null) 10.dp.toPx() else 2.dp.toPx()
                if (track != null) drawRect(track, Offset(0f, y - h / 2), Size(size.width, h))
                else {
                    drawRect(c.ruleStrong, Offset(0f, y - h / 2), Size(size.width, h))
                    drawRect(c.accent, Offset(0f, y - h / 2), Size(x, h))
                }
                drawCircle(c.paper, r, Offset(x, y))
                drawCircle(if (track != null) c.ink else c.accent, r - 3.dp.toPx(), Offset(x, y))
            },
    )
}

private fun part(x: Float, width: Float, knob: Float) = ((x - knob / 2) / (width - knob).coerceAtLeast(1f)).coerceIn(0f, 1f)

@Composable
fun Range(label: String, value: Double, text: String, min: Double = 0.0, max: Double = 1.0, step: Double = 0.01, track: Brush? = null, onDone: () -> Unit = {}, onChange: (Double) -> Unit) {
    Column {
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
            Txt(label, size = 14.sp, weight = FontWeight.SemiBold)
            Txt(text, color = C.now.soft, size = 14.sp)
        }
        Slider(((value - min) / (max - min)).toFloat(), label, text, track, onDone) {
            // Zaokrouhlení na krok bez ocásků typu 0,30000000000000004.
            val v = Math.round((min + it * (max - min)) / step) * step
            onChange((Math.round(v * 10_000) / 10_000.0).coerceIn(min, max))
        }
    }
}

/** Textové pole. Změnu hlásí průběžně, [onDone] po potvrzení nebo opuštění. */
@Composable
fun Input(
    value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, label: String, max: Int = 200, plain: Boolean = false,
    weight: FontWeight = FontWeight.Normal, onFocus: (Boolean) -> Unit = {}, onDone: () -> Unit = {},
) {
    val c = C.now
    val focus = LocalFocusManager.current
    var inside by remember { mutableStateOf(false) }
    val leave by rememberUpdatedState(onFocus)
    DisposableEffect(Unit) { onDispose { if (inside) leave(false) } }
    BasicTextField(
        value, { if (it.length <= max) onChange(it) },
        modifier.semantics { contentDescription = label }.onFocusChanged {
            if (it.isFocused != inside) {
                inside = it.isFocused
                onFocus(inside)
                if (!inside) onDone()
            }
        }.then(
            if (plain) Modifier.padding(horizontal = 4.dp)
            else Modifier.clip(Shape).background(c.light).border(1.dp, if (inside) c.accent else c.ruleStrong, Shape).padding(horizontal = 12.dp, vertical = 11.dp),
        ).defaultMinSize(minHeight = 22.dp),
        textStyle = LocalText.current.copy(fontSize = 16.sp, fontWeight = weight), singleLine = true, cursorBrush = SolidColor(c.accent),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions { focus.clearFocus() },
    )
}

fun hex(c: String): Color = Color(android.graphics.Color.parseColor(c))
fun percent(v: Double) = "${Math.round(v * 100)} %"

@Composable
fun Dot(color: String, size: Int = 22, modifier: Modifier = Modifier) =
    Box(modifier.size(size.dp).background(hex(color), CircleShape).border(1.dp, C.now.ruleStrong, CircleShape))

@Composable
fun Rule() = Box(Modifier.fillMaxWidth().height(1.dp).background(C.now.rule).offset())
