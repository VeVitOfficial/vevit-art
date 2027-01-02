package art.vevit.atelier.data

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.core.content.edit
import art.vevit.atelier.App
import art.vevit.atelier.draw.Pictures
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/** Komunita jednoho účtu: kanály serveru, co je přečtené a otevřené rozhovory. Obnovuje ji obrazovka, dokud je vidět. */
class Community(private val app: App) {
    var server by mutableStateOf<Server?>(null)
        private set
    var groups by mutableStateOf<List<Group>>(emptyList())
        private set
    var error by mutableStateOf<String?>(null)

    /** Web ještě není s Discordem propojený. */
    var missing by mutableStateOf(false)
        private set

    /** Otevřený kanál. Na telefonu je bez něj vidět seznam, na tabletu výchozí kanál. */
    var opened by mutableStateOf<String?>(null)
    var settings by mutableStateOf(false)
    private val uid = app.account.owner
    private var read by mutableStateOf(saved("precteno").let { o -> o.keys().asSequence().associateWith { o.getString(it) } })
    var closed by mutableStateOf(app.prefs.getStringSet("kategorie:$uid", null).orEmpty().toSet())
        private set
    private val rooms = HashMap<String, Room>()

    val channels get() = groups.flatMap { it.channels }

    /** Kanál pro tablet, než si člověk vybere: naposledy otevřený, jinak první, kam se dá psát. */
    val first: String? get() = channels.let { all ->
        val last = app.prefs.getString("kanal:$uid", null)
        (all.find { it.id == last } ?: all.find { it.kind == Kind.Text && it.canWrite } ?: all.firstOrNull())?.id
    }

    suspend fun refresh() {
        try {
            take(app.ask { it.call("/api/studio/discord/channels") })
            error = null
            missing = false
        } catch (e: ApiError) {
            missing = e.data?.optBoolean("setup") == true
            error = e.message
        }
    }

    private fun take(o: JSONObject) {
        server = Chat.server(o.getJSONObject("server"))
        groups = Chat.groups(o)
        // Co tu dosud nebylo, bere se jako přečtené: při první návštěvě tak nesvítí celý server.
        val news = channels.flatMap { listOf(it) + it.threads }.filter { it.last != null && it.id !in read }
        if (news.isNotEmpty()) mark(read + news.associate { it.id to it.last!! })
    }

    private fun mark(next: Map<String, String>) {
        read = next
        app.prefs.edit { putString("precteno:$uid", JSONObject(next).toString()) }
    }

    fun seen(id: String, last: String) {
        if (read[id]?.let { !Chat.newer(last, it) } != true) mark(read + (id to last))
    }

    fun unread(c: Channel, active: String?) = c.id != active && c.last != null && read[c.id]?.let { Chat.newer(c.last, it) } == true

    fun open(id: String) {
        settings = false
        opened = id
        app.prefs.edit { putString("kanal:$uid", id) }
    }

    /** Zavře nastavení nebo kanál. */
    fun back() {
        settings = false
        opened = null
    }

    fun fold(group: String) {
        closed = if (group in closed) closed - group else closed + group
        app.prefs.edit { putStringSet("kategorie:$uid", closed) }
    }

    fun room(id: String) = rooms.getOrPut(id) { Room(app, this, id) }

    suspend fun posts(forum: String): List<Post> = app.ask { it.call("/api/studio/discord/posts?channel=$forum") }.each("posts", Chat::post)

    /** Správa: co umělci vidí a kam smějí psát. Vrací chybu, nebo null. */
    suspend fun allow(ids: List<String>, visible: Boolean? = null, canWrite: Boolean? = null): String? = try {
        take(app.ask { it.call("/api/studio/discord/admin", "PUT", JSONObject().put("channels", JSONArray(ids)).apply { visible?.let { v -> put("visible", v) }; canWrite?.let { v -> put("canWrite", v) } }) })
        null
    } catch (e: ApiError) {
        e.message
    }

    private fun saved(key: String) = runCatching { JSONObject(app.prefs.getString("$key:$uid", null) ?: "{}") }.getOrDefault(JSONObject())
}

/** Jeden kanál nebo vlákno: zprávy a rozepsaná odpověď. Rozepsané přežije přepnutí jinam. */
class Room(private val app: App, private val community: Community, val id: String) {
    var place by mutableStateOf<Place?>(null)
        private set
    var messages by mutableStateOf<List<Message>?>(null)
        private set
    var more by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
    var text by mutableStateOf(TextFieldValue())
    var reply by mutableStateOf<Message?>(null)
    var image by mutableStateOf<Uri?>(null)
    var busy by mutableStateOf(false)
        private set

    /** Zvedne se po odeslání: seznam pak skočí na konec. */
    var sent by mutableStateOf(0)
        private set
    private var loading = false
    val ready get() = !busy && (text.text.isNotBlank() || image != null)

    suspend fun load() {
        try {
            val r = app.ask { it.call("/api/studio/discord/messages?channel=$id") }
            place = Chat.place(r.getJSONObject("room"))
            val page = r.each("messages") { Chat.message(it) }
            val old = messages
            val next = Chat.merge(old.orEmpty(), page, r.getBoolean("more"))
            if (old == null || next.size == page.size) more = r.getBoolean("more")
            messages = next
            page.lastOrNull()?.let { community.seen(id, it.id) }
            error = null
        } catch (e: ApiError) {
            error = e.message
        }
    }

    suspend fun older() {
        val first = messages?.firstOrNull() ?: return
        if (loading || !more) return
        loading = true
        try {
            val r = app.ask { it.call("/api/studio/discord/messages?channel=$id&before=${first.id}") }
            val page = r.each("messages") { Chat.message(it) }
            // Mezitím se seznam mohl obnovit od začátku; pak už stránka nenavazuje.
            if (messages?.firstOrNull()?.id == first.id) {
                messages = page + messages.orEmpty()
                more = r.getBoolean("more")
            }
        } catch (e: ApiError) {
            more = false
            error = e.message
        } finally {
            loading = false
        }
    }

    fun send() {
        if (!ready) return
        busy = true
        error = null
        val picture = image
        app.scope.launch {
            try {
                val fields = buildMap { put("channel", id); put("text", text.text); reply?.let { put("replyTo", it.id) } }
                app.ask { api -> api.form("/api/studio/discord/messages", fields, picture?.let { Pictures.forUpload(app, it, 1_500_000, 2048) }) }
                text = TextFieldValue()
                reply = null
                image = null
                load()
                sent++
            } catch (e: ApiError) {
                error = e.message
            } finally {
                busy = false
            }
        }
    }

    fun react(m: Message, emoji: String, on: Boolean) = act {
        it.call("/api/studio/discord/reactions", "PUT", JSONObject().put("channel", id).put("message", m.id).put("emoji", emoji).put("on", on))
    }

    fun remove(m: Message) = act { it.call("/api/studio/discord/messages?channel=$id&id=${m.id}", "DELETE") }

    private fun act(run: (Api) -> Unit) = app.scope.launch {
        try {
            app.ask(run)
            load()
        } catch (e: ApiError) {
            error = e.message
        }
    }

    /** Vloží emoji na místo kurzoru. Vlastní emoji serveru má tvar `jmeno:id`. */
    fun insert(emoji: String) {
        val v = if (':' in emoji) "<:$emoji>" else emoji
        val s = text.selection
        val next = text.text.replaceRange(s.min, s.max, v)
        if (next.length <= MAX) text = TextFieldValue(next, TextRange(s.min + v.length))
    }

    companion object { const val MAX = 1700 }
}
