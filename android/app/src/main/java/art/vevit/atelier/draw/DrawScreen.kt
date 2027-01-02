package art.vevit.atelier.draw

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import art.vevit.atelier.App
import art.vevit.atelier.core.DrawState
import art.vevit.atelier.ui.Button
import art.vevit.atelier.ui.C
import art.vevit.atelier.ui.Dot
import art.vevit.atelier.ui.Ic
import art.vevit.atelier.ui.IconBtn
import art.vevit.atelier.ui.Input
import art.vevit.atelier.ui.Link
import art.vevit.atelier.ui.LocalText
import art.vevit.atelier.ui.Shape
import art.vevit.atelier.ui.TextBtn
import art.vevit.atelier.ui.Title
import art.vevit.atelier.ui.Txt
import art.vevit.atelier.ui.solid
import art.vevit.atelier.ui.surface
import kotlinx.coroutines.delay

/** Ovládání nad plátnem. Samotné plátno je [CanvasHost] pod ním. */
@Composable
fun DrawScreen(app: App, s: DrawSession, onBack: () -> Unit, onNew: () -> Unit) {
    val fatal = s.fatal
    val d = s.state
    BackHandler { if (s.panel != null) s.panel = null else onBack() }
    when {
        fatal != null -> Column(Modifier.fillMaxSize().background(C.now.paper).padding(24.dp), Arrangement.spacedBy(16.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            Txt(fatal)
            Button("Zpět na kresby", onClick = onBack)
        }
        d == null -> Box(Modifier.fillMaxSize().background(C.now.paper), Alignment.Center) { Txt("Otevírám plátno…", color = C.now.soft) }
        else -> BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().padding(8.dp)) {
            Workspace(app, s, d, maxWidth.value >= 700, maxWidth.value, maxHeight.value, onBack, onNew)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BoxScope.Workspace(app: App, s: DrawSession, d: DrawState, wide: Boolean, w: Float, h: Float, onBack: () -> Unit, onNew: () -> Unit) {
    val left = d.settings.getBoolean("leftHanded")
    val twoRows = w < 620
    val under = if (twoRows) 104.dp else 56.dp

    FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Arrangement.spacedBy(6.dp)) {
        Row(Modifier.shadow(6.dp).surface().solid(), verticalAlignment = Alignment.CenterVertically) {
            IconBtn(Ic.Back, "Zpět na kresby", onClick = onBack)
            var title by remember(d.title) { mutableStateOf(d.title) }
            Input(title, { title = it }, Modifier.width(if (w > 900) 200.dp else 130.dp), "Název kresby", 120, plain = true, weight = FontWeight.SemiBold, onFocus = { s.typing = it }) {
                val t = title.trim().ifEmpty { "Bez názvu" }
                title = t
                if (t != d.title) s.run("title", "title" to t)
            }
            Txt(s.saving.text, Modifier.padding(start = 4.dp, end = 12.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = if (s.saving == Saving.Error) C.now.danger else C.now.faint, size = 12.sp, max = 1)
        }
        Row(Modifier.shadow(6.dp).surface().solid()) {
            IconBtn(Ic.Undo, "Krok zpět", enabled = d.canUndo) { s.run("undo") }
            IconBtn(Ic.Redo, "Krok vpřed", enabled = d.canRedo) { s.run("redo") }
            IconBtn(Ic.Look, "Kontrola obrazu", s.panel == Panel.Look || s.look != "none" || d.flip) { s.toggle(Panel.Look) }
            IconBtn(Ic.Guides, "Vodítka a symetrie", s.panel == Panel.Guides || d.guide != "none" || d.symmetry != "none") { s.toggle(Panel.Guides) }
            IconBtn(Ic.Layers, "Vrstvy", s.panel == Panel.Layers) { s.toggle(Panel.Layers) }
            IconBtn(Ic.Send, "Uložit a sdílet", s.panel == Panel.Export) { s.toggle(Panel.Export) }
            IconBtn(Ic.More, "Další", s.panel == Panel.More) { s.toggle(Panel.More) }
        }
    }

    if (d.pickMode) Dark(Modifier.align(Alignment.TopCenter).padding(top = under)) {
        Txt("Ťukni na barvu v kresbě.")
        Link("Zrušit") { s.run("pickMode", "on" to false) }
    }
    if (d.tool == "select" && d.selected > 0) Selection(s, d, Modifier.align(Alignment.TopCenter).padding(top = under))

    Box(Modifier.align(if (left) Alignment.BottomEnd else Alignment.BottomStart)) {
        if (s.wheel) ToolWheel(
            if (wide) 252.dp else 216.dp, d.tool, d.color, d.setting(d.tool), left,
            onTool = { s.run("tool", "tool" to it); if (s.panel == Panel.Color) s.panel = null },
            onSetting = { s.set(d.tool, it) }, onColor = { s.toggle(Panel.Color) }, onOptions = { s.toggle(Panel.Tool) }, onCollapse = { s.wheel = false },
        ) else MiniWheel(d.tool, d.color) { s.wheel = true }
    }

    s.timer?.let { m -> Box(Modifier.align(if (left) Alignment.BottomStart else Alignment.BottomEnd)) { key(m) { SketchTimer(m) { s.timer = null } } } }
    s.reference?.let { ReferenceWindow(it, w.dp, { c -> s.run("color", "color" to c) }) { s.reference = null } }

    s.panel?.let { p ->
        val place = if (wide) Modifier.align(Alignment.TopEnd).padding(top = 52.dp).width(344.dp).heightIn(max = (h - 52).dp)
        else Modifier.align(Alignment.BottomCenter).fillMaxWidth().heightIn(max = minOf(h * 0.58f, 560f).dp)
        Column(place.imePadding().shadow(8.dp).surface().solid()) {
            Row(Modifier.fillMaxWidth().padding(start = 18.dp, top = 4.dp, end = 6.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Title(if (p == Panel.Tool) tool(d.tool).label else p.title)
                IconBtn(Ic.Close, "Zavřít", size = 18) { s.panel = null }
            }
            key(p) {
                Column(Modifier.verticalScroll(rememberScrollState()).padding(start = 18.dp, top = 6.dp, end = 18.dp, bottom = 20.dp), Arrangement.spacedBy(12.dp)) {
                    when (p) {
                        Panel.Color -> ColorPanel(app, s)
                        Panel.Tool -> ToolPanel(s, d)
                        Panel.Layers -> LayersPanel(s, d)
                        Panel.Guides -> GuidesPanel(s, d)
                        Panel.Look -> LookPanel(s, d)
                        Panel.More -> MorePanel(s, onNew)
                        Panel.Export -> ExportPanel(app, s, d)
                        Panel.Settings -> SettingsPanel(s, d)
                        Panel.Versions -> VersionsPanel(s)
                    }
                }
            }
        }
    }

    s.toast?.let { text ->
        LaunchedEffect(text) {
            // Čas běží, až když je zpráva opravdu vidět; na pozadí se snímky nekreslí.
            repeat(2) { withFrameMillis {} }
            delay(4500)
            s.toast = null
        }
        Dark(Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp)) { Txt(text, Modifier.padding(vertical = 10.dp).semantics { liveRegion = LiveRegionMode.Polite }) }
    }
}

@Composable
private fun Dark(modifier: Modifier, content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalText provides LocalText.current.copy(color = C.now.paper)) {
        Row(modifier.widthIn(max = 520.dp).shadow(8.dp).clip(Shape).background(C.now.ink).padding(horizontal = 16.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) { content() }
    }
}

@Composable
private fun Selection(s: DrawSession, d: DrawState, modifier: Modifier) {
    Row(modifier.shadow(8.dp).surface().solid().horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically) {
        Txt("${d.selected}", Modifier.padding(start = 14.dp), size = 14.sp, weight = FontWeight.SemiBold)
        Box(
            Modifier.padding(4.dp).clip(Shape).clickable(role = Role.Button) { s.run("recolorSelected") }.semantics { contentDescription = "Přebarvit na aktuální barvu" }.padding(9.dp),
        ) { Dot(d.color) }
        TextBtn("−", "Ztenčit čáry") { s.run("scaleSelectedSize", "by" to 1 / 1.2) }
        TextBtn("+", "Zesílit čáry") { s.run("scaleSelectedSize", "by" to 1.2) }
        IconBtn(Ic.Copy, "Zdvojit", size = 20) { s.run("duplicateSelected") }
        IconBtn(Ic.Palette, "Vybrat všechny tahy stejné barvy", size = 20) { s.run("selectSameColor") }
        IconBtn(Ic.Layers, "Přesunout do vrstvy ${d.active.name}", size = 20) { s.run("selectedToLayer") }
        IconBtn(Ic.Trash, "Smazat výběr", size = 20) { s.run("deleteSelected") }
    }
}
