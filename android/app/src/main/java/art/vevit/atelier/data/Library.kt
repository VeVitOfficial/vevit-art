package art.vevit.atelier.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import art.vevit.atelier.App
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class Where(val text: String) { Both("v účtu"), Device("jen v zařízení"), Account("v účtu") }
data class Entry(val id: String, val title: String, val updated: Long, val where: Where, val thumb: String?)

/** Seznam kreseb ze zařízení i z účtu. Bez internetu ukáže aspoň ty ze zařízení. */
class Library(private val app: App) {
    var list by mutableStateOf<List<Entry>?>(null)
        private set
    var note by mutableStateOf<String?>(null)
        private set
    private var remote: List<RemoteDrawing> = emptyList()
    private var loading: Job? = null

    fun load() {
        loading?.cancel()
        loading = app.scope.launch {
            show()
            val user = app.account.user
            if (user == null || app.account.expired) {
                remote = emptyList()
                show()
                return@launch
            }
            try {
                remote = withContext(Dispatchers.IO) { app.api.list() }
                note = null
                show()
                send()
            } catch (e: ApiError) {
                if (e.status == 401) app.account.drop()
                note = "${e.message} Vidíš jen kresby z tohoto zařízení."
                remote = emptyList()
                show()
            }
        }
    }

    /** Odešle kresby, které v účtu ještě nejsou. Otevřenou kresbu si odesílá plátno. */
    private suspend fun send() {
        val all = withContext(Dispatchers.IO) { app.store.list(app.account.owner) }.filter { it.waiting && it.id != app.session?.id }
        for (m in all) {
            val ok = withContext(Dispatchers.IO) {
                try {
                    if (app.sync.push(m.id) == Sync.Result.Conflict) app.sync.push(app.sync.fork(m.id).id)
                    null
                } catch (e: ApiError) {
                    e
                }
            }
            if (ok != null) {
                note = "Některé kresby zatím čekají na odeslání do účtu. ${ok.message}"
                break
            }
        }
        if (all.isEmpty()) return
        remote = withContext(Dispatchers.IO) { app.api.list() }
        show()
    }

    private suspend fun show() {
        val owner = app.account.owner
        val local = withContext(Dispatchers.IO) { app.store.list(owner) }
        val map = LinkedHashMap<String, Entry>()
        remote.forEach { map[it.id] = Entry(it.id, it.title, it.updated, Where.Account, it.thumb) }
        local.forEach { map[it.id] = Entry(it.id, it.title, it.updated, if (it.id in map && !it.waiting) Where.Both else Where.Device, map[it.id]?.thumb) }
        list = map.values.sortedByDescending { it.updated }
    }

    fun remove(e: Entry) = app.scope.launch {
        try {
            withContext(Dispatchers.IO) {
                // Účet první: kdyby selhal, kresba by se z něj při dalším načtení vrátila.
                val sent = e.where != Where.Device || (app.store.get(e.id)?.rev ?: 0) > 0
                if (sent) app.api.delete(e.id)
                app.store.remove(e.id)
            }
            remote = remote.filter { it.id != e.id }
            show()
        } catch (x: ApiError) {
            note = "Kresbu se nepodařilo smazat. ${x.message}"
        }
    }

    fun say(text: String?) {
        note = text
    }
}
