package io.github.acssio.bettertodo

import io.github.acssio.bettertodo.api.Board
import io.github.acssio.bettertodo.api.BoardGroup
import io.github.acssio.bettertodo.api.Task
import io.github.acssio.bettertodo.api.TodoList
import io.github.acssio.bettertodo.ui.BoardModel
import io.github.acssio.bettertodo.ui.TaskStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BoardModelTest {
    private val todo = Task(id = "a", groupId = "g", title = "À faire", position = 0)
    private val done = Task(id = "b", groupId = "g", title = "Faite", position = 1, done = true)

    @Test
    fun tachesFaitesMasquees() {
        assertEquals(listOf(todo), BoardModel.visibleTasks(listOf(todo, done), showDone = false, leaving = emptySet()))
    }

    @Test
    fun tachesFaitesAffichees() {
        assertEquals(listOf(todo, done), BoardModel.visibleTasks(listOf(todo, done), showDone = true, leaving = emptySet()))
    }

    @Test
    fun tacheQuiVientDEtreCocheeResteVisible() {
        assertEquals(listOf(todo, done), BoardModel.visibleTasks(listOf(todo, done), showDone = false, leaving = setOf("b")))
    }

    private val list = TodoList(id = "l", name = "Liste", color = "#2F6FEB", icon = "list", position = 0)
    private val other = Task(id = "c", groupId = "g2", title = "Autre groupe", position = 0)
    private val board = Board(list, listOf(BoardGroup("g", "Tâches", 0, listOf(todo, done)), BoardGroup("g2", "Plus tard", 1, listOf(other))))

    private fun titles(board: Board) = board.groups.map { group -> group.tasks.map { it.title } }

    @Test
    fun remplacerUneTache() {
        val updated = BoardModel.applyTask(board, todo.copy(done = true))
        assertEquals(listOf(true, true), updated.groups[0].tasks.map { it.done })
        assertEquals(listOf(false, true), board.groups[0].tasks.map { it.done }) // L'original n'a pas changé
    }

    @Test
    fun changerDeGroupeMetALaFin() {
        val updated = BoardModel.applyTask(board, todo.copy(groupId = "g2"))
        assertEquals(listOf(listOf("Faite"), listOf("Autre groupe", "À faire")), titles(updated))
    }

    @Test
    fun nouvelleTacheALaFin() {
        val created = Task(id = "n", groupId = "g", title = "Nouvelle", position = 2)
        assertEquals(listOf(listOf("À faire", "Faite", "Nouvelle"), listOf("Autre groupe")), titles(BoardModel.applyTask(board, created)))
    }

    @Test
    fun supprimerUneTache() {
        assertEquals(listOf(listOf("Faite"), listOf("Autre groupe")), titles(BoardModel.removeTask(board, "a")))
    }

    @Test
    fun nettoyerUnTag() {
        assertEquals("Courses", TaskStore.cleanTag("  #Courses "))
        assertEquals("bio", TaskStore.cleanTag("bio"))
        assertNull(TaskStore.cleanTag(" # "))
    }

    @Test
    fun selection() {
        assertEquals(setOf("a", "b"), TaskStore.toggle(setOf("a"), "b"))
        assertEquals(setOf("a"), TaskStore.toggle(setOf("a", "b"), "b"))
    }

    @Test
    fun selectionDansLOrdreDeLEcran() {
        // Sélectionnées dans le désordre ; « c » n'est plus affichée
        assertEquals(listOf("a", "d"), TaskStore.inDisplayOrder(listOf("a", "b", "d"), setOf("d", "c", "a")))
    }

    @Test
    fun deplacerPlusieursTachesALaFinDansLOrdre() {
        // Comme confirmMove : une tâche après l'autre, dans l'ordre de l'écran
        val moved = listOf(todo, done).fold(board) { current, task -> BoardModel.applyTask(current, task.copy(groupId = "g2")) }
        assertEquals(listOf(emptyList(), listOf("Autre groupe", "À faire", "Faite")), titles(moved))
    }

    @Test
    fun reordonnerDansLeGroupe() {
        // Remonter « Faite » avant « À faire »
        assertEquals(listOf(listOf("Faite", "À faire"), listOf("Autre groupe")), titles(BoardModel.reorder(board, listOf("b"), "g", "a")))
    }

    @Test
    fun deposerPlusieursTachesDansUnAutreGroupe() {
        // a et b avant c, dans g2 : elles gardent leur ordre
        assertEquals(listOf(emptyList(), listOf("À faire", "Faite", "Autre groupe")), titles(BoardModel.reorder(board, listOf("a", "b"), "g2", "c")))
    }

    @Test
    fun deposerALaPlaceDOrigineNeChangeRien() {
        assertEquals(board, BoardModel.reorder(board, listOf("a"), "g", "b"))
    }

    @Test
    fun viderLesTachesFaites() {
        assertEquals(listOf(listOf("À faire"), listOf("Autre groupe")), titles(BoardModel.withoutDone(board)))
    }

    @Test
    fun messagesDeConfirmation() {
        assertEquals("Supprimer le groupe « Plus tard » et sa tâche ?", BoardModel.deleteGroupMessage(board.groups[1]))
        assertEquals("Supprimer le groupe « Tâches » et ses 2 tâches ?", BoardModel.deleteGroupMessage(board.groups[0]))
        assertEquals("Supprimer le groupe « Vide » ?", BoardModel.deleteGroupMessage(BoardGroup("v", "Vide", 2)))
        assertEquals("Supprimer définitivement la tâche faite de « Courses » ?", BoardModel.clearDoneMessage("Courses", 1))
        assertEquals("Supprimer définitivement les 3 tâches faites de « Courses » ?", BoardModel.clearDoneMessage("Courses", 3))
    }

    // --- Sous-tâches (9-4) ---------------------------------------------------------

    // Groupe g : p (avec p1 faite et p2), q ; groupe g2 : r
    private val p = Task(id = "p", groupId = "g", title = "Parent", position = 0)
    private val p1 = Task(id = "p1", groupId = "g", title = "Sous 1", position = 0, done = true, parentId = "p")
    private val p2 = Task(id = "p2", groupId = "g", title = "Sous 2", position = 1, parentId = "p")
    private val q = Task(id = "q", groupId = "g", title = "Autre", position = 1)
    private val r = Task(id = "r", groupId = "g2", title = "Ailleurs", position = 0)

    /** Le board comme l'envoie l'API : toutes les tâches à plat, puis rangé. */
    private val nested = BoardModel.splitSubtasks(
        Board(list, listOf(BoardGroup("g", "Tâches", 0, listOf(p, p1, p2, q)), BoardGroup("g2", "Plus tard", 1, listOf(r))))
    )

    private fun subtitles(board: Board) = board.groups.map { group -> group.subtasks.map { it.title } }

    @Test
    fun lesSousTachesSontRangeesAPart() {
        assertEquals(listOf(listOf("Parent", "Autre"), listOf("Ailleurs")), titles(nested))
        assertEquals(listOf(listOf("Sous 1", "Sous 2"), emptyList()), subtitles(nested))
        assertEquals(5, BoardModel.allTasksOf(nested).size)
    }

    @Test
    fun sousTacheModifieeSurPlace() {
        val updated = BoardModel.applyTask(nested, p2.copy(title = "Renommée"))
        assertEquals(listOf(listOf("Sous 1", "Renommée"), emptyList()), subtitles(updated))
    }

    @Test
    fun retirerDuParentLaMetALaFinDuGroupe() {
        val updated = BoardModel.applyTask(nested, p2.copy(parentId = null))
        assertEquals(listOf(listOf("Parent", "Autre", "Sous 2"), listOf("Ailleurs")), titles(updated))
        assertEquals(listOf(listOf("Sous 1"), emptyList()), subtitles(updated))
    }

    @Test
    fun uneTacheQuiChangeDeGroupeEmmeneSesSousTaches() {
        val updated = BoardModel.applyTask(nested, p.copy(groupId = "g2"))
        assertEquals(listOf(listOf("Autre"), listOf("Ailleurs", "Parent")), titles(updated))
        assertEquals(listOf(emptyList(), listOf("Sous 1", "Sous 2")), subtitles(updated))
        assertEquals(listOf("g2", "g2"), updated.groups[1].subtasks.map { it.groupId })
    }

    @Test
    fun glisserUneTacheEmmeneSesSousTaches() {
        val moved = BoardModel.reorder(nested, listOf("p"), "g2", null)
        assertEquals(listOf(listOf("Autre"), listOf("Ailleurs", "Parent")), titles(moved))
        assertEquals(listOf(emptyList(), listOf("Sous 1", "Sous 2")), subtitles(moved))
        assertEquals(nested, BoardModel.reorder(nested, listOf("p"), "g", "q")) // À sa place : rien ne change
    }

    @Test
    fun supprimerUneTacheSupprimeSesSousTaches() {
        val updated = BoardModel.removeTask(nested, "p")
        assertEquals(listOf(listOf("Autre"), listOf("Ailleurs")), titles(updated))
        assertEquals(listOf(emptyList<String>(), emptyList()), subtitles(updated))
    }

    @Test
    fun viderLesFaitesEmporteLesSousTachesDUneTacheFaite() {
        // p1 est faite : elle part, p2 reste
        assertEquals(listOf(listOf("Sous 2"), emptyList()), subtitles(BoardModel.withoutDone(nested)))
        // p faite : p2 (à faire) part avec elle
        val parentDone = BoardModel.applyTask(nested, p.copy(done = true))
        val cleared = BoardModel.withoutDone(parentDone)
        assertEquals(listOf(listOf("Autre"), listOf("Ailleurs")), titles(cleared))
        assertEquals(listOf(emptyList<String>(), emptyList()), subtitles(cleared))
    }

    @Test
    fun supprimerUnGroupeCompteLesSousTaches() {
        assertEquals("Supprimer le groupe « Tâches » et ses 4 tâches ?", BoardModel.deleteGroupMessage(nested.groups[0]))
    }

    @Test
    fun messageDeSuppressionDUneTache() {
        assertEquals("« A » sera supprimée définitivement.", io.github.acssio.bettertodo.ui.deleteMessage("A", 0))
        assertEquals("« A » et sa sous-tâche seront supprimées définitivement.", io.github.acssio.bettertodo.ui.deleteMessage("A", 1))
        assertEquals("« A » et ses 3 sous-tâches seront supprimées définitivement.", io.github.acssio.bettertodo.ui.deleteMessage("A", 3))
    }

    // --- Glisser avec des sous-tâches (9-5) -------------------------------------

    @Test
    fun glisserDansUneTacheEnFaitUneSousTache() {
        val moved = BoardModel.reorder(nested, listOf("q"), "g", "p2", parentId = "p") // Avant p2
        assertEquals(listOf(listOf("Parent"), listOf("Ailleurs")), titles(moved))
        assertEquals(listOf(listOf("Sous 1", "Autre", "Sous 2"), emptyList()), subtitles(moved))
        assertEquals("p", BoardModel.allTasksOf(moved).first { it.id == "q" }.parentId)
    }

    @Test
    fun glisserALaFinDesSousTachesDUneTacheDUnAutreGroupe() {
        val moved = BoardModel.reorder(nested, listOf("p2"), "g2", null, parentId = "r")
        assertEquals(listOf(listOf("Sous 1"), listOf("Sous 2")), subtitles(moved))
        assertEquals("g2", moved.groups[1].subtasks.single().groupId)
    }

    @Test
    fun glisserUneSousTacheEntreDeuxTachesLaFaitSortir() {
        val moved = BoardModel.reorder(nested, listOf("p1"), "g", "q") // Avant q, parmi les tâches normales
        assertEquals(listOf(listOf("Parent", "Sous 1", "Autre"), listOf("Ailleurs")), titles(moved))
        assertNull(BoardModel.allTasksOf(moved).first { it.id == "p1" }.parentId)
    }

    @Test
    fun reordonnerDesSoeurs() {
        val moved = BoardModel.reorder(nested, listOf("p2"), "g", "p1", parentId = "p")
        assertEquals(listOf(listOf("Sous 2", "Sous 1"), emptyList()), subtitles(moved))
        // Reposée à sa place : rien ne change
        assertEquals(nested, BoardModel.reorder(nested, listOf("p2"), "g", null, parentId = "p"))
        assertEquals(nested, BoardModel.reorder(nested, listOf("p"), "g", "q"))
    }
}
