package art.vevit.atelier.draw

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import art.vevit.atelier.core.DrawState
import art.vevit.atelier.core.ToolSetting
import art.vevit.atelier.ui.C
import art.vevit.atelier.ui.Chip
import art.vevit.atelier.ui.H3
import art.vevit.atelier.ui.Ic
import art.vevit.atelier.ui.Icon
import art.vevit.atelier.ui.IconBtn
import art.vevit.atelier.ui.Input
import art.vevit.atelier.ui.Link
import art.vevit.atelier.ui.Note
import art.vevit.atelier.ui.Pills
import art.vevit.atelier.ui.Range
import art.vevit.atelier.ui.Rule
import art.vevit.atelier.ui.Toggle
import art.vevit.atelier.ui.Txt
import art.vevit.atelier.ui.Wrap
import art.vevit.atelier.ui.percent
import java.text.DateFormat
import java.util.Date
import java.util.Locale

private const val MAX_LAYERS = 12

fun DrawSession.set(key: String, value: Any) = state?.let { run("settings", "settings" to it.settingsWith(key, value)) }
fun DrawSession.set(tool: String, next: ToolSetting) = state?.let { run("settings", "settings" to it.settingsWith(tool, next)) }

// ---------- Nástroj ----------
private val TOOL_NOTES = mapOf(
    "pen" to "Čistá linka. Tlak mění tloušťku.", "pencil" to "Má zrno papíru. Když ji položíš na bok, stínuje široce.",
    "ink" to "Od vlasové linky po plný tah. Hodí se na konturování.", "marker" to "Průsvitný fix, překryvy tmavnou.",
    "water" to "Průsvitná plocha se zrnem pigmentu.", "air" to "Měkký okraj na přechody a atmosféru.",
    "fill" to "Obtáhni tvar a vyplní se barvou.", "select" to "Zakroužkuj tahy, nebo na jeden ťukni. Pak je přesuneš, zvětšíš, otočíš nebo přebarvíš.",
    "nudge" to "Dotlač čáru na místo, bez překreslování.",
)
private val ERASERS = listOf("soft" to "Gumovat", "slice" to "Řezat čáry", "stroke" to "Celé tahy")
private val ERASER_NOTES = mapOf(
    "soft" to "Maže jako na papíře, jen v aktuální vrstvě.", "slice" to "Čáru rozřízne. Zbylé kusy zůstanou samostatné a jde s nimi hýbat.",
    "stroke" to "Dotkni se tahu a zmizí celý.",
)

@Composable
fun ToolPanel(s: DrawSession, d: DrawState) {
    val t = d.tool
    val v = d.setting(t)
    if (t == "eraser") {
        val mode = d.settings.getString("eraser")
        Note(ERASER_NOTES.getValue(mode))
        Pills(ERASERS, mode) { s.set("eraser", it) }
    } else Note(TOOL_NOTES.getValue(t))
    if (t != "select" && t != "fill") Range("Velikost", sizeToSlider(v.size), number(v.size), step = 0.005) { s.set(t, v.copy(size = sliderToSize(it))) }
    if (t != "select" && t != "nudge") {
        Range("Krytí", v.opacity, percent(v.opacity), min = 0.05) { s.set(t, v.copy(opacity = it)) }
        Range("Vyhlazení ruky", v.smooth, percent(v.smooth)) { s.set(t, v.copy(smooth = it)) }
    }
}

// ---------- Vrstvy ----------
private val BLENDS = listOf(
    "source-over" to "Normální", "multiply" to "Násobit", "screen" to "Závoj", "overlay" to "Překrýt",
    "soft-light" to "Měkké světlo", "color-dodge" to "Zesvětlit barvy", "luminosity" to "Světlost", "color" to "Barva",
)
private val PAPERS = listOf("#ffffff", "#f4efe6", "#d8d8d8", "#8a8a8a", "#1b1b1b")

