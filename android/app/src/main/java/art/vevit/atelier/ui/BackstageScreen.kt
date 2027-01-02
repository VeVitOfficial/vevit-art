package art.vevit.atelier.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import art.vevit.atelier.App
import art.vevit.atelier.core.Core
import art.vevit.atelier.data.Backstage
import art.vevit.atelier.data.Guide
import art.vevit.atelier.data.Tip
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/** Zákulisí: návody, tipy a formulář na vlastní tip. Naposledy načtené jde číst i bez internetu. */
@Composable
fun BackstageScreen(app: App, b: Backstage, onWeb: (String) -> Unit) {
    LaunchedEffect(b) { b.load() }
    val list = rememberLazyListState()
    val guides = b.guides
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val side = ((maxWidth - 760.dp) / 2).coerceAtLeast(20.dp)
        val open = b.slug?.let { s -> guides?.find { it.slug == s } }
        when {
            b.slug != null && (open != null || guides != null || b.error != null) -> {
                BackHandler { b.slug = null }
                if (open != null) key(open.slug) { Reader(b, open, side, onWeb) }
                else Column(Modifier.padding(side, 24.dp), Arrangement.spacedBy(16.dp)) {
                    Txt("Tenhle návod tu není. Možná ho tým zrovna upravuje.", size = 17.sp)
                    Wrap { Chip("Zpět do Zákulisí") { b.slug = null } }
                }
            }
            guides == null -> Column(Modifier.padding(side, 24.dp), Arrangement.spacedBy(16.dp)) {
                val scope = rememberCoroutineScope()
                Title("Zákulisí", 34.sp)
                if (b.error == null) Txt("Načítám návody…", color = C.now.soft)
                else {
                    Alert(b.error ?: "")
                    Wrap { Chip("Zkusit znovu") { scope.launch { b.load() } } }
                }
            }
            else -> Overview(app, b, guides, list, side, onWeb)
        }
    }
}

@Composable
private fun Overview(app: App, b: Backstage, guides: List<Guide>, list: LazyListState, side: Dp, onWeb: (String) -> Unit) {
    val c = C.now
    var q by rememberSaveable { mutableStateOf("") }
    var topic by rememberSaveable { mutableStateOf<String?>(null) }
    var discipline by rememberSaveable { mutableStateOf("") }
    var saved by rememberSaveable { mutableStateOf(false) }
    val shown = remember(guides, topic, discipline, saved, q) { Backstage.filter(guides, topic, discipline, saved, q) }
    val tips = remember(b.tips, topic, discipline, saved, q) { if (saved) emptyList() else Backstage.filterTips(b.tips, topic, discipline, q) }
    val scope = rememberCoroutineScope()
    LazyColumn(Modifier.fillMaxSize(), list, PaddingValues(side, 24.dp, side, 40.dp)) {
        item("záhlaví") {
            Row(Modifier.fillMaxWidth().padding(bottom = 16.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Title("Zákulisí", 34.sp)
                if (app.account.user?.admin == true) Chip("Správa") { onWeb("/zakulisi/sprava") }
            }
        }
        item("výběr") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(q, { q = it }, Modifier.fillMaxWidth(), "Hledat v návodech a tipech", hint = "Hledat v návodech a tipech")
                Select("Obor", listOf("" to "Všechny obory") + b.disciplines, discipline, Modifier.fillMaxWidth()) { discipline = it }
                Wrap {
                    Chip("Vše", pressed = topic == null && !saved, height = 40, strong = false) { topic = null; saved = false }
                    Chip("Uložené", pressed = saved, height = 40, strong = false) { saved = !saved }
                    b.topics.forEach { (id, label) -> Chip(label, pressed = topic == id, height = 40, strong = false) { topic = if (topic == id) null else id } }
                }
                b.error?.let { Alert(it) }
            }
        }
        item("návody") {
            val all = guides.filter { !it.draft }
            Row(Modifier.fillMaxWidth().padding(top = 32.dp, bottom = 8.dp), Arrangement.SpaceBetween, Alignment.Bottom) {
                Title("Návody", 26.sp)
                if (all.isNotEmpty()) Txt("přečteno ${all.count { it.read }} z ${all.size}", color = c.soft, size = 14.sp)
            }
            if (shown.isEmpty()) Txt(if (guides.isEmpty()) "Návody se právě chystají." else "Tomuhle výběru nic neodpovídá.", color = c.soft)
        }
        items(shown, { it.id }) { GuideRow(b, it) }
        if (tips.isNotEmpty()) {
            item("tipy") { Box(Modifier.padding(top = 36.dp, bottom = 8.dp)) { Title("Tipy od umělců", 26.sp) } }
            items(tips, { "tip ${it.id}" }) { TipRow(it) }
        }
        item("formulář") { TipForm(b) }
    }
}

