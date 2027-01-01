package art.vevit.atelier.draw

import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.edit
import art.vevit.atelier.App
import art.vevit.atelier.core.Core
import art.vevit.atelier.ui.C
import art.vevit.atelier.ui.Chip
import art.vevit.atelier.ui.H3
import art.vevit.atelier.ui.Ic
import art.vevit.atelier.ui.Input
import art.vevit.atelier.ui.Link
import art.vevit.atelier.ui.Note
import art.vevit.atelier.ui.Pills
import art.vevit.atelier.ui.Range
import art.vevit.atelier.ui.Shape
import art.vevit.atelier.ui.Txt
import art.vevit.atelier.ui.Wrap
import art.vevit.atelier.ui.hex
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import kotlin.math.roundToInt

private val HARMONIES = listOf(
    "analog" to "Sousední", "complement" to "Doplňková", "split" to "Rozdělená doplňková", "triad" to "Trojice", "tetrad" to "Čtveřice", "mono" to "Jednobarevná",
)
private val NOTES = mapOf(
    "analog" to "Klidná, soudržná nálada. Jednu barvu nech vést, ostatní ji jen doprovázejí.",
    "complement" to "Nejsilnější kontrast. Funguje, když je jedné barvy hodně a druhé málo.",
    "split" to "Kontrast jako u doplňkové, ale méně křičí. Dobrá volba na začátek.",
    "triad" to "Hravá a pestrá. Dvě barvy ztlum, třetí nech sytou.",
    "tetrad" to "Bohatá scéna se spoustou prvků. Hlídej poměr teplých a studených barev.",
    "mono" to "Jeden odstín, různé světlosti. Skvělé cvičení na světlo a stín.",
)

private fun JSONArray.strings() = List(length()) { getString(it) }
private fun JSONArray.point() = getDouble(0).toFloat() to getDouble(1).toFloat()

/** Kruh: úhel = odstín, vzdálenost od středu = sytost. Okraj je nejsytější barva, jakou displej při téhle světlosti umí. */
@Composable
private fun Wheel(color: String, info: JSONObject, onPick: (String) -> Unit) {
    val light = (info.getDouble("light") * 50).roundToInt() / 50.0
    val disc = remember(light) { Bitmap.createBitmap(208, 208, Bitmap.Config.ARGB_8888).also { Core.colorWheel(it, light) }.asImageBitmap() }
    val now by rememberUpdatedState(color)
    val pick by rememberUpdatedState(onPick)
    val c = C.now
    Box(
        Modifier.size(148.dp).clip(CircleShape).semantics { contentDescription = "Odstín a sytost" }.pointerInput(Unit) {
            fun at(x: Float, y: Float) = Core.colorPick(now, -1.0, x / size.width * 2.0 - 1, y / size.height * 2.0 - 1)?.let { pick(it) }
            awaitEachGesture {
                val down = awaitFirstDown()
                down.consume()
                at(down.position.x, down.position.y)
                drag(down.id) { it.consume(); at(it.position.x, it.position.y) }
            }
        },
    ) {
        Image(disc, null, Modifier.fillMaxSize())
        @Composable fun spot(p: Pair<Float, Float>, fill: String, size: Int, line: Int) = Box(
            Modifier.align(Alignment.Center).offset((p.first * 74).dp, (p.second * 74).dp).size(size.dp).background(hex(fill), CircleShape)
                .border(line.dp, androidx.compose.ui.graphics.Color.White, CircleShape).border(1.dp, c.ruleStrong, CircleShape),
        )
        val spots = info.getJSONArray("spots")
        info.getJSONArray("harmony").strings().forEachIndexed { i, h -> if (h != color) spot(spots.getJSONArray(i).point(), h, 14, 2) }
        spot(info.getJSONArray("spot").point(), color, 22, 3)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Swatches(colors: List<String>, current: String? = null, onPick: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        colors.forEach { h ->
            Box(
                Modifier.size(40.dp).clip(Shape).background(hex(h)).border(if (h == current) 3.dp else 1.dp, if (h == current) C.now.accent else C.now.rule, Shape)
                    .clickable(role = Role.Button) { onPick(h) }.semantics { contentDescription = "${Core.colorName(h)}, $h"; selected = h == current },
            )
        }
    }
}

@Composable
private fun Line(colors: List<String>, current: String, action: String, onPick: (String) -> Unit, onAction: () -> Unit) {
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { Swatches(colors, current, onPick) }
        Link(action, onClick = onAction)
    }
}

