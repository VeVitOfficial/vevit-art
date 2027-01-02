package art.vevit.atelier.data

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId

class ChatTest {
    private val prague = ZoneId.of("Europe/Prague")
    private fun message(id: String, author: String = "Ema", at: String = "2026-10-01T10:00:00.000000+00:00", reply: JSONObject? = null) = Chat.message(
        JSONObject().put("id", id).put("at", at).put("edited", false).put("mine", false).put("text", "ahoj").put("reply", reply ?: JSONObject.NULL).put("thread", JSONObject.NULL)
            .put("author", JSONObject().put("name", author).put("avatar", JSONObject.NULL).put("fromStudio", true).put("bot", false))
            .put("images", JSONArray()).put("files", JSONArray()).put("embeds", JSONArray()).put("reactions", JSONArray()),
        prague,
    )

    private fun show(t: Token): String = when (t) {
        is Token.Text -> t.v
        is Token.Code -> "code(${t.v})"
        is Token.Pre -> "pre(${t.v})"
        is Token.Link -> "link(${t.v}|${t.href})"
        is Token.Emote -> "emoji(${t.name})"
        is Token.Styled -> "${t.t}(${t.c.joinToString("") { show(it) }})"
    }
    private fun show(s: String) = Tokens.of(s).joinToString("") { show(it) }

    @Test fun formatovani() {
        assertEquals("b(tučně) a i(šikmo)", show("**tučně** a *šikmo*"))
        assertEquals("b(i(obojí))", show("**_obojí_**"))
        assertEquals("nazev_souboru_v2.png", show("nazev_souboru_v2.png"))
        assertEquals("spoiler(konec)", show("||konec||"))
        assertEquals("code(**ne**)", show("`**ne**`"))
        assertEquals("*ne*", show("\\*ne\\*"))
    }

    @Test fun radky() {
        assertEquals("quote(citace)pak", show("> citace\npak"))
        assertEquals("head(Nadpis)", show("## Nadpis"))
        assertEquals("small(drobně)", show("-# drobně"))
        assertEquals("pre(> kód\nx)", show("```js\n> kód\nx```"))
    }

    @Test fun odkazy_a_emoji() {
        assertEquals("link(https://vevit.art/a|https://vevit.art/a).", show("https://vevit.art/a."))
        assertEquals("link(web|https://vevit.art)", show("[web](https://vevit.art)"))
        assertEquals("[zlo](javascript:x)", show("[zlo](javascript:x)"))
        assertEquals("emoji(srdce)", show("<:srdce:123456789012345678>"))
    }

    @Test fun poradi_podle_cisla() {
        assertTrue(Chat.newer("1000000000000000000", "999999999999999999"))
        assertFalse(Chat.newer("999999999999999999", "999999999999999999"))
        assertEquals(2016, Chat.time("175928847299117063").year)
    }

    @Test fun slucovani_stranek() {
        val old = listOf("101", "102", "103", "104").map { message(it) }
        // 103 mezitím někdo smazal, 105 přibyla.
        assertEquals(listOf("101", "102", "104", "105"), Chat.merge(old, listOf("102", "104", "105").map { message(it) }, true).map { it.id })
        // Mezi starým a novým chybí kus hovoru: staré se zahodí.
        assertEquals(listOf("201", "202"), Chat.merge(old, listOf("201", "202").map { message(it) }, true).map { it.id })
        assertEquals(emptyList<String>(), Chat.merge(old, emptyList(), false).map { it.id })
    }

    @Test fun seskupeni() {
        val first = message("1")
        assertTrue(Chat.grouped(first, message("2", at = "2026-10-01T10:06:00+00:00")))
        assertFalse(Chat.grouped(first, message("2", at = "2026-10-01T10:08:00+00:00")))
        assertFalse(Chat.grouped(first, message("2", author = "Jan")))
        assertFalse(Chat.grouped(first, message("2", reply = JSONObject().put("author", "Jan").put("text", "x"))))
        // V Praze je mezi nimi půlnoc, i když v UTC je stejný den.
        assertFalse(Chat.grouped(message("1", at = "2026-10-01T21:58:00+00:00"), message("2", at = "2026-10-01T22:01:00+00:00")))
    }

    @Test fun navody_se_filtruji_bez_hacku() {
        fun guide(id: String, title: String, disciplines: List<String>, featured: Int?) = Guide(id, id, title, "", "cena", "", disciplines, "", "", 1, false, featured, "", false, false)
        val all = listOf(guide("a", "Ceník a smlouvy", emptyList(), null), guide("b", "Ceny hudby", listOf("hudba"), 1))
        assertEquals(listOf("a"), Backstage.filter(all, null, "", false, "cenik").map { it.id })
        assertEquals(listOf("b", "a"), Backstage.filter(all, null, "", false, "CENÍ".lowercase().replace("í", "")).map { it.id })
        assertEquals(listOf("a"), Backstage.filter(all, "cena", "malba", false, "").map { it.id })
        assertEquals(emptyList<String>(), Backstage.filter(all, null, "", true, "").map { it.id })
    }
}
