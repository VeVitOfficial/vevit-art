package art.vevit.atelier.ui

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import art.vevit.atelier.App
import art.vevit.atelier.data.Entry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/** Seznam kreseb: úvodní obrazovka aplikace. */
@Composable
fun DrawingsScreen(app: App, onOpen: (String?) -> Unit, onSignIn: () -> Unit, onWeb: (String) -> Unit) {
    val lib = app.library
    val list = lib.list
    val insets = WindowInsets.safeDrawing.asPaddingValues()
    val dir = LocalLayoutDirection.current
    BoxWithConstraints(Modifier.fillMaxSize().background(C.now.paper)) {
        val side = if (maxWidth >= 720.dp) 40.dp else 20.dp
        LazyVerticalGrid(
            GridCells.Adaptive(if (maxWidth >= 720.dp) 200.dp else 148.dp), Modifier.fillMaxSize(),
            contentPadding = PaddingValues(insets.calculateStartPadding(dir) + side, insets.calculateTopPadding() + 24.dp, insets.calculateEndPadding(dir) + side, insets.calculateBottomPadding() + 32.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                        Title("Kresby", 34.sp)
                        Button("Nová kresba", Ic.Plus) { onOpen(null) }
                    }
                    Account(app, onSignIn)
                    lib.note?.let { Note(it) }
                    if (list == null) Txt("Načítám kresby…", color = C.now.soft)
                    else if (list.isEmpty()) Txt("Zatím tu nic není. Otevři prázdné plátno a začni třeba jednou čárou.", color = C.now.soft)
                }
            }
            items(list.orEmpty(), key = { it.id }) { Card(app, it, onOpen) }
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column {
                    Rule()
                    Txt("Zbytek Ateliéru je zatím na webu", Modifier.padding(top = 20.dp, bottom = 8.dp), color = C.now.soft, size = 14.sp)
                    Wrap {
                        Chip("Komunita", Ic.Chat) { onWeb("/atelier/komunita") }
                        Chip("Portfolio", Ic.Portfolio) { onWeb("/atelier/portfolio") }
                        Chip("Zákulisí", Ic.Book) { onWeb("/atelier/zakulisi") }
                    }
                }
            }
        }
    }
}

@Composable
private fun Account(app: App, onSignIn: () -> Unit) {
    val user = app.account.user
    var leaving by remember { mutableStateOf(false) }
    when {
        user == null -> Column(Modifier.fillMaxWidth().background(C.now.deep, Shape).padding(16.dp), Arrangement.spacedBy(10.dp)) {
            Txt("Kreslit můžeš hned. S VeVit účtem se kresby zálohují a uvidíš je i na webu a v dalších zařízeních.")
            Button("Přihlásit se", ghost = true, onClick = onSignIn)
        }
        app.account.expired -> Column(Modifier.fillMaxWidth().background(C.now.deep, Shape).padding(16.dp), Arrangement.spacedBy(10.dp)) {
            Txt("Přihlášení vypršelo. Kresby se ukládají jen do zařízení, po přihlášení se samy odešlou.")
            Button("Přihlásit se znovu", ghost = true, onClick = onSignIn)
        }
        leaving -> Wrap {
            Txt("Odhlásit? Kresby v zařízení zůstanou a ukážou se po přihlášení.", size = 14.sp)
            Link("Odhlásit") { leaving = false; app.account.signOut(); app.library.load() }
            Link("Nechat") { leaving = false }
        }
        else -> Row(verticalAlignment = Alignment.CenterVertically) {
            Txt("Přihlášený účet: ${user.artist}", Modifier.weight(1f, fill = false).padding(end = 12.dp), color = C.now.soft, size = 14.sp)
            Link("Odhlásit") { leaving = true }
        }
    }
}

@Composable
private fun Card(app: App, e: Entry, onOpen: (String?) -> Unit) {
    var asking by remember { mutableStateOf(false) }
    val format = remember { DateFormat.getDateInstance(DateFormat.MEDIUM, Locale.forLanguageTag("cs")) }
    val thumb by produceState<ImageBitmap?>(null, e.id, e.updated, e.thumb) {
        value = withContext(Dispatchers.IO) {
            val bytes = app.store.thumb(e.id).takeIf { it.isFile }?.readBytes() ?: e.thumb?.substringAfter("base64,")?.let { runCatching { Base64.decode(it, Base64.DEFAULT) }.getOrNull() }
            bytes?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }?.asImageBitmap()
        }
    }
    Column {
        Box(
            Modifier.fillMaxWidth().aspectRatio(4f / 3).background(if (thumb == null) C.now.deep else Color.White).border(1.dp, C.now.rule)
                .clickable(onClickLabel = "Otevřít ${e.title}", role = Role.Button) { onOpen(e.id) },
            Alignment.Center,
        ) { thumb?.let { Image(it, null, Modifier.fillMaxSize().padding(1.dp), contentScale = ContentScale.Fit) } ?: Icon(Ic.Draw, C.now.faint, 28.dp) }
        if (asking) Column {
            Txt("Smazat natrvalo?", Modifier.padding(top = 10.dp), size = 14.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Link("Smazat", C.now.danger) { asking = false; app.library.remove(e) }
                Link("Nechat") { asking = false }
            }
        } else Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).padding(top = 10.dp)) {
                Txt(e.title, weight = FontWeight.SemiBold, max = 2)
                Txt("${format.format(Date(e.updated))} · ${e.where.text}", color = C.now.faint, size = 13.sp)
            }
            IconBtn(Ic.Trash, "Smazat ${e.title}", size = 18, tint = C.now.faint) { asking = true }
        }
    }
}
