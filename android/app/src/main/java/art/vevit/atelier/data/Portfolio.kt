package art.vevit.atelier.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import art.vevit.atelier.App
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Vlastní portfolio k úpravě. Obsah je JSON ve tvaru webu (lib/portfolio/content.ts) a pole se v něm hledají cestou
 * jako `experiences.0.title`; stejnou cestou server označuje chybu. Pravidla (pole vzhledu, limity) posílá server.
 */
class Portfolio(private val app: App) {
    enum class State { Loading, Failed, None, Ready }
    var state by mutableStateOf(State.Loading)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var nick = ""
        private set
    private var fields = emptySet<String>()
    private var limits = JSONObject()
    var platforms = emptyList<Pair<String, String>>()
        private set
    private var content = JSONObject()
    private var base = ""
    private var urls = JSONObject()

    /** Zvedne se s každou změnou obsahu, pole na obrazovce se podle toho překreslí. */
    private var version by mutableIntStateOf(0)
    var dirty by mutableStateOf(false)
        private set
    var busy by mutableStateOf<String?>(null)
        private set
    var message by mutableStateOf<Pair<Boolean, String>?>(null)
        private set

    /** Pole, které server odmítl, a proč. */
    var fail by mutableStateOf<Pair<String, String>?>(null)
        private set

    /** Portfolio se mezitím změnilo jinde, uložit ho přes to nejde. */
    var conflict by mutableStateOf(false)
        private set
    private val waiting = ArrayList<JSONObject>()
    private val draft = File(app.noBackupFilesDir, "portfolio.json")
    private val uid = app.account.owner

    fun has(field: String) = field in fields
    fun limit(key: String) = limits.optInt(key, 200)
    val hasGallery get() = state == State.Ready && has("gallery")

    /** Načte uložené portfolio. Neuložené změny nepřepíše, pokud o to nejde výslovně ([fresh]). */
    suspend fun load(fresh: Boolean = false) {
        if (busy != null || (dirty && !fresh)) return
        try {
            val r = app.ask { it.call("/api/studio/portfolio") }
            if (dirty && !fresh) return
            error = null
            val p = r.optJSONObject("portfolio")
            if (p == null) {
                state = State.None
                return
            }
            nick = p.getString("nick")
            fields = r.getJSONArray("fields").let { a -> List(a.length()) { a.getString(it) } }.toSet()
            limits = r.getJSONObject("limits")
            platforms = r.each("platforms") { it.getString("id") to it.getString("label") }
            content = p.getJSONObject("content")
            base = p.getString("updatedAt")
            urls = p.getJSONObject("previews")
            dirty = false
            conflict = false
            fail = null
            message = null
            if (fresh) withContext(Dispatchers.IO) { draft.delete() } else resume()
            state = State.Ready
            version++
            waiting.toList().also { waiting.clear() }.forEach(::add)
        } catch (e: ApiError) {
            error = e.message
            if (state != State.Ready) state = State.Failed
        }
    }

    // ---------- Rozdělané změny ----------
    /** Uloží rozdělané změny do zařízení: systém může aplikaci na pozadí ukončit. */
    fun keep() {
        if (state != State.Ready || !dirty) return
        val text = JSONObject().put("uid", uid).put("nick", nick).put("base", base).put("content", content).put("urls", urls).toString()
        app.scope.launch(Dispatchers.IO) { runCatching { draft.writeText(text) } }
    }

    private suspend fun resume() {
        val d = withContext(Dispatchers.IO) { runCatching { JSONObject(draft.readText()) }.getOrNull() } ?: return
        if (d.optString("uid") != uid || d.optString("nick") != nick) return
        content = d.getJSONObject("content")
        base = d.getString("base")
        d.getJSONObject("urls").let { old -> old.keys().forEach { if (!urls.has(it)) urls.put(it, old.get(it)) } }
        dirty = true
        message = true to "Vrátily se sem změny, které nejsou uložené."
    }

    // ---------- Obsah podle cesty ----------
    private fun find(path: String): Any? = path.split('.').fold(content as Any?) { at, key -> step(at, key) }
    private fun step(at: Any?, key: String): Any? = when (at) {
        is JSONObject -> at.opt(key)
        is JSONArray -> key.toIntOrNull()?.let(at::opt)
        else -> null
    }.takeIf { it != JSONObject.NULL }

