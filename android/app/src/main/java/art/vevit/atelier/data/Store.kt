package art.vevit.atelier.data

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class Sent(val path: String, val updated: Long)

/** Údaje o kresbě v zařízení. */
data class Meta(
    val id: String, val title: String, val updated: Long,
    /** Čí kresba to je (uid účtu, prázdné = bez účtu). Na sdíleném tabletu se kresby účtů nemíchají. */
    val owner: String,
    /** Poslední verze uložená v účtu; 0 = ještě nikdy. */
    val rev: Int = 0,
    /** `updated` té verze; když je menší než [updated], je co odeslat. */
    val synced: Long = 0,
    /** Poslední odeslané soubory. Když se ztratí jen odpověď serveru, pozná se podle nich vlastní verze. */
    val sent: List<Sent> = emptyList(),
) {
    val waiting get() = synced < updated

    fun json(): String = JSONObject().put("id", id).put("title", title).put("updated", updated).put("owner", owner).put("rev", rev).put("synced", synced)
        .put("sent", JSONArray(sent.map { JSONObject().put("path", it.path).put("updated", it.updated) })).toString()

    companion object {
        fun parse(text: String): Meta? = runCatching {
            val o = JSONObject(text)
            val sent = o.optJSONArray("sent") ?: JSONArray()
            Meta(
                o.getString("id"), o.getString("title"), o.getLong("updated"), o.getString("owner"), o.optInt("rev"), o.optLong("synced"),
                List(sent.length()) { sent.getJSONObject(it).let { s -> Sent(s.getString("path"), s.getLong("updated")) } },
            )
        }.getOrNull()
    }
}

/**
 * Kresby v zařízení: složka pro každou kresbu se souborem kresby, údaji, náhledem a staršími verzemi.
 * Každý soubor se nejdřív zapíše vedle a pak přejmenuje, takže výpadek nechá předchozí verzi celou.
 */
class Store(private val root: File) {
    private val name = Regex("[0-9A-Za-z-]{1,64}")
    private fun dir(id: String): File {
        require(name.matches(id)) { "Neplatné id kresby" }
        return File(root, id)
    }

    fun doc(id: String) = File(dir(id), "kresba.json")
    fun thumb(id: String) = File(dir(id), "nahled.jpg")
    private fun meta(id: String) = File(dir(id), "udaje.json")
    private fun versions(id: String) = File(dir(id), "verze")

    fun get(id: String): Meta? = meta(id).takeIf { it.isFile }?.let { Meta.parse(it.readText()) }

    fun list(owner: String): List<Meta> = root.listFiles().orEmpty().filter { it.isDirectory && name.matches(it.name) }
        .mapNotNull { get(it.name) }.filter { it.owner == owner }.sortedByDescending { it.updated }

    /** Přečte a přepíše údaje najednou: ukládání a odesílání běží vedle sebe a nesmí si je přepsat. */
    @Synchronized
    fun edit(id: String, change: (Meta?) -> Meta): Meta {
        val next = change(get(id))
        write(meta(id), next.json().toByteArray())
        return next
    }

    /** Uloží kresbu: [save] zapíše soubor na danou cestu. Údaje se změní až po něm. */
    fun save(id: String, title: String, updated: Long, owner: String, save: (File) -> Boolean): Meta {
        dir(id).mkdirs()
        if (!save(doc(id))) throw java.io.IOException("Kresbu se nepodařilo zapsat.")
        return edit(id) { old -> old?.copy(title = title, updated = updated, owner = owner) ?: Meta(id, title, updated, owner) }
    }

    fun write(to: File, bytes: ByteArray) {
        to.parentFile?.mkdirs()
        val tmp = File(to.path + ".tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(to)) throw java.io.IOException("Soubor se nepodařilo zapsat.")
    }

    /** Průběžná verze, nejvýš jedna za pět minut; zůstává jich dvanáct. */
    @Synchronized
    fun keepVersion(id: String, now: Long = System.currentTimeMillis()) {
        val all = listVersions(id)
        if (all.isNotEmpty() && now - all.first() < EVERY) return
        write(version(id, now), doc(id).readBytes())
        listVersions(id).drop(KEEP).forEach { version(id, it).delete() }
    }

    fun version(id: String, at: Long) = File(versions(id), "$at.json")
    fun listVersions(id: String): List<Long> = versions(id).list().orEmpty().mapNotNull { it.removeSuffix(".json").toLongOrNull() }.sortedDescending()

    @Synchronized
    fun remove(id: String) {
        dir(id).deleteRecursively()
    }

    /** Kresby nakreslené bez účtu připadnou tomu, kdo se přihlásí. */
    fun adopt(owner: String) = list("").forEach { m -> edit(m.id) { (it ?: m).copy(owner = owner) } }

    private companion object {
        const val EVERY = 5 * 60_000L
        const val KEEP = 12
    }
}
