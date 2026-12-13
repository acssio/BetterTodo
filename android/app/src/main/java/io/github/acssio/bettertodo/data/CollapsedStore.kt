package io.github.acssio.bettertodo.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first

/** Fichier de préférences "collapsed_subtasks", privé à l'app. */
private val Context.collapsedStore by preferencesDataStore(name = "collapsed_subtasks")

/**
 * Tâches dont les sous-tâches sont repliées (9-6).
 * Retenu par téléphone, comme bettertodo.collapsedSubtasks dans le navigateur pour le site :
 * rien sur le serveur ni dans la base locale.
 */
class CollapsedStore(context: Context) {
    private val store = context.applicationContext.collapsedStore

    suspend fun read(): Set<String> = store.data.first()[IDS] ?: emptySet()

    suspend fun save(ids: Set<String>) {
        store.edit { prefs -> prefs[IDS] = ids }
    }

    private companion object {
        val IDS = stringSetPreferencesKey("task_ids")
    }
}
