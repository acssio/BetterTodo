package io.github.acssio.bettertodo

import androidx.compose.ui.geometry.Rect
import io.github.acssio.bettertodo.api.Task
import io.github.acssio.bettertodo.ui.DragDrop
import io.github.acssio.bettertodo.ui.DropElement
import io.github.acssio.bettertodo.ui.DropKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Comme dragDrop.test.ts et board.test.ts du site. */
class DragDropTest {
    private fun task(id: String, done: Boolean = false) = Task(id = id, groupId = "g", title = id, position = 0, done = done)

    // --- dropAnchor ---------------------------------------------------------

    @Test
    fun ancreAvantLaTacheAffichee() {
        val tasks = listOf(task("a"), task("b"), task("c"))
        assertEquals("b", DragDrop.dropAnchor(tasks, listOf("c"), 1, showDone = true))
        assertNull(DragDrop.dropAnchor(tasks, listOf("a"), 2, showDone = true)) // À la fin
    }

    @Test
    fun ancreAvecTachesFaitesMasquees() {
        // b est faite et masquée : déposer après a (index 1) doit passer après b aussi
        val tasks = listOf(task("a"), task("b", done = true), task("c"), task("d"))
        assertEquals("c", DragDrop.dropAnchor(tasks, listOf("d"), 1, showDone = false))
        // Après la dernière tâche visible : juste après elle, même s'il reste des faites derrière
        val withDoneAtEnd = listOf(task("a"), task("b", done = true))
        assertEquals("b", DragDrop.dropAnchor(withDoneAtEnd, listOf("x"), 1, showDone = false))
    }

    @Test
    fun ancreDansUnGroupeSansTacheVisible() {
        assertEquals("a", DragDrop.dropAnchor(listOf(task("a", done = true)), listOf("x"), 0, showDone = false))
        assertNull(DragDrop.dropAnchor(emptyList(), listOf("x"), 0, showDone = false))
    }

    // --- multiMovePositions -------------------------------------------------

    @Test
    fun positionsUneParUne() {
        // Déposer x puis y avant c dans [a, b, c] : x → 2, puis y → 3 (après x)
        assertEquals(listOf(2, 3), DragDrop.multiMovePositions(listOf("a", "b", "c"), listOf("x", "y"), "c"))
        assertEquals(listOf(3, 4), DragDrop.multiMovePositions(listOf("a", "b", "c"), listOf("x", "y"), null))
    }

    @Test
    fun positionsDansLeMemeGroupe() {
        // Monter c avant a dans [a, b, c] : position 0 (comptée sans c)
        assertEquals(listOf(0), DragDrop.multiMovePositions(listOf("a", "b", "c"), listOf("c"), "a"))
        // Descendre a à la fin : position 2 (comptée sans a)
        assertEquals(listOf(2), DragDrop.multiMovePositions(listOf("a", "b", "c"), listOf("a"), null))
    }

    // --- computeDrop ---------------------------------------------------------

    private val column = listOf(
        DropElement(DropKind.HEAD, "g", null, Rect(0f, 0f, 100f, 10f)),
        DropElement(DropKind.TASK, "g", "a", Rect(0f, 20f, 100f, 60f)),
        DropElement(DropKind.TASK, "g", "b", Rect(0f, 70f, 100f, 110f)),
        DropElement(DropKind.END, "g", null, Rect(0f, 120f, 100f, 160f)),
        // Une autre colonne, plus à droite (vue colonnes : page voisine)
        DropElement(DropKind.TASK, "h", "z", Rect(200f, 20f, 300f, 60f)),
    )
    private val visible = mapOf("g" to listOf("a", "b"), "h" to listOf("z"))

    @Test
    fun surUneTacheAvantOuApres() {
        assertEquals(0, DragDrop.computeDrop(column, 50f, 30f, visible, emptySet())!!.visibleIndex) // Moitié haute de a
        assertEquals(1, DragDrop.computeDrop(column, 50f, 50f, visible, emptySet())!!.visibleIndex) // Moitié basse de a
        assertEquals(60f, DragDrop.computeDrop(column, 50f, 50f, visible, emptySet())!!.lineY)
    }

    @Test
    fun hautEtBasDuGroupe() {
        assertEquals(0, DragDrop.computeDrop(column, 50f, 5f, visible, emptySet())!!.visibleIndex)
        assertEquals(2, DragDrop.computeDrop(column, 50f, 140f, visible, emptySet())!!.visibleIndex)
        // Sans les tâches glissées : b glissée, la fin du groupe est l'index 1
        assertEquals(1, DragDrop.computeDrop(column, 50f, 140f, visible, setOf("b"))!!.visibleIndex)
    }

    @Test
    fun entreDeuxElementsLePlusProche() {
        val target = DragDrop.computeDrop(column, 50f, 64f, visible, emptySet())!! // Entre a (60) et b (70) : a est plus proche
        assertEquals(1, target.visibleIndex)
    }

    @Test
    fun seulementLaColonneSousLeDoigt() {
        assertEquals("h", DragDrop.computeDrop(column, 250f, 30f, visible, emptySet())!!.groupId)
        assertNull(DragDrop.computeDrop(column, 150f, 30f, visible, emptySet())) // Entre les colonnes
    }

    @Test
    fun laTacheGlisseeNeRecoitPasLeDepot() {
        // Doigt sur a, mais a est glissée : on prend l'élément le plus proche (le haut du groupe ou b)
        val target = DragDrop.computeDrop(column, 50f, 40f, visible, setOf("a"))!!
        assertEquals("g", target.groupId)
    }

    @Test
    fun elementsCachesIgnores() {
        val hidden = listOf(DropElement(DropKind.TASK, "g", "a", Rect.Zero)) // Page hors de l'écran : rectangle vide
        assertNull(DragDrop.computeDrop(hidden, 0f, 0f, visible, emptySet()))
    }

