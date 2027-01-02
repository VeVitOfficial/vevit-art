package art.vevit.atelier

import android.annotation.SuppressLint
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import art.vevit.atelier.data.ApiError
import art.vevit.atelier.draw.CanvasHost
import art.vevit.atelier.draw.DrawScreen
import art.vevit.atelier.draw.Panel
import art.vevit.atelier.draw.TOOLS
import art.vevit.atelier.draw.set
import art.vevit.atelier.draw.sizeToSlider
import art.vevit.atelier.draw.sliderToSize
import art.vevit.atelier.ui.Shell
import art.vevit.atelier.ui.Theme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Jediné okno aplikace: její části s lištou, nebo otevřené plátno pod ovládáním. */
class MainActivity : ComponentActivity() {
    private val app get() = application as App
    private lateinit var canvas: CanvasHost

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(navigationBarStyle = SystemBarStyle.auto(0, 0))
        super.onCreate(savedInstanceState)
        canvas = CanvasHost(this).apply {
            visibility = View.GONE
            // Na telefonu panel zakrývá půlku plátna: první dotyk plátna ho zavře, na tabletu zůstane vedle.
            onTouch = {
                currentFocus?.clearFocus()
                if (width / resources.displayMetrics.density < 716) app.session?.panel = null
            }
        }
        val ui = ComposeView(this)
        setContentView(FrameLayout(this).apply { addView(canvas); addView(ui) })
        ui.setContent {
            Theme {
                val s = app.session
                LaunchedEffect(s?.core) {
                    canvas.visibility = if (s == null) View.GONE else View.VISIBLE
                    canvas.show(s?.core)
                }
                // Pomocné čáry se mění s každým pohybem pera, rozhraní se kvůli nim nepřekresluje.
                LaunchedEffect(s) { snapshotFlow { s?.overlay ?: FloatArray(0) }.collect(canvas::overlay) }
                LaunchedEffect(s == null) { fullscreen(s != null) }
                val night = isSystemInDarkTheme()
                LaunchedEffect(night) { tint(night) }
                CompositionLocalProvider(LocalUriHandler provides links) {
                    if (s == null) Shell(app, { browse(app.account.begin()) }, ::go)
                    else DrawScreen(app, s, { app.closeDrawing() }) { app.openDrawing(null) }
                }
            }
        }
        // Systém mohl aplikaci na pozadí ukončit: otevře se zpátky rozdělaná kresba.
        if (savedInstanceState == null) return handle(intent)
        if (app.restored) return
        app.restored = true
        app.tab = Tab.entries.find { it.name == savedInstanceState.getString("cast") } ?: Tab.Drawings
        app.community?.opened = savedInstanceState.getString("kanal")
        app.backstage?.slug = savedInstanceState.getString("navod")
        if (app.session == null) savedInstanceState.getString("kresba")?.takeIf { it.isNotEmpty() && app.store.get(it) != null }?.let { app.openDrawing(it) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString("kresba", app.session?.id)
        outState.putString("cast", app.tab.name)
        outState.putString("kanal", app.community?.opened)
        outState.putString("navod", app.backstage?.slug)
    }

    override fun onStart() {
        super.onStart()
        if (app.session == null) app.library.load()
        lifecycleScope.launch(Dispatchers.IO) { runCatching { app.account.refresh(app.api) } }
    }

