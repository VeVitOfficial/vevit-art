package art.vevit.atelier.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import art.vevit.atelier.data.Chat
import art.vevit.atelier.data.Community
import art.vevit.atelier.data.Emoji
import art.vevit.atelier.data.Kind
import art.vevit.atelier.data.Message
import art.vevit.atelier.data.Room
import art.vevit.atelier.data.Server
import art.vevit.atelier.data.Token
import art.vevit.atelier.data.Tokens
import art.vevit.atelier.draw.Pictures
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.format.DateTimeFormatter
import java.util.Locale

private val QUICK = listOf("❤️", "🔥", "👏", "😍", "😂", "🎨", "👀", "✨", "👍", "🙏", "🎉", "😭", "🤔", "💡", "💚", "✅")
private val CZECH = Locale.forLanguageTag("cs")
private val TIME = DateTimeFormatter.ofPattern("H:mm")
private val DAY = DateTimeFormatter.ofPattern("EEEE d. MMMM", CZECH)
private val Round = RoundedCornerShape(10.dp)

/** Jeden kanál nebo vlákno: hlavička, zprávy a psaní. Číst a psát smí jen to, co povolí server. */
@Composable
fun Conversation(com: Community, room: Room, server: Server, back: Boolean, onWeb: (String) -> Unit) {
    val c = C.now
    val place = room.place
    val messages = room.messages
    var touched by remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    var menu by remember { mutableStateOf<Message?>(null) }
    var big by remember { mutableStateOf<String?>(null) }
    // Kdo si dvě minuty jen nechává otevřeno, tomu stačí ptát se méně často.
    Polling(room) { room.load(); if (SystemClock.elapsedRealtime() - touched > 120_000) 20_000 else 5_000 }
    Column(Modifier.fillMaxSize().pointerInput(Unit) { awaitPointerEventScope { while (true) { awaitPointerEvent(PointerEventPass.Initial); touched = SystemClock.elapsedRealtime() } } }) {
        Top(
            place?.name ?: com.channels.flatMap { listOf(it) + it.threads }.find { it.id == room.id }?.name ?: "…", if (back) com::back else null, place?.kind?.icon, place?.topic,
            place?.parentName, { place?.parentId?.let(com::open) },
        ) { if (place?.kind == Kind.Voice || place?.kind == Kind.Stage) Chip("Připojit se hlasem", strong = false) { onWeb("https://discord.com/channels/${server.id}/${room.id}") } }
        if (place?.open == false) Row(Modifier.fillMaxWidth().background(c.deep).padding(16.dp, 8.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            Icon(Ic.Lock, c.soft, 16.dp)
            Txt("Vidí ho jen správa. Umělcům ho ukážeš v nastavení kanálů.", color = c.soft, size = 14.sp)
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (messages.isNullOrEmpty()) Txt(
                if (messages == null) { if (room.error == null) "Načítám zprávy…" else "" } else if (place?.canWrite == true) "Zatím je tu ticho. Napiš první zprávu." else "Zatím tu žádná zpráva není.",
                Modifier.padding(16.dp), color = c.soft,
            ) else Messages(com, room, messages, { menu = it }, { big = it })
        }
        room.error?.let { Alert(it, Modifier.padding(16.dp, 8.dp)) }
        if (place?.canWrite == true) Writing(room, place.name, place.kind, server.emojis) { touched = SystemClock.elapsedRealtime() }
        else if (place != null) Box(Modifier.fillMaxWidth().padding(12.dp).background(c.deep, Round).padding(16.dp, 12.dp)) { Note("Sem se z aplikace psát nedá, kanál je jen ke čtení.") }
    }
    menu?.let { m -> MessageMenu(room, m, place?.canWrite == true, server.emojis) { menu = null } }
    big?.let { Viewer(it, { big = null }, onWeb) }
}

/** Zprávy odspodu: nejnovější je první, takže načtení starších nikam neposune to, co se zrovna čte. */
@Composable
private fun Messages(com: Community, room: Room, messages: List<Message>, onMenu: (Message) -> Unit, onPicture: (String) -> Unit) {
    val list = rememberLazyListState()
    val newest = messages.last().id
    // Kdo je dole, zůstane dole i s novou zprávou; kdo čte výš, toho neposune.
    DisposableEffect(newest) {
        if (list.firstVisibleItemIndex == 0 && list.firstVisibleItemScrollOffset < 100) list.requestScrollToItem(0)
        onDispose { }
    }
    LaunchedEffect(room.sent) { if (room.sent > 0) list.scrollToItem(0) }
    LaunchedEffect(room) {
        snapshotFlow { list.layoutInfo.run { totalItemsCount > 0 && (visibleItemsInfo.lastOrNull()?.index ?: 0) >= totalItemsCount - 5 } to room.messages?.firstOrNull()?.id }.collect { (near, _) -> if (near) room.older() }
    }
    LazyColumn(Modifier.fillMaxSize(), list, PaddingValues(top = 8.dp, bottom = 12.dp), reverseLayout = true) {
        for (i in messages.indices.reversed()) {
            val m = messages[i]
            val before = messages.getOrNull(i - 1)
            item(m.id, "zpráva") { MessageRow(com, room, m, Chat.grouped(before, m), onMenu, onPicture) }
            if (before == null || before.at.toLocalDate() != m.at.toLocalDate()) item("den ${m.id}", "den") { Day(DAY.format(m.at)) }
        }
        if (room.more) item("starší") { Txt("Načítám starší zprávy…", Modifier.fillMaxWidth().padding(16.dp), color = C.now.faint, size = 13.sp) }
    }
}

@Composable
private fun Day(text: String) = Row(Modifier.fillMaxWidth().padding(16.dp, 20.dp, 16.dp, 4.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
    Box(Modifier.weight(1f)) { Rule() }
    Txt(text, color = C.now.faint, size = 13.sp, weight = FontWeight.SemiBold)
    Box(Modifier.weight(1f)) { Rule() }
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
private fun MessageRow(com: Community, room: Room, m: Message, grouped: Boolean, onMenu: (Message) -> Unit, onPicture: (String) -> Unit) {
    val c = C.now
    val uri = LocalUriHandler.current
    Row(
        Modifier.fillMaxWidth().combinedClickable(onLongClickLabel = "Reakce a další", onLongClick = { onMenu(m) }, interactionSource = null, indication = null) { }
            .padding(start = 16.dp, end = 4.dp, top = if (grouped) 0.dp else 12.dp),
        Arrangement.spacedBy(14.dp),
    ) {
        if (grouped) Box(Modifier.width(40.dp)) else Avatar(m.author, m.avatar, Modifier.size(40.dp).clip(CircleShape))
        Column(Modifier.weight(1f).padding(vertical = 3.dp), Arrangement.spacedBy(6.dp)) {
            m.replyAuthor?.let { who ->
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Ic.Reply, c.faint, 14.dp)
                    Txt("$who: ${m.replyText}", color = c.faint, size = 13.sp, max = 1)
                }
            }
            if (!grouped) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Txt(m.author, Modifier.weight(1f, false), max = 1, weight = FontWeight.SemiBold)
                if (m.fromStudio) Txt("z Ateliéru", color = c.accent, size = 12.sp)
                if (m.bot) Txt("BOT", color = c.accent, size = 12.sp)
                Txt(TIME.format(m.at), color = c.faint, size = 12.sp)
            }
            if (m.text.isNotEmpty()) ChatText(m.text, m.edited)
            m.images.forEach { i ->
                val ratio = if (i.w != null && i.h != null) i.w / i.h.toFloat() else 4f / 3
                // Známé rozměry drží místo, seznam pak při načítání neskáče.
                RemoteImage(
                    i.url, i.name, Modifier.widthIn(max = minOf(340 * ratio, (i.w ?: 400).toFloat().coerceAtLeast(120f)).dp).fillMaxWidth().aspectRatio(ratio.coerceIn(0.2f, 6f))
                        .clickable(onClickLabel = "Zvětšit", role = Role.Button) { onPicture(i.url) },
                ) { Txt(i.name, Modifier.padding(8.dp), color = c.faint, size = 13.sp) }
            }
            m.files.forEach { f -> Chip(f.name, strong = false) { uri.openUri(f.url) } }
            m.embeds.forEach { e ->
                Column(Modifier.widthIn(max = 480.dp).fillMaxWidth().background(c.deep).padding(14.dp, 10.dp), Arrangement.spacedBy(4.dp)) {
                    e.title?.let { t -> if (e.url != null) Link(t, c.accent) { uri.openUri(e.url) } else Txt(t, weight = FontWeight.SemiBold) }
                    e.text?.let { ChatText(it, false) }
                    e.image?.let { RemoteImage(it, null, Modifier.fillMaxWidth().height(180.dp).clickable(onClickLabel = "Zvětšit", role = Role.Button) { onPicture(it) }) }
                }
            }
            if (m.reactions.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                m.reactions.forEach { r ->
                    Row(
                        Modifier.heightIn(min = 36.dp).clip(CircleShape).border(1.dp, if (r.mine) c.accent else c.rule, CircleShape).clickable(role = Role.Button) { room.react(m, r.key, !r.mine) }
                            .semantics { contentDescription = "${r.name}, ${r.count}"; selected = r.mine }.padding(horizontal = 10.dp),
                        Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
                    ) {
                        if (r.image != null) RemoteImage(r.image, null, Modifier.size(18.dp), 48, back = Color.Transparent) { Icon(Ic.Smile, c.faint, 18.dp) } else Txt(r.name, size = 14.sp)
                        Txt("${r.count}", color = if (r.mine) c.accent else c.ink, size = 14.sp, weight = if (r.mine) FontWeight.SemiBold else FontWeight.Normal)
                    }
                }
            }
            m.threadId?.let { id ->
                Row(Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(6.dp)).background(c.deep).clickable(role = Role.Button) { com.open(id) }.padding(horizontal = 12.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                    Icon(Ic.Thread, size = 16.dp)
                    Txt(m.threadName, Modifier.weight(1f, false), size = 14.sp, weight = FontWeight.SemiBold, max = 1)
                    if (m.threadCount > 0) Txt(Chat.count(m.threadCount), color = c.faint, size = 14.sp)
                }
            }
        }
        // Dlouhé podržení zprávy by nikdo nehledal, tohle tlačítko dělá totéž.
        IconBtn(Ic.Smile, "Reakce a další: ${m.author}", size = 18, width = 40, tint = c.faint) { onMenu(m) }
    }
}

