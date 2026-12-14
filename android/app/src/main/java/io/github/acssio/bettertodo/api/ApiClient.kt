package io.github.acssio.bettertodo.api

import android.util.Log
import io.github.acssio.bettertodo.sync.SyncServer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException

/**
 * Erreur d'un appel à l'API.
 * @param status code HTTP (401, 404…), ou 0 si le serveur n'a pas répondu (réseau, adresse fausse)
 */
class ApiError(val status: Int, message: String) : Exception(message)

/**
 * Tous les appels à l'API passent par cette classe, comme ApiClient.ts dans la page web.
 *
 * Une méthode par route. Chaque méthode est « suspend » : elle s'exécute sans bloquer
 * l'écran, et le réseau tourne sur un fil à part (Dispatchers.IO).
 *
 * @param serverUrl adresse du serveur, déjà normalisée (voir ServerUrl.normalize)
 * @param token jeton de session, ou null avant la connexion
 */
class ApiClient(val serverUrl: String, private val token: String? = null) : TodoApi, SyncServer {

    // --- Comptes -------------------------------------------------------------

    suspend fun login(email: String, password: String): Session {
        val body = json.encodeToString(LoginRequest(email, password))
        return json.decodeFromString(send("POST", "/auth/login", body))
    }

    /** true tant qu'aucun compte n'existe : il faut créer le compte administrateur (depuis le site). */
    suspend fun needsSetup(): Boolean {
        return json.decodeFromString<SetupStatus>(send("GET", "/auth/setup")).needsSetup
    }

    override suspend fun me(): User {
        return json.decodeFromString(send("GET", "/me"))
    }

    /**
     * Modifie le compte : nom affiché, langue ("fr" / "en") ou vue par défaut ("columns" / "sections").
     * Seuls les champs non null sont envoyés.
     */
    override suspend fun updateMe(
        displayName: String?,
        language: String?,
        defaultView: String?,
        quickTaskDue: String?,
        showToday: Boolean?,
        showScheduled: Boolean?,
    ): User {
        val body = buildJsonObject {
            displayName?.let { put("display_name", it) }
            language?.let { put("language", it) }
            defaultView?.let { put("default_view", it) }
            quickTaskDue?.let { put("quick_task_due", it) }
            showToday?.let { put("show_today", it) }
            showScheduled?.let { put("show_scheduled", it) }
        }.toString()
        return json.decodeFromString(send("PATCH", "/me", body))
    }

    /**
     * Change le mot de passe (il faut l'actuel, même sur l'écran obligatoire).
     * Les AUTRES sessions du compte sont fermées ; celle du téléphone reste valable.
     */
    suspend fun changePassword(current: String, new: String): User {
        val body = buildJsonObject {
            put("current_password", current)
            put("new_password", new)
        }.toString()
        return json.decodeFromString(send("POST", "/me/password", body))
    }

    /** Ferme la session côté serveur : le jeton ne marche plus. */
    suspend fun logout() {
        send("POST", "/auth/logout")
    }

    // --- Groupes de listes et listes -----------------------------------------

    override suspend fun folders(): List<Folder> {
        return json.decodeFromString(send("GET", "/folders"))
    }

    override suspend fun lists(): List<TodoList> {
        return json.decodeFromString(send("GET", "/lists"))
    }

    /** Crée un groupe de listes, à la fin. */
    override suspend fun createFolder(name: String): Folder {
        val body = buildJsonObject { put("name", name) }.toString()
        return json.decodeFromString(send("POST", "/folders", body))
    }

    override suspend fun renameFolder(folderId: String, name: String): Folder {
        val body = buildJsonObject { put("name", name) }.toString()
        return json.decodeFromString(send("PATCH", "/folders/$folderId", body))
    }

    /** Replié ou déplié : retenu sur le serveur, comme sur le site. */
    override suspend fun setFolderCollapsed(folderId: String, collapsed: Boolean): Folder {
        val body = buildJsonObject { put("collapsed", collapsed) }.toString()
        return json.decodeFromString(send("PATCH", "/folders/$folderId", body))
    }

    override suspend fun moveFolder(folderId: String, position: Int) {
        val body = buildJsonObject { put("position", position) }.toString()
        send("PATCH", "/folders/$folderId", body)
    }

    /** Supprime le groupe de listes : ses listes sont gardées, hors groupe (ON DELETE SET NULL). */
    override suspend fun deleteFolder(folderId: String) {
        send("DELETE", "/folders/$folderId")
    }

    /**
     * Crée une liste (le serveur lui ajoute un groupe par défaut, « Tâches » ou « Tasks »).
     * @param folderId son groupe de listes, ou null pour hors groupe
     */
    override suspend fun createList(name: String, folderId: String?): TodoList {
        val body = buildJsonObject {
            put("name", name)
            put("folder_id", folderId) // null est bien envoyé : hors groupe de listes
        }.toString()
        return json.decodeFromString(send("POST", "/lists", body))
    }

