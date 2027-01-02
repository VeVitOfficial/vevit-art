package art.vevit.atelier.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Ikony Ateliéru: stejná sada jako na webu (components/studio/icons.tsx), 24 × 24, obrys v barvě textu. */
enum class Ic(d: String, val line: Float = 1.7f) {
    Draw("M4 20l1-5L16 4l4 4L9 19zM14 6l4 4"),
    Pen("M12 3l4 9-4 9-4-9zM12 12v9"),
    Pencil("M5 19l1-4L16 5l3 3L9 18zM14 7l3 3"),
    Ink("M19 3c-5 2-9 6-10 10l2 2c4-1 7-6 8-12zM9 14c-3 0-3 3-5 6 4 1 7-1 7-4"),
    Marker("M8 14l7-10 5 3-6 10zM8 14l-2 5h5l3-2"),
    Water("M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11zM9 14a3 3 0 0 0 3 3"),
    Air("M8 9h7v11H8zM10 9V5h3v4M17 4h.01M19 7h.01M20 3h.01M17 8h.01"),
    Fill("M5 8c3-5 11-5 14 0s0 11-7 11S2 13 5 8zM8 13l6-6M10 16l7-7"),
    Eraser("M9 19l-5-5L14 4l6 6-9 9zM9 9l6 6M9 19h11"),
    Select("M5 5h3M11 5h3M17 5h2v2M19 10v3M19 16v3h-3M13 19h-3M7 19H5v-3M5 13v-3"),
    Nudge("M4 9c4 0 4 6 8 6s4-6 8-6M12 4v5M9.500 6.500L12 4l2.500 2.500"),
    Undo("M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3"),
    Redo("M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3"),
    Layers("M12 4l9 5-9 5-9-5zM3 14l9 5 9-5"),
    Guides("M4 20L20 4M4 4v16h16M4 12h8v8"),
    Look("M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"),
    More("M5 12h.01M12 12h.01M19 12h.01", 2.6f),
    Back("M14 5l-7 7 7 7"),
    Close("M5 5l14 14M19 5L5 19"),
    Eye("M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"),
    Eyeoff("M4 4l16 16M9 6c1-.6 2-1 3-1 4 0 7 2 10 7-1 1.700-2 3-3.200 4M6 8c-1.500 1-2.800 2.400-4 4 3 5 6 7 10 7 1.500 0 3-.3 4.200-1"),
    Lock("M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3"),
    Unlock("M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.500-2"),
    Up("M6 15l6-6 6 6"),
    Down("M6 9l6 6 6-6"),
    Plus("M12 5v14M5 12h14"),
    Trash("M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"),
    Copy("M9 9h11v11H9zM5 15H4V4h11v1"),
    Pick("M14 6l4 4M12 8l4 4-8 8H4v-4zM15 5l2-2 4 4-2 2z"),
    Image("M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15.500 9h.01"),
    Send("M4 12L20 4l-5 16-4-7z"),
    Check("M5 12l5 5L19 7"),
    Cloud("M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.500 4.500 0 0 1-.5 9z"),
    Fit("M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"),
    Flip("M12 3v18M9 7l-6 10h6zM15 7l6 10h-6z"),
    Palette("M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.6-2.2-.5-1.4.3-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM7.500 11h.01M11 7.500h.01M15.500 9h.01"),
    Settings("M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4"),
    Chat("M4 5h16v11H10l-5 4v-4H4z"),
    Portfolio("M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15.5 9h.01"),
    Book("M12 6.5C10 5 7 4.5 3.5 4.5v13.5c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-13.5c-3.5 0-6.5.5-8.5 2zM12 6.5V20"),
    Hash("M5 9h15M4 15h15M10 4L8 20M16 4l-2 16"),
    Megaphone("M4 10v4h3l9 4V6l-9 4zM19 10v4M8 14l1 5h2"),
    Speaker("M4 10v4h4l5 4V6l-5 4zM16 9c1.500 2 1.500 4 0 6M18.500 6.500c3 3.500 3 7.500 0 11"),
    Forum("M3 5h12v8H8l-3 3v-3H3zM17 9h4v8h-2v3l-3-3h-5"),
    Thread("M6 4v9a3 3 0 0 0 3 3h9M14 12l4 4-4 4"),
    Reply("M9 6l-5 5 5 5M4 11h9a7 7 0 0 1 7 7v1"),
    Smile("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.500 10h.01M15.500 10h.01M8 14c2 3 6 3 8 0"),
    Star("M12 4l2.500 5.200 5.500.800-4 4 1 5.700-5-2.700-5 2.700 1-5.700-4-4 5.500-.800z"),
    ;

    val path: Path by lazy { PathParser().parsePathString(d).toPath() }
}

@Composable
fun Icon(icon: Ic, tint: Color = LocalText.current.color, size: Dp = 22.dp) {
    Canvas(Modifier.size(size)) {
        scale(this.size.width / 24f, pivot = androidx.compose.ui.geometry.Offset.Zero) {
            drawPath(icon.path, tint, style = Stroke(icon.line, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}
