package io.github.acssio.bettertodo.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Données échangées avec l'API, comme web/src/api/types.ts.
// Seuls les champs utilisés par l'app sont déclarés : les autres sont ignorés (Json.ignoreUnknownKeys).
// @SerialName donne le nom JSON quand il diffère du nom Kotlin (display_name → displayName).

/** Le compte connecté (GET /me). */
@Serializable
data class User(
    val id: String,
    val email: String,
    @SerialName("display_name") val displayName: String,
    val language: String = "fr",                                                  // "fr" ou "en"
    @SerialName("default_view") val defaultView: String = "columns",              // Vue des nouvelles listes
    @SerialName("is_admin") val isAdmin: Boolean = false,
    @SerialName("must_change_password") val mustChangePassword: Boolean = false, // Mot de passe donné par l'admin
    @SerialName("quick_task_due") val quickTaskDue: String = QUICK_DUE_TODAY,       // Échéance proposée par la Quick task
    @SerialName("show_today") val showToday: Boolean = true,                        // Tuile « Aujourd'hui » affichée
    @SerialName("show_scheduled") val showScheduled: Boolean = true,                // Tuile « Planifié » affichée
) {
    companion object {
        // Valeurs de quick_task_due
        const val QUICK_DUE_NONE = "none"
        const val QUICK_DUE_TODAY = "today"
        const val QUICK_DUE_TOMORROW = "tomorrow"
    }
}

/** Réponse de POST /auth/login : le jeton est à envoyer ensuite en "Authorization: Bearer". */
@Serializable
data class Session(
    val user: User,
    val token: String,
    @SerialName("expires_at") val expiresAt: String,
)

/** Un groupe de listes (dans la barre latérale du web). */
@Serializable
data class Folder(
    val id: String,
    val name: String,
    val position: Int,
    val collapsed: Boolean = false,
)

/** Une liste. Nommée TodoList pour ne pas se confondre avec kotlin.collections.List. */
@Serializable
data class TodoList(
    val id: String,
    @SerialName("folder_id") val folderId: String? = null, // null = hors groupe de listes
    val name: String,
    val color: String,                                     // "#RRGGBB"
    val icon: String,                                      // Nom d'icône Lucide, ex. "briefcase"
    val position: Int,
    @SerialName("open_tasks") val openTasks: Int = 0,      // Tâches pas encore faites
    @SerialName("default_view") val defaultView: String = VIEW_COLUMNS, // "columns" ou "sections"
    @SerialName("show_done") val showDone: Boolean = false, // false = tâches faites masquées
) {
    companion object {
        const val VIEW_COLUMNS = "columns"
        const val VIEW_SECTIONS = "sections"
    }
}

/** Une tâche. */
@Serializable
data class Task(
    val id: String,
    @SerialName("group_id") val groupId: String,
    val title: String,
    val notes: String = "",
    @SerialName("due_date") val dueDate: String? = null,     // "2026-11-18", ou null
    @SerialName("due_time") val dueTime: String? = null,     // "14:30", ou null (jamais d'heure sans date)
    @SerialName("urgency_id") val urgencyId: String? = null, // null = pas d'urgence
    val done: Boolean = false,
    val position: Int,
    val tags: List<String> = emptyList(),                    // Noms des tags, triés
    @SerialName("parent_id") val parentId: String? = null,   // Sous-tâche (9-4) : sa tâche parente ; null = tâche normale
)

/**
 * Un groupe d'une liste, avec ses tâches (dans GET /lists/{id}/board).
 * Le serveur envoie toutes les tâches dans `tasks`, à plat ; BoardModel les range (Subtasks.split) :
 * `tasks` = les tâches normales, `subtasks` = les sous-tâches du groupe. Ainsi le calcul des positions
 * et le glisser ne voient que les tâches normales (comme le site, 9-2).
 */
@Serializable
data class BoardGroup(
    val id: String,
    val name: String,
    val position: Int,
    val tasks: List<Task> = emptyList(),
    val subtasks: List<Task> = emptyList(),
)

/** Réponse de GET /lists/{id}/board : tout ce qu'il faut pour afficher une liste. */
@Serializable
data class Board(
    val list: TodoList,
    val groups: List<BoardGroup>,
)

/** Niveau d'urgence (Paramètres du site). */
@Serializable
data class UrgencyLevel(
    val id: String,
    val name: String,
    val color: String,
    val rank: Int, // 0 = le moins urgent
)

/** Un tag (Paramètres), avec le nombre de tâches qui le portent. */
@Serializable
data class Tag(
    val id: String,
    val name: String,
    @SerialName("task_count") val taskCount: Int = 0,
)

