package art.vevit.atelier.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import art.vevit.atelier.App
import art.vevit.atelier.data.ApiError
import art.vevit.atelier.data.Channel
import art.vevit.atelier.data.Chat
import art.vevit.atelier.data.Community
import art.vevit.atelier.data.Group
import art.vevit.atelier.data.Kind
import art.vevit.atelier.data.Post
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.format.DateTimeFormatter

val Kind.icon get() = when (this) {
    Kind.Text -> Ic.Hash; Kind.News -> Ic.Megaphone; Kind.Voice, Kind.Stage -> Ic.Speaker; Kind.Forum -> Ic.Forum; Kind.Thread -> Ic.Thread
}
private val Soft = RoundedCornerShape(6.dp)

/** Spouští [step] pořád dokola, dokud je aplikace vidět. Vrací, za jak dlouho má přijít další. */
@Composable
fun Polling(key: Any, step: suspend () -> Long) {
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(key, owner) { owner.repeatOnLifecycle(Lifecycle.State.STARTED) { while (true) delay(step()) } }
}

/** Komunita v rozložení, které umělci znají z Discordu: vlevo kanály po kategoriích, vpravo zprávy. */
@Composable
fun CommunityScreen(app: App, com: Community, onWeb: (String) -> Unit) {
    Polling(com) { com.refresh(); 30_000 }
    val server = com.server
    if (server == null || com.missing) return Column(Modifier.fillMaxSize().padding(20.dp, 24.dp), Arrangement.spacedBy(16.dp)) {
        Title("Komunita", 34.sp)
        if (com.missing) Txt(
            if (app.account.user?.admin == true) "Zbývá připojit bota. Postup najdeš v Komunitě na webu, po nastavení se kanály ukážou samy."
            else "Propojení s Discordem se právě připravuje. Zatím se s ostatními potkáš přímo na serveru.", color = C.now.soft,
        ) else Txt(com.error ?: "Načítám server…", color = C.now.soft)
        val scope = rememberCoroutineScope()
        Wrap {
            if (!com.missing && com.error != null) Chip("Zkusit znovu") { scope.launch { com.refresh() } }
            app.account.user?.discord?.let { url -> Chip("Otevřít Discord") { onWeb(url) } }
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 700.dp
        val active = com.opened ?: if (wide) com.first else null
        BackHandler(com.settings || com.opened != null && !wide) { com.back() }
        Row(Modifier.fillMaxSize()) {
            if (wide || active == null && !com.settings) Channels(app, com, active, onWeb, if (wide) Modifier.width(280.dp) else Modifier.weight(1f))
            if (wide || active != null || com.settings) Box(Modifier.weight(1f).fillMaxHeight()) {
                val forum = com.channels.find { it.id == active && it.kind == Kind.Forum }
                when {
                    com.settings -> ChannelSettings(com)
                    forum != null -> key(forum.id) { Posts(com, forum, !wide) }
                    active != null -> key(active) { Conversation(com, com.room(active), server, !wide, onWeb) }
                }
            }
        }
    }
}

@Composable
private fun Channels(app: App, com: Community, active: String?, onWeb: (String) -> Unit, modifier: Modifier) {
    val c = C.now
    val server = com.server ?: return
    Column(modifier.fillMaxHeight().background(c.deep)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 12.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            Avatar(server.name, server.icon, Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)), c.rule)
            Txt(server.name, Modifier.weight(1f).semantics { heading() }, size = 16.sp, weight = FontWeight.SemiBold, max = 2)
            if (app.account.user?.admin == true) IconBtn(Ic.Settings, "Nastavení kanálů", com.settings, size = 20) { com.settings = !com.settings }
        }
        Rule()
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(8.dp, 8.dp, 8.dp, 16.dp)) {
            com.error?.let { item { Alert(it, Modifier.padding(10.dp)) } }
            if (com.channels.isEmpty()) item { Box(Modifier.padding(10.dp)) { Note("Žádný kanál tu teď není vidět.") } }
            for (g in com.groups) {
                val shut = g.id in com.closed
                if (g.name != null) item(g.id) {
                    Row(
                        Modifier.fillMaxWidth().padding(top = 8.dp).heightIn(min = 44.dp).clip(Soft).clickable(role = Role.Button) { com.fold(g.id) }.semantics { stateDescription = if (shut) "sbaleno" else "rozbaleno" }.padding(horizontal = 4.dp),
                        Arrangement.spacedBy(4.dp), Alignment.CenterVertically,
                    ) {
                        Box(Modifier.rotate(if (shut) -90f else 0f)) { Icon(Ic.Down, c.soft, 12.dp) }
                        Txt(g.name, color = c.soft, size = 13.sp, weight = FontWeight.SemiBold, max = 1)
                    }
                }
                for (ch in g.channels) {
                    // Ve sbalené kategorii zůstává vidět, co je otevřené nebo nové.
                    val threads = if (shut) ch.threads.filter { it.id == active || com.unread(it, active) } else ch.threads
                    if (shut && threads.isEmpty() && ch.id != active && !com.unread(ch, active)) continue
                    item(ch.id) { ChannelRow(com, ch, active) }
                    items(threads, { it.id }) { ChannelRow(com, it, active) }
                }
            }
        }
        Rule()
        Row(Modifier.fillMaxWidth().padding(12.dp, 8.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            val name = app.account.user?.artist ?: ""
            Avatar(name, null, Modifier.size(32.dp).clip(CircleShape), c.rule)
            Column(Modifier.weight(1f)) {
                Txt(name, weight = FontWeight.SemiBold, max = 1)
                Txt("Jméno na Discordu", color = c.faint, size = 12.sp)
            }
            app.account.user?.discord?.let { Chip("Discord", strong = false) { onWeb(it) } }
        }
    }
}

