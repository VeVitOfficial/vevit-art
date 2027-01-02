package art.vevit.atelier.data

import org.json.JSONObject
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime

// Zprávy a kanály Discordu tak, jak je posílá web (lib/studio/discord-format.ts).

enum class Kind { Text, News, Voice, Stage, Forum, Thread;
    companion object { fun of(s: String) = entries.find { it.name.equals(s, true) } ?: Text }
}
data class Emoji(val key: String, val name: String, val url: String)
data class Server(val id: String, val name: String, val icon: String?, val emojis: List<Emoji>)
data class Channel(
    val id: String, val name: String, val kind: Kind, val topic: String?, val canWrite: Boolean,
    /** Umělci ho vidí. Správa dostává i ostatní kanály. */
    val open: Boolean, val isPublic: Boolean, val last: String?, val threads: List<Channel>,
)
data class Group(val id: String, val name: String?, val channels: List<Channel>)
data class Post(val id: String, val name: String, val canWrite: Boolean, val last: String?, val count: Int, val tags: List<String>)
data class Place(val id: String, val name: String, val kind: Kind, val topic: String?, val canWrite: Boolean, val open: Boolean, val parentId: String?, val parentName: String?)

data class Shot(val url: String, val name: String, val w: Int?, val h: Int?)
data class Attachment(val url: String, val name: String)
data class Embed(val title: String?, val text: String?, val url: String?, val image: String?)
data class Reaction(val key: String, val name: String, val image: String?, val count: Int, val mine: Boolean)
data class Message(
    val id: String, val at: ZonedDateTime, val edited: Boolean, val mine: Boolean, val author: String, val avatar: String?, val fromStudio: Boolean, val bot: Boolean,
    val text: String, val replyAuthor: String?, val replyText: String, val images: List<Shot>, val files: List<Attachment>, val embeds: List<Embed>,
    val reactions: List<Reaction>, val threadId: String?, val threadName: String, val threadCount: Int,
)

object Chat {
    fun server(o: JSONObject) = Server(o.getString("id"), o.getString("name"), o.text("icon"), o.each("emojis") { Emoji(it.getString("key"), it.getString("name"), it.getString("url")) })

    fun groups(o: JSONObject) = o.each("groups") { g -> Group(g.getString("id"), g.text("name"), g.each("channels") { c -> channel(c, Kind.of(c.getString("kind"))) }) }

    private fun channel(c: JSONObject, kind: Kind): Channel = Channel(
        c.getString("id"), c.getString("name"), kind, c.text("topic"), c.getBoolean("canWrite"), c.optBoolean("open", true), c.optBoolean("isPublic", true),
        c.text("last"), c.each("threads") { channel(it, Kind.Thread) },
    )

    fun post(o: JSONObject) = Post(o.getString("id"), o.getString("name"), o.getBoolean("canWrite"), o.text("last"), o.getInt("count"), o.getJSONArray("tags").let { a -> List(a.length()) { a.getString(it) } })

    fun place(o: JSONObject): Place {
        val p = o.optJSONObject("parent")
        return Place(o.getString("id"), o.getString("name"), Kind.of(o.getString("kind")), o.text("topic"), o.getBoolean("canWrite"), o.getBoolean("open"), p?.getString("id"), p?.getString("name"))
    }

    fun message(o: JSONObject, zone: ZoneId = ZoneId.systemDefault()): Message {
        val by = o.getJSONObject("author")
        val reply = o.optJSONObject("reply")
        val thread = o.optJSONObject("thread")
        return Message(
            o.getString("id"), runCatching { OffsetDateTime.parse(o.getString("at")).atZoneSameInstant(zone) }.getOrElse { time(o.getString("id"), zone) },
            o.getBoolean("edited"), o.getBoolean("mine"), by.getString("name"), by.text("avatar"), by.getBoolean("fromStudio"), by.getBoolean("bot"),
            o.getString("text"), reply?.getString("author"), reply?.getString("text") ?: "",
            o.each("images") { Shot(it.getString("url"), it.getString("name"), it.size("w"), it.size("h")) },
            o.each("files") { Attachment(it.getString("url"), it.getString("name")) },
            o.each("embeds") { Embed(it.text("title"), it.text("text"), it.text("url"), it.text("image")) },
            o.each("reactions") { Reaction(it.getString("key"), it.getString("name"), it.text("image"), it.getInt("count"), it.getBoolean("mine")) },
            thread?.getString("id"), thread?.getString("name") ?: "", thread?.getInt("count") ?: 0,
        )
    }

    private fun JSONObject.size(key: String) = optInt(key).takeIf { it > 0 }

    /** ID na Discordu roste s časem. Porovnává se jako číslo, které se do Long nemusí vejít. */
    fun newer(a: String, b: String) = if (a.length != b.length) a.length > b.length else a > b

    /** Čas je v ID zprávy. */
    fun time(id: String, zone: ZoneId = ZoneId.systemDefault()): ZonedDateTime =
        Instant.ofEpochMilli(((id.toULongOrNull() ?: 0u) shr 22).toLong() + 1_420_070_400_000).atZone(zone)