@Composable
fun LayersPanel(s: DrawSession, d: DrawState) {
    val c = C.now
    val a = d.active
    var name by remember(a.id, a.name) { mutableStateOf(a.name) }
    var opacity by remember(a.id, a.opacity) { mutableStateOf(a.opacity) }
    Column {
        Rule()
        d.layers.asReversed().forEach { l ->
            val on = l.id == a.id
            Row(Modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Min).background(if (on) c.deep else Color.Transparent), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(3.dp).heightIn(min = 48.dp).background(if (on) c.accent else Color.Transparent))
                Row(
                    Modifier.weight(1f).heightIn(min = 48.dp).clickable(role = Role.Button) { s.run("layer", "id" to l.id) }.semantics { selected = on }.padding(horizontal = 10.dp),
                    Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
                ) {
                    Txt(l.name, Modifier.weight(1f, fill = false), weight = FontWeight.SemiBold, max = 2)
                    Txt("${l.count}" + if (l.opacity < 1) " · ${percent(l.opacity)}" else "", color = c.faint, size = 13.sp)
                }
                IconBtn(if (l.locked) Ic.Lock else Ic.Unlock, if (l.locked) "Odemknout ${l.name}" else "Zamknout ${l.name}", l.locked, size = 18) { s.run("updateLayer", "id" to l.id, "locked" to !l.locked) }
                IconBtn(if (l.visible) Ic.Eye else Ic.Eyeoff, if (l.visible) "Skrýt ${l.name}" else "Ukázat ${l.name}", !l.visible, size = 18) { s.run("updateLayer", "id" to l.id, "visible" to !l.visible) }
            }
            Rule()
        }
    }
    val at = d.layers.indexOf(a)
    Row(verticalAlignment = Alignment.CenterVertically) {
        Chip("Nová", Ic.Plus, enabled = d.layers.size < MAX_LAYERS) { s.run("addLayer") }
        IconBtn(Ic.Up, "Posunout vrstvu výš", enabled = at < d.layers.size - 1, size = 18) { s.run("moveLayer", "id" to a.id, "by" to 1) }
        IconBtn(Ic.Down, "Posunout vrstvu níž", enabled = at > 0, size = 18) { s.run("moveLayer", "id" to a.id, "by" to -1) }
        IconBtn(Ic.Copy, "Zkopírovat vrstvu", enabled = d.layers.size < MAX_LAYERS, size = 18) { s.run("duplicateLayer", "id" to a.id) }
        IconBtn(Ic.Trash, "Smazat vrstvu", enabled = d.layers.size > 1, size = 18) { s.run("removeLayer", "id" to a.id) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Txt("Název vrstvy", size = 14.sp, weight = FontWeight.SemiBold)
        Input(name, { name = it }, Modifier.fillMaxWidth(), "Název vrstvy", 60, onFocus = { s.typing = it }) {
            val n = name.trim()
            if (n.isNotEmpty() && n != a.name) s.run("updateLayer", "id" to a.id, "name" to n) else name = a.name
        }
    }
    // Do kresby až po puštění, jinak by každý kousek tahu byl jeden krok zpět.
    Range("Krytí vrstvy", opacity, percent(opacity), onDone = { if (opacity != a.opacity) s.run("updateLayer", "id" to a.id, "opacity" to opacity) }) { opacity = it }
    Txt("Prolnutí", size = 14.sp, weight = FontWeight.SemiBold)
    Pills(BLENDS, a.blend) { s.run("updateLayer", "id" to a.id, "blend" to it) }
    Txt("Papír", size = 14.sp, weight = FontWeight.SemiBold)
    Swatches((PAPERS + d.bg).distinct(), d.bg) { s.run("background", "color" to it) }
    if (d.color != d.bg) Chip("Použít aktuální barvu") { s.run("background", "color" to d.color) }
}

// ---------- Vodítka ----------
private val GUIDES = listOf("none" to "Žádná", "grid" to "Mřížka", "iso" to "Izometrie", "persp1" to "1 úběžník", "persp2" to "2 úběžníky", "persp3" to "3 úběžníky")
private val SYMMETRIES = listOf("none" to "Žádná", "vertical" to "Svislá", "horizontal" to "Vodorovná", "radial" to "Paprsky")

@Composable
fun GuidesPanel(s: DrawSession, d: DrawState) {
    H3("Perspektiva a mřížka")
    Pills(GUIDES, d.guide) { s.run("guide", "kind" to it) }
    if (d.guide != "none") Toggle("Přichytávat čáry", "Tah se srovná do směru, kterým ho začneš", d.snap) { s.run("guideSnap", "on" to it) }
    if (d.points > 0) Note("Úběžníky (kolečka na plátně) můžeš přetáhnout.")
    if (d.guide == "grid" || d.guide == "iso") Range("Rozteč", d.step, number(d.step), 8.0, 400.0, 4.0) { s.run("guideStep", "step" to it) }
    H3("Symetrie")
    Pills(SYMMETRIES, d.symmetry) { s.run("symmetry", "kind" to it) }
    if (d.symmetry == "radial") Range("Počet paprsků", d.rays.toDouble(), "${d.rays}", 2.0, 24.0, 1.0) { s.run("symmetry", "kind" to "radial", "n" to it.toInt()) }
    if (d.symmetry != "none") Note("Střed symetrie (kolečko) můžeš přetáhnout.")
}

// ---------- Kontrola obrazu ----------
private val LOOKS = listOf("none" to "Normálně", "values" to "Černobíle", "tones" to "Tři tóny", "squint" to "Přimhouřit oči")
private val BLIND = listOf("protan" to "Protanopie (červená)", "deutan" to "Deuteranopie (zelená)", "tritan" to "Tritanopie (modrá)")

@Composable
fun LookPanel(s: DrawSession, d: DrawState) {
    H3("Čerstvý pohled")
    Wrap {
        Chip("Zrcadlově", Ic.Flip, pressed = d.flip) { s.run("flip") }
        Chip("Celá kresba", Ic.Fit) { s.run("fit") }
        if (d.turned) Chip("Srovnat natočení") { s.run("resetAngle") }
    }
    Note("Zrcadlový pohled hned ukáže křivé oči a nakloněné postavy. Otočí se jen pohled, kreslit můžeš dál.")
    H3("Světlo a stín")
    Pills(LOOKS, s.look) { s.showLook(it) }
    Note("Když obraz drží i černobíle nebo ve třech tónech, má dobře rozvržené světlo.")
    H3("Jak to vidí barvoslepí")
    Pills(BLIND, s.look) { s.showLook(if (it == s.look) "none" else it) }
}