@Composable
fun ColorPanel(app: App, s: DrawSession) {
    val state = s.state ?: return
    val color = state.color
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var id by rememberSaveable { mutableStateOf("split") }
    var warm by rememberSaveable { mutableStateOf(true) }
    var mixWith by rememberSaveable { mutableStateOf<String?>(null) }
    var typed by remember(color) { mutableStateOf(color) }
    var history by remember { mutableStateOf(app.prefs.getString("barvy", "")!!.split(' ').filter { it.isNotEmpty() }) }
    val info = remember(color, state.bg, id, warm, mixWith) { JSONObject(Core.colorInfo(color, state.bg, id, warm, mixWith) ?: "{}") }
    if (info.length() == 0) return
    val set = { c: String -> s.run("color", "color" to c) }
    val add = { more: List<String> -> s.run("palette", "colors" to JSONArray((state.palette + more).distinct().take(48))) }

    // Do historie až barva, u které uživatel chvíli zůstane, ne celý tah po kruhu.
    LaunchedEffect(color) {
        delay(900)
        history = (listOf(color) + (history - color)).take(18)
        app.prefs.edit { putString("barvy", history.joinToString(" ")) }
    }
    val picture = rememberLauncherForActivityResult(PickVisualMedia()) { uri ->
        if (uri != null) scope.launch {
            val colors = withContext(Dispatchers.IO) { runCatching { Core.colorPalette(Pictures.read(context, uri, 160), 7) }.getOrNull() }
            if (colors.isNullOrEmpty()) s.toast = "Tenhle obrázek se nepodařilo otevřít." else add(colors.split(' '))
        }
    }

    Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
        Wheel(color, info, set)
        Column(Modifier.weight(1f), Arrangement.spacedBy(4.dp)) {
            Box(Modifier.width(64.dp).height(44.dp).background(hex(color), Shape).border(1.dp, C.now.rule, Shape))
            Txt(info.getString("name"), weight = FontWeight.SemiBold)
            Txt("${info.getString("temperature")}, světlost ${(info.getDouble("light") * 100).roundToInt()} %", color = C.now.soft, size = 13.sp)
            Txt("kontrast s papírem ${String.format(Locale.forLanguageTag("cs"), "%.1f", info.getDouble("contrast"))} : 1", color = C.now.soft, size = 13.sp)
        }
    }
    val light = info.getDouble("light")
    Range("Světlost", light.coerceIn(0.02, 0.99), "${(light * 100).roundToInt()} %", 0.02, 0.99, 0.01, Brush.horizontalGradient(info.getJSONArray("track").strings().map(::hex))) {
        Core.colorPick(color, it, 0.0, 0.0)?.let(set)
    }
    Wrap {
        Input(typed, { typed = it }, Modifier.width(112.dp), "Kód barvy", 9, onFocus = { s.typing = it }) { Core.colorParse(typed)?.let(set) ?: run { typed = color } }
        Chip("Kapátko", Ic.Pick) { s.run("pickMode", "on" to true); s.panel = null }
        Chip("Do palety", Ic.Plus) { add(listOf(color)) }
    }

    H3("Harmonie")
    Pills(HARMONIES, id) { id = it }
    val harmony = info.getJSONArray("harmony").strings()
    Line(harmony, color, "Uložit", set) { add(harmony) }
    Note(NOTES.getValue(id))

    H3("Stín a světlo")
    Pills(listOf(true to "Teplé světlo", false to "Studené světlo"), warm) { warm = it }
    val ramp = info.getJSONArray("ramp").strings()
    Line(ramp, color, "Uložit", set) { add(ramp) }
    Note(
        (if (warm) "Pod teplým světlem (slunce, lampa) stíny táhnou do modra." else "Pod studeným světlem (zataženo, měsíc) stíny táhnou do tepla.") +
            " Stín proto není jen tatáž barva s přidanou černou.",
    )

    H3("Míchání")
    if (mixWith == null) Chip("Zapamatovat barvu a míchat ji s další") { mixWith = color }
    else info.optJSONArray("mix")?.let { Line(it.strings(), color, "Zrušit", set) { mixWith = null } }

    H3("Paleta kresby")
    if (state.palette.isNotEmpty()) Swatches(state.palette, color, set)
    Wrap {
        Chip("Paleta z obrázku", Ic.Image) { picture.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }
        if (color in state.palette) Chip("Odebrat barvu") { s.run("palette", "colors" to JSONArray(state.palette - color)) }
    }
    if (history.size > 1) {
        H3("Naposledy použité")
        Swatches(history, color, set)
    }
}
