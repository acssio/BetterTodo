package io.github.acssio.bettertodo.ui

import io.github.acssio.bettertodo.api.TodoList

/**
 * Ordre des listes sur l'accueil (11-4, menus « Monter / Descendre » et « Mettre dans… »).
 * Fonctions pures, testées par HomeOrderTest. Même règle que le serveur : une position
 * est comptée parmi les listes du même groupe de listes, sans la liste déplacée.
 */
object HomeOrder {
    /** Les listes d'un groupe de listes (null = hors groupe), dans l'ordre d'affichage. */
    fun siblings(lists: List<TodoList>, folderId: String?): List<TodoList> {
        return lists.filter { it.folderId == folderId }.sortedBy { it.position }
    }

    /** La liste peut-elle bouger de delta crans dans son groupe de listes ? */
    fun canMove(lists: List<TodoList>, list: TodoList, delta: Int): Boolean {
        val siblings = siblings(lists, list.folderId)
        val index = siblings.indexOfFirst { it.id == list.id }
        return index >= 0 && index + delta in siblings.indices
    }

    /**
     * Les listes avec listId rangée dans folderId à position (écran optimiste) :
     * les listes de ce groupe sont renumérotées 0, 1, 2…, les autres ne changent pas.
     */
    fun moveList(lists: List<TodoList>, listId: String, folderId: String?, position: Int): List<TodoList> {
        val moved = lists.firstOrNull { it.id == listId } ?: return lists
        val others = siblings(lists, folderId).filter { it.id != listId }.toMutableList()
        others.add(position.coerceIn(0, others.size), moved.copy(folderId = folderId))
        val renumbered = others.mapIndexed { index, list -> list.id to list.copy(position = index) }.toMap()
        return lists.map { renumbered[it.id] ?: it }.sortedBy { it.position }
    }
}
