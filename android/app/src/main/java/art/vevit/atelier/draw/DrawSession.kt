package art.vevit.atelier.draw

import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import art.vevit.atelier.App
import art.vevit.atelier.CoreDocs
import art.vevit.atelier.core.CanvasCore
import art.vevit.atelier.core.Core
import art.vevit.atelier.core.DocRef
import art.vevit.atelier.core.DrawState
import art.vevit.atelier.data.ApiError
import art.vevit.atelier.data.Meta
import art.vevit.atelier.data.Sync
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File

enum class Saving(val text: String) { Saved("Uloženo"), Busy("Ukládám…"), Device("Jen v zařízení"), Error("Neuloženo!") }
enum class Panel(val title: String) {
    Color("Barva"), Tool("Nástroj"), Layers("Vrstvy"), Guides("Vodítka"), Look("Kontrola obrazu"), More("Kresba"), Export("Uložit a sdílet"), Settings("Nastavení"), Versions("Předchozí verze"),
}

/** Otevřená kresba: plátno, jeho stav pro rozhraní a ukládání. Do zařízení hned po změně, do účtu na pozadí. */
class DrawSession(private val app: App, wanted: String?, title: String) {
    /** Id se změní jen při střetu verzí, kdy z kresby vznikne kopie. */
    var id by mutableStateOf(wanted ?: "")
        private set
    var core by mutableStateOf<CanvasCore?>(null)
        private set
    var state by mutableStateOf<DrawState?>(null)
        private set
    var overlay by mutableStateOf(FloatArray(0))
        private set
    var fatal by mutableStateOf<String?>(null)
        private set
    var saving by mutableStateOf(Saving.Saved)
        private set
    var toast by mutableStateOf<String?>(null)
    var panel by mutableStateOf<Panel?>(null)
    var look by mutableStateOf("none")
        private set
    var wheel by mutableStateOf(true)
    var reference by mutableStateOf<Bitmap?>(null)
    var timer by mutableStateOf<Int?>(null)
    /** Píše se do textového pole, klávesy tak nepatří plátnu. */
    var typing by mutableStateOf(false)

    private val store = app.store
    private val disk = Mutex()
    private var closed = false
    private var dirty = false
    private var docVersion = -1L
    private var saveLater: Job? = null
    private var syncLater: Job? = null

    init {
        app.scope.launch {
            try {
                app.closing?.join()
                val doc = withContext(Dispatchers.IO) { if (wanted == null) DocRef(Core.docNew(title)) else open(wanted) }
                if (closed) return@launch doc.close()
                id = CoreDocs.info(doc).id
                core = CanvasCore(doc, app.prefs.getString("platno", null), app.prefs.getBoolean("pero", false), ::onState) { overlay = it }
                val meta = withContext(Dispatchers.IO) { store.get(id) }
                if (meta?.waiting == true) {
                    saving = Saving.Device
                    sync()
                }
            } catch (e: ApiError) {
                fatal = e.message
            }
        }
    }

    private fun open(id: String): DocRef {
        val owner = app.account.owner
        val online = app.account.token != null
        var meta: Meta? = store.get(id)?.takeIf { it.owner == owner && store.doc(id).isFile }
        if (meta == null) {
            if (!online) throw ApiError("Kresba v tomhle zařízení není. Přihlas se, ať ji můžu stáhnout z účtu.", 0)
            meta = app.sync.pull(id, owner)
        } else if (online && !meta.waiting) {
            // V účtu může být novější verze; rozdělané místní změny mají přednost a vyřeší je odeslání.
            val now = runCatching { app.api.open(id, 4_000) }.getOrNull()
            if (now != null && now.rev > meta.rev) runCatching { app.sync.pull(id, owner, now) }
        }
        val doc = DocRef.open(store.doc(id).path) ?: throw ApiError("Kresbu se nepodařilo otevřít.", 0)
        // Aplikace mohla skončit mezi zápisem kresby a údajů: novější je vždycky kresba.
        val info = CoreDocs.info(doc)
        store.edit(id) { (it ?: meta).let { m -> if (info.updated > m.updated) m.copy(title = info.title, updated = info.updated) else m } }
        return doc
    }

    private fun onState(next: DrawState) {
        val old = state
        state = next
        if (docVersion >= 0 && next.docVersion != docVersion) changed()
        docVersion = next.docVersion
        if (old != null && old.settings.toString() != next.settings.toString()) app.prefs.edit { putString("platno", next.settings.toString()) }
        if (next.penSeen && old?.penSeen != true) app.prefs.edit { putBoolean("pero", true) }
        for (n in next.notices) when (n) {
            "layerLocked" -> blocked("Vrstva „${next.active.name}“ je zamčená. Odemkni ji, nebo vyber jinou.")
            "layerHidden" -> blocked("Vrstva „${next.active.name}“ je skrytá. Ukaž ji, nebo vyber jinou.")
            "badPicture" -> toast = "Tenhle obrázek se nepodařilo otevřít."
        }
    }

    private fun blocked(text: String) {
        toast = text
        panel = Panel.Layers
    }

