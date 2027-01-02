package art.vevit.atelier.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import art.vevit.atelier.App
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.Normalizer

data class Guide(
    val id: String, val slug: String, val title: String, val summary: String, val topic: String, val topicLabel: String, val disciplines: List<String>, val forWhom: String,
    val author: String, val minutes: Int, val draft: Boolean, val featured: Int?, val text: String, val saved: Boolean, val read: Boolean,
) {
    val search by lazy { Backstage.plain("$title $summary $text") }
}
data class Tip(val id: String, val body: String, val author: String, val topic: String, val topicLabel: String, val discipline: String, val forWhom: String) {
    val search by lazy { Backstage.plain("$body $author") }
}
data class MyTip(val id: String, val body: String, val status: String)

/** Zákulisí: návody i s texty a tipy. Poslední načtená podoba zůstává v zařízení, takže se dá číst i bez internetu. */
class Backstage(private val app: App) {
    var guides by mutableStateOf<List<Guide>?>(null)
        private set
    var tips by mutableStateOf<List<Tip>>(emptyList())
        private set
    var mine by mutableStateOf<List<MyTip>>(emptyList())
        private set
    var topics by mutableStateOf<List<Pair<String, String>>>(emptyList())
        private set
    var disciplines by mutableStateOf<List<Pair<String, String>>>(emptyList())
        private set
    var error by mutableStateOf<String?>(null)
        private set

    /** Otevřený návod. */
    var slug by mutableStateOf<String?>(null)
    private val file = File(app.noBackupFilesDir, "zakulisi.json")
    private val uid = app.account.owner

    suspend fun load() {
        if (guides == null) withContext(Dispatchers.IO) { runCatching { JSONObject(file.readText()) }.getOrNull() }?.takeIf { it.optString("uid") == uid }?.let(::take)
        try {
            val r = app.ask { it.call("/api/studio/guides") }
            take(r)
            error = null
            withContext(Dispatchers.IO) { runCatching { file.writeText(r.put("uid", uid).toString()) } }
        } catch (e: ApiError) {
            error = if (guides == null) e.message else "${e.message} Vidíš naposledy načtenou podobu."
        }
    }

    private fun take(o: JSONObject) {
        val option = { x: JSONObject -> x.getString("id") to x.getString("label") }
        topics = o.each("topics", option)
        disciplines = o.each("disciplines", option)
        guides = o.each("guides", ::guide)
        tips = o.each("tips") { Tip(it.getString("id"), it.getString("body"), it.getString("author"), it.getString("topic"), it.getString("topicLabel"), it.getString("discipline"), it.getString("forWhom")) }
        mine = o.each("mine") { MyTip(it.getString("id"), it.getString("body"), it.getString("status")) }
    }

    fun save(g: Guide) = app.scope.launch {
        mark(g.id) { it.copy(saved = !g.saved) }
        error = null
        try {
            app.ask { it.call("/api/studio/guides/${g.id}", "PUT", JSONObject().put("saved", !g.saved)) }
        } catch (e: ApiError) {
            mark(g.id) { it.copy(saved = g.saved) }
            error = e.message
        }
    }

    /** Kdo dočte na konec, má návod přečtený. Bez internetu se zkusí znovu při dalším čtení. */
    fun read(g: Guide) = app.scope.launch {
        if (g.read || g.draft) return@launch
        try {
            app.ask { it.call("/api/studio/guides/${g.id}", "PUT", JSONObject().put("read", true)) }
            mark(g.id) { it.copy(read = true) }
        } catch (_: ApiError) {
        }
    }

    private fun mark(id: String, edit: (Guide) -> Guide) {
        guides = guides?.map { if (it.id == id) edit(it) else it }
    }

    /** Pošle tip ke schválení. Vrací chybu, nebo null. */
    suspend fun suggest(body: String, discipline: String, topic: String): String? = try {
        app.ask { it.call("/api/zakulisi/tips", "POST", JSONObject().put("body", body).put("discipline", discipline).put("topic", topic)) }
        app.scope.launch { load() }
        null
    } catch (e: ApiError) {
        e.message
    }

    fun forget() {
        file.delete()
    }

    companion object {
        fun guide(o: JSONObject) = Guide(
            o.getString("id"), o.getString("slug"), o.getString("title"), o.getString("summary"), o.getString("topic"), o.getString("topicLabel"), strings(o.getJSONArray("disciplines")),
            o.getString("forWhom"), o.getString("author"), o.getInt("minutes"), o.getBoolean("draft"), o.optInt("featured").takeIf { it > 0 }, o.getString("text"), o.getBoolean("saved"), o.getBoolean("read"),
        )
        private fun strings(a: JSONArray) = List(a.length()) { a.getString(it) }

        private val MARKS = Regex("[\\u0300-\\u036f]")
        /** Hledání bez ohledu na háčky a velikost písmen: „cenik“ najde „Ceník“. */
        fun plain(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(MARKS, "").lowercase()

        fun filter(all: List<Guide>, topic: String?, discipline: String, saved: Boolean, q: String): List<Guide> {
            val words = words(q)
            return all.filter { g ->
                (topic == null || g.topic == topic) && (!saved || g.saved) && (discipline.isEmpty() || g.disciplines.isEmpty() || discipline in g.disciplines) && words.all { it in g.search }
            }.sortedBy { it.featured ?: 9 }
        }

        fun filterTips(all: List<Tip>, topic: String?, discipline: String, q: String): List<Tip> {
            val words = words(q)
            return all.filter { t -> (topic == null || t.topic == topic) && (discipline.isEmpty() || t.discipline == "all" || t.discipline == discipline) && words.all { it in t.search } }
        }

        private fun words(q: String) = plain(q).split(Regex("\\s+")).filter { it.isNotEmpty() }
    }
}