    /** Modifie une liste : seuls les champs de changes sont envoyés. */
    override suspend fun updateList(listId: String, changes: ListChanges): TodoList {
        return json.decodeFromString(send("PATCH", "/lists/$listId", changes.toJson()))
    }

    /** Supprime la liste et toutes ses tâches. */
    override suspend fun deleteList(listId: String) {
        send("DELETE", "/lists/$listId")
    }

    /** Supprime toutes les tâches faites de la liste (une seule transaction). */
    override suspend fun clearDone(listId: String) {
        send("DELETE", "/lists/$listId/done-tasks")
    }

    /** Crée un groupe à la fin de la liste. */
    override suspend fun createGroup(listId: String, name: String): BoardGroup {
        val body = buildJsonObject { put("name", name) }.toString()
        return json.decodeFromString(send("POST", "/lists/$listId/groups", body))
    }

    override suspend fun renameGroup(groupId: String, name: String) {
        val body = buildJsonObject { put("name", name) }.toString()
        send("PATCH", "/groups/$groupId", body)
    }

    override suspend fun moveGroup(groupId: String, position: Int) {
        val body = buildJsonObject { put("position", position) }.toString()
        send("PATCH", "/groups/$groupId", body)
    }

    override suspend fun moveGroupToList(groupId: String, listId: String, position: Int?) {
        val body = buildJsonObject {
            put("list_id", listId)
            if (position != null) put("position", position)
        }.toString()
        send("PATCH", "/groups/$groupId", body)
    }

    /** Supprime le groupe et ses tâches. */
    override suspend fun deleteGroup(groupId: String) {
        send("DELETE", "/groups/$groupId")
    }

    /** La liste, ses groupes et toutes leurs tâches (faites comprises). */
    override suspend fun board(listId: String): Board {
        return json.decodeFromString(send("GET", "/lists/$listId/board"))
    }

    // --- Tâches --------------------------------------------------------------

    /**
     * Crée une tâche à la fin du groupe.
     * @param dueDate "2026-11-18", ou null pour une tâche sans échéance
     */
    override suspend fun createTask(groupId: String, title: String, dueDate: String?, parentId: String?): Task {
        val body = json.encodeToString(CreateTaskRequest(title, dueDate, parentId))
        return json.decodeFromString(send("POST", "/groups/$groupId/tasks", body))
    }

    /** Modifie une tâche : seuls les champs de changes sont envoyés (cocher compris). */
    override suspend fun updateTask(taskId: String, changes: TaskChanges): Task {
        return json.decodeFromString(send("PATCH", "/tasks/$taskId", changes.toJson()))
    }

    override suspend fun deleteTask(taskId: String) {
        send("DELETE", "/tasks/$taskId")
    }

    // --- Listes intelligentes (Aujourd'hui, Planifié) --------------------------

    /**
     * Tâches à faire avec une échéance, de toutes les listes, triées par date.
     * @param until "AAAA-MM-JJ" : seulement jusqu'à cette date (Aujourd'hui), ou null pour toutes (Planifié)
     */
    override suspend fun dueTasks(until: String?): List<DueTask> {
        return parseDueTasks(send("GET", if (until != null) "/tasks/due?until=$until" else "/tasks/due"))
    }

    /** Le même JSON lu deux fois : les champs de Task, puis la liste et le groupe (ignoreUnknownKeys). */
    private fun parseDueTasks(text: String): List<DueTask> {
        val tasks = json.decodeFromString<List<Task>>(text)
        val infos = json.decodeFromString<List<DueInfo>>(text)
        return tasks.zip(infos) { task, info -> DueTask(task, info.list, info.groupName, info.parentTitle) }
    }

    /** @param today date du jour du téléphone ("AAAA-MM-JJ") : c'est l'app qui connaît le fuseau horaire */
    override suspend fun dueCounts(today: String): DueCounts {
        return json.decodeFromString(send("GET", "/tasks/due/counts?today=$today"))
    }

    // --- Listes intelligentes personnalisées (8-6) ------------------------------

    override suspend fun smartLists(): List<SmartList> = json.decodeFromString(send("GET", "/smart-lists"))

    override suspend fun smartTasks(smartListId: String): List<DueTask> =
        parseDueTasks(send("GET", "/smart-lists/$smartListId/tasks"))

    override suspend fun createSmartList(changes: SmartListChanges): SmartList =
        json.decodeFromString(send("POST", "/smart-lists", changes.toJson()))

    override suspend fun updateSmartList(smartListId: String, changes: SmartListChanges): SmartList =
        json.decodeFromString(send("PATCH", "/smart-lists/$smartListId", changes.toJson()))

    override suspend fun deleteSmartList(smartListId: String) {
        send("DELETE", "/smart-lists/$smartListId")
    }

    // --- Paramètres ----------------------------------------------------------

