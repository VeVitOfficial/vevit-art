package art.vevit.atelier.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import art.vevit.atelier.App
import art.vevit.atelier.Tab

/** Rám aplikace: na telefonu lišta dole u palce, na širokém displeji vlevo. Stejně jako na webu. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Shell(app: App, onSignIn: () -> Unit, onWeb: (String) -> Unit) {
    BackHandler(app.tab != Tab.Drawings) { app.tab = Tab.Drawings }
    BoxWithConstraints(Modifier.fillMaxSize().background(C.now.paper)) {
        val wide = maxWidth >= 900.dp
        val typing = WindowInsets.isImeVisible
        // Každá část si pamatuje, kam byla odrolovaná.
        val kept = rememberSaveableStateHolder()
        val page: @Composable (Modifier) -> Unit = { m -> Box(m) { kept.SaveableStateProvider("${app.tab} ${app.account.owner}") { Page(app, onSignIn, onWeb) } } }
        if (wide) Row(Modifier.fillMaxSize().imePadding()) {
            Column(
                Modifier.width(208.dp).fillMaxHeight().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.Start)).verticalScroll(rememberScrollState()).padding(12.dp, 24.dp),
                Arrangement.spacedBy(2.dp),
            ) {
                Row(Modifier.padding(start = 12.dp, bottom = 24.dp)) { Title("VeVit Ateliér", 22.sp) }
                Tab.entries.forEach { t ->
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(Shape).background(if (app.tab == t) C.now.deep else Color.Transparent).tab(app, t).padding(horizontal = 12.dp),
                        Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
                    ) { Label(app, t, 15) }
                }
            }
            Box(Modifier.width(1.dp).fillMaxHeight().background(C.now.rule))
            page(Modifier.weight(1f).fillMaxHeight().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.End)))
        } else Column(Modifier.fillMaxSize().imePadding()) {
            page(Modifier.weight(1f).fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)))
            // Nad klávesnicí by lišta jen brala místo.
            if (!typing) {
                Rule()
                Row(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal))) {
                    Tab.entries.forEach { t ->
                        Column(Modifier.weight(1f).heightIn(min = 58.dp).tab(app, t), Arrangement.spacedBy(2.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) { Label(app, t, 12) }
                    }
                }
            }
        }
    }
}

private fun Modifier.tab(app: App, t: Tab) = clickable(role = Role.Tab) {
    // Druhé klepnutí vrátí na začátek části.
    if (app.tab == t) { app.community?.takeIf { t == Tab.Community }?.back(); app.backstage?.takeIf { t == Tab.Backstage }?.slug = null }
    app.tab = t
}.semantics { selected = app.tab == t }

@Composable
private fun Label(app: App, t: Tab, size: Int) {
    val on = app.tab == t
    val color = if (on) C.now.accent else C.now.soft
    Icon(t.icon, color)
    Txt(t.label, color = color, size = size.sp, weight = if (on) FontWeight.SemiBold else FontWeight.Medium, max = 1)
}

@Composable
private fun Page(app: App, onSignIn: () -> Unit, onWeb: (String) -> Unit) {
    val community = app.community
    val portfolio = app.portfolio
    val backstage = app.backstage
    when {
        app.tab == Tab.Drawings -> DrawingsScreen(app, { app.openDrawing(it) }, onSignIn)
        app.account.user == null || app.account.expired || community == null || portfolio == null || backstage == null -> Gate(app, onSignIn, onWeb)
        app.tab == Tab.Community -> CommunityScreen(app, community, onWeb)
        app.tab == Tab.Portfolio -> PortfolioScreen(app, portfolio, onWeb)
        else -> BackstageScreen(app, backstage, onWeb)
    }
}

/** Části, které bez účtu nejdou. */
@Composable
private fun Gate(app: App, onSignIn: () -> Unit, onWeb: (String) -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp, 24.dp).widthIn(max = 560.dp), Arrangement.spacedBy(16.dp)) {
        Title(app.tab.label, 34.sp)
        Txt(
            when (app.tab) {
                Tab.Community -> "Povídej si s ostatními umělci a ukazuj, na čem pracuješ."
                Tab.Portfolio -> "Uprav si portfolio na webu a přidej do něj hotové kresby."
                else -> "Návody a tipy pro umělce VeVit Art."
            } + if (app.account.expired) " Přihlášení vypršelo, přihlas se prosím znovu." else " Přihlas se VeVit účtem jako na webu.",
            color = C.now.soft, size = 17.sp,
        )
        Wrap { Button("Přihlásit se", onClick = onSignIn) }
        app.library.note?.let { Note(it) }
        if (!app.account.expired) Column {
            Txt("Ještě nejsi v VeVit Art? Přístup dostaneš hned po odeslání přihlášky.", color = C.now.soft, size = 14.sp)
            Link("Podat přihlášku") { onWeb("/stat-se-umelcem") }
        }
    }
}