@Composable
private fun ChannelRow(com: Community, ch: Channel, active: String?) {
    val c = C.now
    val on = !com.settings && ch.id == active
    val new = com.unread(ch, active)
    val thread = ch.kind == Kind.Thread
    Row(
        Modifier.padding(start = if (thread) 20.dp else 0.dp).fillMaxWidth().heightIn(min = 44.dp).clip(Soft).background(if (on) c.rule else Color.Transparent)
            .clickable(role = Role.Button) { com.open(ch.id) }.semantics { selected = on; if (new) stateDescription = "nové zprávy" }.padding(horizontal = 10.dp),
        Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
        Icon(ch.kind.icon, if (new) c.ink else c.faint, if (thread) 16.dp else 20.dp)
        Txt(ch.name, Modifier.weight(1f), color = if (on || new) c.ink else c.soft, size = if (thread) 15.sp else 16.sp, weight = if (on || new) FontWeight.SemiBold else FontWeight.Normal, max = 1)
        if (!thread && !ch.open) Box(Modifier.semantics { contentDescription = "vidí jen správa" }) { Icon(Ic.Lock, c.faint, 14.dp) }
        if (new) Box(Modifier.size(8.dp).background(c.accent, CircleShape))
    }
}

/** Hlavička kanálu, příspěvků i nastavení. */
@Composable
fun Top(title: String, back: (() -> Unit)?, icon: Ic? = null, sub: String? = null, parent: String? = null, onParent: () -> Unit = {}, end: @Composable () -> Unit = {}) {
    val c = C.now
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = if (back != null) 4.dp else 16.dp, end = 12.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        back?.let { IconBtn(Ic.Back, "Zpět", onClick = it) }
        icon?.let { Icon(it, c.faint, 20.dp) }
        Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
            parent?.let { Txt("$it ›", Modifier.clickable(role = Role.Button, onClick = onParent), color = c.soft, size = 13.sp, max = 1) }
            Txt(title, Modifier.semantics { heading() }, size = 16.sp, weight = FontWeight.SemiBold, line = 21.sp, max = 1)
            sub?.let { Txt(it, color = c.soft, size = 13.sp, line = 17.sp, max = 1) }
        }
        end()
    }
    Rule()
}

