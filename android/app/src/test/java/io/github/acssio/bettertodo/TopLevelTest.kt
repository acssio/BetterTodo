package io.github.acssio.bettertodo

import io.github.acssio.bettertodo.local.FolderEntity
import io.github.acssio.bettertodo.local.ListEntity
import io.github.acssio.bettertodo.local.TopLevel
import org.junit.Assert.assertEquals
import org.junit.Test

/** Premier niveau commun (13-2), comme sqlTopLevel du serveur. */
class TopLevelTest {
    private fun list(id: String, position: Int, folderId: String? = null, createdAt: Long = 0) =
        ListEntity(id, folderId, id, "#6B6B6B", "list", "columns", false, position, createdAt)

    private fun folder(id: String, position: Int, createdAt: Long = 0) = FolderEntity(id, id, position, createdAt = createdAt)

    @Test
    fun listesEtGroupesDeListesMelanges() {
        val items = TopLevel.of(
            listOf(list("X", 2), list("Y", 0), list("Dedans", 0, folderId = "A")),
            listOf(folder("A", 1), folder("B", 3)),
        )
        assertEquals(listOf("Y", "A", "X", "B"), items.map { it.id }) // Les listes d'un groupe de listes n'y sont pas
        assertEquals(4, TopLevel.end(items))
    }

    @Test
    fun aEgaliteLesListesDAbord() {
        // Données d'avant 13-2 : listes et groupes de listes comptés à part
        val items = TopLevel.of(listOf(list("X", 0), list("Y", 1)), listOf(folder("A", 0), folder("B", 1, createdAt = 5)))
        assertEquals(listOf("X", "A", "Y", "B"), items.map { it.id })
    }

    @Test
    fun finDUnPremierNiveauVide() {
        assertEquals(0, TopLevel.end(TopLevel.of(emptyList(), emptyList())))
    }
}
