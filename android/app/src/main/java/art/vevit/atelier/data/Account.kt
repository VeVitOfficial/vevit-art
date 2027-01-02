package art.vevit.atelier.data

import android.content.SharedPreferences
import android.util.Base64
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import art.vevit.atelier.BuildConfig
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom

/** [admin] smí nastavovat kanály Komunity, [discord] je pozvánka na server. */
data class User(val uid: String, val artist: String, val admin: Boolean = false, val discord: String? = null)

/** Přihlášení VeVit účtem: web v prohlížeči účet ověří a aplikaci předá jednorázový kód (viz lib/app-login.ts). */
class Account(private val prefs: SharedPreferences) {
    val token: String? get() = prefs.getString("token", null)

    /** Účet, jehož kresby aplikace ukazuje. Zůstává i po vypršení tokenu, aby kresby nezmizely. */
    var user by mutableStateOf(prefs.getString("uid", null)?.let { User(it, prefs.getString("artist", null) ?: "Umělec", prefs.getBoolean("admin", false), prefs.getString("discord", null)) })
        private set

    /** Token vypršel, je potřeba se přihlásit znovu. */
    var expired by mutableStateOf(user != null && token == null)
        private set
    val owner get() = user?.uid ?: ""

    /** Adresa, na které prohlížeč začne přihlášení. */
    fun begin(): String {
        val verifier = encode(ByteArray(48).also { SecureRandom().nextBytes(it) })
        prefs.edit { putString("verifier", verifier) }
        val challenge = encode(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        return "${BuildConfig.WEB}/api/auth/app?challenge=$challenge" + if (BuildConfig.DEBUG) "&dev=1" else ""
    }

    /** Dokončí přihlášení kódem z prohlížeče. Účet se změní, až když ho web potvrdí jako umělecký. */
    fun finish(api: Api, code: String): User {
        val verifier = prefs.getString("verifier", null) ?: throw ApiError("Přihlášení začni prosím z aplikace.", 0)
        prefs.edit { remove("verifier") }
        val token = api.call("/api/auth/app", "POST", JSONObject().put("code", code).put("verifier", verifier)).getString("token")
        val me = Api { token }.call("/api/studio/me")
        return save(me, token)
    }

    /** Prodlouží přihlášení a obnoví jméno. Neplatný token se zapomene, kresby v zařízení zůstanou. */
    fun refresh(api: Api) {
        val now = token ?: return
        try {
            save(api.call("/api/studio/me"), now)
        } catch (e: ApiError) {
            if (e.status == 401) drop()
        }
    }

    private fun save(me: JSONObject, token: String): User {
        val next = User(me.getString("uid"), me.getString("artist"), me.optBoolean("admin"), if (me.has("discord")) me.text("discord") else null)
        prefs.edit {
            putString("token", if (me.isNull("token")) token else me.getString("token"))
            putString("uid", next.uid)
            putString("artist", next.artist)
            putBoolean("admin", next.admin)
            putString("discord", next.discord)
        }
        user = next
        expired = false
        return next
    }

    fun drop() {
        prefs.edit { remove("token") }
        expired = user != null
    }

    fun signOut() {
        prefs.edit { clear() }
        user = null
        expired = false
    }

    private fun encode(b: ByteArray) = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
}
