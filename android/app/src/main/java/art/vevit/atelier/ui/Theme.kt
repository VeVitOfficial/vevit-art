package art.vevit.atelier.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.shape.RoundedCornerShape
import art.vevit.atelier.R

/** Barvy webu (styles/globals.css), světlá a tmavá podoba. */
class Colors(
    val paper: Color, val deep: Color, val light: Color, val ink: Color, val soft: Color, val faint: Color,
    val rule: Color, val ruleStrong: Color, val accent: Color, val danger: Color, val dark: Boolean,
)

private val Day = Colors(
    Color.White, Color(0xFFF2F2F2), Color.White, Color(0xFF161616), Color(0xFF474747), Color(0xFF666666),
    Color(0x29161616), Color(0x99161616), Color(0xFF1F6B4A), Color(0xFF9C2A16), false,
)
private val Night = Colors(
    Color(0xFF121212), Color(0xFF1A1A1A), Color(0xFF202020), Color(0xFFEDEDED), Color(0xFFB8B8B8), Color(0xFF969696),
    Color(0x29EDEDED), Color(0x8CEDEDED), Color(0xFF6CC99C), Color(0xFFFF9A86), true,
)

val LocalColors = staticCompositionLocalOf { Day }
val LocalText = staticCompositionLocalOf { Body }

@OptIn(ExperimentalTextApi::class)
private fun face(id: Int, weight: Int) = Font(id, FontWeight(weight), variationSettings = FontVariation.Settings(FontVariation.weight(weight)))
val Sans = FontFamily(face(R.font.publicsans, 400), face(R.font.publicsans, 500), face(R.font.publicsans, 600))
val Serif = FontFamily(face(R.font.newsreader, 500))

private val Body = TextStyle(fontFamily = Sans, fontSize = 15.sp, lineHeight = 22.sp)
val Shape = RoundedCornerShape(2.dp)

object C {
    val now @Composable get() = LocalColors.current
}

@Composable
fun Theme(content: @Composable () -> Unit) {
    val c = if (isSystemInDarkTheme()) Night else Day
    CompositionLocalProvider(
        LocalColors provides c, LocalText provides Body.copy(color = c.ink),
        LocalTextSelectionColors provides TextSelectionColors(c.accent, c.accent.copy(alpha = 0.3f)), content = content,
    )
}