@Composable
private fun MessageMenu(room: Room, m: Message, canWrite: Boolean, emojis: List<Emoji>, onClose: () -> Unit) {
    val context = LocalContext.current
    var sure by remember { mutableStateOf(false) }
    Sheet(onClose) {
        Emojis(emojis) { onClose(); room.react(m, it, true) }
        Rule()
        if (canWrite) Action(Ic.Reply, "Odpovědět") { room.reply = m; onClose() }
        if (m.text.isNotEmpty()) Action(Ic.Copy, "Kopírovat text") {
            context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(null, m.text))
            onClose()
        }
        if (m.mine) Action(Ic.Trash, if (sure) "Opravdu smazat" else "Smazat", C.now.danger) { if (sure) { onClose(); room.remove(m) } else sure = true }
    }
}

@Composable
private fun Action(icon: Ic, text: String, color: Color = C.now.ink, onClick: () -> Unit) =
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(Shape).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 8.dp), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
        Icon(icon, color, 20.dp)
        Txt(text, color = color, size = 16.sp)
    }

/** Běžné a vlastní emoji serveru. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Emojis(server: List<Emoji>, onPick: (String) -> Unit) = FlowRow(Modifier.heightIn(max = 184.dp).verticalScroll(rememberScrollState())) {
    QUICK.forEach { q -> Box(Modifier.size(46.dp).clip(Round).clickable(role = Role.Button) { onPick(q) }, Alignment.Center) { Txt(q, size = 24.sp) } }
    server.forEach { e ->
        Box(Modifier.size(46.dp).clip(Round).clickable(role = Role.Button) { onPick(e.key) }.semantics { contentDescription = e.name }, Alignment.Center) {
            RemoteImage(e.url, null, Modifier.size(28.dp), 64, back = Color.Transparent) { Txt(e.name, size = 10.sp, max = 1) }
        }
    }
}

@Composable
private fun Writing(room: Room, name: String, kind: Kind, emojis: List<Emoji>, onType: () -> Unit) {
    val c = C.now
    val context = LocalContext.current
    var picker by remember { mutableStateOf(false) }
    val pick = rememberLauncherForActivityResult(PickVisualMedia()) { if (it != null) room.image = it }
    Column(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 12.dp).background(c.deep, Round).padding(2.dp)) {
        room.reply?.let { r ->
            Row(Modifier.padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Txt("Odpověď pro ${r.author}", Modifier.weight(1f), color = c.soft, size = 14.sp, max = 1)
                IconBtn(Ic.Close, "Zrušit odpověď", size = 16) { room.reply = null }
            }
        }
        room.image?.let { uri ->
            val preview by produceState<ImageBitmap?>(null, uri) { value = withContext(Dispatchers.IO) { runCatching { Pictures.read(context, uri, 320).asImageBitmap() }.getOrNull() } }
            Row(Modifier.fillMaxWidth().padding(start = 12.dp, top = 8.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Box(Modifier.height(72.dp).widthIn(min = 48.dp, max = 160.dp).background(c.rule)) { preview?.let { Image(it, "Přiložený obrázek", Modifier.fillMaxHeight(), contentScale = ContentScale.Fit) } }
                IconBtn(Ic.Close, "Odebrat obrázek", size = 16) { room.image = null }
            }
        }
        if (picker) Emojis(emojis) { room.insert(it); picker = false }
        Row(verticalAlignment = Alignment.Bottom) {
            IconBtn(Ic.Plus, "Přiložit obrázek") { pick.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }
            BasicTextField(
                room.text, { if (it.text.length <= Room.MAX) room.text = it; onType() },
                Modifier.weight(1f).heightIn(max = 160.dp).semantics { contentDescription = "Zpráva: $name" }.padding(6.dp, 11.dp).onPreviewKeyEvent {
                    // Enter na klávesnici připojené k tabletu odesílá, se Shiftem dělá nový řádek.
                    val enter = it.key == Key.Enter && !it.isShiftPressed
                    if (enter && it.type == KeyEventType.KeyDown) room.send()
                    enter
                },
                textStyle = LocalText.current.copy(fontSize = 16.sp), cursorBrush = SolidColor(c.accent), keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                decorationBox = { field ->
                    Box {
                        if (room.text.text.isEmpty()) Txt("Napsat do ${if (kind == Kind.Text || kind == Kind.News) "#" else ""}$name", color = c.faint, size = 16.sp, max = 1)
                        field()
                    }
                },
            )
            IconBtn(Ic.Smile, "Emoji", picker) { picker = !picker }
            IconBtn(Ic.Send, "Odeslat", enabled = room.ready, tint = if (room.ready) c.accent else c.faint) { room.send() }
        }
    }
}

// ---------- Text zprávy ----------
private val BLOCKS = setOf("quote", "head", "small")

@Composable
private fun ChatText(text: String, edited: Boolean) {
    val c = C.now
    val tokens = remember(text) { Tokens.of(text) }
    // Citace, nadpis a blok kódu stojí samostatně, ostatní teče v odstavci.
    val parts = remember(tokens) {
        val out = ArrayList<List<Token>>()
        for (t in tokens) {
            val own = t is Token.Pre || t is Token.Styled && t.t in BLOCKS
            val last = out.lastOrNull()?.firstOrNull()
            if (own || last == null || last is Token.Pre || last is Token.Styled && last.t in BLOCKS) out += listOf(t) else out[out.lastIndex] = out.last() + t
        }
        out
    }
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        parts.forEach { p ->
            val t = p.first()
            when {
                t is Token.Pre -> Box(Modifier.background(c.deep).horizontalScroll(rememberScrollState()).padding(10.dp)) { BasicText(t.v, style = LocalText.current.copy(fontFamily = FontFamily.Monospace, fontSize = 14.sp)) }
                t is Token.Styled && t.t == "quote" -> Row(Modifier.height(IntrinsicSize.Min), Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.width(2.dp).fillMaxHeight().background(c.ruleStrong))
                    Inline(t.c, c.soft)
                }
                t is Token.Styled && t.t == "head" -> Inline(t.c, c.ink, 18, FontWeight.SemiBold)
                t is Token.Styled && t.t == "small" -> Inline(t.c, c.faint, 13)
                else -> Inline(p, c.ink)
            }
        }
        if (edited) Txt("(upraveno)", color = c.faint, size = 12.sp)
    }
}

@Composable
private fun Inline(tokens: List<Token>, color: Color, size: Int = 16, weight: FontWeight = FontWeight.Normal) {
    val c = C.now
    // Která skrytá místa už někdo odkryl.
    var shown by remember(tokens) { mutableStateOf(emptySet<Int>()) }
    val emojis = remember(tokens) { HashMap<String, Token.Emote>() }
    val text = remember(tokens, shown, c) {
        var spoiler = 0
        fun AnnotatedString.Builder.add(list: List<Token>) {
            for (t in list) when (t) {
                is Token.Text -> append(t.v)
                is Token.Code -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = c.deep, fontSize = 0.9.em)) { append(t.v) }
                is Token.Pre -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = c.deep, fontSize = 0.9.em)) { append(t.v) }
                is Token.Link -> withLink(LinkAnnotation.Url(t.href, TextLinkStyles(SpanStyle(color = c.accent, textDecoration = TextDecoration.Underline)))) { append(t.v) }
                is Token.Emote -> { emojis[t.url] = t; appendInlineContent(t.url, ":${t.name}:") }
                is Token.Styled -> when (t.t) {
                    "b", "head" -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { add(t.c) }
                    "i" -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { add(t.c) }
                    "u" -> withStyle(SpanStyle(textDecoration = TextDecoration.Underline)) { add(t.c) }
                    "s" -> withStyle(SpanStyle(textDecoration = TextDecoration.LineThrough)) { add(t.c) }
                    "spoiler" -> {
                        val i = spoiler++
                        if (i in shown) withStyle(SpanStyle(background = c.deep)) { add(t.c) }
                        else withLink(LinkAnnotation.Clickable("skryté", TextLinkStyles(SpanStyle(background = c.deep, color = c.soft))) { shown = shown + i }) { append(" skryté, klepni ") }
                    }
                    else -> add(t.c)
                }
            }
        }
        buildAnnotatedString { add(tokens) }
    }
    val pictures = emojis.mapValues { (url, e) ->
        InlineTextContent(Placeholder(1.4.em, 1.4.em, PlaceholderVerticalAlign.TextCenter)) { RemoteImage(url, ":${e.name}:", Modifier.fillMaxSize(), 64, back = Color.Transparent) { Icon(Ic.Smile, c.faint, 16.dp) } }
    }
    BasicText(text, style = LocalText.current.copy(color = color, fontSize = size.sp, lineHeight = (size * 1.45).sp, fontWeight = weight), inlineContent = pictures)
}

// ---------- Zvětšený obrázek ----------
/** Obrázek přes celý displej. Dva prsty přibližují, klepnutí zavře. */
@Composable
private fun Viewer(url: String, onClose: () -> Unit, onWeb: (String) -> Unit) = FullDialog(onClose) { insets ->
    var zoom by remember { mutableFloatStateOf(1f) }
    var at by remember { mutableStateOf(Offset.Zero) }
    val move = rememberTransformableState { k, pan, _ ->
        zoom = (zoom * k).coerceIn(1f, 8f)
        at = if (zoom == 1f) Offset.Zero else at + pan
    }
    Box(Modifier.fillMaxSize().background(Color(0xFF0C0C0C)).pointerInput(Unit) { detectTapGestures(onDoubleTap = { zoom = if (zoom > 1f) 1f else 2.5f; at = Offset.Zero }) { onClose() } }.transformable(move)) {
        RemoteImage(url, "Zvětšený obrázek", Modifier.fillMaxSize().graphicsLayer { scaleX = zoom; scaleY = zoom; translationX = at.x; translationY = at.y }, 2048, back = Color.Transparent) { Txt("Obrázek se nepodařilo načíst.", color = Color.White) }
        Row(Modifier.fillMaxWidth().padding(insets).padding(8.dp), Arrangement.SpaceBetween) {
            IconBtn(Ic.Close, "Zavřít", tint = Color.White, onClick = onClose)
            Link("Otevřít v prohlížeči", Color.White) { onWeb(url) }
        }
    }
}
