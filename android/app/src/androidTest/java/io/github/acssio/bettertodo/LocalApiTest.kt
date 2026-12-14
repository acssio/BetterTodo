package io.github.acssio.bettertodo

import androidx.room.Room
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.acssio.bettertodo.api.ApiError
import io.github.acssio.bettertodo.api.ListChanges
import io.github.acssio.bettertodo.api.TaskChanges
import io.github.acssio.bettertodo.local.LocalApi
import io.github.acssio.bettertodo.local.LocalDatabase
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * LocalApi sur une vraie base SQLite (en mémoire), sur l'émulateur :
 *   ./gradlew connectedDebugAndroidTest
 * Chaque test vérifie une règle du serveur recopiée dans l'app (voir LocalApi).
 */
@RunWith(AndroidJUnit4::class)
class LocalApiTest {
    private lateinit var db: LocalDatabase
    private lateinit var api: LocalApi

    @Before
    fun open() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        db = Room.inMemoryDatabaseBuilder(context, LocalDatabase::class.java).build()
        api = LocalApi(db)
    }

    @After
    fun close() {
        db.close()
    }

    /** L'appel doit échouer avec ce code HTTP. */
    private suspend fun expectError(status: Int, call: suspend () -> Unit) {
        try {
            call()
            fail("Erreur $status attendue")
        } catch (e: ApiError) {
            assertEquals(e.message, status, e.status)
        }
    }

    @Test
    fun compteEtNiveauxDeDepart() = runBlocking {
        assertEquals("Moi", api.me().displayName)
        assertEquals(listOf("Basse" to 0, "Moyenne" to 1, "Haute" to 2), api.urgencyLevels().map { it.name to it.rank })
    }

    @Test
    fun nouvelleListeAvecSonGroupeParDefaut() = runBlocking {
        val list = api.createList("  Courses  ", null)
        assertEquals("Courses", list.name)
        assertEquals(false, list.showDone)
        assertEquals(listOf("Tâches"), api.board(list.id).groups.map { it.name })

        api.updateMe(language = "en", defaultView = "sections")
        val english = api.createList("Work", null)
        assertEquals("sections", english.defaultView)
        assertEquals(listOf("Tasks"), api.board(english.id).groups.map { it.name })
        assertEquals(listOf(0, 1), api.lists().map { it.position })
    }

    @Test
    fun nomsRefuses() = runBlocking {
        expectError(400) { api.createList("   ", null) }
        expectError(400) { api.createFolder("x".repeat(101)) }
        expectError(404) { api.renameFolder("inconnu", "Nom") }
        expectError(400) { api.createList("Liste", "groupe-inconnu") }
    }

    @Test
    fun deplacerDesTaches() = runBlocking {
        val list = api.createList("Liste", null)
        val first = api.board(list.id).groups.first().id
        val second = api.createGroup(list.id, "Autre").id
        val a = api.createTask(first, "A")
        val b = api.createTask(first, "B")
        val c = api.createTask(first, "C")
        assertEquals(listOf(0, 1, 2), listOf(a, b, c).map { it.position })

        api.updateTask(a.id, TaskChanges().position(2))
        assertEquals(listOf("B", "C", "A"), titles(list.id, first))

        // Vers un autre groupe, en tête
        val moved = api.updateTask(b.id, TaskChanges().groupId(second).position(0))
        assertEquals(second, moved.groupId)
        assertEquals(listOf("B"), titles(list.id, second))

        // Vers un autre groupe sans position : à la fin
        api.updateTask(c.id, TaskChanges().groupId(second))
        assertEquals(listOf("B", "C"), titles(list.id, second))
        expectError(400) { api.updateTask(a.id, TaskChanges().groupId("inconnu")) }
    }

    private suspend fun titles(listId: String, groupId: String) =
        api.board(listId).groups.first { it.id == groupId }.tasks.map { it.title }

    @Test
    fun deplacerDesGroupes() = runBlocking {
        val list = api.createList("Liste", null)
        api.createGroup(list.id, "B")
        val c = api.createGroup(list.id, "C")
        val names = suspend { api.board(list.id).groups.map { it.name } }
        assertEquals(listOf("Tâches", "B", "C"), names())

        // Position = place finale, comptée sans le groupe (comme le serveur)
        api.moveGroup(c.id, 0)
        assertEquals(listOf("C", "Tâches", "B"), names())
        assertEquals(listOf(0, 1, 2), api.board(list.id).groups.map { it.position })
        api.moveGroup(c.id, 99) // Trop loin : à la fin
        assertEquals(listOf("Tâches", "B", "C"), names())
        expectError(404) { api.moveGroup("inconnu", 0) }
    }

    @Test
    fun ordreDesListesEtDesGroupesDeListes() = runBlocking {
        val a = api.createFolder("A")
        val b = api.createFolder("B")
        api.moveFolder(b.id, 0)
        assertEquals(listOf("B", "A"), api.folders().map { it.name })
        expectError(404) { api.moveFolder("inconnu", 0) }

        // Premier niveau commun (13-2) : listes hors groupe et groupes de listes dans un seul ordre
        suspend fun top(): List<String> {
            val lists = api.lists().filter { it.folderId == null }.map { Triple(it.position, 0, it.name) }
            val folders = api.folders().map { Triple(it.position, 1, it.name) }
            return (lists + folders).sortedWith(compareBy({ it.first }, { it.second })).map { it.third }
        }
        val x = api.createList("X", null) // À la fin du premier niveau, après les groupes de listes
        api.createList("Y", null)
        assertEquals(listOf("B", "A", "X", "Y"), top())
        api.updateList(x.id, ListChanges().position(0)) // X tout en haut
        assertEquals(listOf("X", "B", "A", "Y"), top())
        api.moveFolder(a.id, 3) // A tout en bas, après Y
        assertEquals(listOf("X", "B", "Y", "A"), top())
        api.updateList(x.id, ListChanges().folderId(a.id)) // Dans A, à la fin
        assertEquals(a.id, api.lists().first { it.id == x.id }.folderId)
        assertEquals(listOf("B", "Y", "A"), top())
        api.updateList(x.id, ListChanges().folderId(null).position(1)) // Ressort entre B et Y
        assertEquals(listOf("B", "X", "Y", "A"), top())

        // Supprimer un groupe de listes : ses listes prennent sa place, dans leur ordre
        api.createList("Z1", b.id)
        api.createList("Z2", b.id)
        api.deleteFolder(b.id)
        assertEquals(listOf("Z1", "Z2", "X", "Y", "A"), top())
    }

    @Test
    fun deplacerUnGroupeVersUneAutreListe() = runBlocking {
        val source = api.createList("Source", null)
        val target = api.createList("Cible", null)
        val group = api.createGroup(source.id, "Voyage")
        val task = api.createTask(group.id, "Valise")
        api.createTask(group.id, "Chaussettes", parentId = task.id)

        // Sans position : à la fin de la nouvelle liste, avec ses tâches et sous-tâches
        api.moveGroupToList(group.id, target.id)
        val board = api.board(target.id)
        assertEquals(listOf("Tâches", "Voyage"), board.groups.map { it.name })
        assertEquals(listOf("Valise", "Chaussettes"), board.groups[1].tasks.map { it.title }) // Board à plat, comme le serveur
        assertEquals(listOf("Tâches"), api.board(source.id).groups.map { it.name })
        assertEquals(2, api.lists().first { it.id == target.id }.openTasks)

        // Même liste sans position : rien ne bouge ; avec position : à cette place
        val defaultGroup = board.groups[0].id
        api.moveGroupToList(defaultGroup, target.id)
        assertEquals(listOf("Tâches", "Voyage"), api.board(target.id).groups.map { it.name })
        api.moveGroupToList(group.id, source.id, 0)
        assertEquals(listOf("Voyage", "Tâches"), api.board(source.id).groups.map { it.name })
        assertEquals(listOf(0, 1), api.board(source.id).groups.map { it.position })

        expectError(400) { api.moveGroupToList(group.id, "inconnue") }
        expectError(404) { api.moveGroupToList("inconnu", target.id) }
    }

    @Test
    fun pasDHeureSansDate() = runBlocking {
        val group = api.board(api.createList("Liste", null).id).groups.first().id
        val task = api.createTask(group, "Tâche")
        expectError(400) { api.updateTask(task.id, TaskChanges().dueTime("14:30")) }

        api.updateTask(task.id, TaskChanges().dueDate("2026-11-19").dueTime("14:30"))
        expectError(400) { api.updateTask(task.id, TaskChanges().dueTime("25:00")) }
        assertEquals("14:30", api.board(api.lists().first().id).groups.first().tasks.first().dueTime)

        val noDate = api.updateTask(task.id, TaskChanges().dueDate(null)) // Plus d'échéance : plus d'heure
        assertNull(noDate.dueDate)
        assertNull(noDate.dueTime)
    }

    @Test
    fun cocherEtVider() = runBlocking {
        val list = api.createList("Liste", null)
        val group = api.board(list.id).groups.first().id
        val task = api.createTask(group, "Faite")
        api.createTask(group, "À faire")
        assertEquals(2, api.lists().first().openTasks)

        api.updateTask(task.id, TaskChanges().done(true))
        assertEquals(1, api.lists().first().openTasks)

        api.clearDone(list.id)
        assertEquals(listOf("À faire"), titles(list.id, group))
    }

    @Test
    fun tags() = runBlocking {
        val group = api.board(api.createList("Liste", null).id).groups.first().id
        val task = api.createTask(group, "Tâche")
        val tagged = api.updateTask(task.id, TaskChanges().tags(listOf("maison", "#bio", "maison")))
        assertEquals(listOf("bio", "maison"), tagged.tags)
        assertEquals(listOf("bio" to 1, "maison" to 1), api.tags().map { it.name to it.taskCount })

        expectError(409) { api.createTag("bio") }
        val bio = api.tags().first { it.name == "bio" }
        api.renameTag(bio.id, "Bio")
        expectError(409) { api.renameTag(bio.id, "maison") }

        api.deleteTag(bio.id) // Enlevé de la tâche
        assertEquals(listOf("maison"), api.board(api.lists().first().id).groups.first().tasks.first().tags)
    }

    @Test
    fun suppressionsEnCascade() = runBlocking {
        val folder = api.createFolder("Perso")
        val list = api.createList("Liste", folder.id)
        val group = api.board(list.id).groups.first().id
        val task = api.createTask(group, "Tâche", dueDate = "2026-11-19")
        val haute = api.urgencyLevels().last()
        api.updateTask(task.id, TaskChanges().urgencyId(haute.id))

        // Niveau supprimé : la tâche passe sans urgence
        api.deleteUrgencyLevel(haute.id)
        assertNull(api.board(list.id).groups.first().tasks.first().urgencyId)

        // Groupe de listes supprimé : la liste reste, hors groupe
        api.deleteFolder(folder.id)
        assertNull(api.lists().single().folderId)

        // Liste supprimée : ses groupes et ses tâches avec
        api.deleteList(list.id)
        assertEquals(0, api.dueCounts("2026-11-19").scheduled)
        expectError(404) { api.updateTask(task.id, TaskChanges().title("x")) }
    }

    @Test
    fun aujourdHuiEtPlanifie() = runBlocking {
        val group = api.board(api.createList("Liste", null).id).groups.first().id
        api.createTask(group, "Sans heure", dueDate = "2026-11-19")
        val tardive = api.createTask(group, "14:30", dueDate = "2026-11-19")
        api.updateTask(tardive.id, TaskChanges().dueTime("14:30"))
        val matin = api.createTask(group, "09:00", dueDate = "2026-11-19")
        api.updateTask(matin.id, TaskChanges().dueTime("09:00"))
        api.createTask(group, "En retard", dueDate = "2026-11-10")
        api.createTask(group, "Demain", dueDate = "2026-11-20")
        val faite = api.createTask(group, "Faite", dueDate = "2026-11-19")
        api.updateTask(faite.id, TaskChanges().done(true))
        api.createTask(group, "Sans échéance")

        assertEquals(
            listOf("En retard", "09:00", "14:30", "Sans heure"),
            api.dueTasks(until = "2026-11-19").map { it.task.title },
        )
        assertEquals(5, api.dueTasks(until = null).size)
        assertEquals("Liste", api.dueTasks(null).first().list.name)
        val counts = api.dueCounts("2026-11-19")
        assertEquals(4, counts.today)
        assertEquals(5, counts.scheduled)
    }

    @Test
    fun niveauxDUrgence() = runBlocking {
        val basse = api.urgencyLevels().first()
        api.updateUrgencyLevel(basse.id, rank = 2)
        assertEquals(listOf("Moyenne", "Haute", "Basse"), api.urgencyLevels().map { it.name })
        val critique = api.createUrgencyLevel("Critique", "#2F6FEB")
        assertEquals(3, critique.rank)
        expectError(400) { api.createUrgencyLevel("Rouge", "rouge") }
    }

    @Test
    fun listes() = runBlocking {
        val list = api.createList("Liste", null)
        val changed = api.updateList(list.id, ListChanges().name("Courses").color("#3FA66B").icon("shopping-cart").showDone(true))
        assertEquals(listOf("Courses", "#3FA66B", "shopping-cart"), listOf(changed.name, changed.color, changed.icon))
        assertTrue(changed.showDone)
        expectError(400) { api.updateList(list.id, ListChanges().icon("Pas Valide")) }

        val folder = api.createFolder("Perso")
        assertEquals(folder.id, api.updateList(list.id, ListChanges().folderId(folder.id)).folderId)
        assertTrue(api.setFolderCollapsed(folder.id, true).collapsed)
    }

    @Test
    fun listesIntelligentes() = runBlocking {
        val group = api.board(api.createList("Liste", null).id).groups.first().id
        val (basse, moyenne, haute) = api.urgencyLevels()
        val a = api.createTask(group, "A", dueDate = "2026-11-20")
        val b = api.createTask(group, "B")
        val c = api.createTask(group, "C", dueDate = "2026-11-19")
        api.updateTask(a.id, TaskChanges().urgencyId(moyenne.id).tags(listOf("boulot", "réunion")))
        api.updateTask(b.id, TaskChanges().urgencyId(haute.id).tags(listOf("boulot")))
        api.updateTask(c.id, TaskChanges().urgencyId(haute.id))
        val boulot = api.tags().first { it.name == "boulot" }
        val reunion = api.tags().first { it.name == "réunion" }

        // Refus, comme le serveur
        expectError(400) { api.createSmartList(io.github.acssio.bettertodo.api.SmartListChanges().name("X").kind("tags")) }
        expectError(400) { api.createSmartList(io.github.acssio.bettertodo.api.SmartListChanges().name("X").kind("tags").tagIds(listOf("inconnu"))) }

        val urgent = api.createSmartList(io.github.acssio.bettertodo.api.SmartListChanges().name("Urgent").kind("urgency").urgencyIds(listOf(moyenne.id, haute.id)))
        assertEquals(listOf("Haute", "Moyenne"), urgent.labels) // Du plus urgent au moins urgent
        assertEquals(3, urgent.openTasks)
        // Par urgence : Haute d'abord (C a une échéance, B non : C avant B), puis Moyenne
        assertEquals(listOf("C", "B", "A"), api.smartTasks(urgent.id).map { it.task.title })

        val tous = api.createSmartList(
            io.github.acssio.bettertodo.api.SmartListChanges().name("Réunions").kind("tags").tagMatch("all").tagIds(listOf(boulot.id, reunion.id))
        )
        assertEquals(listOf("A"), api.smartTasks(tous.id).map { it.task.title })
        assertEquals("#boulot et #réunion", tous.summary)

        // Tâche cochée : n'y est plus ; tag supprimé : ignoré (il reste « boulot » seul → B et A)
        api.updateTask(c.id, TaskChanges().done(true))
        assertEquals(2, api.smartLists().first { it.id == urgent.id }.openTasks)
        api.deleteTag(reunion.id)
        assertEquals(listOf("A", "B"), api.smartTasks(tous.id).map { it.task.title }.sorted())

        // Masquée, puis supprimée
        assertEquals(false, api.updateSmartList(urgent.id, io.github.acssio.bettertodo.api.SmartListChanges().visible(false)).visible)
        api.deleteSmartList(urgent.id)
        assertEquals(listOf("Réunions"), api.smartLists().map { it.name })
        expectError(404) { api.smartTasks(urgent.id) }

        // Tuiles Aujourd'hui / Planifié
        val me = api.updateMe(showToday = false)
        assertEquals(false, me.showToday)
        assertEquals(true, me.showScheduled)
    }

    /** Sous-tâches (9-4) : mêmes règles que le serveur (9-1). */
    @Test
    fun sousTaches() = runBlocking {
        val list = api.createList("Maison", null)
        val group = api.board(list.id).groups.first()
        val other = api.createGroup(list.id, "Plus tard")
        val parent = api.createTask(group.id, "Cuisine")
        val normal = api.createTask(group.id, "Vaisselle")
        val four = api.createTask(group.id, "Four", parentId = parent.id)
        val frigo = api.createTask(group.id, "Frigo", parentId = parent.id)

        // Positions comptées entre voisines du même niveau
        assertEquals(parent.id, four.parentId)
        assertEquals(listOf(0, 1), listOf(four.position, frigo.position))
        assertEquals(1, normal.position)

        // Erreurs du serveur
        expectError(400) { api.createTask(other.id, "X", parentId = parent.id) }   // Parent dans un autre groupe
        expectError(400) { api.createTask(group.id, "X", parentId = four.id) }     // Un seul niveau
        expectError(400) { api.updateTask(parent.id, TaskChanges().parentId(normal.id)) } // A des sous-tâches
        expectError(400) { api.updateTask(normal.id, TaskChanges().parentId(normal.id)) } // Sa propre sous-tâche

        // Réordonner entre sœurs
        api.updateTask(frigo.id, TaskChanges().position(0))
        assertEquals(listOf("Frigo", "Four"), api.board(list.id).groups.first().tasks.filter { it.parentId == parent.id }.sortedBy { it.position }.map { it.title })

        // Devenir une sous-tâche, puis en sortir (à la fin du groupe)
        val nested = api.updateTask(normal.id, TaskChanges().parentId(parent.id))
        assertEquals(parent.id, nested.parentId)
        assertEquals(2, nested.position)
        val detached = api.updateTask(normal.id, TaskChanges().parentId(null))
        assertNull(detached.parentId)
        assertEquals(1, detached.position)

        // Le parent change de groupe : ses sous-tâches le suivent
        api.updateTask(parent.id, TaskChanges().groupId(other.id))
        assertEquals(setOf("Cuisine", "Four", "Frigo"), api.board(list.id).groups.first { it.id == other.id }.tasks.map { it.title }.toSet())

        // Une sous-tâche envoyée dans un autre groupe devient une tâche normale
        val sortie = api.updateTask(four.id, TaskChanges().groupId(group.id))
        assertNull(sortie.parentId)

        // Cocher le parent coche ses sous-tâches ; le décocher ne les décoche pas
        api.updateTask(parent.id, TaskChanges().done(true))
        assertTrue(api.board(list.id).groups.flatMap { it.tasks }.first { it.id == frigo.id }.done)
        api.updateTask(parent.id, TaskChanges().done(false))
        assertTrue(api.board(list.id).groups.flatMap { it.tasks }.first { it.id == frigo.id }.done)

        // Aujourd'hui : la sous-tâche avec le titre de son parent
        api.updateTask(frigo.id, TaskChanges().done(false).dueDate("2026-01-01"))
        assertEquals("Cuisine", api.dueTasks(null).first { it.task.id == frigo.id }.parentTitle)

        // Vider les faites : un parent fait emporte ses sous-tâches, même à faire
        api.updateTask(parent.id, TaskChanges().done(true))
        api.updateTask(frigo.id, TaskChanges().done(false))
        api.clearDone(list.id)
        val left = api.board(list.id).groups.flatMap { it.tasks }.map { it.title }.toSet()
        assertEquals(setOf("Vaisselle", "Four"), left)

        // Supprimer un parent supprime ses sous-tâches
        val p2 = api.createTask(group.id, "Salon")
        api.createTask(group.id, "Canapé", parentId = p2.id)
        api.deleteTask(p2.id)
        assertEquals(setOf("Vaisselle", "Four"), api.board(list.id).groups.flatMap { it.tasks }.map { it.title }.toSet())
    }
}
