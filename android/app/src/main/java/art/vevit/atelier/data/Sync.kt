package art.vevit.atelier.data

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Base64
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

/** Údaje ze souboru kresby. */
class DocInfo(val id: String, val title: String, val updated: Long)

/** Práce se souborem kresby, kterou umí jen jádro. Rozhraní kvůli testům. */
interface Docs {
    fun info(file: File): DocInfo?

    /** Přečte kresbu z [from], opraví ji a zapíše do [to] s novým id, případně i názvem. */
    fun rewrite(from: File, to: File, id: String, title: String? = null): DocInfo?
}

/**
 * Kresby v účtu. Zařízení má vždycky přednost: kreslí se bez internetu a do účtu se odesílá na pozadí.
 * Když se stejná kresba mezitím změnila jinde, nic se nepřepíše: místní verze se uloží jako kopie.
 */
class Sync(private val store: Store, private val remote: Remote, private val docs: Docs, private val newId: () -> String) {
    sealed interface Result {
        data class Done(val meta: Meta) : Result
        data object Conflict : Result
    }

    @Synchronized
    fun push(id: String): Result {
        val meta = store.get(id) ?: throw ApiError("Kresba v zařízení není.", 0)
        // Obsah a čas ze stejného čtení: během odesílání se může kreslit dál.
        val copy = File(store.doc(id).path + ".odeslat")
        store.doc(id).copyTo(copy, overwrite = true)
        try {
            val info = docs.info(copy) ?: throw ApiError("Kresbu se nepodařilo přečíst.", 0)
            return push(meta, info, gzip(copy.readBytes()), 3)
        } finally {
            copy.delete()
        }
    }

    private fun push(meta: Meta, info: DocInfo, file: ByteArray, tries: Int): Result {
        val id = meta.id
        val path = remote.upload(id, file)
        store.edit(id) { old -> (old ?: meta).let { it.copy(sent = (it.sent + Sent(path, info.updated)).takeLast(6)) } }
        fun done(rev: Int, synced: Long) = store.edit(id) { (it ?: meta).copy(rev = rev, synced = synced, sent = emptyList()) }
        try {
            return Result.Done(done(remote.commit(id, info.title.ifBlank { "Bez názvu" }, thumbUrl(id), meta.rev, path), info.updated))
        } catch (e: ApiError) {
            if (e.status != 409) throw e
            val now = remote.open(id)
            val fresh = store.get(id)
            // V účtu je naše dřívější odeslání (aplikace skončila, než přišlo potvrzení), ne cizí změna.
            val mine = now?.let { n -> fresh?.sent?.find { it.path == n.path }?.updated ?: fresh?.synced?.takeIf { fresh.rev == n.rev } }
            if (now == null || mine == null || tries <= 1) return Result.Conflict
            val known = done(now.rev, mine)
            return if (mine >= info.updated) Result.Done(known) else push(known, info, file, tries - 1)
        }
    }

    /** Stáhne kresbu z účtu do zařízení. */
    @Synchronized
    fun pull(id: String, owner: String, known: RemoteFile? = null): Meta {
        val r = known ?: remote.open(id) ?: throw ApiError("Kresba v účtu není.", 404)
        val raw = File(store.doc(id).path + ".stazeno")
        raw.parentFile?.mkdirs()
        try {
            raw.writeBytes(runCatching { GZIPInputStream(ByteArrayInputStream(remote.download(r.url))).readBytes() }.getOrElse { if (it is ApiError) throw it else throw broken() })
            // Id z adresy, ne ze souboru: pod ním se kresba příště zase uloží.
            val info = docs.rewrite(raw, store.doc(id), id) ?: throw broken()
            r.thumb?.substringAfter("base64,", "")?.takeIf { it.isNotEmpty() }?.let { t -> runCatching { store.write(store.thumb(id), Base64.getDecoder().decode(t)) } }
            return store.edit(id) { Meta(id, info.title, info.updated, owner, r.rev, info.updated) }
        } finally {
            raw.delete()
            if (store.get(id) == null) store.remove(id)
        }
    }

    private fun broken() = ApiError("Kresbu se nepodařilo stáhnout z účtu.", 0)

    /** Střet: místní verze dostane nové id a jméno, původní kresba zůstane v účtu, jak je. */
    @Synchronized
    fun fork(id: String): Meta {
        val old = store.get(id) ?: throw ApiError("Kresba v zařízení není.", 0)
        val copy = newId()
        store.doc(copy).parentFile?.mkdirs()
        val info = docs.rewrite(store.doc(id), store.doc(copy), copy, "${old.title} (kopie)".take(120)) ?: throw ApiError("Kopii se nepodařilo uložit.", 0)
        store.thumb(id).takeIf { it.isFile }?.copyTo(store.thumb(copy), overwrite = true)
        val meta = store.edit(copy) { Meta(copy, info.title, info.updated, old.owner) }
        store.remove(id)
        return meta
    }

    private fun thumbUrl(id: String): String? = store.thumb(id).takeIf { it.isFile }
        ?.let { "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(it.readBytes()) }?.takeIf { it.length <= 200_000 }

    private fun gzip(bytes: ByteArray) = ByteArrayOutputStream().also { out -> GZIPOutputStream(out).use { it.write(bytes) } }.toByteArray()
}