    override fun onStop() {
        super.onStop()
        app.session?.flush()
        app.portfolio?.keep()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= TRIM_MEMORY_BACKGROUND) app.session?.core?.trim()
    }

    private fun handle(intent: Intent) {
        val uri = intent.data ?: return
        when {
            uri.scheme == "vevit-atelier" -> uri.getQueryParameter("code")?.let(::signIn)
            !section(uri) -> app.closeDrawing()
        }
        // Zpracovaný odkaz se po otočení nebo návratu nesmí provést znovu.
        setIntent(Intent(this, javaClass))
    }

    /** Otevře část aplikace, které adresa na webu odpovídá. Jinou nechá na prohlížeči. */
    private fun section(uri: Uri): Boolean {
        val path = uri.path?.trimEnd('/') ?: return false
        if (path == "/atelier/platno") {
            app.openDrawing(uri.getQueryParameter("id")?.takeIf { ID.matches(it) }, uri.getQueryParameter("tema")?.take(120) ?: "")
            return true
        }
        val tab = Tab.entries.find { it.path == path } ?: Tab.Backstage.takeIf { path.startsWith("${it.path}/") } ?: return false
        app.closeDrawing()
        app.tab = tab
        if (tab == Tab.Community) uri.getQueryParameter("kanal")?.takeIf { CHANNEL.matches(it) }?.let { app.community?.open(it) }
        if (tab == Tab.Backstage) app.backstage?.slug = path.removePrefix(tab.path).trim('/').ifEmpty { null }
        return true
    }

    /** Odkaz z aplikace: buď její vlastní část, nebo web. Cesta bez adresy patří na web Ateliéru. */
    private fun go(link: String) {
        val uri = Uri.parse(
            when {
                link.startsWith("#") -> return
                link.startsWith("/") && !link.startsWith("//") -> BuildConfig.WEB + link
                Uri.parse(link).scheme == null -> "${BuildConfig.WEB}${Tab.Backstage.path}/$link"
                else -> link
            },
        )
        if (uri.host == Uri.parse(BuildConfig.WEB).host && section(uri)) return
        // Cizí text smí otevřít jen web a e-mail, ne jiné aplikace v zařízení.
        if (uri.scheme?.lowercase() in setOf("https", "http", "mailto")) browse(uri.toString())
    }

    private val links = object : UriHandler {
        override fun openUri(uri: String) = go(uri)
    }

    private fun signIn(code: String) = app.scope.launch {
        try {
            val user = withContext(Dispatchers.IO) { app.account.finish(app.api, code).also { app.store.adopt(it.uid) } }
            app.enter()
            app.library.say(null)
            app.session?.let { it.toast = "Přihlášený účet: ${user.artist}"; it.flush() }
        } catch (e: ApiError) {
            app.library.say("Přihlášení se nepovedlo. ${e.message}")
            app.session?.toast = e.message
            return@launch
        }
        app.library.load()
    }

    /** Karta prohlížeče nad aplikací; bez prohlížeče, který ji umí, se otevře obyčejně. */
    private fun browse(url: String) {
        val tab = Intent(Intent.ACTION_VIEW, Uri.parse(url)).putExtras(Bundle().apply { putBinder("android.support.customtabs.extra.SESSION", null) })
        tab.addCategory(Intent.CATEGORY_BROWSABLE)
        try {
            startActivity(tab)
        } catch (e: android.content.ActivityNotFoundException) {
            app.library.say("V zařízení chybí webový prohlížeč.")
        }
    }

    private fun fullscreen(on: Boolean) {
        val bars = WindowCompat.getInsetsController(window, window.decorView)
        bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (on) bars.hide(WindowInsetsCompat.Type.systemBars()) else bars.show(WindowInsetsCompat.Type.systemBars())
        // Při kreslení podle předlohy se na displej dlouho nesahá.
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    /** Ikony systémových lišt podle motivu, který se může přepnout i za běhu. */
    private fun tint(night: Boolean) {
        val bars = WindowCompat.getInsetsController(window, window.decorView)
        bars.isAppearanceLightStatusBars = !night
        bars.isAppearanceLightNavigationBars = !night
    }

    // ---------- Klávesnice ----------
    // Veřejná metoda Activity; lint ji hlásí jen kvůli značce uvnitř androidx.core.
    @SuppressLint("RestrictedApi")
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val s = app.session
        if (s?.core == null || s.typing) return super.dispatchKeyEvent(event)
        if (event.keyCode == KeyEvent.KEYCODE_SPACE) {
            canvas.panning = event.action == KeyEvent.ACTION_DOWN
            return true
        }
        if (event.action != KeyEvent.ACTION_DOWN) return super.dispatchKeyEvent(event)
        val d = s.state ?: return super.dispatchKeyEvent(event)
        val used = if (event.isCtrlPressed) when (event.keyCode) {
            KeyEvent.KEYCODE_Z -> { s.run(if (event.isShiftPressed) "redo" else "undo"); true }
            KeyEvent.KEYCODE_Y -> { s.run("redo"); true }
            KeyEvent.KEYCODE_A -> { s.run("tool", "tool" to "select"); s.run("selectAll"); true }
            KeyEvent.KEYCODE_D -> { s.run("duplicateSelected"); true }
            KeyEvent.KEYCODE_S -> { s.panel = Panel.Export; true }
            KeyEvent.KEYCODE_V -> paste()
            else -> false
        } else when (event.keyCode) {
            KeyEvent.KEYCODE_DEL, KeyEvent.KEYCODE_FORWARD_DEL -> { s.run("deleteSelected"); true }
            KeyEvent.KEYCODE_ESCAPE -> { s.panel = null; s.run("selectNone"); if (d.pickMode) s.run("pickMode", "on" to false); true }
            KeyEvent.KEYCODE_I -> { s.run("pickMode", "on" to true); true }
            KeyEvent.KEYCODE_H -> { s.run("flip"); true }
            KeyEvent.KEYCODE_0 -> { s.run("fit"); true }
            KeyEvent.KEYCODE_LEFT_BRACKET, KeyEvent.KEYCODE_RIGHT_BRACKET -> {
                val v = d.setting(d.tool)
                s.set(d.tool, v.copy(size = sliderToSize(sizeToSlider(v.size) + if (event.keyCode == KeyEvent.KEYCODE_LEFT_BRACKET) -0.03 else 0.03)))
                true
            }
            else -> TOOLS.find { it.key == event.keyCharacterMap.getDisplayLabel(event.keyCode) }?.let { s.run("tool", "tool" to it.id); true } ?: false
        }
        return used || super.dispatchKeyEvent(event)
    }

    private fun paste(): Boolean {
        val uri = getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.uri ?: return false
        app.session?.insert(uri)
        return true
    }

    private companion object {
        val ID = Regex("[0-9a-fA-F-]{36}")
        val CHANNEL = Regex("\\d{15,22}")
    }
}
