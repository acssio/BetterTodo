package io.github.acssio.bettertodo.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import io.github.acssio.bettertodo.api.TodoApi
import io.github.acssio.bettertodo.api.ApiError
import io.github.acssio.bettertodo.api.Board
import io.github.acssio.bettertodo.api.ListChanges
import io.github.acssio.bettertodo.api.BoardGroup
import io.github.acssio.bettertodo.api.Task
import io.github.acssio.bettertodo.api.TaskChanges
import io.github.acssio.bettertodo.api.TodoList
import io.github.acssio.bettertodo.data.CollapsedStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * Une liste ouverte : ses groupes et ses tâches.
 * Le chargement, la tâche ouverte et les modifications sont dans TaskStore.
 *
 * @param list la liste touchée sur l'accueil : affichée tout de suite (nom, icône) pendant le chargement
 */
class BoardModel(
    api: TodoApi,
    val list: TodoList,
    scope: CoroutineScope,
    onUnauthorized: () -> Unit,
    private val onDeleted: () -> Unit = {}, // Liste supprimée : retour à l'accueil
    private val collapsedStore: CollapsedStore? = null, // Sous-tâches repliées, retenues par téléphone (null dans les tests)
) : TaskStore(api, scope, onUnauthorized) {

    var board by mutableStateOf<Board?>(null)
        private set

    /** La liste à jour (après chargement), sinon celle de l'accueil. */
    val currentList: TodoList get() = board?.list ?: list

    /** Tâches normales et sous-tâches (9-4). */
    override val allTasks: List<Task>
        get() = board?.let { allTasksOf(it) } ?: emptyList()

    override val knowsSubtasks: Boolean = true

    override val hidesDoneTasks: Boolean
        get() = !currentList.showDone

    /** Tâches dont les sous-tâches sont repliées (cachées), 9-6. */
    var collapsedIds by mutableStateOf<Set<String>>(emptySet())
        private set

    init {
        load()
        scope.launch { collapsedIds = collapsedStore?.read() ?: emptySet() }
    }

    /** Flèche du compteur « 1/3 » : replie ou rouvre les sous-tâches de cette tâche. */
    fun toggleSubtasks(taskId: String) {
        saveCollapsed(if (taskId in collapsedIds) collapsedIds - taskId else collapsedIds + taskId)
    }

    /** Rouvre une tâche repliée : on vient d'y ajouter une sous-tâche, on la montre. */
    private fun expandSubtasks(taskId: String?) {
        if (taskId != null && taskId in collapsedIds) saveCollapsed(collapsedIds - taskId)
    }

    private fun saveCollapsed(ids: Set<String>) {
        collapsedIds = ids
        scope.launch { collapsedStore?.save(ids) }
    }

    /** Les sous-tâches à dessiner sous une tâche : aucune si elle est repliée. */
    fun shownSubtasks(group: BoardGroup, parentId: String): List<Task> {
        return if (parentId in collapsedIds) emptyList() else visibleSubtasks(group, parentId)
    }

    /** La flèche du compteur : null s'il n'y a aucune sous-tâche à montrer (seulement des faites masquées), sinon repliée ou non. */
    fun collapsedState(group: BoardGroup, parentId: String): Boolean? {
        return if (visibleSubtasks(group, parentId).isEmpty()) null else parentId in collapsedIds
    }

    override suspend fun loadData() {
        board = splitSubtasks(api.board(list.id)) // Les sous-tâches à part (voir BoardGroup)
    }

    override fun applyLocal(task: Task) {
        board = board?.let { applyTask(it, task) }
    }

    override fun removeLocal(taskId: String) {
        board = board?.let { removeTask(it, taskId) }
    }

    override fun groupsFor(task: Task): List<BoardGroup> = board?.groups ?: emptyList()

    /** L'ordre de l'écran : chaque tâche suivie de ses sous-tâches affichées. */
    override val visibleTaskIds: List<String>
        get() = board?.groups?.flatMap { group ->
            visibleTasks(group).flatMap { task -> listOf(task.id) + shownSubtasks(group, task.id).map { it.id } }
        } ?: emptyList()

    override fun listIdOf(task: Task): String = list.id

    /**
     * Même liste : à la fin du groupe ; autre liste : la tâche (et ses sous-tâches) quitte l'écran.
     * Une sous-tâche envoyée dans un autre groupe devient une tâche normale (comme le serveur).
     */
    override fun applyMoved(task: Task, listId: String, groupId: String) {
        if (listId == list.id) {
            applyLocal(task.copy(groupId = groupId, parentId = if (groupId == task.groupId) task.parentId else null))
        } else {
            removeLocal(task.id)
        }
    }

    override fun parentTitleOf(task: Task): String? = task.parentId?.let { id -> allTasks.firstOrNull { it.id == id }?.title }

    /** Une sous-tâche dont le parent est aussi glissé ne part pas à part : elle suit son parent (9-5). */
    override fun idsToDrag(taskId: String): List<String> {
        val ids = super.idsToDrag(taskId)
        val byId = allTasks.associateBy { it.id }
        return ids.filter { id -> byId[id]?.parentId.let { it == null || it !in ids } }
    }

    /** Les tâches glissées peuvent devenir des sous-tâches si aucune n'a de sous-tâches (un seul niveau). */
    fun canNest(ids: List<String>): Boolean = ids.none { id -> allTasks.any { it.parentId == id } }

    /** Pour chaque groupe, les ids des tâches normales affichées dans l'ordre (cible d'un glisser). */
    fun visibleIdsByGroup(): Map<String, List<String>> {
        return board?.groups?.associate { group -> group.id to visibleTasks(group).map { it.id } } ?: emptyMap()
    }

    /** Pour chaque tâche affichée, les ids de ses sous-tâches affichées dans l'ordre (cible d'un glisser). */
    fun visibleChildren(): Map<String, List<String>> {
        return board?.groups?.flatMap { group ->
            visibleTasks(group).map { task -> task.id to shownSubtasks(group, task.id).map { it.id } }
        }?.toMap() ?: emptyMap()
    }

    /** Les tâches normales à afficher dans un groupe (sans les faites si la liste les masque). */
    fun visibleTasks(group: BoardGroup): List<Task> {
        return visibleTasks(group.tasks, currentList.showDone, leavingIds)
    }

    /** Les sous-tâches de parentId à afficher, dans l'ordre. */
    fun visibleSubtasks(group: BoardGroup, parentId: String): List<Task> {
        return visibleTasks(group.subtasks.filter { it.parentId == parentId }, currentList.showDone, leavingIds)
    }

    /** Compteur « 1/3 » d'une tâche (faites comprises, même masquées), ou null si elle n'a pas de sous-tâches. */
    fun progressOf(group: BoardGroup, parentId: String): Pair<Int, Int>? {
        val children = group.subtasks.filter { it.parentId == parentId }
        return if (children.isEmpty()) null else children.count { it.done } to children.size
    }

    /** Ajoute une sous-tâche à la fin de celles de parent (panneau de la tâche). Elle apparaît à la réponse. */
    override fun createSubtask(parent: Task, title: String) {
        val clean = title.trim()
        if (clean.isEmpty()) return
        expandSubtasks(parent.id)
        scope.launch {
            try {
                applyLocal(api.createTask(parent.groupId, clean, parentId = parent.id))
            } catch (e: ApiError) {
                handleFailure(e) {}
            }
        }
    }

    /** Ajoute une tâche à la fin du groupe. Elle apparaît à la réponse du serveur (il faut son id). */
    fun createTask(groupId: String, title: String) {
        val clean = title.trim()
        if (clean.isEmpty()) {
            return
        }
        scope.launch {
            try {
                applyLocal(api.createTask(groupId, clean))
            } catch (e: ApiError) {
                handleFailure(e) {}
            }
        }
    }

    /**
     * Dépôt d'un glisser : les tâches movedIds (dans l'ordre de l'écran) vont dans groupId, à la place
     * visibleIndex parmi leurs nouvelles voisines affichées (comptée sans elles) :
     *  - parentId null : parmi les tâches normales (une sous-tâche sort de son parent) ;
     *  - sinon : elles deviennent des sous-tâches de parentId (9-5).
     * L'écran d'abord, puis un PATCH par tâche, l'un après l'autre (comme le site) :
     * position, plus parent_id s'il change, plus group_id pour une tâche normale (une sous-tâche va
     * toujours dans le groupe de son parent, le serveur s'en charge).
     */
    fun dropTasks(movedIds: List<String>, groupId: String, visibleIndex: Int, parentId: String? = null) {
        val before = board ?: return
        val group = before.groups.firstOrNull { it.id == groupId } ?: return
        val siblings = if (parentId == null) group.tasks else group.subtasks.filter { it.parentId == parentId }
        val beforeId = DragDrop.dropAnchor(siblings, movedIds, visibleIndex, currentList.showDone)
        val positions = DragDrop.multiMovePositions(siblings.map { it.id }, movedIds, beforeId)
        val oldParents = allTasksOf(before).filter { it.id in movedIds }.associate { it.id to it.parentId }
        val after = reorder(before, movedIds, groupId, beforeId, parentId)

        clearSelection()
        if (after == before) {
            return // Déposée à sa place : rien à envoyer
        }
        board = after
        expandSubtasks(parentId) // Déposées dans une tâche repliée : on la rouvre pour les voir
        scope.launch {
            try {
                movedIds.zip(positions).forEach { (id, position) ->
                    val changes = TaskChanges()
                    if (parentId == null) changes.groupId(groupId)
                    if (oldParents[id] != parentId) changes.parentId(parentId) // Devenir une sous-tâche, ou en sortir
                    api.updateTask(id, changes.position(position))
                }
            } catch (e: ApiError) {
                handleFailure(e) { board = before }
            }
        }
    }

    // --- La liste elle-même, ses groupes, ses tâches faites (étape 6-6b) ---------
    //
    //   menu « … » ──(Modifier la liste)──→ panneau ListEditSheet (chaque champ enregistré tout de suite)
    //              ──(Nouveau groupe / Renommer)──→ boîte de nom ──(OK)──→ fait
    //              ──(Supprimer le groupe / Vider les faites / Supprimer la liste)──→ confirmation ──(OK)──→ fait

    /** Boîte ouverte (nom ou confirmation), null = aucune. */
    var dialog by mutableStateOf<ListDialog?>(null)
        private set

    /** Panneau « Modifier la liste » ouvert. */
    var editingList by mutableStateOf(false)
        private set

    /** Vue colonnes : le groupe affiché (le menu de la liste propose de le renommer / supprimer). */
    var shownGroupId by mutableStateOf<String?>(null)

    /** Nom modifié sur place (10-2) : le titre de la liste, ou le groupe dont on touche le nom. */
    var renamingList by mutableStateOf(false)
    var renamingGroupId by mutableStateOf<String?>(null)

    /** Nombre de tâches que « Vider les tâches faites » supprime (sous-tâches d'une tâche faite comprises). */
    val doneCount: Int
        get() = board?.let { allTasksOf(it).size - allTasksOf(withoutDone(it)).size } ?: 0

    fun openListEditor() {
        editingList = true
    }

    fun closeListEditor() {
        editingList = false
    }

    fun setListName(name: String) {
        val clean = name.trim()
        if (clean.isNotEmpty() && clean != currentList.name) updateList(ListChanges().name(clean)) { it.copy(name = clean) }
    }

    fun setListColor(color: String) = updateList(ListChanges().color(color)) { it.copy(color = color) }

    fun setListIcon(icon: String) = updateList(ListChanges().icon(icon)) { it.copy(icon = icon) }

    /** @param folderId le groupe de listes, ou null pour hors groupe */
    fun setListFolder(folderId: String?) {
        if (folderId != currentList.folderId) updateList(ListChanges().folderId(folderId)) { it.copy(folderId = folderId) }
    }

    /** Vue colonnes ↔ sections, enregistrée sur la liste (comme le site). */
    fun toggleView() {
        val view = if (currentList.defaultView == TodoList.VIEW_SECTIONS) TodoList.VIEW_COLUMNS else TodoList.VIEW_SECTIONS
        updateList(ListChanges().defaultView(view)) { it.copy(defaultView = view) }
    }

    fun toggleShowDone() {
        val show = !currentList.showDone
        updateList(ListChanges().showDone(show)) { it.copy(showDone = show) }
    }

    /** Modifie la liste : l'écran d'abord, puis l'API ; en cas d'erreur, la liste d'avant et un rechargement. */
    private fun updateList(changes: ListChanges, change: (TodoList) -> TodoList) {
        val before = board ?: return
        board = before.copy(list = change(before.list))
        scope.launch {
            try {
                api.updateList(list.id, changes)
            } catch (e: ApiError) {
                handleFailure(e) { board = before }
            }
        }
    }

    fun askNewGroup() {
        dialog = ListDialog.NewGroup
    }

    fun askRenameGroup(group: BoardGroup) {
        dialog = ListDialog.RenameGroup(group)
    }

    fun askDeleteGroup(group: BoardGroup) {
        dialog = ListDialog.DeleteGroup(group)
    }

    fun askClearDone() {
        dialog = ListDialog.ClearDone
    }

    fun askDeleteList() {
        editingList = false
        dialog = ListDialog.DeleteList
    }

    fun closeDialog() {
        dialog = null
    }

    /** OK dans la boîte de nom. */
    fun submitName(name: String) {
        when (val current = dialog) {
            ListDialog.NewGroup -> createGroup(name)
            is ListDialog.RenameGroup -> renameGroup(current.group, name)
            else -> {}
        }
        dialog = null
    }

    /** OK dans une confirmation. */
    fun confirm() {
        when (val current = dialog) {
            is ListDialog.DeleteGroup -> deleteGroup(current.group)
            ListDialog.ClearDone -> clearDone()
            ListDialog.DeleteList -> deleteList()
            else -> {}
        }
        dialog = null
    }

    /** Le groupe apparaît à la réponse du serveur (il faut son id), à la fin. */
    private fun createGroup(name: String) {
        scope.launch {
            try {
                val created = api.createGroup(list.id, name)
                board = board?.let { it.copy(groups = it.groups + created) }
                shownGroupId = created.id // Vue colonnes : on y va
            } catch (e: ApiError) {
                handleFailure(e) {}
            }
        }
    }

    fun renameGroup(group: BoardGroup, name: String) {
        if (name == group.name) return
        val before = board ?: return
        board = before.copy(groups = before.groups.map { if (it.id == group.id) it.copy(name = name) else it })
        scope.launch {
            try {
                api.renameGroup(group.id, name)
            } catch (e: ApiError) {
                handleFailure(e) { board = before }
            }
        }
    }

    /** Le groupe peut-il bouger d'un cran (-1 = vers le début, +1 = vers la fin) ? */
    fun canMoveGroup(group: BoardGroup, delta: Int): Boolean {
        val groups = board?.groups ?: return false
        return groups.indexOfFirst { it.id == group.id } + delta in groups.indices
    }

    /**
     * Déplace un groupe d'un cran dans sa liste (10-3, flèches du menu). Optimiste : l'écran d'abord.
     * La position envoyée est la place finale, comptée sans lui (Ordering.move / ordering.move du serveur).
     */
    fun moveGroup(group: BoardGroup, delta: Int) {
        val before = board ?: return
        val index = before.groups.indexOfFirst { it.id == group.id }
        val target = index + delta
        if (index < 0 || target !in before.groups.indices) return
        val groups = before.groups.toMutableList().apply { add(target, removeAt(index)) }
        board = before.copy(groups = groups)
        scope.launch {
            try {
                api.moveGroup(group.id, target)
            } catch (e: ApiError) {
                handleFailure(e) { board = before }
            }
        }
    }

    fun askMoveGroupToList(group: BoardGroup) {
        dialog = ListDialog.MoveGroupToList(group)
    }

    /**
     * Envoie un groupe, avec ses tâches, à la fin d'une autre liste (11-4). Optimiste :
     * il quitte l'écran tout de suite ; les compteurs de l'accueil sont relus au retour.
     */
    fun moveGroupToList(group: BoardGroup, target: TodoList) {
        dialog = null
        val before = board ?: return
        board = before.copy(groups = before.groups.filter { it.id != group.id })
        scope.launch {
            try {
                api.moveGroupToList(group.id, target.id)
            } catch (e: ApiError) {
                handleFailure(e) { board = before }
            }
        }
    }

    private fun deleteGroup(group: BoardGroup) {
        val before = board ?: return
        board = before.copy(groups = before.groups.filter { it.id != group.id })
        scope.launch {
            try {
                api.deleteGroup(group.id)
            } catch (e: ApiError) {
                handleFailure(e) { board = before }
            }
        }
    }

    private fun clearDone() {
        val before = board ?: return
        board = withoutDone(before)
        scope.launch {
            try {
                api.clearDone(list.id)
            } catch (e: ApiError) {
                handleFailure(e) { board = before }
            }
        }
    }

    /** Supprime la liste, puis retour à l'accueil (seulement si le serveur a accepté). */
    private fun deleteList() {
        scope.launch {
            try {
                api.deleteList(list.id)
                onDeleted()
            } catch (e: ApiError) {
                handleFailure(e) {}
            }
        }
    }

    companion object {
        /** Range les tâches envoyées à plat par l'API : tâches normales dans tasks, sous-tâches dans subtasks. */
        fun splitSubtasks(board: Board): Board {
            return board.copy(groups = board.groups.map { group ->
                val all = group.tasks + group.subtasks
                group.copy(tasks = all.filter { it.parentId == null }, subtasks = all.filter { it.parentId != null })
            })
        }

        /** Toutes les tâches du board : normales et sous-tâches. */
        fun allTasksOf(board: Board): List<Task> = board.groups.flatMap { it.tasks + it.subtasks }

        /**
         * Copie du board sans les tâches faites (« Vider les tâches faites ») :
         * une tâche faite emporte toutes ses sous-tâches, faites ou non (comme le serveur).
         */
        fun withoutDone(board: Board): Board {
            val doneParents = board.groups.flatMap { it.tasks }.filter { it.done }.map { it.id }.toSet()
            return board.copy(groups = board.groups.map { group ->
                group.copy(
                    tasks = group.tasks.filter { !it.done },
                    subtasks = group.subtasks.filter { !it.done && it.parentId !in doneParents },
                )
            })
        }

        /** Confirmation de suppression d'un groupe, avec le nombre de tâches, sous-tâches comprises (comme le site). */
        fun deleteGroupMessage(group: BoardGroup): String = when (val count = group.tasks.size + group.subtasks.size) {
            0 -> "Supprimer le groupe « ${group.name} » ?"
            1 -> "Supprimer le groupe « ${group.name} » et sa tâche ?"
            else -> "Supprimer le groupe « ${group.name} » et ses $count tâches ?"
        }

        /** Confirmation de « Vider les tâches faites » (comme le site). */
        fun clearDoneMessage(listName: String, count: Int): String {
            val word = if (count > 1) "les $count tâches faites" else "la tâche faite"
            return "Supprimer définitivement $word de « $listName » ?"
        }

        /**
         * Copie du board où les tâches movedIds (dans cet ordre) sont dans le groupe groupId,
         * juste avant beforeId (null = à la fin de leurs nouvelles voisines) :
         * parmi les tâches normales (parentId null), ou parmi les sous-tâches de parentId.
         * Les sous-tâches d'une tâche déplacée la suivent dans le groupe d'arrivée.
         */
        fun reorder(board: Board, movedIds: List<String>, groupId: String, beforeId: String?, parentId: String? = null): Board {
            val byId = allTasksOf(board).associateBy { it.id }
            val moved = movedIds.mapNotNull { byId[it]?.copy(groupId = groupId, parentId = parentId) }
            // Seules celles qui changent de groupe bougent (dans le même groupe, elles restent où elles sont)
            val children = board.groups.flatMap { it.subtasks }.filter { it.parentId in movedIds && it.id !in movedIds && it.groupId != groupId }
            val childIds = children.map { it.id }.toSet()

            /** Insère moved dans list juste avant beforeId ; sinon après la dernière tâche de list qui vérifie isSibling (ou à la fin). */
            fun insert(list: List<Task>, isSibling: (Task) -> Boolean): List<Task> {
                var index = list.indexOfFirst { it.id == beforeId }
                if (index < 0) index = list.indexOfLast(isSibling).let { if (it < 0) list.size else it + 1 }
                return list.take(index) + moved + list.drop(index)
            }

            val groups = board.groups.map { group ->
                var tasks = group.tasks.filter { it.id !in movedIds }
                var subtasks = group.subtasks.filter { it.id !in movedIds && it.id !in childIds }
                if (group.id == groupId) {
                    if (parentId == null) tasks = insert(tasks) { true } else subtasks = insert(subtasks) { it.parentId == parentId }
                    subtasks = subtasks + children.map { it.copy(groupId = groupId) }
                }
                group.copy(tasks = tasks, subtasks = subtasks)
            }
            // Rien n'a bougé (même ordre à chaque niveau) : le même board, pour ne rien envoyer
            return if (shape(groups) == shape(board.groups)) board else board.copy(groups = groups)
        }

        /** L'ordre de chaque niveau : tâches normales de chaque groupe, puis sous-tâches de chaque parent. */
        private fun shape(groups: List<BoardGroup>) = groups.map { group ->
            group.id to (group.tasks.map { it.id } to group.subtasks.groupBy { it.parentId }.mapValues { (_, list) -> list.map { it.id } })
        }

        /**
         * Tâches visibles : toutes si la liste montre les faites, sinon les « à faire »
         * plus celles qui viennent d'être cochées (leaving).
         */
        fun visibleTasks(tasks: List<Task>, showDone: Boolean, leaving: Set<String>): List<Task> {
            return tasks.filter { showDone || !it.done || it.id in leaving }
        }

        /**
         * Copie du board avec la tâche mise à jour :
         *  - même groupe : remplacée sur place ;
         *  - autre groupe (ou nouvelle tâche) : retirée de l'ancien, ajoutée à la fin du nouveau.
         * On ne modifie jamais le board en place : Compose ne verrait pas le changement.
         */
        fun applyTask(board: Board, task: Task): Board {
            val current = allTasksOf(board).firstOrNull { it.id == task.id }
            if (current != null && current.groupId == task.groupId && current.parentId == task.parentId) {
                val groups = board.groups.map { group ->
                    group.copy(
                        tasks = group.tasks.map { if (it.id == task.id) task else it },
                        subtasks = group.subtasks.map { if (it.id == task.id) task else it },
                    )
                }
                return board.copy(groups = groups)
            }

            // Changement de groupe ou de parent (ou nouvelle tâche) : à la fin de ses nouvelles voisines.
            // Une tâche normale qui change de groupe emmène ses sous-tâches.
            val children = if (current != null && current.groupId != task.groupId && task.parentId == null) {
                board.groups.flatMap { it.subtasks }.filter { it.parentId == task.id }.map { it.copy(groupId = task.groupId) }
            } else {
                emptyList()
            }
            val childIds = children.map { it.id }.toSet()
            val groups = board.groups.map { group ->
                var tasks = group.tasks.filter { it.id != task.id }
                var subtasks = group.subtasks.filter { it.id != task.id && it.id !in childIds }
                if (group.id == task.groupId) {
                    if (task.parentId == null) tasks = tasks + task else subtasks = subtasks + task
                    subtasks = subtasks + children
                }
                group.copy(tasks = tasks, subtasks = subtasks)
            }
            return board.copy(groups = groups)
        }

        /** Copie du board sans la tâche ni ses sous-tâches (supprimées avec elle, ou parties avec elle dans une autre liste). */
        fun removeTask(board: Board, taskId: String): Board {
            return board.copy(groups = board.groups.map { group ->
                group.copy(
                    tasks = group.tasks.filter { it.id != taskId },
                    subtasks = group.subtasks.filter { it.id != taskId && it.parentId != taskId },
                )
            })
        }
    }
}

/** Boîte ouverte sur l'écran d'une liste. */
sealed class ListDialog {
    data object NewGroup : ListDialog()
    data class RenameGroup(val group: BoardGroup) : ListDialog()
    data class DeleteGroup(val group: BoardGroup) : ListDialog()
    data class MoveGroupToList(val group: BoardGroup) : ListDialog() // Choisir la liste d'arrivée (11-4)
    data object ClearDone : ListDialog()
    data object DeleteList : ListDialog()
}
