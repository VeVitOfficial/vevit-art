package art.vevit.atelier.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import art.vevit.atelier.App
import art.vevit.atelier.Tab
import art.vevit.atelier.data.Portfolio
import art.vevit.atelier.data.Portfolio.State
import art.vevit.atelier.draw.Pictures
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Textová pole portfolia: cesta, popisek, limit ze serveru, počet řádků, nápověda. */
private class TextField(val path: String, val label: String, val limit: String, val lines: Int = 1, val hint: String? = null, val url: Boolean = false)

private val INTRO = listOf(
    TextField("name", "Jméno", "name"), TextField("tagline", "Čím jsi", "tagline", hint = "Krátký štítek v úvodu, třeba Ilustrátorka."), TextField("intro", "Úvodní text", "intro", 5),
)
private val ABOUT = listOf(
    TextField("aboutHeading", "Nadpis O mně", "heading"), TextField("aboutText", "Text O mně", "aboutText", 5, "Odstavce odděl prázdným řádkem."),
    TextField("aboutHighlight", "Zvýrazněná věta", "aboutHighlight"), TextField("inspirations", "Inspirace", "inspirations"),
)
private val CONTACT = listOf(
    TextField("contactHeading", "Nadpis kontaktu", "heading"), TextField("contactText", "Text u kontaktu", "contactText", 5),
    TextField("contactInstagram", "Instagram pro zprávy", "url", hint = "Celý odkaz včetně https://", url = true),
)
private val EXPERIENCES = TextField("experiencesHeading", "Nadpis zkušeností", "heading")

