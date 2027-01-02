package art.vevit.atelier

import android.app.Application
import android.content.Context
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.Network
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import art.vevit.atelier.core.Core
import art.vevit.atelier.core.DocRef
import art.vevit.atelier.data.Account
import art.vevit.atelier.data.Api
import art.vevit.atelier.data.ApiError
import art.vevit.atelier.data.Backstage
import art.vevit.atelier.data.Community
import art.vevit.atelier.data.DocInfo
import art.vevit.atelier.data.Docs
import art.vevit.atelier.data.Library
import art.vevit.atelier.data.Portfolio
import art.vevit.atelier.data.Store
import art.vevit.atelier.data.Sync
import art.vevit.atelier.draw.DrawSession
import art.vevit.atelier.ui.Ic
import art.vevit.atelier.ui.Remote
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.util.UUID

/** Části aplikace v liště. Adresy jsou stejné jako na webu. */
enum class Tab(val label: String, val icon: Ic, val path: String) {
    Drawings("Kresby", Ic.Draw, "/atelier/kresby"), Portfolio("Portfolio", Ic.Portfolio, "/atelier/portfolio"),
    Community("Komunita", Ic.Chat, "/atelier/komunita"), Backstage("Zákulisí", Ic.Book, "/atelier/zakulisi"),
}

/** Společné části aplikace. Plátno žije tady, takže ho otočení displeje ani návrat z pozadí nezavře. */
class App : Application() {
    /** Ukládání a odesílání musí doběhnout, i když se obrazovka mezitím zavře. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    lateinit var prefs: SharedPreferences private set
    lateinit var store: Store private set
    lateinit var account: Account private set
    lateinit var api: Api private set
    lateinit var sync: Sync private set
    lateinit var library: Library private set
    var session by mutableStateOf<DrawSession?>(null)
        private set

    var tab by mutableStateOf(Tab.Drawings)

    /** Po obnově z pozadí se poloha vrací jen jednou, pak už platí to, co je v paměti. */
    var restored = false

    // Obsah části patří jednomu účtu. Po přihlášení jiného nebo odhlášení začínají prázdné.
    var community by mutableStateOf<Community?>(null)
        private set
    var portfolio by mutableStateOf<Portfolio?>(null)
        private set
    var backstage by mutableStateOf<Backstage?>(null)
        private set
    private var owner: String? = null

    /** Ukládání naposledy zavřené kresby: znovu otevřená musí počkat, až bude soubor celý. */
    var closing: Job? = null
        private set

    override fun onCreate() {
        super.onCreate()
        prefs = getSharedPreferences("nastaveni", Context.MODE_PRIVATE)
        store = Store(File(filesDir, "kresby").apply { mkdirs() })
        account = Account(getSharedPreferences("ucet", Context.MODE_PRIVATE))
        api = Api { account.token }
        sync = Sync(store, api, CoreDocs) { UUID.randomUUID().toString() }
        library = Library(this)
        Remote.init(this)
        enter()
        // Co vzniklo bez internetu, se odešle, jakmile se připojení vrátí.
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                scope.launch { session?.flush() ?: if (library.list != null) library.load() else Unit }
            }
        })
    }

    /** Připraví části pro právě přihlášený účet. */
    fun enter() {
        val now = account.user?.uid
        if (now == owner) return
        owner = now
        community = now?.let { Community(this) }
        portfolio = now?.let { Portfolio(this) }
        backstage = now?.let { Backstage(this) }
    }

    /** Odhlásí účet. Kresby v zařízení zůstanou, stažený obsah ostatních částí se smaže. */
    fun signOut() {
        portfolio?.forget()
        backstage?.forget()
        Remote.clear()
        account.signOut()
        enter()
        library.load()
    }

    /** Dotaz na web mimo hlavní vlákno. Neplatné přihlášení se hned zapomene. */
    suspend fun <T> ask(run: (Api) -> T): T = try {
        withContext(Dispatchers.IO) { run(api) }
    } catch (e: ApiError) {
        if (e.status == 401) account.drop()
        throw e
    }

    fun openDrawing(id: String?, title: String = "") {
        if (session != null && id != null && session?.id == id) return
        closeDrawing()
        session = DrawSession(this, id, title)
    }

    fun closeDrawing() {
        val old = session ?: return
        // Nejdřív pryč z obrazovky: zavírání pak obnoví seznam.
        session = null
        closing = old.close()
    }
}

object CoreDocs : Docs {
    fun info(doc: DocRef): DocInfo = JSONObject(Core.docInfo(doc.ptr)!!).let { DocInfo(it.getString("id"), it.getString("title"), it.getLong("updated")) }
    override fun info(file: File): DocInfo? = DocRef.open(file.path)?.use { info(it) }
    override fun rewrite(from: File, to: File, id: String, title: String?): DocInfo? =
        DocRef.open(from.path, id, title)?.use { d -> if (d.write(to.path)) info(d) else null }
}
