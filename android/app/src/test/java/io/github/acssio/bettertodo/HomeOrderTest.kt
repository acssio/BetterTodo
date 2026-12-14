package io.github.acssio.bettertodo

import io.github.acssio.bettertodo.api.Folder
import io.github.acssio.bettertodo.api.TodoList
import io.github.acssio.bettertodo.ui.HomeLists
import io.github.acssio.bettertodo.ui.HomeOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeOrderTest {
    private fun list(id: String, folderId: String?, position: Int) =
        TodoList(id = id, folderId = folderId, name = id, color = "#000000", icon = "list", position = position)

    // Premier niveau : a, F (c, d), b, G (vide)
    private val state = HomeLists(
        lists = listOf(list("a", null, 0), list("b", null, 2), list("c", "F", 0), list("d", "F", 1)),
        folders = listOf(Folder("F", "F", 1), Folder("G", "G", 3)),
    )

    /** Le premier niveau en texte, ex. « a0 F1 b2 G3 ». */
    private fun top(s: HomeLists) = HomeOrder.topLevel(s.lists, s.folders).joinToString(" ") { "${it.id}${it.position}" }

    private fun inside(s: HomeLists, folderId: String) = HomeOrder.siblings(s.lists, folderId).joinToString(" ") { "${it.id}${it.position}" }

    @Test
    fun premierNiveauMelange() {
        assertEquals("a0 F1 b2 G3", top(state))
        assertEquals(listOf("a", "c", "d", "b"), HomeOrder.ordered(state.lists, state.folders).map { it.id })
    }

    @Test
    fun monterEtDescendre() {
        assertFalse(HomeOrder.canMove(state.lists, state.folders, "a", -1))
        assertTrue(HomeOrder.canMove(state.lists, state.folders, "b", 1))   // Passe sous le groupe de listes G
        assertFalse(HomeOrder.canMove(state.lists, state.folders, "G", 1))
        assertTrue(HomeOrder.canMove(state.lists, state.folders, "F", -1))  // Passe au-dessus de la liste a
        assertFalse(HomeOrder.canMove(state.lists, state.folders, "d", 1)) // Dernière de son groupe de listes
        assertEquals("F0 a1 b2 G3", top(HomeOrder.moveTop(state, "F", 0)))
        assertEquals("a0 F1 G2 b3", top(HomeOrder.moveList(state, "b", null, 3)))
    }

    @Test
    fun entrerEtSortirDUnGroupeDeListes() {
        val entered = HomeOrder.moveList(state, "a", "F", 2)
        assertEquals("c0 d1 a2", inside(entered, "F"))
        assertEquals("F1 b2 G3", top(entered)) // Un trou reste, comme sur le serveur
        val left = HomeOrder.moveList(state, "c", null, 4) // « Sortir du groupe » : à la fin
        assertEquals("a0 F1 b2 G3 c4", top(left))
        assertEquals("d1", inside(left, "F"))
    }

    @Test
    fun supprimerUnGroupeDeListes() {
        val result = HomeOrder.deleteFolder(state, "F")
        assertEquals("a0 c1 d2 b3 G4", top(result))
    }
}