/** Úprava vlastního portfolia, stejná pole jako na webu. Zveřejní se až uložením. */
@Composable
fun PortfolioScreen(app: App, p: Portfolio, onWeb: (String) -> Unit) {
    LaunchedEffect(p) { p.load() }
    val scope = rememberCoroutineScope()
    if (p.state != State.Ready) return Column(Modifier.fillMaxSize().padding(20.dp, 24.dp).widthIn(max = 560.dp), Arrangement.spacedBy(16.dp)) {
        Title("Portfolio", 34.sp)
        when (p.state) {
            State.Loading -> Txt("Načítám portfolio…", color = C.now.soft)
            State.Failed -> {
                Alert(p.error ?: "Portfolio se nepodařilo načíst.")
                Wrap { Chip("Zkusit znovu") { scope.launch { p.load() } } }
            }
            else -> {
                Txt("Portfolio ještě nemáš zveřejněné. Vzhled ti připraví tým VeVit Art po přijetí přihlášky, obsah pak budeš upravovat tady.", size = 17.sp)
                Txt("Mezitím můžeš kreslit a hotové věci sbírat v Kresbách. Čekáš už dlouho? Napiš na info@vevit.art.", color = C.now.soft)
                Wrap { Chip("Otevřít kresby", Ic.Draw) { app.tab = Tab.Drawings } }
            }
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val side = ((maxWidth - 760.dp) / 2).coerceAtLeast(20.dp)
        val parts = parts(app, p, maxWidth >= 700.dp, onWeb)
        val list = rememberLazyListState()
        // K poli, které server odmítl, se seznam posune sám.
        LaunchedEffect(p.fail) {
            val field = p.fail?.first ?: return@LaunchedEffect
            val i = parts.indexOfLast { part -> part.paths.any { field == it || field.startsWith("$it.") } }
            if (i >= 0) list.animateScrollToItem(i)
        }
        Column(Modifier.fillMaxSize()) {
            LazyColumn(Modifier.weight(1f).fillMaxWidth(), list, PaddingValues(side, 24.dp, side, 32.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) { items(parts, { it.key }) { it.show() } }
            SaveBar(p, side)
        }
    }
}

@Composable
private fun SaveBar(p: Portfolio, side: Dp) {
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    val message = p.message
    Rule()
    Row(Modifier.fillMaxWidth().padding(side, 10.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Txt(
            p.busy ?: message?.second ?: p.error ?: if (p.dirty) "Máš neuložené změny." else "", Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
            color = if (p.busy == null && (message?.first == false || message == null && p.error != null)) C.now.danger else C.now.soft, size = 14.sp,
        )
        if (p.conflict) Button("Načíst uloženou verzi", ghost = true, enabled = p.busy == null) { scope.launch { p.load(fresh = true) } }
        else Button("Uložit", enabled = p.busy == null && p.dirty) { focus.clearFocus(); p.save() }
    }
}

/** Kus seznamu s cestami polí, která obsahuje. Podle nich se najde pole s chybou. */
private class Part(val key: String, val paths: List<String> = listOf(key), val show: @Composable () -> Unit)

@Composable
private fun parts(app: App, p: Portfolio, wide: Boolean, onWeb: (String) -> Unit): List<Part> = buildList {
    fun heading(text: String, note: () -> String? = { null }) = add(Part("# $text") {
        Row(Modifier.fillMaxWidth().padding(top = 20.dp), Arrangement.SpaceBetween, Alignment.Bottom) {
            Title(text, 26.sp)
            note()?.let { Txt(it, color = C.now.soft, size = 14.sp) }
        }
    })
    fun texts(list: List<TextField>) = list.filter { p.has(it.path) }.forEach { f -> add(Part(f.path) { Text(p, f) }) }
    fun single(field: String, label: String) { if (p.has(field)) add(Part(field) { Single(app, p, field, label) }) }

    add(Part("# Portfolio") {
        Column {
            Title("Portfolio", 34.sp)
            Link("Zobrazit na webu") { onWeb("/portfolios/${p.nick}") }
        }
    })
    heading("Úvod")
    texts(INTRO)
    single("heroImage", "Úvodní fotka")

    if (p.has("gallery")) {
        val count = p.count("gallery")
        heading("Galerie") { "${p.count("gallery")} z ${p.limit("gallery")}" }
        add(Part("gallery") { Gallery(app, p) })
        (0 until count).chunked(if (wide) 2 else 1).forEach { row ->
            add(Part("gallery.${row.first()}", row.map { "gallery.$it" }) {
                Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                    row.forEach { i -> Box(Modifier.weight(1f)) { Work(p, i) } }
                    if (wide && row.size == 1) Box(Modifier.weight(1f))
                }
            })
        }
    }
    if (p.has("release")) {
        heading("Písnička")
        add(Part("release") { Release(p) })
    }
    heading("O mně")
    texts(ABOUT)
    single("aboutImage", "Portrét")
    single("bandImage", "Fotka přes celou šířku")

    heading("Zkušenosti")
    texts(listOf(EXPERIENCES))
    repeat(p.count("experiences")) { i ->
        add(Part("experiences.$i") {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(p, TextField("experiences.$i.title", "Co to bylo", "expTitle"), strict = true)
                Text(p, TextField("experiences.$i.text", "Podrobnosti", "expText", 3), strict = true)
                Order(p, "experiences", i, "zkušenost")
                Rule()
            }
        })
    }
    if (p.count("experiences") < p.limit("experiences")) add(Part("+ zkušenost") { Wrap { Chip("Přidat zkušenost", Ic.Plus) { p.push("experiences", JSONObject().put("title", "")) } } })

    heading("Odkazy a kontakt")
    repeat(p.count("links")) { i ->
        add(Part("links.$i") {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Field("Kde") { Select("Kde", p.platforms, p.text("links.$i.platform"), Modifier.fillMaxWidth()) { p.set("links.$i.platform", it) } }
                Text(p, TextField("links.$i.url", "Odkaz", "url", url = true), strict = true)
                Order(p, "links", i, "odkaz")
                Rule()
            }
        })
    }
    if (p.count("links") < p.limit("links")) add(Part("+ odkaz") {
        Wrap { Chip("Přidat odkaz", Ic.Plus) { p.push("links", JSONObject().put("platform", p.platforms.find { it.first == "instagram" }?.first ?: p.platforms.first().first).put("url", "")) } }
    })
    texts(CONTACT)
}

/** Textové pole. Delší text, než se vejde, jde vložit a zkrátit; [strict] ho rovnou ořízne. */
@Composable
private fun Text(p: Portfolio, f: TextField, strict: Boolean = false) {
    val value = p.text(f.path)
    val max = p.limit(f.limit)
    val left = max - value.codePointCount(0, value.length)
    val rest = if (left >= 40 || f.url) null else if (left >= 0) "Zbývá $left znaků." else "O ${-left} znaků víc, než se vejde."
    val error = p.fail?.takeIf { it.first == f.path }?.second
    Field(f.label, hint = listOfNotNull(f.hint, rest).joinToString(" ").ifEmpty { null }, error = error) {
        Input(
            value, { p.set(f.path, it) }, Modifier.fillMaxWidth(), f.label, if (strict || f.url) max else Int.MAX_VALUE, lines = f.lines, bad = error != null,
            hint = if (f.url) "https://" else "", type = if (f.url) KeyboardType.Uri else KeyboardType.Text,
        )
    }
}

