package io.github.acssio.bettertodo.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import io.github.acssio.bettertodo.ui.theme.Palette

/**
 * Nom modifié sur place, à la place du texte (titre de la liste, nom d'un groupe), comme InlineInput du site.
 *   ↵ ou quitter le champ → enregistre   ·   retour d'Android → annule
 * Un nom vide ou inchangé ne change rien. Le texte est sélectionné : on tape par-dessus.
 *
 * @param style même taille et même graisse que le texte remplacé
 */
@Composable
fun InlineNameField(initial: String, style: TextStyle, onSave: (String) -> Unit, onCancel: () -> Unit, modifier: Modifier = Modifier) {
    var value by remember { mutableStateOf(TextFieldValue(initial, selection = TextRange(0, initial.length))) }
    var focused by remember { mutableStateOf(false) } // Le champ a déjà eu le focus (sinon la première perte ne compte pas)
    var done by remember { mutableStateOf(false) }    // Déjà enregistré ou annulé : la perte du focus qui suit ne refait rien
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }

    val save = {
        if (!done) {
            done = true
            val name = value.text.trim()
            if (name.isNotEmpty() && name != initial) onSave(name) else onCancel()
        }
    }
    BackHandler {
        done = true
        onCancel()
    }

    BasicTextField(
        value = value,
        onValueChange = { value = it.copy(text = it.text.replace("\n", " ")) },
        singleLine = true,
        textStyle = style.copy(color = Palette.text),
        cursorBrush = SolidColor(Palette.accent),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { save() }),
        modifier = modifier
            .focusRequester(focus)
            .onFocusChanged {
                if (it.isFocused) focused = true
                else if (focused) save()
            }
            .background(Palette.surface, RoundedCornerShape(6.dp))
            .border(1.dp, Palette.accent, RoundedCornerShape(6.dp))
            .padding(horizontal = 6.dp, vertical = 2.dp),
    )
}
