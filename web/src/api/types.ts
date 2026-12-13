// =============================================================================
// Types des données renvoyées par l'API (voir docs/etapes/02b-api-donnees.md).
// Les noms des champs sont ceux du JSON, en snake_case.
// =============================================================================

/** Langue du compte. Sert pour l'instant au nom du groupe créé avec chaque nouvelle liste. */
export type Language = 'fr' | 'en'

/** Échéance proposée quand on ouvre la Quick task (Paramètres). */
export type QuickTaskDue = 'none' | 'today' | 'tomorrow'

export interface User {
    id: string
    email: string
    display_name: string
    default_view: ListView // Vue des nouvelles listes (Paramètres)
    language: Language
    quick_task_due: QuickTaskDue
    show_today: boolean     // « Aujourd'hui » affiché (barre latérale, accueil mobile)
    show_scheduled: boolean // « Planifié » affiché
    is_admin: boolean // Accès à la console admin (premier compte créé)
    must_change_password: boolean // Mot de passe donné par l'admin : à changer avant d'ouvrir les listes
    created_at: string
}

/** Création d'un compte (installation ou console admin). */
export interface NewUser {
    email: string
    password: string
    display_name: string
}

/** Champs modifiables du compte (PATCH /me). */
export interface UserChanges {
    display_name?: string
    default_view?: ListView
    language?: Language
    quick_task_due?: QuickTaskDue
    show_today?: boolean
    show_scheduled?: boolean
}

/** Réponse à une connexion ou à l'installation (premier compte). */
export interface Session {
    user: User
    token: string // Inutile pour la page web : elle utilise le cookie
    expires_at: string
}

/** Groupe de listes (« Personnel »…). */
export interface Folder {
    id: string
    name: string
    position: number
    collapsed: boolean
}

export type ListView = 'columns' | 'sections'

/** Une liste. Nommée TodoList pour ne pas confondre avec les listes JavaScript. */
export interface TodoList {
    id: string
    folder_id: string | null // null = hors groupe de listes
    name: string
    color: string            // "#RRGGBB"
    icon: string             // Nom d'icône Lucide, ex. "briefcase"
    default_view: ListView
    show_done: boolean       // false = tâches faites masquées
    position: number
    open_tasks: number       // Tâches pas encore faites
}

/** Champs modifiables d'une liste (PATCH /lists/{id}). folder_id: null = hors groupe de listes. */
export interface ListChanges {
    name?: string
    folder_id?: string | null
    color?: string
    icon?: string
    default_view?: ListView
    show_done?: boolean
    position?: number
}

/** Groupe de tâches dans une liste (une colonne). */
export interface Group {
    id: string
    list_id: string
    name: string
    position: number
}

export interface Task {
    id: string
    group_id: string
    parent_id: string | null  // Tâche parente (sous-tâche, toujours du même groupe), null = tâche normale
    title: string
    notes: string
    due_date: string | null   // "2026-11-18"
    due_time: string | null   // "14:30" (jamais sans due_date)
    urgency_id: string | null
    done: boolean
    done_at: string | null
    position: number
    tags: string[]
    created_at: string
    updated_at: string
}

export interface BoardGroup extends Group {
    tasks: Task[]    // Tâches normales, dans l'ordre
    // Sous-tâches du groupe (toutes, faites comprises), dans l'ordre de chaque parent.
    // L'API envoie tout dans tasks : ApiClient.getBoard les range ici (splitSubtasks).
    subtasks: Task[]
}

/** Réponse de GET /lists/{id}/board : tout ce qu'il faut pour afficher une liste. */
export interface Board {
    list: TodoList
    groups: BoardGroup[]
}

/**
 * Champs modifiables d'une tâche (PATCH /tasks/{id}).
 * Un champ absent n'est pas modifié ; null efface l'échéance (et son heure), l'heure ou l'urgence.
 */
export interface TaskChanges {
    title?: string
    notes?: string
    due_date?: string | null
    due_time?: string | null // Demande une échéance
    urgency_id?: string | null
    done?: boolean
    group_id?: string
    parent_id?: string | null // Devenir la sous-tâche de cette tâche ; null = sortir du parent
    position?: number
    tags?: string[] // Remplace tous les tags
}

export interface UrgencyLevel {
    id: string
    name: string
    color: string
    rank: number // 0 = le moins urgent
}

/** Champs modifiables d'un niveau d'urgence (PATCH /urgency-levels/{id}). */
export interface UrgencyChanges {
    name?: string
    color?: string
    rank?: number
}

/** Un tag et le nombre de tâches qui l'utilisent. */
export interface Tag {
    id: string
    name: string
    task_count: number
}

/** Tâche d'une liste intelligente (Aujourd'hui, Planifié) : avec sa liste et son groupe d'origine. */
export interface DueTask extends Task {
    list: { id: string, name: string, color: string, icon: string }
    group_name: string
    parent_title: string | null // Titre de la tâche parente (sous-tâche), sinon null
}

/**
 * Liste intelligente personnalisée (GET /smart-lists) : les tâches à faire de toutes les listes,
 * filtrées par tags (au moins un / tous) ou par niveaux d'urgence.
 */
export interface SmartList {
    id: string
    name: string
    color: string
    icon: string
    kind: 'tags' | 'urgency'
    tag_match: 'any' | 'all' // Par tags : au moins un des tags, ou tous
    tag_ids: string[]
    urgency_ids: string[]    // Du plus urgent au moins urgent
    labels: string[]         // Pour l'affichage : ["#boulot", …] ou ["Haute", …]
    visible: boolean         // Affichée dans la barre latérale et sur l'accueil mobile
    position: number
    open_tasks: number       // Tâches à faire qui correspondent
}

/**
 * Ce qu'on envoie pour créer ou modifier une liste intelligente (POST /smart-lists, PATCH /smart-lists/{id}).
 * Changer de type demande d'envoyer aussi ses ids ; une liste d'ids envoyée ne peut pas être vide.
 */
export interface SmartListChanges {
    name?: string
    color?: string
    icon?: string
    kind?: 'tags' | 'urgency'
    tag_match?: 'any' | 'all'
    tag_ids?: string[]
    urgency_ids?: string[]
    visible?: boolean
    position?: number
}

/** Compteurs des listes intelligentes (GET /tasks/due/counts). */
export interface DueCounts {
    today: number     // Échéance aujourd'hui ou en retard
    scheduled: number // Toutes les tâches avec une échéance
}

/** Jeton d'accès personnel (Paramètres) : permet à un programme, comme Claude via MCP, d'utiliser l'API. */
export interface ApiToken {
    id: string
    name: string
    created_at: string
    last_used_at: string | null // null = jamais utilisé
}

/** Réponse de la création : la seule fois où le jeton lui-même est envoyé. */
export interface CreatedApiToken extends ApiToken {
    token: string
}