@Composable
private fun Alt(p: Portfolio, path: String) {
    val error = p.fail?.takeIf { it.first == "$path.alt" }?.second
    Field("Popis obrázku", error = error) { Input(p.text("$path.alt"), { p.set("$path.alt", it) }, Modifier.fillMaxWidth(), "Popis obrázku", p.limit("alt"), hint = "Co na obrázku je", bad = error != null) }
}

@Composable
private fun Order(p: Portfolio, list: String, i: Int, what: String) = Row {
    IconBtn(Ic.Up, "Posunout $what dopředu", enabled = i > 0, size = 18) { p.move(list, i, -1) }
    IconBtn(Ic.Down, "Posunout $what dozadu", enabled = i < p.count(list) - 1, size = 18) { p.move(list, i, 1) }
    IconBtn(Ic.Trash, "Odebrat $what", size = 18) { p.remove(list, i) }
}

private const val UPLOAD_MAX = 10_000_000
private fun file(app: App, uri: Uri) = suspend { Pictures.forUpload(app, uri, UPLOAD_MAX, 4096) }

@Composable
private fun Single(app: App, p: Portfolio, field: String, label: String) {
    val image = p.image(field)
    val pick = rememberLauncherForActivityResult(PickVisualMedia()) { uri -> if (uri != null) p.upload(listOf(file(app, uri))) { p.single(field, it) } }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        H3(label)
        image?.let {
            RemoteImage(it.url, p.text("$field.alt"), Modifier.heightIn(max = 320.dp).aspectRatio(ratio(it.w, it.h), matchHeightConstraintsFirst = (it.h ?: 0) > (it.w ?: 0)), 1000) { Note("Náhled se nepodařilo načíst.") }
            Alt(p, field)
        }
        Wrap {
            Chip(if (image == null) "Nahrát" else "Vyměnit", Ic.Image, enabled = p.busy == null) { pick.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }
            if (image != null) Chip("Odebrat") { p.set(field, null) }
        }
        p.fail?.takeIf { it.first == field }?.let { Alert(it.second) }
    }
}

private fun ratio(w: Int?, h: Int?) = if (w == null || h == null || w == 0 || h == 0) 1f else (w / h.toFloat()).coerceIn(0.2f, 5f)

@Composable
private fun Gallery(app: App, p: Portfolio) {
    val pick = rememberLauncherForActivityResult(PickMultipleVisualMedia()) { uris ->
        p.upload(uris.take(p.limit("gallery") - p.count("gallery")).map { file(app, it) }) { p.gallery(it) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Wrap {
            Button("Nahrát výtvory", Ic.Plus, enabled = p.busy == null && p.count("gallery") < p.limit("gallery")) {
                pick.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly))
            }
        }
        Note("Klidně víc obrázků najednou. Zmenšíme je a opatříme ochranou proti AI.")
        p.fail?.takeIf { it.first == "gallery" }?.let { Alert(it.second) }
    }
}

@Composable
private fun Work(p: Portfolio, i: Int) {
    val image = p.image("gallery.$i") ?: return
    Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        RemoteImage(image.url, p.text("gallery.$i.alt"), Modifier.size(112.dp), 400, ContentScale.Crop) { Icon(Ic.Image, C.now.faint) }
        Column(Modifier.weight(1f)) {
            Alt(p, "gallery.$i")
            Order(p, "gallery", i, "obrázek")
        }
    }
}

@Composable
private fun Release(p: Portfolio) = Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
    if (!p.exists("release")) return@Column Wrap { Chip("Přidat písničku", Ic.Plus) { p.set("release", JSONObject().put("title", "").put("spotifyUrl", "")) } }
    Text(p, TextField("release.title", "Název", "releaseTitle"), strict = true)
    Text(p, TextField("release.label", "Štítek", "releaseLabel"), strict = true)
    Text(p, TextField("release.spotifyUrl", "Odkaz na skladbu ve Spotify", "url", url = true))
    val previous = p.exists("release.previous")
    if (previous) {
        Text(p, TextField("release.previous.title", "Předchozí skladba", "releaseTitle"), strict = true)
        Text(p, TextField("release.previous.url", "Odkaz na předchozí skladbu", "url", url = true))
    }
    Wrap {
        Chip(if (previous) "Odebrat předchozí skladbu" else "Přidat předchozí skladbu") { p.set("release.previous", if (previous) null else JSONObject().put("title", "").put("url", "")) }
        Chip("Odebrat písničku") { p.set("release", null) }
    }
}
