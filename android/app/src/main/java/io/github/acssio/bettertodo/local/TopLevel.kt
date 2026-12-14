package io.github.acssio.bettertodo.local

/**
 * Un élément du premier niveau de l'accueil : une liste hors groupe ou un groupe de listes.
 */
data class TopItem(val id: String, val isFolder: Boolean, val position: Int, val createdAt: Long)

/**
 * Premier niveau (étape 13-2) : les listes hors groupe et les groupes de listes partagent
 * un seul ordre (0, 1, 2…), comme sqlTopLevel du serveur. À égalité de position, les listes
 * d'abord (l'affichage d'avant 13-2), puis la plus ancienne.
 */
object TopLevel {
    /** Les listes hors groupe et les groupes de listes, dans l'ordre commun. */
    fun of(lists: List<ListEntity>, folders: List<FolderEntity>): List<TopItem> {
        val items = lists.filter { it.folderId == null }.map { TopItem(it.id, false, it.position, it.createdAt) } +
            folders.map { TopItem(it.id, true, it.position, it.createdAt) }
        return items.sortedWith(compareBy({ it.position }, { it.isFolder }, { it.createdAt }))
    }

    /** La position « à la fin » du premier niveau. */
    fun end(items: List<TopItem>): Int = (items.maxOfOrNull { it.position } ?: -1) + 1
}
