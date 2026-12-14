package io.github.acssio.bettertodo.ui

import io.github.acssio.bettertodo.api.Folder
import io.github.acssio.bettertodo.api.TodoList

/** Un élément du premier niveau de l'accueil : une liste hors groupe ou un groupe de listes. */
sealed class HomeTop {
    abstract val id: String
    abstract val position: Int

    data class ListItem(val list: TodoList) : HomeTop() {
        override val id get() = list.id
        override val position get() = list.position
    }

    data class FolderItem(val folder: Folder) : HomeTop() {
        override val id get() = folder.id
        override val position get() = folder.position
    }
}

/** Les listes et les groupes de listes de l'accueil (écran optimiste). */
data class HomeLists(val lists: List<TodoList>, val folders: List<Folder>)

/**
 * Ordre de l'accueil (11-4, menus « Monter / Descendre » et « Mettre dans… »).
 * Fonctions pures, testées par HomeOrderTest. Mêmes règles que le serveur :
 *  - premier niveau (13-4) : listes hors groupe et groupes de listes dans un seul ordre ;
 *  - les listes d'un groupe de listes ont leur propre ordre ;
 *  - une position est comptée sans l'élément déplacé.
 */
object HomeOrder {
    /** Le premier niveau dans l'ordre : par position, et à égalité les listes d'abord (comme le serveur). */
    fun topLevel(lists: List<TodoList>, folders: List<Folder>): List<HomeTop> {
        val items = lists.filter { it.folderId == null }.map { HomeTop.ListItem(it) } + folders.map { HomeTop.FolderItem(it) }
        return items.sortedWith(compareBy({ it.position }, { it is HomeTop.FolderItem }))
    }

    /** Les listes d'un groupe de listes, dans l'ordre d'affichage. */
    fun siblings(lists: List<TodoList>, folderId: String): List<TodoList> {
        return lists.filter { it.folderId == folderId }.sortedBy { it.position }
    }

    /** Les listes dans l'ordre de l'accueil (le premier niveau, avec les listes de chaque groupe de listes à sa place). */
    fun ordered(lists: List<TodoList>, folders: List<Folder>): List<TodoList> {
        return topLevel(lists, folders).flatMap { top ->
            when (top) {
                is HomeTop.ListItem -> listOf(top.list)
                is HomeTop.FolderItem -> siblings(lists, top.folder.id)
            }
        }
    }

    /** Place actuelle : dans son groupe de listes pour une liste rangée, sinon au premier niveau. */
    fun index(lists: List<TodoList>, folders: List<Folder>, id: String): Int {
        val list = lists.firstOrNull { it.id == id }
        if (list?.folderId != null) return siblings(lists, list.folderId).indexOfFirst { it.id == id }
        return topLevel(lists, folders).indexOfFirst { it.id == id }
    }

    /** L'élément (liste ou groupe de listes) peut-il bouger de delta crans là où il est ? */
    fun canMove(lists: List<TodoList>, folders: List<Folder>, id: String, delta: Int): Boolean {
        val list = lists.firstOrNull { it.id == id }
        val count = if (list?.folderId != null) siblings(lists, list.folderId).size else topLevel(lists, folders).size
        val index = index(lists, folders, id)
        return index >= 0 && index + delta in 0 until count
    }

    /**
     * Range la liste listId dans folderId (null = premier niveau) à position : ce niveau-là est
     * renuméroté 0, 1, 2…, le reste ne change pas (un trou peut rester là d'où elle vient, comme le serveur).
     */
    fun moveList(state: HomeLists, listId: String, folderId: String?, position: Int): HomeLists {
        if (state.lists.none { it.id == listId }) return state
        val moved = state.copy(lists = state.lists.map { if (it.id == listId) it.copy(folderId = folderId) else it })
        if (folderId == null) return moveTop(moved, listId, position)

        val ids = insert(siblings(moved.lists, folderId).map { it.id }, listId, position)
        return moved.copy(lists = moved.lists.map { list ->
            val index = ids.indexOf(list.id)
            if (index >= 0) list.copy(position = index) else list
        })
    }

    /** Place un élément du premier niveau (liste hors groupe ou groupe de listes) à position, puis renumérote. */
    fun moveTop(state: HomeLists, id: String, position: Int): HomeLists {
        val ids = insert(topLevel(state.lists, state.folders).map { it.id }, id, position)
        return HomeLists(
            lists = state.lists.map { list ->
                val index = ids.indexOf(list.id)
                if (list.folderId == null && index >= 0) list.copy(position = index) else list
            },
            folders = state.folders.map { folder ->
                val index = ids.indexOf(folder.id)
                if (index >= 0) folder.copy(position = index) else folder
            },
        )
    }

    /** Supprimer un groupe de listes : ses listes passent hors groupe et prennent sa place, dans leur ordre. */
    fun deleteFolder(state: HomeLists, folderId: String): HomeLists {
        val index = topLevel(state.lists, state.folders).indexOfFirst { it.id == folderId }
        val inside = siblings(state.lists, folderId)
        var next = state.copy(folders = state.folders.filter { it.id != folderId })
        inside.forEachIndexed { i, list -> next = moveList(next, list.id, null, index + i) }
        return next
    }

    /** ids avec id inséré à l'index position (sans son ancienne place). */
    private fun insert(ids: List<String>, id: String, position: Int): List<String> {
        val others = ids.filter { it != id }.toMutableList()
        others.add(position.coerceIn(0, others.size), id)
        return others
    }
}
