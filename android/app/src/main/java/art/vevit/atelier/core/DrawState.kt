package art.vevit.atelier.core

import org.json.JSONArray
import org.json.JSONObject

data class ToolSetting(val size: Double, val opacity: Double, val smooth: Double)
data class LayerState(val id: String, val name: String, val visible: Boolean, val locked: Boolean, val opacity: Double, val blend: String, val count: Int)

/** Stav plátna pro rozhraní, přečtený z jádra po každé změně. */
data class DrawState(
    val docVersion: Long, val id: String, val title: String, val empty: Boolean,
    val tool: String, val color: String, val layer: String, val layers: List<LayerState>, val bg: String, val palette: List<String>,
    val guide: String, val snap: Boolean, val step: Double, val points: Int, val symmetry: String, val rays: Int,
    val settings: JSONObject, val selected: Int, val canUndo: Boolean, val canRedo: Boolean, val penSeen: Boolean,
    val pickMode: Boolean, val flip: Boolean, val turned: Boolean, val notices: List<String>,
) {
    val active get() = layers.firstOrNull { it.id == layer } ?: layers.last()
    fun setting(id: String): ToolSetting = settings.getJSONObject("tools").getJSONObject(id).let { ToolSetting(it.getDouble("size"), it.getDouble("opacity"), it.getDouble("smooth")) }

    /** Kopie nastavení s jednou změnou; původní objekt čte rozhraní. */
    fun settingsWith(key: String, value: Any): JSONObject = JSONObject(settings.toString()).put(key, value)
    fun settingsWith(tool: String, s: ToolSetting): JSONObject = JSONObject(settings.toString()).apply {
        getJSONObject("tools").put(tool, JSONObject().put("size", s.size).put("opacity", s.opacity).put("smooth", s.smooth))
    }

    companion object {
        private fun JSONArray.strings() = List(length()) { getString(it) }
        fun parse(o: JSONObject): DrawState {
            val g = o.getJSONObject("guide")
            val s = o.getJSONObject("symmetry")
            val layers = o.getJSONArray("layers")
            return DrawState(
                o.getLong("docVersion"), o.getString("id"), o.getString("title"), o.getBoolean("empty"),
                o.getString("tool"), o.getString("color"), o.getString("layer"),
                List(layers.length()) {
                    val l = layers.getJSONObject(it)
                    LayerState(l.getString("id"), l.getString("name"), l.getBoolean("visible"), l.getBoolean("locked"), l.getDouble("opacity"), l.getString("blend"), l.getInt("count"))
                },
                o.getString("bg"), o.getJSONArray("palette").strings(),
                g.getString("kind"), g.getBoolean("snap"), g.getDouble("step"), g.getInt("points"), s.getString("kind"), s.getInt("n"),
                o.getJSONObject("settings"), o.getInt("selected"), o.getBoolean("canUndo"), o.getBoolean("canRedo"), o.getBoolean("penSeen"),
                o.getBoolean("pickMode"), o.getBoolean("flip"), o.getBoolean("turned"), o.getJSONArray("notices").strings(),
            )
        }
    }
}