/** La liste d'origine d'une tâche d'Aujourd'hui / Planifié. */
@Serializable
data class ListRef(
    val id: String,
    val name: String,
    val color: String,
    val icon: String,
)

/**
 * Ce que GET /tasks/due ajoute à chaque tâche : sa liste et le nom de son groupe.
 * Lu séparément du même JSON que Task (voir ApiClient.dueTasks), pour ne pas recopier tous les champs.
 */
@Serializable
data class DueInfo(
    val list: ListRef,
    @SerialName("group_name") val groupName: String,
    @SerialName("parent_title") val parentTitle: String? = null, // Sous-tâche : le titre de sa tâche parente
)

/** Une tâche d'Aujourd'hui / Planifié, avec sa liste et son groupe d'origine (et sa tâche parente si c'est une sous-tâche). */
data class DueTask(val task: Task, val list: ListRef, val groupName: String, val parentTitle: String? = null)

/** GET /tasks/due/counts : compteurs des tuiles de l'accueil. */
@Serializable
data class DueCounts(
    val today: Int = 0,     // Échéance aujourd'hui ou en retard
    val scheduled: Int = 0, // Toutes les tâches avec une échéance
)

/**
 * Une liste intelligente personnalisée (7-5 sur le site, 8-6 dans l'app) : les tâches à faire
 * de toutes les listes, filtrées par tags (au moins un / tous) ou par niveaux d'urgence.
 */
@Serializable
data class SmartList(
    val id: String,
    val name: String,
    val color: String,
    val icon: String,
    val kind: String,                                                  // KIND_TAGS ou KIND_URGENCY
    @SerialName("tag_match") val tagMatch: String = MATCH_ANY,         // MATCH_ANY ou MATCH_ALL
    @SerialName("tag_ids") val tagIds: List<String> = emptyList(),     // Tags qui existent encore, par nom
    @SerialName("urgency_ids") val urgencyIds: List<String> = emptyList(), // Du plus urgent au moins urgent
    val labels: List<String> = emptyList(),                            // « #boulot »… ou « Haute »…
    val visible: Boolean = true,                                       // Tuile affichée sur l'accueil
    val position: Int = 0,
    @SerialName("open_tasks") val openTasks: Int = 0,                  // Tâches à faire qui correspondent
) {
    /** « urgence Haute ou Moyenne », « #boulot et #réunion » (comme smartListSummary du site). */
    val summary: String
        get() = if (kind == KIND_URGENCY) "urgence " + labels.joinToString(" ou ")
        else labels.joinToString(if (tagMatch == MATCH_ALL) " et " else " ou ")

    companion object {
        const val KIND_TAGS = "tags"
        const val KIND_URGENCY = "urgency"
        const val MATCH_ANY = "any"
        const val MATCH_ALL = "all"
    }
}

// --- Synchronisation (8-5) ------------------------------------------------------------

/** Un groupe dans GET /sync : avec sa liste (list_id), qui n'est pas dans BoardGroup. */
@Serializable
data class SyncGroup(
    val id: String,
    @SerialName("list_id") val listId: String,
    val name: String,
    val position: Int,
)

/** Un élément supprimé sur le serveur. type : folder, list, group, task, urgency_level, tag, smart_list */
@Serializable
data class SyncDeletion(val type: String, val id: String)

/** Réponse de GET /sync?since= : ce qui a changé ou disparu depuis le curseur (tout, sans curseur). */
@Serializable
data class SyncData(
    val cursor: String,
    val user: User,
    val folders: List<Folder> = emptyList(),
    val lists: List<TodoList> = emptyList(),
    val groups: List<SyncGroup> = emptyList(),
    val tasks: List<Task> = emptyList(),
    @SerialName("urgency_levels") val urgencyLevels: List<UrgencyLevel> = emptyList(),
    val tags: List<Tag> = emptyList(),
    @SerialName("smart_lists") val smartLists: List<SmartList> = emptyList(),
    val deleted: List<SyncDeletion> = emptyList(),
)

// --- Corps de requête et petites réponses ----------------------------------------

@Serializable
data class LoginRequest(val email: String, val password: String)

/**
 * POST /groups/{id}/tasks : le titre, et l'échéance pour la Quick task.
 * dueDate à null n'est pas envoyé (Json n'écrit pas les valeurs par défaut).
 */
@Serializable
data class CreateTaskRequest(
    val title: String,
    @SerialName("due_date") val dueDate: String? = null,
    @SerialName("parent_id") val parentId: String? = null, // Sous-tâche (9-4)
)

@Serializable
data class SetupStatus(@SerialName("needs_setup") val needsSetup: Boolean)

/** Corps des réponses d'erreur : {"error": "message"}. */
@Serializable
data class ErrorBody(val error: String)
