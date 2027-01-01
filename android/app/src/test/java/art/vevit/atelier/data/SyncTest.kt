package art.vevit.atelier.data

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

/** Ukládání a střety verzí: kresba se nesmí ztratit ani přepsat, ať spadne cokoli. */
class SyncTest {
    @get:Rule val tmp = TemporaryFolder()

    /** Soubor kresby je tu řádek „id|název|čas|obsah“. */
    private object FakeDocs : Docs {
        override fun info(file: File) = file.readText().split("|").takeIf { it.size == 4 }?.let { DocInfo(it[0], it[1], it[2].toLong()) }
        override fun rewrite(from: File, to: File, id: String, title: String?): DocInfo? {
            val p = from.readText().split("|").takeIf { it.size == 4 } ?: return null
            to.writeText("$id|${title ?: p[1]}|${p[2].toLong() + if (title == null) 0 else 1}|${p[3]}")
            return info(to)
        }
    }

    private class FakeRemote : Remote {
        class Row(var title: String, var rev: Int, var path: String)
        val rows = HashMap<String, Row>()
        val files = HashMap<String, ByteArray>()
        var offline = false
        /** Server verzi zapíše, ale odpověď se cestou ztratí. */
        var loseAnswer = false
        private var n = 0
        override fun list() = rows.map { (id, r) -> RemoteDrawing(id, r.title, r.rev, null, 0) }
        override fun open(id: String) = rows[id]?.let { RemoteFile(it.path, it.path, it.rev, it.title, null) }
        override fun upload(id: String, file: ByteArray): String {
            if (offline) throw ApiError("offline", 0)
            return "$id/${n++}".also { files[it] = file }
        }
        override fun commit(id: String, title: String, thumb: String?, base: Int, path: String): Int {
            val row = rows[id]
            if ((row?.rev ?: 0) != base) throw ApiError("střet", 409)
            rows[id] = Row(title, base + 1, path)
            if (loseAnswer) { loseAnswer = false; throw ApiError("spojení spadlo", 0) }
            return base + 1
        }
        override fun download(url: String) = files[url] ?: throw ApiError("není", 404)
        override fun delete(id: String) { rows.remove(id) }
        fun text(id: String) = String(GZIPInputStream(ByteArrayInputStream(files[rows[id]!!.path])).readBytes())
        fun change(id: String, text: String) {
            val out = ByteArrayOutputStream()
            GZIPOutputStream(out).use { it.write(text.toByteArray()) }
            val path = "$id/jine${n++}"
            files[path] = out.toByteArray()
            rows[id] = Row("odjinud", (rows[id]?.rev ?: 0) + 1, path)
        }
    }

    private lateinit var store: Store
    private lateinit var remote: FakeRemote
    private lateinit var sync: Sync

    @Before fun start() {
        store = Store(tmp.root)
        remote = FakeRemote()
        var n = 0
        sync = Sync(store, remote, FakeDocs) { "kopie-${n++}" }
    }

    private fun draw(id: String, at: Long, content: String, owner: String = "ja") =
        store.save(id, "Kresba", at, owner) { it.writeText("$id|Kresba|$at|$content"); true }

    private fun done(r: Sync.Result) = (r as Sync.Result.Done).meta

    @Test fun `uloží a odešle postupně dvě verze`() {
        draw("a", 10, "prvni")
        assertTrue(store.get("a")!!.waiting)
        assertEquals(1, done(sync.push("a")).rev)
        assertFalse(store.get("a")!!.waiting)
        draw("a", 20, "druha")
        assertEquals(1, store.get("a")!!.rev)
        assertEquals(2, done(sync.push("a")).rev)
        assertEquals("a|Kresba|20|druha", remote.text("a"))
    }

    @Test fun `bez internetu zůstane co odeslat`() {
        draw("a", 10, "x")
        remote.offline = true
        try { sync.push("a"); fail() } catch (e: ApiError) { assertEquals(0, e.status) }
        assertTrue(store.get("a")!!.waiting)
        remote.offline = false
        assertFalse(done(sync.push("a")).waiting)
    }

    @Test fun `ztracená odpověď serveru není střet`() {
        draw("a", 10, "prvni")
        remote.loseAnswer = true
        try { sync.push("a"); fail() } catch (_: ApiError) { }
        draw("a", 20, "druha")
        val m = done(sync.push("a"))
        assertEquals(2, m.rev)
        assertFalse(m.waiting)
        assertEquals("a|Kresba|20|druha", remote.text("a"))
    }

    @Test fun `změna z jiného zařízení se nepřepíše a místní verze zůstane jako kopie`() {
        draw("a", 10, "moje")
        sync.push("a")
        remote.change("a", "a|odjinud|15|cizi")
        draw("a", 20, "moje dalsi")
        assertEquals(Sync.Result.Conflict, sync.push("a"))
        val copy = sync.fork("a")
        assertEquals("Kresba (kopie)", copy.title)
        assertEquals("ja", copy.owner)
        assertNull(store.get("a"))
        assertEquals("kopie-0|Kresba (kopie)|21|moje dalsi", store.doc(copy.id).readText())
        sync.push(copy.id)
        assertEquals("a|odjinud|15|cizi", remote.text("a"))
        assertEquals(2, remote.rows.size)
    }

    @Test fun `stažená kresba je uložená i odeslaná`() {
        remote.change("b", "puvodni|Z webu|50|x")
        val m = sync.pull("b", "ja")
        assertEquals(Meta("b", "Z webu", 50, "ja", 1, 50), m)
        assertEquals("b|Z webu|50|x", store.doc("b").readText())
    }

    @Test fun `poškozené stažení po sobě nic nenechá`() {
        remote.change("b", "nesmysl")
        try { sync.pull("b", "ja"); fail() } catch (_: ApiError) { }
        assertFalse(File(tmp.root, "b").exists())
        draw("b", 5, "mistni")
        try { sync.pull("b", "ja"); fail() } catch (_: ApiError) { }
        assertEquals("místní verze zůstala", "b|Kresba|5|mistni", store.doc("b").readText())
    }

    @Test fun `kresby účtů se nemíchají a bez účtu je převezme přihlášený`() {
        draw("a", 1, "x", owner = "")
        draw("b", 2, "x", owner = "ja")
        draw("c", 3, "x", owner = "nekdo")
        assertEquals(listOf("a"), store.list("").map { it.id })
        store.adopt("ja")
        assertEquals(listOf("b", "a"), store.list("ja").map { it.id })
        assertEquals(listOf("c"), store.list("nekdo").map { it.id })
    }

    @Test fun `verzí je nejvýš dvanáct a ne častěji než po pěti minutách`() {
        draw("a", 1, "x")
        repeat(20) { store.keepVersion("a", 1_000_000L + it * 300_000L) }
        store.keepVersion("a", 1_000_000L + 19 * 300_000L + 1000)
        val all = store.listVersions("a")
        assertEquals(12, all.size)
        assertEquals(1_000_000L + 19 * 300_000L, all.first())
        assertArrayEquals(store.doc("a").readBytes(), store.version("a", all.last()).readBytes())
    }

    @Test fun `poškozené údaje aplikaci neshodí`() {
        draw("a", 1, "x")
        File(tmp.root, "a/udaje.json").writeText("{")
        assertNull(store.get("a"))
        assertTrue(store.list("ja").isEmpty())
    }
}