    override suspend fun urgencyLevels(): List<UrgencyLevel> {
        return json.decodeFromString(send("GET", "/urgency-levels"))
    }

    /** Ajoute un niveau d'urgence, à la fin (le plus urgent). */
    override suspend fun createUrgencyLevel(name: String, color: String): UrgencyLevel {
        val body = buildJsonObject {
            put("name", name)
            put("color", color)
        }.toString()
        return json.decodeFromString(send("POST", "/urgency-levels", body))
    }

    /**
     * Modifie un niveau : seuls les champs non null sont envoyés.
     * @param rank nouvelle place (0 = le moins urgent) ; le serveur renumérote les autres
     */
    override suspend fun updateUrgencyLevel(id: String, name: String?, color: String?, rank: Int?) {
        val body = buildJsonObject {
            name?.let { put("name", it) }
            color?.let { put("color", it) }
            rank?.let { put("rank", it) }
        }.toString()
        send("PATCH", "/urgency-levels/$id", body)
    }

    /** Supprime le niveau : ses tâches passent sans urgence. */
    override suspend fun deleteUrgencyLevel(id: String) {
        send("DELETE", "/urgency-levels/$id")
    }

    override suspend fun tags(): List<Tag> {
        return json.decodeFromString(send("GET", "/tags"))
    }

    override suspend fun createTag(name: String): Tag {
        val body = buildJsonObject { put("name", name) }.toString()
        return json.decodeFromString(send("POST", "/tags", body))
    }

    /** Renomme le tag sur toutes ses tâches. */
    override suspend fun renameTag(id: String, name: String) {
        val body = buildJsonObject { put("name", name) }.toString()
        send("PATCH", "/tags/$id", body)
    }

    /** Supprime le tag : il est enlevé de ses tâches. */
    override suspend fun deleteTag(id: String) {
        send("DELETE", "/tags/$id")
    }

    // --- Synchronisation (8-5) ------------------------------------------------

    /** Ce qui a changé depuis le curseur de la synchronisation précédente (tout si null). */
    override suspend fun sync(since: String?): SyncData {
        val path = if (since != null) "/sync?since=" + java.net.URLEncoder.encode(since, "UTF-8") else "/sync"
        return json.decodeFromString(send("GET", path))
    }

    /** Envoie une requête de la file d'attente telle quelle (méthode, chemin après /api/v1, corps JSON). */
    override suspend fun replay(method: String, path: String, body: String?) {
        send(method, path, body)
    }

    // --- Envoi d'une requête -------------------------------------------------

    /**
     * Envoie la requête et retourne le corps de la réponse (texte JSON).
     * @param body JSON à envoyer, ou null pour une requête sans corps
     * @throws ApiError si le serveur répond une erreur (4xx, 5xx) ou ne répond pas
     */
    private suspend fun send(method: String, path: String, body: String? = null): String = withContext(Dispatchers.IO) {
        val builder = Request.Builder().url("$serverUrl/api/v1$path")
        if (token != null) {
            builder.header("Authorization", "Bearer $token")
        }
        // OkHttp exige un corps pour POST, même vide
        val requestBody = body?.toRequestBody(jsonType) ?: if (method == "GET") null else "".toRequestBody(null)
        builder.method(method, requestBody)

        try {
            http.newCall(builder.build()).execute().use { response ->
                val text = response.body.string()
                if (!response.isSuccessful) {
                    throw ApiError(response.code, errorMessage(text, response.code))
                }
                text
            }
        } catch (e: IOException) {
            Log.w(TAG, "$method $path : pas de réponse", e) // La vraie cause, visible dans Logcat
            throw ApiError(0, "Serveur injoignable : vérifie l'adresse et ta connexion")
        } catch (e: IllegalArgumentException) {
            Log.w(TAG, "$method $path : adresse invalide", e)
            throw ApiError(0, "Adresse du serveur invalide") // URL que OkHttp ne sait pas lire
        }
    }

    /** Le message de {"error": "..."}, ou un message générique si la réponse n'est pas du JSON. */
    private fun errorMessage(text: String, status: Int): String {
        return try {
            json.decodeFromString<ErrorBody>(text).error
        } catch (e: Exception) {
            // 502 / 503 / 504 sans JSON : c'est nginx qui répond, l'API derrière est arrêtée
            if (status in 502..504) "Serveur injoignable (erreur $status)" else "Erreur $status"
        }
    }

    companion object {
        // Partagés par tous les ApiClient : OkHttp garde les connexions ouvertes pour les réutiliser
        private const val TAG = "ApiClient" // Filtre Logcat : tag:ApiClient
        private val http = OkHttpClient()
        private val jsonType = "application/json".toMediaType()

        /** ignoreUnknownKeys : l'API envoie plus de champs que ceux déclarés dans Models.kt */
        val json = Json { ignoreUnknownKeys = true }
    }
}