// ---------- Nastavení ----------
private val BUTTONS = listOf("eraser" to "Guma", "pick" to "Kapátko", "select" to "Výběr")

@Composable
fun SettingsPanel(s: DrawSession, d: DrawState) {
    val o = d.settings
    val curve = o.getDouble("curve")
    Range("Citlivost na tlak", curve, if (curve < -0.15) "lehká ruka" else if (curve > 0.15) "těžká ruka" else "vyvážená", -1.0, 1.0, 0.05) { s.set("curve", it) }
    H3("Tlačítko na peru")
    Pills(BUTTONS, o.getString("penButton")) { s.set("penButton", it) }
    Note("Platí pro S Pen, Wacom a další pera s bočním tlačítkem. Guma na druhém konci pera gumuje vždy.")
    Toggle("Kreslit prstem", if (d.penSeen) "Teď kreslí jen pero, prst posouvá plátno" else "Vypne se samo, jakmile použiješ pero", if (o.isNull("fingerDraws")) !d.penSeen else o.getBoolean("fingerDraws")) { s.set("fingerDraws", it) }
    Toggle("Podržením narovnat tvar", "Nakresli čáru, kruh nebo obdélník a na konci chvíli počkej", o.getBoolean("holdShapes")) { s.set("holdShapes", it) }
    Toggle("Stejná tloušťka při přiblížení", "Štětec se nezvětšuje s plátnem", o.getBoolean("screenSize")) { s.set("screenSize", it) }
    Toggle("Kreslím levou rukou", "Kolo nástrojů se přesune doprava", o.getBoolean("leftHanded")) { s.set("leftHanded", it) }
    H3("Gesta")
    Keys("Dva prsty" to "posun, přiblížení a otočení", "Ťuknutí dvěma prsty" to "krok zpět", "Ťuknutí třemi prsty" to "krok vpřed", "Podržení prstu" to "kapátko (když kreslíš perem)")
    H3("Klávesy")
    Keys(*TOOLS.map { "${it.key}" to it.label }.toTypedArray(), "[ ]" to "velikost", "I" to "kapátko", "H" to "zrcadlo", "0" to "celá kresba", "mezerník" to "posun myší", "Ctrl + Z" to "krok zpět")
}

@Composable
private fun Keys(vararg rows: Pair<String, String>) = Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    rows.forEach { (k, v) ->
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Txt(k, Modifier.width(132.dp), size = 14.sp, weight = FontWeight.SemiBold)
            Txt(v, Modifier.weight(1f), color = C.now.soft, size = 14.sp)
        }
    }
}

// ---------- Předchozí verze ----------
@Composable
fun VersionsPanel(s: DrawSession) {
    val list = remember { s.versions() }
    val format = remember { DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT, Locale.forLanguageTag("cs")) }
    Note("Průběžné verze se ukládají v tomhle zařízení, nejvýš jednou za pět minut. Obnovení jde vzít krokem zpět.")
    if (list.isEmpty()) Txt("Zatím tu žádná není.")
    Column {
        list.forEach { at ->
            Rule()
            Row(Modifier.fillMaxWidth().heightIn(min = 52.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Txt(format.format(Date(at)))
                Link("Obnovit") { s.restore(at) }
            }
        }
    }
}

// ---------- Kresba ----------
@Composable
fun MorePanel(s: DrawSession, onNew: () -> Unit) {
    val insert = rememberLauncherForActivityResult(PickVisualMedia()) { it?.let(s::insert) }
    val reference = rememberLauncherForActivityResult(PickVisualMedia()) { it?.let(s::openReference) }
    val images = PickVisualMediaRequest(PickVisualMedia.ImageOnly)
    Column {
        MenuRow(Ic.Image, "Vložit obrázek do kresby") { insert.launch(images) }
        MenuRow(Ic.Look, "Otevřít předlohu vedle plátna") { reference.launch(images) }
        MenuRow(Ic.Undo, "Předchozí verze") { s.panel = Panel.Versions }
        MenuRow(Ic.Settings, "Pero, gesta a nastavení") { s.panel = Panel.Settings }
        MenuRow(Ic.Plus, "Nová kresba", onNew)
    }
    Txt("Skica na čas", size = 14.sp, weight = FontWeight.SemiBold)
    Wrap { listOf(1, 2, 5, 10, 25).forEach { m -> Chip("$m min") { s.timer = m; s.panel = null } } }
}

@Composable
fun MenuRow(icon: Ic, text: String, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable(role = Role.Button, onClick = onClick), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
        Icon(icon)
        Txt(text, weight = FontWeight.Medium)
    }
    Rule()
}