@Composable
private fun GuideRow(b: Backstage, g: Guide) = Column {
    val c = C.now
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
        Column(Modifier.weight(1f).clickable(role = Role.Button) { b.slug = g.slug }.padding(vertical = 14.dp), Arrangement.spacedBy(3.dp)) {
            Txt(g.title, color = if (g.read) c.soft else c.ink, size = 17.sp, weight = FontWeight.SemiBold)
            Txt(g.summary, color = c.soft)
            Txt(listOfNotNull("${g.topicLabel}, ${g.forWhom.lowercase()}", "${g.minutes} min", if (g.read) "přečteno" else null, if (g.draft) "koncept" else null).joinToString(" · "), color = c.faint, size = 13.sp)
        }
        Box(Modifier.padding(top = 6.dp)) { Saved(b, g) }
    }
    Rule()
}

@Composable
private fun Saved(b: Backstage, g: Guide) = IconBtn(Ic.Star, if (g.saved) "Odebrat z uložených: ${g.title}" else "Uložit na později: ${g.title}", g.saved) { b.save(g) }

@Composable
private fun TipRow(t: Tip) = Column(Modifier.padding(vertical = 14.dp), Arrangement.spacedBy(6.dp)) {
    Txt("„${t.body}“", size = 18.sp, style = LocalText.current.copy(fontFamily = Serif))
    Txt("${t.author} · ${t.forWhom} · ${t.topicLabel}", color = C.now.soft, size = 13.sp)
}

@Composable
private fun TipForm(b: Backstage) {
    val scope = rememberCoroutineScope()
    var body by rememberSaveable { mutableStateOf("") }
    var discipline by rememberSaveable { mutableStateOf("all") }
    var topic by rememberSaveable { mutableStateOf(b.topics.firstOrNull()?.first ?: "") }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    val length = body.trim().length
    Column(Modifier.padding(top = 40.dp), Arrangement.spacedBy(16.dp)) {
        Title("Poraď ostatním", 26.sp)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Field("Obor", Modifier.weight(1f)) { Select("Obor tipu", listOf("all" to "Všechny obory") + b.disciplines, discipline) { discipline = it } }
            Field("Téma", Modifier.weight(1f)) { Select("Téma tipu", b.topics, topic) { topic = it } }
        }
        Field("Tip", hint = "$length / $TIP. Zobrazí se pod tvým uměleckým jménem, až ho projde tým.", error = if (length > TIP) "$length / $TIP, zkrať ho prosím." else null) {
            Input(
                body, { body = it; status = null }, Modifier.fillMaxWidth(), "Tip", 4000, lines = 4, bad = length > TIP,
                hint = "Například: Originály nikam nenahrávej, na sítě dávej jen zmenšené verze s vodoznakem.",
            )
        }
        Wrap {
            Button(if (busy) "Odesílám…" else "Poslat ke schválení", enabled = !busy && length in 1..TIP) {
                busy = true
                scope.launch {
                    val error = b.suggest(body, discipline, topic)
                    if (error == null) body = ""
                    status = (error == null) to (error ?: "Díky! Tip jsme dostali, po schválení ho uvidí ostatní.")
                    busy = false
                }
            }
        }
        status?.let { Txt(it.second, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = if (it.first) C.now.accent else C.now.danger) }
        if (b.mine.isNotEmpty()) Column {
            H3("Tvoje tipy")
            b.mine.forEach { t ->
                Column(Modifier.padding(vertical = 12.dp)) {
                    Txt(t.body)
                    Txt(t.status, color = C.now.faint, size = 13.sp)
                }
                Rule()
            }
        }
    }
}

private const val TIP = 400