    // --- Sous-tâches (9-5) ------------------------------------------------------
    // p (20-60), ses sous-tâches p1 (60-100) et p2 (100-140), puis q (140-180) ; END à 190

    private val nested = listOf(
        DropElement(DropKind.HEAD, "g", null, Rect(0f, 0f, 100f, 10f)),
        DropElement(DropKind.TASK, "g", "p", Rect(0f, 20f, 100f, 60f)),
        DropElement(DropKind.SUBTASK, "g", "p1", Rect(0f, 60f, 100f, 100f), parentId = "p"),
        DropElement(DropKind.SUBTASK, "g", "p2", Rect(0f, 100f, 100f, 140f), parentId = "p"),
        DropElement(DropKind.TASK, "g", "q", Rect(0f, 140f, 100f, 180f)),
        DropElement(DropKind.END, "g", null, Rect(0f, 190f, 100f, 220f)),
    )
    private val tops = mapOf("g" to listOf("p", "q"))
    private val kids = mapOf("p" to listOf("p1", "p2"))

    private fun drop(y: Float, dragged: Set<String> = setOf("x"), canNest: Boolean = true) =
        DragDrop.computeDrop(nested, 50f, y, tops, dragged, kids, canNest, indent = 20f)!!

    @Test
    fun hautDUneTacheAvantElle() {
        val target = drop(22f)
        assertEquals(0, target.visibleIndex)
        assertNull(target.parentId)
        assertEquals(140f, drop(144f).lineY) // Bord haut de q
        assertEquals(1, drop(144f).visibleIndex)
    }

    @Test
    fun milieuDUneTacheDedansALaFin() {
        val target = drop(40f)
        assertEquals("p", target.parentId)
        assertEquals(2, target.visibleIndex)
        assertEquals(140f, target.lineY) // Sous sa dernière sous-tâche
        assertEquals(20f, target.lineLeft) // En retrait
        assertEquals("q", drop(160f).parentId) // q n'a pas de sous-tâche : 0
        assertEquals(0, drop(160f).visibleIndex)
    }

    @Test
    fun basDUneTacheEnTeteDeSesSousTaches() {
        val target = drop(58f)
        assertEquals("p", target.parentId)
        assertEquals(0, target.visibleIndex)
        // Bas d'une tâche sans sous-tâche : après elle
        assertNull(drop(178f).parentId)
        assertEquals(2, drop(178f).visibleIndex)
    }

    @Test
    fun surUneSousTache() {
        assertEquals("p" to 0, drop(70f).let { it.parentId to it.visibleIndex })  // Moitié haute de p1 : avant elle
        assertEquals("p" to 1, drop(90f).let { it.parentId to it.visibleIndex })  // Moitié basse de p1 : avant p2
        assertEquals(null to 1, drop(130f).let { it.parentId to it.visibleIndex }) // Sous la dernière : sort, après p
    }

    @Test
    fun uneSousTacheGlisseeNeComptepas() {
        // p1 glissée : sur la moitié haute de p2, index 0 parmi les sœurs restantes
        assertEquals("p" to 0, drop(110f, dragged = setOf("p1")).let { it.parentId to it.visibleIndex })
    }

    @Test
    fun sansCanNestSeulementEntreTachesNormales() {
        assertNull(drop(40f, canNest = false).parentId)
        assertEquals(1, drop(45f, canNest = false).visibleIndex)  // Moitié basse de p : après p…
        assertEquals(140f, drop(45f, canNest = false).lineY)      // …donc sous ses sous-tâches
        assertEquals(1, drop(80f, canNest = false).visibleIndex)  // Sur une sous-tâche : après son parent
    }

    @Test
    fun lesSousTachesDUneTacheGlisseeNeRecoiventRien() {
        // p glissée : ses sous-tâches la suivent, le doigt sur p1 tombe sur l'élément le plus proche (q ou le haut)
        val target = DragDrop.computeDrop(nested, 50f, 80f, tops, setOf("p"), kids, canNest = false)!!
        assertNull(target.parentId)
        assertEquals(0, target.visibleIndex)
    }

    @Test
    fun tacheRepliee() {
        // p repliée (9-6) : ses sous-tâches ne sont pas à l'écran
        val folded = nested.filter { it.kind != DropKind.SUBTASK }
        fun drop(y: Float) = DragDrop.computeDrop(folded, 50f, y, tops, setOf("x"), mapOf("p" to emptyList()), true, 20f, setOf("p"))!!
        assertEquals("p" to DragDrop.AT_END, drop(40f).let { it.parentId to it.visibleIndex }) // Milieu : à la fin de ses sous-tâches cachées
        assertEquals(null to 1, drop(58f).let { it.parentId to it.visibleIndex })              // Bas : après elle
    }

    // --- Défilement et bords -----------------------------------------------

    @Test
    fun defilementAutomatique() {
        assertEquals(0f, DragDrop.autoScrollSpeed(500f, 0f, 1000f, 100f, 20f))
        assertEquals(-20f, DragDrop.autoScrollSpeed(0f, 0f, 1000f, 100f, 20f))   // Tout en haut : vitesse max vers le haut
        assertEquals(10f, DragDrop.autoScrollSpeed(950f, 0f, 1000f, 100f, 20f))  // À mi-chemin de la zone du bas
    }

    @Test
    fun bords() {
        assertEquals(-1, DragDrop.sideEdge(5f, 0f, 400f, 30f))
        assertEquals(0, DragDrop.sideEdge(200f, 0f, 400f, 30f))
        assertEquals(1, DragDrop.sideEdge(390f, 0f, 400f, 30f))
    }
}
