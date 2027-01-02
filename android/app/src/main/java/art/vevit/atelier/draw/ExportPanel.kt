package art.vevit.atelier.draw

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import art.vevit.atelier.App
import art.vevit.atelier.Tab
import art.vevit.atelier.core.DocRef
import art.vevit.atelier.core.DrawState
import art.vevit.atelier.data.ApiError
import art.vevit.atelier.data.Kind
import art.vevit.atelier.data.Picture
import art.vevit.atelier.ui.Button
import art.vevit.atelier.ui.C
import art.vevit.atelier.ui.Field
import art.vevit.atelier.ui.H3
import art.vevit.atelier.ui.Ic
import art.vevit.atelier.ui.Input
import art.vevit.atelier.ui.Note
import art.vevit.atelier.ui.Pills
import art.vevit.atelier.ui.Select
import art.vevit.atelier.ui.Toggle
import art.vevit.atelier.ui.Txt
import art.vevit.atelier.ui.Wrap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

private enum class Place { File, Discord, Portfolio, Video }

private val SCALES = listOf(1 to "1×", 2 to "2×", 4 to "4×")

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ExportPanel(app: App, s: DrawSession, d: DrawState) {
    if (d.empty) return Txt("Plátno je zatím prázdné. Jakmile něco nakreslíš, půjde to odsud uložit i sdílet.")
    val context = LocalContext.current
    // Zavřením panelu se rozdělané video zruší.
    val scope = rememberCoroutineScope()
    var format by rememberSaveable { mutableStateOf(Format.Png) }
    var scale by rememberSaveable { mutableStateOf(2) }
    var transparent by rememberSaveable { mutableStateOf(false) }
    var channel by rememberSaveable { mutableStateOf("") }
    var text by rememberSaveable { mutableStateOf("") }
    var shareMark by rememberSaveable { mutableStateOf(true) }
    var mark by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf<String?>(null) }
    // Ke které části patří průběh a výsledek.
    var place by remember { mutableStateOf(Place.File) }
    var message by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    val artist = app.account.user?.artist ?: "VeVit Ateliér"

    fun job(at: Place, label: String, work: suspend (DocRef) -> String?) {
        busy = label
        place = at
        message = null
        scope.launch {
            try {
                message = (s.core?.snapshot() ?: return@launch).use { work(it) }?.let { true to it }
            } catch (e: IOException) {
                message = false to (e.message ?: "Nepovedlo se to.")
            } catch (e: ApiError) {
                message = false to (e.message ?: "Nepovedlo se to.")
            } finally {
                busy = null
            }
        }
    }
    fun run(label: String, mime: String, share: Boolean, make: suspend (DocRef) -> File) {
        job(if (mime.startsWith("video/")) Place.Video else Place.File, label) { doc ->
            val (file, text) = withContext(Dispatchers.IO) {
                val f = make(doc)
                f to if (share || !Export.canSave) null else Export.toDevice(context, f, mime)
            }
            if (text == null) Export.share(context, file, mime)
            text
        }
    }
    val save = { share: Boolean -> run("Připravuji soubor…", format.mime, share) { Export.picture(context, it, d.title, format, scale, transparent, artist, mark) } }
    val film = { share: Boolean ->
        run("Vytvářím video…", "video/mp4", share) { doc -> Export.film(context, doc, d.title, d.layers.sumOf { it.count }) { p -> scope.launch { if (busy != null) busy = "Vytvářím video… $p %" } } }
    }

    H3("Obrázek")
    Pills(Format.entries.map { it to it.label }, format) { format = it }
    if (format != Format.Svg) Pills(SCALES, scale) { scale = it }
    if (format != Format.Psd) Toggle("Průhledné pozadí", checked = transparent) { transparent = it }
    if (format == Format.Png) Toggle("Vodoznak", "© $artist · vevit.art", mark) { mark = it }
    Note(
        when (format) {
            Format.Png -> "Do souboru se zapíše autor a zákaz použití pro trénování AI."
            Format.Psd -> "Otevře se ve Photoshopu, Procreate, Clip Studiu i Kritě."
            Format.Svg -> "Vektor pro tisk v jakékoli velikosti. Zrno tužky se převede na hladký tvar."
        },
    )
    Actions(busy == null, save)
    val result: @Composable (Place) -> Unit = { at ->
        if (place == at) (busy ?: message?.second)?.let {
            // Zpráva pod tlačítky může být pod okrajem panelu, tak se k ní panel posune.
            val view = remember { BringIntoViewRequester() }
            LaunchedEffect(it) { view.bringIntoView() }
            Txt(
                it, Modifier.fillMaxWidth().bringIntoViewRequester(view).semantics { liveRegion = LiveRegionMode.Polite },
                color = if (busy == null && message?.first == false) C.now.danger else C.now.ink,
            )
        }
    }
    result(Place.File)

    val community = app.community
    val portfolio = app.portfolio
    if (!app.account.expired && community != null && portfolio != null) {
        LaunchedEffect(community) { if (community.server == null) community.refresh() }
        LaunchedEffect(portfolio) { portfolio.load() }
        H3("Ukázat na Discordu")
        val channels = community.channels.filter { it.open && it.canWrite && (it.kind == Kind.Text || it.kind == Kind.News) }
        if (channels.isEmpty()) Note(if (community.server == null && community.error == null) "Načítám kanály…" else "Žádný kanál teď není k dispozici.")
        else {
            val to = channels.find { it.id == channel } ?: channels.first()
            Field("Kanál") { Select("Kanál", channels.map { it.id to "# ${it.name}" }, to.id) { channel = it } }
            Field("Vzkaz k obrázku") { Input(text, { text = it }, Modifier.fillMaxWidth(), "Vzkaz k obrázku", 500, hint = "Třeba: co říkáte na světlo?", onFocus = { s.typing = it }) }
            Toggle("S vodoznakem", checked = shareMark) { shareMark = it }
            Wrap {
                Button("Poslat", Ic.Send, enabled = busy == null) {
                    job(Place.Discord, "Posílám na Discord…") { doc ->
                        val image = withContext(Dispatchers.IO) { Export.jpeg(doc, 2048, 3_900_000, if (shareMark) "© $artist · vevit.art" else null) }
                        app.ask { it.form("/api/studio/discord/messages", mapOf("channel" to to.id, "text" to text), Picture(image, "image/jpeg")) }
                        text = ""
                        "Kresba je na Discordu."
                    }
                }
            }
        }
        result(Place.Discord)
        if (portfolio.hasGallery) {
            H3("Do portfolia")
            Note("Kresba se připraví do tvé galerie. Popis doplníš a zveřejníš až na další obrazovce.")
            Wrap {
                Button("Přidat do galerie", Ic.Portfolio, ghost = true, enabled = busy == null) {
                    job(Place.Portfolio, "Nahrávám do portfolia…") { doc ->
                        // Bez vodoznaku: ten přidá server podle nastavení portfolia.
                        val image = withContext(Dispatchers.IO) { Export.jpeg(doc, 2400, 9_500_000, null) }
                        portfolio.add(app.ask { it.portfolioImage(Picture(image, "image/jpeg")) }.put("alt", d.title))
                        app.tab = Tab.Portfolio
                        app.closeDrawing()
                        null
                    }
                }
            }
            result(Place.Portfolio)
        }
    }
    H3("Video postupu")
    Note("Kresba vznikne znovu tah po tahu, rovnou na Reels nebo TikTok. Nahrávat během kreslení nebylo potřeba.")
    Actions(busy == null, film)
    result(Place.Video)
}

@Composable
private fun Actions(enabled: Boolean, run: (Boolean) -> Unit) = Wrap {
    if (Export.canSave) Button("Uložit", enabled = enabled) { run(false) }
    Button("Sdílet", Ic.Send, ghost = Export.canSave, enabled = enabled) { run(true) }
}