    fun text(path: String): String { version; return find(path) as? String ?: "" }
    fun exists(path: String): Boolean { version; return find(path) != null }
    fun count(path: String): Int { version; return (find(path) as? JSONArray)?.length() ?: 0 }
    fun image(path: String): Shot? {
        version
        val o = find(path) as? JSONObject ?: return null
        return Shot(urls.optString(o.optString("path")), o.optString("path"), o.optInt("width"), o.optInt("height"))
    }

    fun set(path: String, value: Any?) = change {
        val at = find(path.substringBeforeLast('.', "").ifEmpty { null } ?: return@change put(content, path, value))
        put(at, path.substringAfterLast('.'), value)
    }

    private fun put(at: Any?, key: String, value: Any?) {
        if (at is JSONObject) if (value == null) at.remove(key) else at.put(key, value)
        if (at is JSONArray) if (value != null) at.put(key.toInt(), value)
    }

    fun push(path: String, value: JSONObject) = change { list(path).put(value) }
    fun remove(path: String, i: Int) = change { list(path).remove(i) }
    fun move(path: String, i: Int, by: Int) = change {
        val a = list(path)
        val j = i + by
        if (j in 0 until a.length()) a.get(i).let { x -> a.put(i, a.get(j)); a.put(j, x) }
    }

    private fun list(path: String) = find(path) as? JSONArray ?: JSONArray().also { content.put(path, it) }

    private fun change(edit: () -> Unit) {
        edit()
        version++
        dirty = true
        message = null
        // Chyba patří k poli, které se právě mění, a posunem v seznamu by ukazovala jinam.
        fail = null
    }

    // ---------- Obrázky ----------
    /** Nahraje obrázky postupně a každý předá dál. Chyba jednoho zastaví zbytek. */
    fun upload(files: List<suspend () -> Picture>, place: (JSONObject) -> Unit) {
        if (files.isEmpty() || busy != null) return
        message = null
        app.scope.launch {
            try {
                files.forEachIndexed { i, file ->
                    busy = if (files.size > 1) "Nahrávám ${i + 1} z ${files.size}…" else "Nahrávám obrázek…"
                    place(withContext(Dispatchers.IO) { file() }.let { p -> app.ask { it.portfolioImage(p) } })
                }
            } catch (e: ApiError) {
                message = false to (e.message ?: "")
            } finally {
                busy = null
            }
        }
    }

    /** Popis obrázku ze serveru rozdělí na obsah portfolia a dočasnou adresu náhledu. */
    private fun taken(r: JSONObject, alt: String): JSONObject {
        urls.put(r.getString("path"), r.getString("url"))
        return JSONObject().put("path", r.getString("path")).put("width", r.getInt("width")).put("height", r.getInt("height")).put("alt", alt)
    }

    fun single(field: String, r: JSONObject) = set(field, taken(r, text("$field.alt")))

    fun gallery(r: JSONObject, alt: String = "") = change {
        val old = list("gallery")
        content.put("gallery", JSONArray().put(taken(r, alt)).also { a -> repeat(old.length()) { a.put(old.get(it)) } })
    }

    /** Kresba poslaná z plátna: čeká na popis a uložení. */
    fun add(image: JSONObject) {
        if (state != State.Ready) {
            waiting += image
            return
        }
        if (image.getString("path").substringBefore('/') != nick) return
        gallery(image, image.optString("alt"))
        message = true to "Kresba je první v galerii. Doplň popis a ulož portfolio, teprve pak bude na webu."
    }

    // ---------- Uložení ----------
    fun save() {
        if (busy != null || !dirty) return
        busy = "Ukládám…"
        fail = null
        message = null
        val body = JSONObject().put("content", JSONObject(content.toString())).put("basedOn", base)
        val sent = version
        app.scope.launch {
            try {
                base = app.ask { it.call("/api/studio/portfolio", "PUT", body, 30_000) }.getString("updatedAt")
                // Co se změnilo během ukládání, zůstává neuložené.
                dirty = version != sent
                withContext(Dispatchers.IO) { draft.delete() }
                message = true to "Uloženo, na webu je to hned."
            } catch (e: ApiError) {
                val field = e.data?.optString("field").orEmpty()
                conflict = e.status == 409
                if (field.isNotEmpty()) fail = field to (e.message ?: "")
                message = false to when {
                    conflict -> "Portfolio se mezitím změnilo jinde, třeba na webu. Načti uloženou verzi a změny do ní doplň."
                    field.isNotEmpty() -> "Zkontroluj označené pole."
                    else -> e.message ?: ""
                }
            } finally {
                busy = null
            }
        }
    }

    fun forget() {
        draft.delete()
    }
}