    fun run(name: String, vararg args: Pair<String, Any?>) {
        core?.command(name, *args)
    }

    fun toggle(p: Panel) {
        panel = if (panel == p) null else p
    }

    fun showLook(next: String) {
        look = next
        core?.look(next)
    }

    // ---------- Ukládání ----------
    private fun changed() {
        if (closed) return
        dirty = true
        saving = Saving.Busy
        saveLater?.cancel()
        saveLater = app.scope.launch {
            delay(900)
            save()
        }
        if (syncLater?.isActive != true) syncLater = app.scope.launch {
            delay(25_000)
            sync()
        }
    }

    /** Zapíše kresbu do zařízení. Vrací false, když to nejde. */
    suspend fun save(): Boolean = withContext(NonCancellable) {
        disk.withLock {
            if (!dirty) return@withLock true
            dirty = false
            val owner = app.account.owner
            val doc = core?.snapshot() ?: return@withLock false
            try {
                withContext(Dispatchers.IO) { doc.use { write(it, owner) } }
                if (!dirty) saving = Saving.Device
                true
            } catch (e: Exception) {
                android.util.Log.e("Atelier", "uložení do zařízení", e)
                dirty = true
                saving = Saving.Error
                toast = "Kresbu se nepodařilo uložit do zařízení. Zkontroluj volné místo a raději ji exportuj."
                false
            }
        }
    }

    private fun write(doc: DocRef, owner: String) {
        val info = CoreDocs.info(doc)
        store.save(info.id, info.title.ifBlank { "Bez názvu" }, info.updated, owner) { doc.write(it.path) }
        val size = doc.size(4.0, 360.0)
        if (size == null) store.thumb(info.id).delete()
        else {
            val out = ByteArrayOutputStream()
            doc.image(size).run {
                compress(Bitmap.CompressFormat.JPEG, 72, out)
                recycle()
            }
            store.write(store.thumb(info.id), out.toByteArray())
            store.keepVersion(info.id)
        }
    }

    private suspend fun sync() {
        if (!save() || app.account.user == null || app.account.expired) return
        // Při odesílání se kreslí a ukládá dál, zámek se bere jen na přejmenování při střetu.
        val now = id
        if (withContext(Dispatchers.IO) { store.get(now) }?.waiting != true) {
            if (!dirty) saving = Saving.Saved
            return
        }
        if (!dirty) saving = Saving.Busy
        try {
            when (val r = withContext(NonCancellable + Dispatchers.IO) { app.sync.push(now) }) {
                is Sync.Result.Done -> if (!dirty) saving = if (r.meta.waiting) Saving.Device else Saving.Saved
                Sync.Result.Conflict -> {
                    save()
                    disk.withLock {
                        val copy = withContext(NonCancellable + Dispatchers.IO) { app.sync.fork(now) }
                        id = copy.id
                        run("identity", "id" to copy.id, "title" to copy.title)
                    }
                    toast = "Kresba se mezitím změnila na jiném zařízení. Tahle verze se uložila jako kopie."
                    // Kopie je nová kresba, další střet jí nehrozí: do účtu může hned.
                    sync()
                }
            }
        } catch (e: ApiError) {
            if (!dirty) saving = Saving.Device
            if (e.status == 401) app.account.drop()
            if (e.status == 413 || e.status == 409) toast = e.message
        }
    }

    /** Uloží a odešle hned, třeba když aplikace odchází na pozadí. */
    fun flush() {
        syncLater?.cancel()
        app.scope.launch { sync() }
    }

    /** Zavře plátno. Hotovo je, jakmile je kresba v zařízení; do účtu se pak dosílá dál. */
    fun close(): Job {
        closed = true
        saveLater?.cancel()
        syncLater?.cancel()
        return app.scope.launch {
            save()
            core?.close()
            core = null
            app.scope.launch {
                sync()
                if (app.session == null) app.library.load()
            }
        }
    }

    // ---------- Obrázky a verze ----------
    fun insert(uri: Uri) = app.scope.launch {
        val src = withContext(Dispatchers.IO) { runCatching { Pictures.dataUrl(app, uri) }.getOrNull() }
        if (src == null) toast = "Tenhle obrázek se nepodařilo otevřít."
        else {
            run("picture", "src" to src)
            panel = null
        }
    }

    fun openReference(uri: Uri) = app.scope.launch {
        reference = withContext(Dispatchers.IO) { runCatching { Pictures.read(app, uri, 1600) }.getOrNull() }
        if (reference == null) toast = "Tenhle obrázek se nepodařilo otevřít." else panel = null
    }

    fun versions(): List<Long> = store.listVersions(id)
    fun restore(at: Long) = app.scope.launch {
        val file: File = store.version(id, at)
        val doc = withContext(Dispatchers.IO) { DocRef.open(file.path) }
        if (doc == null) toast = "Tuhle verzi se nepodařilo otevřít."
        else {
            core?.restore(doc) ?: doc.close()
            panel = null
            toast = "Starší verze je zpátky. Krokem zpět se vrátíš."
        }
    }
}