// ---------- Návod ----------
@Composable
private fun Reader(b: Backstage, g: Guide, side: Dp, onWeb: (String) -> Unit) {
    val c = C.now
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val blocks = remember(g.text) { JSONArray(Core.markdown(g.text) ?: "[]").objects() }
    val toc = remember(blocks) { blocks.withIndex().filter { it.value.getString("t") == "h" && it.value.getInt("level") == 2 }.map { it.index to plain(it.value) } }
    var contents by rememberSaveable { mutableStateOf(false) }
    // Přečtený je, kdo dojde na konec.
    LaunchedEffect(g.id) {
        snapshotFlow { list.layoutInfo.run { totalItemsCount > 0 && visibleItemsInfo.lastOrNull()?.index == totalItemsCount - 1 } }.first { it }
        b.read(g)
    }
    Column(Modifier.fillMaxSize()) {
        Top("Zákulisí", { b.slug = null }) { Saved(b, g) }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), list, PaddingValues(side, 20.dp, side, 40.dp)) {
            item {
                Column(Modifier.padding(bottom = 20.dp), Arrangement.spacedBy(12.dp)) {
                    Title(g.title, 32.sp)
                    Txt(g.summary, size = 18.sp)
                    Txt("${g.topicLabel}, ${g.forWhom.lowercase()} · ${g.author} · ${g.minutes} min", color = c.soft, size = 14.sp)
                    if (toc.size > 2) Column {
                        Rule()
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button) { contents = !contents }.semantics { stateDescription = if (contents) "rozbaleno" else "sbaleno" },
                            Arrangement.SpaceBetween, Alignment.CenterVertically,
                        ) {
                            Txt("Obsah", weight = FontWeight.SemiBold)
                            Icon(if (contents) Ic.Up else Ic.Down, c.soft, 16.dp)
                        }
                        if (contents) toc.forEachIndexed { i, (at, text) ->
                            Box(Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable(role = Role.Button) { scope.launch { list.animateScrollToItem(at + 1) } }, Alignment.CenterStart) { Txt("${i + 1}. $text") }
                        }
                        Rule()
                    }
                }
            }
            itemsIndexed(blocks) { i, block -> Box(Modifier.padding(top = if (i == 0) 0.dp else gap(block))) { Block(block, onWeb) } }
            item {
                Row(Modifier.fillMaxWidth().padding(top = 32.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
                    Chip(if (g.saved) "Uloženo" else "Uložit na později", Ic.Star, g.saved) { b.save(g) }
                    if (g.read) Txt("Přečteno", color = c.soft)
                }
            }
        }
    }
}

private fun JSONArray.objects() = List(length()) { getJSONObject(it) }
private val JSONObject.kids get() = optJSONArray("c")?.objects().orEmpty()
private fun plain(o: JSONObject): String = o.optString("v") + o.kids.joinToString("") { plain(it) }

private fun gap(o: JSONObject): Dp = if (o.getString("t") != "h") 14.dp else if (o.getInt("level") == 2) 36.dp else 26.dp

@Composable
private fun Block(o: JSONObject, onWeb: (String) -> Unit) {
    val c = C.now
    when (o.getString("t")) {
        "h" -> Title(plain(o), if (o.getInt("level") == 2) 26.sp else if (o.getInt("level") == 3) 21.sp else 18.sp)
        "p" -> Rich(o.kids, onWeb)
        "hr" -> Rule()
        "pre" -> Box(Modifier.fillMaxWidth().background(c.deep).horizontalScroll(rememberScrollState()).padding(16.dp, 14.dp)) {
            BasicText(plain(o).trimEnd('\n'), style = LocalText.current.copy(fontFamily = FontFamily.Monospace, fontSize = 14.sp))
        }
        "quote" -> Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).background(c.deep)) {
            Box(Modifier.width(3.dp).fillMaxHeight().background(c.accent))
            Column(Modifier.padding(20.dp, 16.dp), Arrangement.spacedBy(10.dp)) { o.kids.forEach { if (it.getString("t") == "p") Rich(it.kids, onWeb, quote = true) else Block(it, onWeb) } }
        }
        "ul", "ol" -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            o.kids.forEachIndexed { i, li ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Txt(if (o.has("start")) "${o.getInt("start") + i}." else "•", Modifier.widthIn(min = 16.dp), color = c.faint, size = 17.sp, line = 27.sp)
                    Column(Modifier.weight(1f), Arrangement.spacedBy(6.dp)) { li.kids.forEach { Block(it, onWeb) } }
                }
            }
        }
    }
}

@Composable
private fun Rich(list: List<JSONObject>, onWeb: (String) -> Unit, quote: Boolean = false) {
    val c = C.now
    val text = remember(list, c) {
        fun AnnotatedString.Builder.add(o: JSONObject) {
            when (o.getString("t")) {
                "text" -> append(o.getString("v"))
                "code" -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = c.deep, fontSize = 0.9.em)) { append(o.getString("v")) }
                "br" -> append("\n")
                "b" -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = c.ink)) { o.kids.forEach { add(it) } }
                "i" -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { o.kids.forEach { add(it) } }
                "a" -> withLink(LinkAnnotation.Clickable("odkaz", TextLinkStyles(SpanStyle(color = c.ink, fontWeight = FontWeight.SemiBold, textDecoration = TextDecoration.Underline))) { onWeb(o.getString("href")) }) { o.kids.forEach { add(it) } }
                else -> o.kids.forEach { add(it) }
            }
        }
        buildAnnotatedString { list.forEach { add(it) } }
    }
    val body = LocalText.current
    BasicText(text, style = if (quote) body.copy(fontFamily = Serif, fontSize = 19.sp, lineHeight = 27.sp) else body.copy(color = c.soft, fontSize = 17.sp, lineHeight = 27.sp))
}