private val WHEN = DateTimeFormatter.ofPattern("d. M. H:mm")

@Composable
private fun Posts(com: Community, forum: Channel, back: Boolean) {
    var posts by remember { mutableStateOf<List<Post>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    Polling(forum.id) {
        try {
            posts = com.posts(forum.id)
            error = null
        } catch (e: ApiError) {
            error = e.message
        }
        30_000
    }
    LaunchedEffect(forum.last) { forum.last?.let { com.seen(forum.id, it) } }
    Column(Modifier.fillMaxSize()) {
        Top(forum.name, if (back) com::back else null, Ic.Forum, forum.topic)
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val list = posts
            error?.let { item { Alert(it) } }
            if (list == null) { if (error == null) item { Txt("Načítám příspěvky…", color = C.now.soft) } } else if (list.isEmpty()) item { Txt("Zatím tu žádný příspěvek není.", color = C.now.soft) }
            items(list.orEmpty(), { it.id }) { p ->
                Column(Modifier.fillMaxWidth().clip(Soft).background(C.now.deep).clickable(role = Role.Button) { com.open(p.id) }.padding(16.dp, 14.dp), Arrangement.spacedBy(4.dp)) {
                    if (p.tags.isNotEmpty()) Txt(p.tags.joinToString(" · "), color = C.now.accent, size = 12.sp)
                    Txt(p.name, weight = FontWeight.SemiBold)
                    Txt("${Chat.count(p.count)}, naposledy ${WHEN.format(Chat.time(p.last ?: p.id))}${if (p.canWrite) "" else ", jen ke čtení"}", color = C.now.faint, size = 13.sp)
                }
            }
        }
    }
}

/** Správa: co umělci v aplikaci vidí a kam smějí psát. */
@Composable
private fun ChannelSettings(com: Community) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    fun put(ids: List<String>, visible: Boolean? = null, canWrite: Boolean? = null) {
        if (busy) return
        busy = true
        scope.launch { error = com.allow(ids, visible, canWrite); busy = false }
    }
    Column(Modifier.fillMaxSize()) {
        Top("Nastavení kanálů", { com.settings = false })
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(20.dp)) {
            Note("Kanály, které na Discordu vidí každý, se umělcům ukazují samy. Soukromé a 18+ vidíš jen ty jako správa, dokud je tu nezapneš. Zapnutý kanál uvidí každý umělec, i když na serveru není nebo tam k němu nemá roli.")
            error?.let { Alert(it) }
            com.groups.forEach { g -> GroupSettings(g, !busy) { ids, visible, write -> put(ids, visible, write) } }
        }
    }
}

@Composable
private fun GroupSettings(g: Group, enabled: Boolean, put: (List<String>, Boolean?, Boolean?) -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    val all = g.channels.all { it.open }
    val secret = g.channels.count { !it.open && !it.isPublic }
    H3(g.name ?: "Bez kategorie")
    Box(Modifier.offset(x = (-4).dp)) {
        Link(if (all) "Skrýt všechny" else if (secret > 0) "Ukázat všechny i se soukromými ($secret)" else "Ukázat všechny") { if (enabled) put(g.channels.map { it.id }, !all, null) }
    }
    g.channels.forEach { c ->
        Column {
            Rule()
            Row(Modifier.padding(top = 10.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                Icon(c.kind.icon, C.now.faint, 18.dp)
                Txt(c.name, weight = FontWeight.SemiBold)
            }
            if (!c.isPublic) Txt(if (c.open) "Na Discordu soukromý, tady ho vidí všichni umělci" else "Soukromý", color = if (c.open) C.now.danger else C.now.faint, size = 13.sp)
            Toggle("Vidí umělci", checked = c.open) { if (enabled) put(listOf(c.id), it, null) }
            Toggle("Dá se psát", checked = c.canWrite) { if (enabled) put(listOf(c.id), null, it) }
        }
    }
}