    /**
     * Přidá k načteným zprávám nejnovější stránku. Starší zůstanou, posledních padesát se nahradí: zmizí smazané a přibudou úpravy.
     * Když na sebe nenavazují (kanál byl dlouho zavřený), starší se zahodí, jinak by mezi nimi tiše chyběl kus hovoru.
     */
    fun merge(old: List<Message>, page: List<Message>, more: Boolean): List<Message> {
        val first = page.firstOrNull() ?: return emptyList()
        val joined = !more || old.any { it.id == first.id || newer(it.id, first.id) }
        return if (joined) old.filter { newer(first.id, it.id) } + page else page
    }

    /** Navazuje zpráva na předchozí od téhož člověka? Pak se jméno neopakuje. */
    fun grouped(p: Message?, m: Message) = p != null && m.replyAuthor == null && p.author == m.author && p.fromStudio == m.fromStudio && p.avatar == m.avatar &&
        p.at.toLocalDate() == m.at.toLocalDate() && m.at.toEpochSecond() - p.at.toEpochSecond() < 420

    fun count(n: Int) = "$n ${if (n == 1) "zpráva" else if (n in 2..4) "zprávy" else "zpráv"}"
}

// ---------- Formátování textu ----------
sealed interface Token {
    data class Text(val v: String) : Token
    data class Styled(val t: String, val c: List<Token>) : Token // b, i, u, s, spoiler, quote, head, small
    data class Code(val v: String) : Token
    data class Pre(val v: String) : Token
    data class Link(val v: String, val href: String) : Token
    data class Emote(val name: String, val url: String) : Token
}

/** Text zprávy na části, stejně jako `tokenize` na webu. Shodu hlídá ChatTest. */
object Tokens {
    private val INLINE: List<Pair<Regex, (MatchResult, Int) -> Token>> = listOf(
        Regex("^```(?:[\\w+-]*\\n)?([\\s\\S]+?)```") to { m, _ -> Token.Pre(m.groupValues[1].removeSuffix("\n")) },
        Regex("^`([^`\\n]+)`") to { m, _ -> Token.Code(m.groupValues[1]) },
        Regex("^\\*\\*([\\s\\S]+?)\\*\\*(?!\\*)") to styled("b"),
        Regex("^__([\\s\\S]+?)__") to styled("u"),
        Regex("^~~([\\s\\S]+?)~~") to styled("s"),
        Regex("^\\|\\|([\\s\\S]+?)\\|\\|") to styled("spoiler"),
        Regex("^\\*([^*\\s](?:[^*]*[^*\\s])?)\\*") to styled("i"),
        Regex("^_([^_\\s](?:[^_]*[^_\\s])?)_(?![\\p{L}\\p{N}])") to styled("i"),
        Regex("^\\[([^\\]\\n]{1,200})\\]\\(<?(https?://[^\\s)>]+)>?\\)") to { m, _ -> Token.Link(m.groupValues[1], m.groupValues[2]) },
        Regex("^<(https?://[^\\s>]+)>") to { m, _ -> Token.Link(m.groupValues[1], m.groupValues[1]) },
        Regex("^https?://[^\\s<>]*[^\\s<>.,;:!?\"')\\]]") to { m, _ -> Token.Link(m.value, m.value) },
        Regex("^<(a?):(\\w{2,32}):(\\d{15,22})>") to { m, _ -> Token.Emote(m.groupValues[2], "https://cdn.discordapp.com/emojis/${m.groupValues[3]}.webp?size=48") },
        Regex("^\\\\([*_~`|\\\\>#-])") to { m, _ -> Token.Text(m.groupValues[1]) },
    )
    private val LINE = Regex("^(>|#{1,3}|-#) (.+)$")

    private fun styled(t: String): (MatchResult, Int) -> Token = { m, d -> Token.Styled(t, inline(m.groupValues[1], d + 1)) }

    private fun inline(s: String, depth: Int = 0): List<Token> {
        if (depth > 6) return listOf(Token.Text(s))
        val out = ArrayList<Token>()
        val text = StringBuilder()
        fun flush() { if (text.isNotEmpty()) { out += Token.Text(text.toString()); text.clear() } }
        var i = 0
        while (i < s.length) {
            // Podtržítko uvnitř slova (nazev_souboru) není kurzíva.
            val inWord = s[i] == '_' && i > 0 && s[i - 1].isLetterOrDigit()
            var hit: Token? = null
            if (!inWord && s[i] in "`*_~|[<h\\") {
                val rest = s.substring(i)
                for ((re, make) in INLINE) {
                    val m = re.find(rest) ?: continue
                    hit = make(m, depth)
                    i += m.value.length
                    break
                }
            }
            if (hit != null) { flush(); out += hit } else text.append(s[i++])
        }
        flush()
        return out
    }

    fun of(content: String): List<Token> {
        val out = ArrayList<Token>()
        val plain = ArrayList<String>()
        fun flush() { if (plain.isNotEmpty()) { out += inline(plain.joinToString("\n")); plain.clear() } }
        var fence = false
        for (line in content.split("\n")) {
            val m = if (fence) null else LINE.find(line)
            if (m != null) {
                flush()
                out += Token.Styled(when (m.groupValues[1]) { ">" -> "quote"; "-#" -> "small"; else -> "head" }, inline(m.groupValues[2]))
                continue
            }
            if (line.split("```").size % 2 == 0) fence = !fence
            plain += line
        }
        flush()
        return out
    }
}
