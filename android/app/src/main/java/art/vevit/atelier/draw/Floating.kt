package art.vevit.atelier.draw

import android.graphics.Bitmap
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import art.vevit.atelier.ui.C
import art.vevit.atelier.ui.Ic
import art.vevit.atelier.ui.IconBtn
import art.vevit.atelier.ui.Link
import art.vevit.atelier.ui.LocalText
import art.vevit.atelier.ui.TextBtn
import art.vevit.atelier.ui.Txt
import art.vevit.atelier.ui.surface
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

/** Okno s předlohou nad plátnem: ťuknutím z ní jde nabrat barvu. Do kresby se neukládá. */
@Composable
fun ReferenceWindow(picture: Bitmap, screen: Dp, onColor: (String) -> Unit, onClose: () -> Unit) {
    var pos by remember { mutableStateOf(Offset.Unspecified) }
    var wide by remember { mutableStateOf(240f) }
    var flip by remember { mutableStateOf(false) }
    val image = remember(picture) { picture.asImageBitmap() }
    Column(
        Modifier.offset { if (pos == Offset.Unspecified) IntOffset(16.dp.roundToPx(), 64.dp.roundToPx()) else IntOffset(pos.x.roundToInt(), pos.y.roundToInt()) }
            .width(wide.dp).shadow(8.dp).surface(),
    ) {
        Row(
            Modifier.fillMaxWidth().pointerInput(Unit) {
                detectDragGestures { ch, by ->
                    ch.consume()
                    val from = if (pos == Offset.Unspecified) Offset(16.dp.toPx(), 64.dp.toPx()) else pos
                    pos = Offset((from.x + by.x).coerceIn(0f, screen.toPx() - 80.dp.toPx()), (from.y + by.y).coerceAtLeast(0f))
                }
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Txt("Předloha", Modifier.weight(1f).padding(start = 10.dp), size = 13.sp, weight = FontWeight.SemiBold, max = 1)
            TextBtn("−", "Zmenšit předlohu") { wide = maxOf(200f, wide / 1.3f) }
            TextBtn("+", "Zvětšit předlohu") { wide = minOf(screen.value - 24, wide * 1.3f) }
            IconBtn(Ic.Flip, "Převrátit předlohu", flip, size = 16, width = 36) { flip = !flip }
            IconBtn(Ic.Close, "Zavřít předlohu", size = 16, width = 36, onClick = onClose)
        }
        Image(
            image, "Předloha, ťuknutím nabereš barvu",
            Modifier.fillMaxWidth().aspectRatio(picture.width / picture.height.toFloat()).scale(if (flip) -1f else 1f, 1f).pointerInput(picture) {
                detectTapGestures {
                    val x = (it.x / size.width * picture.width).toInt().coerceIn(0, picture.width - 1)
                    val y = (it.y / size.height * picture.height).toInt().coerceIn(0, picture.height - 1)
                    onColor(String.format("#%06x", picture.getPixel(x, y) and 0xFFFFFF))
                }
            },
        )
    }
}

@Composable
fun SketchTimer(minutes: Int, onClose: () -> Unit) {
    val c = C.now
    val context = LocalContext.current
    var end by rememberSaveable { mutableLongStateOf(System.currentTimeMillis() + minutes * 60_000L) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val left = ((end - now + 999) / 1000).coerceAtLeast(0)
    LaunchedEffect(end) {
        while (now < end) {
            delay(250)
            now = System.currentTimeMillis()
        }
        context.getSystemService(Vibrator::class.java)?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 80, 60, 80), -1))
    }
    val done = left == 0L
    val ink = if (done) c.paper else c.ink
    Row(Modifier.shadow(8.dp).surface().then(if (done) Modifier.background(c.accent) else Modifier).padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        CompositionLocalProvider(LocalText provides LocalText.current.copy(color = ink, fontFeatureSettings = "tnum")) {
            Txt(if (done) "Hotovo, protáhni ruku" else "%d:%02d".format(left / 60, left % 60), weight = FontWeight.SemiBold)
            if (done) Link("Znovu") { now = System.currentTimeMillis(); end = now + minutes * 60_000L }
            IconBtn(Ic.Close, "Zavřít časovač", size = 16, tint = ink, onClick = onClose)
        }
    }
}
