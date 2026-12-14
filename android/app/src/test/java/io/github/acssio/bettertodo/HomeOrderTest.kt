package io.github.acssio.bettertodo

import io.github.acssio.bettertodo.api.TodoList
import io.github.acssio.bettertodo.ui.HomeOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeOrderTest {
    private fun list(id: String, folderId: String?, position: Int) =
        TodoList(id = id, folderId = folderId, name = id, color = "#000000", icon = "list", position = position)

    // Hors groupe : a, b ; groupe F : c, d
    private val lists = listOf(list("a", null, 0), list("b", null, 1), list("c", "F", 0), list("d", "F", 1))

    private fun order(all: List<TodoList>, folderId: String?) =
        HomeOrder.siblings(all, folderId).joinToString(" ") { "${it.id}${it.position}" }

    @Test
    fun monterEtDescendreDansSonGroupe() {
        assertFalse(HomeOrder.canMove(lists, lists[0], -1))
        assertTrue(HomeOrder.canMove(lists, lists[0], 1))
        assertFalse(HomeOrder.canMove(lists, lists[3], 1))
        assertEquals("b0 a1", order(HomeOrder.moveList(lists, "a", null, 1), null))
    }

    @Test
    fun changerDeGroupeALaFin() {
        val result = HomeOrder.moveList(lists, "a", "F", 2)
        assertEquals("c0 d1 a2", order(result, "F"))
        assertEquals("b1", order(result, null)) // L'ancien groupe garde son ordre
    }

    @Test
    fun sortirDUnGroupe() {
        val result = HomeOrder.moveList(lists, "c", null, 2)
        assertEquals("a0 b1 c2", order(result, null))
        assertEquals("d1", order(result, "F"))
    }
}
