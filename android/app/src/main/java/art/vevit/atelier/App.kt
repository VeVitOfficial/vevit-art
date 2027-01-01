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
import art.vevit.atelier.data.DocInfo
import art.vevit.atelier.data.Docs
import art.vevit.atelier.data.Library
import art.vevit.atelier.data.Store
import art.vevit.atelier.data.Sync
import art.vevit.atelier.draw.DrawSession
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.File
import java.util.UUID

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
        // Co vzniklo bez internetu, se odešle, jakmile se připojení vrátí.
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                scope.launch { session?.flush() ?: if (library.list != null) library.load() else Unit }
            }
        })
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
