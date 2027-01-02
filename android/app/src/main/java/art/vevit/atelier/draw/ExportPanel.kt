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
import art.vevit.atelier.core.DocRef
import art.vevit.atelier.core.DrawState
import art.vevit.atelier.ui.Button
import art.vevit.atelier.ui.C
import art.vevit.atelier.ui.H3
import art.vevit.atelier.ui.Ic
import art.vevit.atelier.ui.Note
import art.vevit.atelier.ui.Pills
import art.vevit.atelier.ui.Toggle
import art.vevit.atelier.ui.Txt
import art.vevit.atelier.ui.Wrap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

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
    var mark by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf<String?>(null) }
    var video by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    val artist = app.account.user?.artist ?: "VeVit Ateliér"

    fun run(label: String, mime: String, share: Boolean, make: suspend (DocRef) -> File) {
        busy = label
        video = mime.startsWith("video/")
        message = null
        scope.launch {
            try {
                val doc = s.core?.snapshot() ?: return@launch
                val (file, text) = withContext(Dispatchers.IO) {
                    val f = doc.use { make(it) }
                    f to if (share || !Export.canSave) null else Export.toDevice(context, f, mime)
                }
                if (text == null) Export.share(context, file, mime) else message = true to text
            } catch (e: IOException) {
                message = false to (e.message ?: "Nepovedlo se to.")
            } finally {
                busy = null
            }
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
    val result: @Composable () -> Unit = {
        (busy ?: message?.second)?.let {
            // Zpráva pod tlačítky může být pod okrajem panelu, tak se k ní panel posune.
            val view = remember { BringIntoViewRequester() }
            LaunchedEffect(it) { view.bringIntoView() }
            Txt(
                it, Modifier.fillMaxWidth().bringIntoViewRequester(view).semantics { liveRegion = LiveRegionMode.Polite },
                color = if (busy == null && message?.first == false) C.now.danger else C.now.ink,
            )
        }
    }
    if (!video) result()
    H3("Video postupu")
    Note("Kresba vznikne znovu tah po tahu, rovnou na Reels nebo TikTok. Nahrávat během kreslení nebylo potřeba.")
    Actions(busy == null, film)
    if (video) result()
}

@Composable
private fun Actions(enabled: Boolean, run: (Boolean) -> Unit) = Wrap {
    if (Export.canSave) Button("Uložit", enabled = enabled) { run(false) }
    Button("Sdílet", Ic.Send, ghost = Export.canSave, enabled = enabled) { run(true) }
}
