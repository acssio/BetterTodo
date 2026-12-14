import * as React from 'react'
import { ListIndentDecrease, PanelRightOpen, SquareCheck, SquareMinus, Trash2, X } from 'lucide-react'
import { api, ApiError } from '../api/ApiClient'
import type {
    Board as BoardData, BoardGroup, DueCounts, DueTask, Folder, Group, ListChanges, ListView, SmartList, Task, TaskChanges,
    TodoList, UrgencyLevel, User,
} from '../api/types'
import {
    appendTask, boardWithGroup, boardWithTask, clearDoneTasks, countDoneTasks, countOpenTasks, deleteTaskAndSubtasks,
    displayOrder, dropAnchor, findTask, hideDoneTasks, moveTask, multiMovePositions, placeTask, replaceTask, setDone,
    setParent, subtasksOf,
} from '../utils/board'
import { todayIso } from '../utils/dates'
import { readCollapsed, toggleCollapsed, writeCollapsed } from '../utils/collapsed'
import { AUTO_SCROLL, autoScrollSpeed, computeDropPlace, sideEdge, type DragState, type DropTarget } from '../utils/dragDrop'
import { groupDropPosition, moveGroupTo, sendGroupToList, type GroupDrag } from '../utils/groupOrder'
import { currentIndex, moveFolderTo, moveListTo, type ListPlace } from '../utils/sidebarOrder'
import { UndoHistory, changedFields, restoreChanges, restoreOrder, tasksLabel, type TaskField, type UndoEntry } from '../utils/undo'
import { detectMobileLayout } from '../utils/mobileLayout'
import { selectRange } from '../utils/selection'
import { customSmartId, isBuiltInSmart, isSmart, smartSections, SMART_TODAY } from '../utils/smartLists'
import { SIDEBAR, sidebarMode } from '../utils/sidebarLayout'
import type { TaskViewActions, TaskViewProps } from './actions'
import { Board } from './Board'
import { confirmDialog } from './confirm'
import { ListEditPopover } from './ListEditPopover'
import { ListHeader } from './ListHeader'
import { type PickedPlace } from './ListGroupPicker'
import { Menu, type MenuItem } from './Menu'
import { MobileHome } from './MobileHome'
import { SelectionActions, SelectionHeader } from './MobileSelection'
import { MoveTasksSheet } from './MoveTasksSheet'
import { QuickTaskSheet } from './QuickTaskSheet'
import { SectionsView } from './SectionsView'
import { SettingsDialog } from './SettingsDialog'
import { AdminDialog } from './AdminDialog'
import { SmartView } from './SmartView'
import { Sidebar } from './Sidebar'
import { SidebarResizer } from './SidebarResizer'
import { TaskPopover } from './TaskPopover'
import './Workspace.css'

// Clés du navigateur : listes ouvertes (vue scindée), largeur de la barre latérale
const PANES_KEY = 'bettertodo.panes'
const OLD_SELECTED_LIST_KEY = 'bettertodo.selectedList' // Ancienne clé (avant la vue scindée)
const SIDEBAR_WIDTH_KEY = 'bettertodo.sidebarWidth'

// Place minimale pour les listes (fenêtre moins barre latérale) pour afficher deux moitiés :
// 2 × 320 px. En dessous, on n'affiche que la moitié active.
const SPLIT_MIN_MAIN_WIDTH = 640
const NOTICE_DURATION = 6000 // ms d'affichage d'un message en bas de l'écran

interface WorkspaceProps {
    user: User
    onLogout: () => void
    onUserChanged: (user: User) => void
    onSessionExpired: () => void
}

/** Overlay ouvert : quel élément (tâche ou liste), et où il était à l'écran. */
interface OpenPopover {
    id: string
    anchor: DOMRect
}

/** Menu du clic droit sur une tâche (ordinateur). */
interface TaskMenu {
    task: Task
    x: number         // Position de la souris
    y: number
    anchor: DOMRect   // La tâche, pour placer l'overlay si on choisit « Ouvrir le détail »
}

// Touche de la sélection, affichée dans le menu du clic droit
const SELECT_KEY = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘ clic' : 'Ctrl+clic'

/**
 * Une moitié de l'écran : la liste affichée et son contenu (null pendant le chargement).
 * listId peut aussi être une liste intelligente ('smart:today', 'smart:scheduled') :
 * son contenu est alors dans due, et board reste null.
 */
interface Pane {
    listId: string
    board: BoardData | null
    due: DueTask[] | null
}

// Durée de l'animation d'une tâche cochée qui quitte une liste intelligente (voir TaskRow.css)
const LEAVING_DELAY = 650

/**
 * Écran affiché en mode mobile (pas de barre latérale) :
 *
 *   home ──(toucher une liste)──► list
 *     ▲                             │
 *     └──(flèche ‹ ou « retour » du téléphone)
 *
 * Entrer dans une liste ajoute une étape à l'historique du navigateur : le geste
 * « retour » du téléphone revient ainsi à l'accueil au lieu de quitter le site.
 */
type MobileScreen = 'home' | 'list'
const MOBILE_HISTORY_STATE = { betterTodo: 'list' } // Marque notre étape dans l'historique

class WorkspaceState {
    folders: Folder[] = []
    lists: TodoList[] = []
    dueCounts: DueCounts | null = null       // Compteurs « Aujourd'hui » / « Planifié »
    smartLists: SmartList[] = []             // Listes intelligentes perso (avec leurs compteurs)
    leavingTaskIds: string[] = []            // Tâches cochées qui s'effacent d'une liste intelligente
    urgencyLevels: UrgencyLevel[] = []
    panes: Pane[] = []          // 1 liste affichée, ou 2 en vue scindée (gauche, droite)
    activePane: number = 0      // Moitié où s'ouvre une liste cliquée dans la barre latérale
    openTask: OpenPopover | null = null    // Overlay d'une tâche
    selectedTaskIds: string[] = []         // Tâches sélectionnées (Cmd+clic / Ctrl+clic, Maj+clic)
    taskMenu: TaskMenu | null = null       // Menu du clic droit ouvert sur une tâche
    editingList: OpenPopover | null = null // Overlay « Modifier une liste »
    drag: DragState | null = null          // Glisser-déposer d'une tâche en cours
    groupDrag: GroupDrag | null = null     // Groupe glissé par son en-tête (10-3)
    collapsedIds: string[] = readCollapsed() // Tâches aux sous-tâches repliées (par appareil, utils/collapsed.ts)
    listDrag: string | null = null         // Liste glissée depuis la barre latérale
    dropPane: number | null = null         // Moitié survolée pendant ce glisser
    addingGroupListId: string | null = null
    settingsOpen: boolean = false
    adminOpen: boolean = false // Console admin
    loading: boolean = true                // Premier chargement
    error: string = ''

    // Barre latérale
    sidebarWidth: number = readSidebarWidth()
    // Largeur à retrouver en quittant le mode icônes
    lastExpandedWidth: number = this.sidebarWidth >= SIDEBAR.compactBelow ? this.sidebarWidth : SIDEBAR.default
    windowWidth: number = window.innerWidth
    sidebarPeek: boolean = false           // Ouverte par-dessus le contenu (fenêtre étroite)
    notice: string = ''                    // Message en bas de l'écran (ex. vue scindée impossible)

    // Mode mobile (utils/mobileLayout.ts)
    mobile: boolean = detectMobileLayout()
    mobileScreen: MobileScreen = 'home'
    quickTaskOpen: boolean = false // Panneau « Quick task » (accueil mobile)
    moveOpen: boolean = false      // Panneau « Déplacer » la sélection (mode mobile)
    // Glisser au doigt : étiquette qui suit le doigt (titre, et nombre de tâches glissées)
    touchGhost: { x: number, y: number, title: string, count: number } | null = null
}

/**
 * L'écran principal une fois connecté : barre latérale + une ou deux listes (vue scindée).
 *
 * C'est le composant qui parle à l'API pour les listes et les tâches. Pour chaque modification :
 *   1. l'écran est mis à jour tout de suite (« mise à jour optimiste ») ;
 *   2. la requête part vers l'API ;
 *   3. la réponse du serveur remplace la version locale ;
 *      en cas d'erreur, on recharge les listes affichées pour revenir à la vérité du serveur.
 *
 * Vue scindée : chaque moitié (Pane) a son board. Les modifications de tâches sont
 * appliquées à TOUS les boards affichés (updateBoards) : une tâche n'est que dans un
 * board, les autres ne changent pas. C'est ce qui rend le glisser d'une liste à l'autre simple.
 */
export class Workspace extends React.Component<WorkspaceProps, WorkspaceState> implements TaskViewActions {
    private confirmingDelete: boolean = false // Fenêtre « Supprimer les tâches ? » ouverte (évite de la rouvrir)
    private selectionAnchor: string | null = null // Dernière tâche ajoutée ou retirée par un clic (départ du Maj+clic)

    constructor(props: WorkspaceProps) {
        super(props)
        this.state = new WorkspaceState()
    }

    async componentDidMount(): Promise<void> {
        window.addEventListener('resize', this.onWindowResize)
        window.addEventListener('popstate', this.onPopState)
        document.addEventListener('keydown', this.onDocumentKeyDown)
        try {
            // Les quatre appels partent en même temps
            const [folders, lists, urgencyLevels, smartLists] = await Promise.all([
                api.getFolders(),
                api.getLists(),
                api.getUrgencyLevels(),
                api.getSmartLists(),
            ])
            this.setState({ folders, lists, urgencyLevels, smartLists, loading: false })
            void this.refreshCounts()

            // Rouvre les listes de la dernière visite (si elles existent encore), sinon la première
            const exists = (id: string): boolean => isBuiltInSmart(id)
                || smartLists.some(smart => smart.id === customSmartId(id))
                || lists.some(list => list.id === id)
            const saved = readSavedPanes().filter(exists)
            const listIds = saved.length > 0 ? saved : lists.slice(0, 1).map(list => list.id)
            for (let index = 0; index < listIds.length; index++) {
                await this.openList(listIds[index], index)
            }
        } catch (error) {
            this.handleError(error)
        }
    }

    componentWillUnmount(): void {
        window.removeEventListener('resize', this.onWindowResize)
        window.removeEventListener('popstate', this.onPopState)
        this.stopTouchDrag()
        document.removeEventListener('keydown', this.onDocumentKeyDown)
    }

    /** Les listes ouvertes ont changé → on les retient pour la prochaine visite. */
    componentDidUpdate(_props: WorkspaceProps, previous: WorkspaceState): void {
        const before = previous.panes.map(pane => pane.listId).join()
        const now = this.state.panes.map(pane => pane.listId)
        if (now.join() !== before) savePanes(now)
    }

    // =========================================================================
    // Barre latérale : largeur et mode icônes
    // =========================================================================

    onWindowResize = (): void => {
        const mobile = detectMobileLayout()
        // La Quick task n'existe qu'en mode mobile : on la ferme en repassant en mode ordinateur
        this.setState(state => ({ windowWidth: window.innerWidth, mobile, quickTaskOpen: state.quickTaskOpen && mobile }))
    }

    /** Pendant qu'on tire la poignée : pas encore enregistré. */
    onSidebarResize = (width: number): void => {
        this.setState({ sidebarWidth: width })
    }

    /** Au relâchement : largeur enregistrée dans le navigateur. */
    onSidebarResizeEnd = (width: number): void => {
        this.setSidebarWidth(width)
    }

    /** Bouton « Agrandir » : en fenêtre étroite on ouvre par-dessus, sinon on élargit. */
    onSidebarExpand = (): void => {
        if (sidebarMode(this.state.windowWidth, this.state.sidebarWidth) === 'narrow') {
            this.setState({ sidebarPeek: true })
        } else {
            this.setSidebarWidth(this.state.lastExpandedWidth)
        }
    }

    onSidebarCollapse = (): void => {
        if (this.state.sidebarPeek) {
            this.setState({ sidebarPeek: false })
        } else {
            this.setSidebarWidth(SIDEBAR.min)
        }
    }

    /** Double-clic sur la poignée : icônes ↔ normale. */
    onSidebarToggle = (): void => {
        if (this.state.sidebarWidth < SIDEBAR.compactBelow) {
            this.onSidebarExpand()
        } else {
            this.onSidebarCollapse()
        }
    }

    private setSidebarWidth(width: number): void {
        const changes: Partial<WorkspaceState> = { sidebarWidth: width }
        if (width >= SIDEBAR.compactBelow) {
            changes.lastExpandedWidth = width
        }
        this.setState(changes as WorkspaceState)
        writeStorage(SIDEBAR_WIDTH_KEY, String(width))
    }

    // =========================================================================
    // Moitiés (vue scindée)
    // =========================================================================

    /** Largeur disponible pour les listes : la fenêtre moins la barre latérale (telle qu'affichée). */
    private mainWidth(): number {
        const { windowWidth, sidebarWidth } = this.state
        const sidebar = sidebarMode(windowWidth, sidebarWidth) === 'narrow' ? SIDEBAR.min : sidebarWidth
        return windowWidth - sidebar
    }

    /** Y a-t-il la place pour deux moitiés ? */
    private canSplit(): boolean {
        return this.mainWidth() >= SPLIT_MIN_MAIN_WIDTH
    }

    /** La vue scindée est-elle affichée ? (2 listes ouvertes ET assez de place) */
    private splitVisible(): boolean {
        return this.state.panes.length === 2 && this.canSplit()
    }

    // =========================================================================
    // Annuler / rétablir (étape 12)
    // =========================================================================
    //
    // Chaque action annulable appelle remember() après avoir réussi. Cmd/Ctrl+Z exécute undo()
    // de la dernière entrée, Cmd/Ctrl+Maj+Z (ou Ctrl+Y) son redo(), puis tout est rechargé.
    // undo / redo appellent l'API directement : ils ne laissent pas d'entrée eux-mêmes.

    private history = new UndoHistory()
    private replaying = false // Une annulation est en cours : les touches suivantes attendent

    /** Note une action annulable (sauf pendant une annulation). */
    private remember(entry: UndoEntry): void {
        if (!this.replaying) this.history.push(entry)
    }

    onUndo = (): void => {
        if (this.replaying) return
        const entry = this.history.takeUndo()
        if (!entry) {
            this.showNotice('Rien à annuler')
            return
        }
        void this.replay(entry.undo, `Annulé : ${entry.label}`)
    }

    onRedo = (): void => {
        if (this.replaying) return
        const entry = this.history.takeRedo()
        if (!entry) {
            this.showNotice('Rien à rétablir')
            return
        }
        void this.replay(entry.redo, `Rétabli : ${entry.label}`)
    }

    /** Exécute un undo / redo, puis relit tout ce qui est affiché (listes, groupes de listes, boards). */
    private async replay(action: () => Promise<void>, notice: string): Promise<void> {
        this.replaying = true
        this.setState({ openTask: null, taskMenu: null, selectedTaskIds: [], editingList: null })
        try {
            await action()
            this.showNotice(notice)
        } catch (error) {
            this.handleError(error)
        }
        try {
            this.setState({ folders: await api.getFolders() })
        } catch (error) {
            this.handleError(error)
        }
        await this.reloadBoard()
        await this.refreshLists()
        this.replaying = false
    }

    /** Copie des tâches telles qu'elles sont maintenant (boards, puis listes intelligentes). */
    private taskSnapshots(ids: string[]): Task[] {
        return ids
            .map(id => this.findAnyTask(id))
            .filter(task => task !== undefined)
            .map(task => ({ ...task, tags: [...task.tags] }))
    }

    /**
     * Copie des tâches qui vont être supprimées, sous-tâches comprises. Une tâche vue seulement
     * dans une liste intelligente : on relit le board de sa liste pour avoir ses sous-tâches.
     */
    private async deletionSnapshots(ids: string[]): Promise<Task[]> {
        const found = new Map<string, Task>()
        const keep = (task: Task): void => {
            found.set(task.id, { ...task, tags: [...task.tags] })
        }
        const missingLists = new Set<string>()
        for (const id of ids) {
            const board = boardWithTask(this.boards(), id)
            if (board) {
                const task = findTask(board, id)
                if (task) keep(task)
                subtasksOf(board, id).forEach(keep)
            } else {
                const due = this.findAnyTask(id) as DueTask | undefined
                if (due) missingLists.add(due.list.id)
            }
        }
        for (const listId of missingLists) {
            try {
                const board = await api.getBoard(listId)
                const all = board.groups.flatMap(group => [...group.tasks, ...group.subtasks])
                all.filter(task => ids.includes(task.id) || (task.parent_id !== null && ids.includes(task.parent_id))).forEach(keep)
            } catch {
                // Sans le board, la suppression reste annulable pour les tâches déjà connues
            }
        }
        return [...found.values()]
    }

    /** Remet ces champs des tâches comme dans leurs copies (dans un ordre où chacune retrouve sa place). */
    private async restoreTasks(before: Task[], fields: TaskField[]): Promise<void> {
        for (const task of restoreOrder(before)) {
            await api.updateTask(task.id, restoreChanges(task, fields))
        }
    }

    /** Recrée des tâches supprimées (même id, même place), puis remet leur état « faite ». */
    private async recreateTasks(before: Task[]): Promise<void> {
        const ordered = restoreOrder(before)
        for (const task of ordered) {
            await api.recreateTask(task)
        }
        // Cocher un parent coche ses sous-tâches : parents d'abord, puis l'état exact de chaque sous-tâche
        const doneParents = new Set(ordered.filter(task => task.done && task.parent_id === null).map(task => task.id))
        for (const task of ordered) {
            const parentDone = task.parent_id !== null && doneParents.has(task.parent_id)
            if (task.done !== parentDone || (task.parent_id === null && task.done)) {
                await api.updateTask(task.id, { done: task.done })
            }
        }
    }

    /** Envoie des PATCH l'un après l'autre (rétablir un déplacement : les mêmes requêtes qu'au départ). */
    private async sendAll(requests: Array<[string, TaskChanges]>): Promise<void> {
        for (const [taskId, changes] of requests) {
            await api.updateTask(taskId, changes)
        }
    }

    /** Affiche un message quelques secondes en bas de l'écran. */
    private showNotice(notice: string): void {
        this.setState({ notice })
        window.clearTimeout(this.noticeTimer)
        this.noticeTimer = window.setTimeout(() => this.setState({ notice: '' }), NOTICE_DURATION)
    }

    private noticeTimer: number | undefined

    /** Message quand on demande la vue scindée sans avoir la place. */
    private splitTooNarrow(): void {
        this.showNotice(
            `Pas assez de place pour la vue scindée (il faut ${SPLIT_MIN_MAIN_WIDTH} px pour les listes, ` +
            `il y en a ${this.mainWidth()}). Agrandis la fenêtre ou réduis la barre latérale.`,
        )
    }

    /**
     * Ouvre une liste dans la moitié paneIndex (0 = gauche, 1 = droite ; 1 crée la moitié droite).
     * Si la liste est déjà ouverte dans l'autre moitié, on active simplement celle-ci.
     */
    openList = async (listId: string, paneIndex: number): Promise<void> => {
        // setState(state => …) et non this.state : au démarrage, deux openList se suivent de
        // près, et this.state peut ne pas encore contenir le board rangé par le premier.
        this.setState(state => {
            const already = state.panes.findIndex(pane => pane.listId === listId)
            if (already !== -1) {
                return { ...state, activePane: already, sidebarPeek: false }
            }

            const panes = [...state.panes]
            const index = Math.min(paneIndex, panes.length) // Pas de « trou » : au plus une moitié de plus
            panes[index] = { listId, board: null, due: null }
            return {
                ...state, panes, activePane: index, openTask: null, selectedTaskIds: [], addingGroupListId: null, error: '',
                sidebarPeek: false,
            }
        })
        await this.reloadBoard(listId)
    }

    /** Clic sur une liste : dans la moitié active. Cmd/Ctrl+clic : dans l'autre moitié (créée si besoin). */
    onSelectList = (listId: string, toSide: boolean): void => {
        if (toSide && !this.canSplit()) {
            this.splitTooNarrow() // On explique, puis on ouvre la liste normalement
            void this.openList(listId, this.state.activePane)
        } else if (toSide) {
            void this.openList(listId, this.state.panes.length < 2 ? 1 : 1 - this.state.activePane)
        } else {
            void this.openList(listId, this.state.activePane)
        }
    }

    // --- Mode mobile : écrans Accueil → Liste ---------------------------------

    /** Toucher une liste sur l'accueil : elle s'ouvre, puis on passe à son écran. */
    onMobileSelectList = (listId: string): void => {
        void this.openList(listId, this.state.activePane)
        this.showMobileList()
    }

    private showMobileList(): void {
        if (this.state.mobileScreen === 'list') return
        this.setState({ mobileScreen: 'list' })
        window.history.pushState(MOBILE_HISTORY_STATE, '')
    }

    /** Flèche ‹ : on revient en arrière dans l'historique, ce qui déclenche onPopState. */
    onMobileBack = (): void => {
        if (window.history.state?.betterTodo === MOBILE_HISTORY_STATE.betterTodo) {
            window.history.back()
        } else {
            this.onPopState() // Notre étape n'est plus dans l'historique : on revient directement
        }
    }

    /** « Retour » du navigateur ou du téléphone → accueil. */
    onPopState = (): void => {
        this.setState(state => (
            state.mobileScreen === 'home'
                ? null
                : { mobileScreen: 'home', openTask: null, editingList: null, selectedTaskIds: [] }
        ))
    }

    // --- Quick task (accueil mobile) ------------------------------------------

    onOpenQuickTask = (): void => {
        this.setState({ quickTaskOpen: true })
    }

    onCloseQuickTask = (): void => {
        this.setState({ quickTaskOpen: false })
    }

    /** Groupes d'une liste, pour le choix du groupe. On passe par le board : c'est la route qui les donne. */
    loadGroups = async (listId: string): Promise<Group[]> => {
        try {
            const board = await api.getBoard(listId)
            return board.groups.map(group => ({ id: group.id, list_id: group.list_id, name: group.name, position: group.position }))
        } catch (error) {
            this.handleError(error)
            return []
        }
    }

    /** Crée la tâche (avec son échéance) ; true si c'est fait. where : « Liste › Groupe » pour le message. */
    createQuickTask = async (groupId: string, title: string, dueDate: string | null, where: string): Promise<boolean> => {
        try {
            const task = await api.createTask(groupId, title, dueDate)
            this.updateBoards(board => appendTask(board, task)) // Si la liste est déjà chargée
            this.rememberCreated(task)
            void this.refreshLists() // Compteurs de l'accueil
            this.showNotice(`Tâche ajoutée dans « ${where} »`)
            return true
        } catch (error) {
            this.handleError(error)
            return false
        }
    }

    // --- Sélection en mode mobile : « Tout » et « Déplacer » ------------------

    /** Tâches affichées de la liste ouverte (sans les tâches faites masquées). */
    selectAllVisible = (): void => {
        const pane = this.state.panes[this.state.activePane]
        if (!pane) return
        let ids: string[] = []
        if (pane.board) {
            ids = displayOrder(pane.board, pane.board.list.show_done, this.state.collapsedIds) // Sous-tâches affichées comprises
        } else if (pane.due) {
            ids = pane.due.map(task => task.id)
        }
        this.setState({ selectedTaskIds: ids })
    }

    /** Une tâche sélectionnée, cherchée dans les boards puis dans les listes intelligentes. */
    private findAnyTask(taskId: string): Task | DueTask | undefined {
        const board = boardWithTask(this.boards(), taskId)
        if (board) return findTask(board, taskId)
        return this.state.panes.flatMap(pane => pane.due ?? []).find(task => task.id === taskId)
    }

    /** Sélection dans l'ordre d'affichage : boards d'abord, puis listes intelligentes. */
    private orderedSelection(): string[] {
        const selected = this.state.selectedTaskIds
        const inBoards = this.selectionInOrder(selected)
        return [...inBoards, ...selected.filter(id => !inBoards.includes(id))]
    }

    /** Destination proposée par « Déplacer » : la liste et le groupe de la première tâche sélectionnée. */
    private firstSelectedPlace(): { listId: string, groupId: string } | null {
        const taskId = this.orderedSelection()[0]
        if (!taskId) return null
        const board = boardWithTask(this.boards(), taskId)
        const task = this.findAnyTask(taskId)
        if (!task) return null
        const listId = board ? board.list.id : (task as DueTask).list.id
        return { listId, groupId: task.group_id }
    }

    /**
     * Déplace la sélection à la fin d'un groupe (même d'une autre liste), dans l'ordre d'affichage.
     * Comme le glisser de plusieurs tâches : un PATCH par tâche, l'un après l'autre.
     */
    moveSelection = async (place: PickedPlace): Promise<void> => {
        const tasks = this.orderedSelection()
            .map(id => this.findAnyTask(id))
            .filter(task => task !== undefined)
            .filter(task => task.group_id !== place.groupId) // Déjà dans ce groupe : on ne touche à rien
        // Une sous-tâche dont le parent est aussi déplacé le suit déjà : pas de requête pour elle
        const moved = tasks.filter(task => !tasks.some(other => other.id === task.parent_id))
        const children = moved.map(task => this.subtasksEverywhere(task.id))

        this.setState({ moveOpen: false, selectedTaskIds: [] })
        this.updateBoards(board => moved.reduce((b, task, i) => placeTask(b, task, place.groupId, Number.MAX_SAFE_INTEGER, children[i]), board))

        const before = this.taskSnapshots(moved.map(task => task.id))
        try {
            for (const task of moved) {
                await api.updateTask(task.id, { group_id: place.groupId })
            }
            this.remember({
                label: tasksLabel('Déplacer', moved.length),
                undo: () => this.restoreTasks(before, ['position']),
                redo: () => this.sendAll(moved.map(task => [task.id, { group_id: place.groupId }])),
            })
            const count = tasks.length
            if (count > 0) this.showNotice(`${count > 1 ? `${count} tâches déplacées` : 'Tâche déplacée'} vers « ${place.where} »`)
        } catch (error) {
            this.handleError(error)
        }
        void this.reloadBoard()  // Positions renumérotées par le serveur
        void this.refreshLists() // Compteurs, listes intelligentes (liste d'origine affichée)
    }

    closePane = (index: number): void => {
        this.setState(state => ({
            panes: state.panes.filter((_, i) => i !== index), activePane: 0, openTask: null, selectedTaskIds: [],
        }))
    }

    // --- Glisser une liste de la barre latérale vers une moitié ----------------

    onListDragStart = (listId: string): void => {
        // setTimeout : afficher les zones de dépôt PENDANT le dragstart peut annuler le glisser
        // dans certains navigateurs (le contenu change sous la souris). On attend la fin de l'événement.
        window.setTimeout(() => this.setState({ listDrag: listId, openTask: null }), 0)
    }

    onListDragEnd = (): void => {
        this.setState({ listDrag: null, dropPane: null })
    }

    onListDrop = (paneIndex: number): void => {
        const listId = this.state.listDrag
        this.setState({ listDrag: null, dropPane: null })
        if (listId) void this.openList(listId, paneIndex)
    }

    // =========================================================================
    // Chargement des données
    // =========================================================================

    /** Recharge depuis le serveur le board d'une liste affichée (par défaut : toutes). */
    private async reloadBoard(listId?: string): Promise<void> {
        const listIds = listId ? [listId] : this.state.panes.map(pane => pane.listId)

        for (const id of listIds) {
            if (isSmart(id)) {
                await this.reloadSmart(id)
                continue
            }
            try {
                const board = await api.getBoard(id)
                // On ne range le board que si la liste est toujours affichée
                this.setState(state => ({
                    panes: state.panes.map(pane => (pane.listId === id ? { ...pane, board } : pane)),
                }))
            } catch (error) {
                this.handleError(error)
            }
        }
    }

    /**
     * Recharge une liste intelligente : « Aujourd'hui » = échéances jusqu'à aujourd'hui (date LOCALE),
     * « Planifié » = toutes les échéances, liste perso = ses tâches (filtrées par le serveur).
     */
    private async reloadSmart(id: string): Promise<void> {
        try {
            const customId = customSmartId(id)
            const due = customId
                ? await api.getSmartListTasks(customId)
                : await api.getDueTasks(id === SMART_TODAY ? todayIso() : undefined)
            this.setState(state => ({
                panes: state.panes.map(pane => (pane.listId === id ? { ...pane, due } : pane)),
            }))
        } catch (error) {
            this.handleError(error)
        }
    }

    /**
     * Listes intelligentes modifiées dans les Paramètres : barre latérale à jour, listes affichées
     * rechargées (filtre changé), et une liste supprimée laisse sa place à la première vraie liste.
     */
    onSmartListsChanged = (smartLists: SmartList[]): void => {
        this.setState({ smartLists })
        this.state.panes.forEach((pane, index) => {
            const id = customSmartId(pane.listId)
            if (!id) return
            if (smartLists.some(smart => smart.id === id)) {
                void this.reloadSmart(pane.listId)
            } else if (this.state.lists.length > 0) {
                void this.openList(this.state.lists[0].id, index)
            }
        })
    }

    /** Liste intelligente perso affichée dans une moitié (undefined pour une vraie liste ou Aujourd'hui / Planifié). */
    private findSmartList(paneId: string): SmartList | undefined {
        const id = customSmartId(paneId)
        return id ? this.state.smartLists.find(smart => smart.id === id) : undefined
    }

    /** Compteurs de la barre latérale : Aujourd'hui / Planifié, et listes intelligentes perso. */
    private async refreshCounts(): Promise<void> {
        try {
            const [dueCounts, smartLists] = await Promise.all([api.getDueCounts(todayIso()), api.getSmartLists()])
            this.setState({ dueCounts, smartLists })
        } catch (error) {
            this.handleError(error)
        }
    }

    /**
     * Après une modification de tâches : recharge les compteurs de la barre latérale
     * et les listes intelligentes affichées (une échéance a pu changer).
     */
    private async refreshLists(): Promise<void> {
        try {
            // Les groupes de listes aussi : leurs positions sont comptées avec les listes hors groupe (13-2)
            const [lists, folders] = await Promise.all([api.getLists(), api.getFolders()])
            this.setState({ lists, folders })
        } catch (error) {
            this.handleError(error)
        }
        void this.refreshCounts()
        for (const pane of this.state.panes) {
            if (isSmart(pane.listId)) void this.reloadSmart(pane.listId)
        }
    }

    /** Applique une fonction aux tâches des listes intelligentes affichées. */
    private updateDue(change: (tasks: DueTask[]) => DueTask[]): void {
        this.setState(state => ({
            panes: state.panes.map(pane => (pane.due ? { ...pane, due: change(pane.due) } : pane)),
        }))
    }

    /** Applique une fonction de utils/board.ts à chaque board affiché. */
    private updateBoards(change: (board: BoardData) => BoardData): void {
        this.setState(state => ({
            panes: state.panes.map(pane => (pane.board ? { ...pane, board: change(pane.board) } : pane)),
        }))
    }

    /** Les boards déjà chargés. */
    private boards(): BoardData[] {
        return this.state.panes.flatMap(pane => (pane.board ? [pane.board] : []))
    }

    // =========================================================================
    // Barre latérale : groupes de listes et listes
    // =========================================================================

    /** Replie / déplie un groupe de listes. */
    onToggleFolder = async (folder: Folder): Promise<void> => {
        const collapsed = !folder.collapsed
        this.setState(state => ({
            folders: state.folders.map(f => (f.id === folder.id ? { ...f, collapsed } : f)),
        }))

        try {
            await api.updateFolder(folder.id, { collapsed })
        } catch (error) {
            this.handleError(error)
        }
    }

    onCreateFolder = async (name: string): Promise<void> => {
        try {
            const folder = await api.createFolder(name) // À la fin du premier niveau (13-2)
            this.setState(state => ({ folders: [...state.folders, folder] }))
        } catch (error) {
            this.handleError(error)
        }
    }

    /** Crée une liste et l'ouvre aussitôt dans la moitié active. */
    onCreateList = async (name: string, folderId: string | null): Promise<void> => {
        try {
            const list = await api.createList(name, folderId)
            await this.refreshLists()
            await this.openList(list.id, this.state.activePane)
            if (this.state.mobile) this.showMobileList()
        } catch (error) {
            this.handleError(error)
        }
    }

    /** Place d'une liste parmi celles de son groupe de listes (pour la remettre en annulant). */
    private listIndex(list: TodoList): number {
        return currentIndex(this.state.lists, this.state.folders, list.id) // Hors groupe : au premier niveau (13-3)
    }

    /** Liste glissée dans la barre latérale (11-3) : écran d'abord, puis le serveur. */
    onMoveList = async (listId: string, place: ListPlace): Promise<void> => {
        const list = this.state.lists.find(l => l.id === listId)
        const from = list ? { folder_id: list.folder_id, position: this.listIndex(list) } : null
        this.setState(state => moveListTo(state.lists, state.folders, listId, place))
        try {
            await api.updateList(listId, { folder_id: place.folderId, position: place.position })
            if (from) {
                this.remember({
                    label: 'Déplacer la liste',
                    undo: async () => { await api.updateList(listId, from) },
                    redo: async () => { await api.updateList(listId, { folder_id: place.folderId, position: place.position }) },
                })
            }
        } catch (error) {
            this.handleError(error)
        }
        void this.refreshLists() // Positions renumérotées par le serveur
    }

    /** Groupe de listes glissé dans la barre latérale (11-3). */
    onMoveFolder = async (folderId: string, position: number): Promise<void> => {
        const oldIndex = currentIndex(this.state.lists, this.state.folders, folderId) // Au premier niveau (13-3)
        this.setState(state => moveFolderTo(state.lists, state.folders, folderId, position))
        try {
            await api.updateFolder(folderId, { position })
            this.remember({
                label: 'Déplacer le groupe de listes',
                undo: async () => { await api.updateFolder(folderId, { position: oldIndex }) },
                redo: async () => { await api.updateFolder(folderId, { position }) },
            })
        } catch (error) {
            this.handleError(error)
        }
        void this.refreshLists() // Positions renumérotées par le serveur (listes et groupes de listes)
    }

    onRenameFolder = async (folderId: string, name: string): Promise<void> => {
        const oldName = this.state.folders.find(f => f.id === folderId)?.name
        this.setState(state => ({ folders: state.folders.map(f => (f.id === folderId ? { ...f, name } : f)) }))
        try {
            await api.updateFolder(folderId, { name })
            if (oldName !== undefined && oldName !== name) {
                this.remember({
                    label: 'Renommer le groupe de listes',
                    undo: async () => { await api.updateFolder(folderId, { name: oldName }) },
                    redo: async () => { await api.updateFolder(folderId, { name }) },
                })
            }
        } catch (error) {
            this.handleError(error)
        }
    }

    /** Supprime un groupe de listes : ses listes ne sont pas supprimées, elles passent hors groupe. */
    onDeleteFolder = async (folder: Folder): Promise<void> => {
        if (!(await confirmDialog.ask(`Supprimer le groupe de listes « ${folder.name} » ? Ses listes sont gardées, hors groupe.`))) return

        // Ses listes passent hors groupe et prennent sa place, dans leur ordre (comme le serveur, 13-2)
        this.setState(state => {
            const index = currentIndex(state.lists, state.folders, folder.id)
            const inside = state.lists.filter(l => l.folder_id === folder.id).sort((a, b) => a.position - b.position)
            let next = { lists: state.lists, folders: state.folders.filter(f => f.id !== folder.id) }
            inside.forEach((list, i) => {
                next = moveListTo(next.lists, next.folders, list.id, { folderId: null, position: index + i })
            })
            return next
        })
        try {
            await api.deleteFolder(folder.id)
        } catch (error) {
            this.handleError(error)
        }
        void this.refreshLists()
    }

    onOpenSettings = (): void => {
        this.setState({ settingsOpen: true, openTask: null, editingList: null, sidebarPeek: false })
    }

    /** À la fermeture : les listes affichées peuvent contenir un tag renommé ou supprimé. */
    onCloseSettings = (): void => {
        this.setState({ settingsOpen: false })
        void this.reloadBoard()
    }

    onOpenAdmin = (): void => {
        this.setState({ adminOpen: true, openTask: null, editingList: null, sidebarPeek: false })
    }

    onCloseAdmin = (): void => {
        this.setState({ adminOpen: false })
    }

    onEditList = (list: TodoList, anchor: DOMRect): void => {
        this.setState({ editingList: { id: list.id, anchor }, openTask: null })
    }

    /** Modifie une liste (nom, couleur, icône, groupe de listes, vue, tâches faites). */
    updateList = async (listId: string, changes: ListChanges): Promise<void> => {
        const before = this.state.lists.find(list => list.id === listId)
        const apply = (list: TodoList): TodoList => (list.id === listId ? { ...list, ...changes } : list)
        this.setState(state => ({
            lists: state.lists.map(apply),
            panes: state.panes.map(pane => (pane.board ? { ...pane, board: { ...pane.board, list: apply(pane.board.list) } } : pane)),
        }))

        try {
            await api.updateList(listId, changes)
            if (before) {
                // Les mêmes champs, avec leurs anciennes valeurs (changer de groupe de listes : aussi la place)
                const undo: ListChanges = {}
                for (const key of Object.keys(changes) as Array<keyof ListChanges>) {
                    if (changes[key] !== undefined) Object.assign(undo, { [key]: before[key] })
                }
                if (changes.folder_id !== undefined) undo.position = this.listIndex(before)
                this.remember({
                    label: 'Modifier la liste',
                    mergeKey: `list:${listId}:${Object.keys(changes).join()}`,
                    undo: async () => { await api.updateList(listId, undo) },
                    redo: async () => { await api.updateList(listId, changes) },
                })
            }
        } catch (error) {
            this.handleError(error)
        }
        // Changer de groupe de listes change l'ordre de la barre latérale
        if (changes.folder_id !== undefined) void this.refreshLists()
    }

    /** Bascule Colonnes / Sections : enregistrée sur la liste (retrouvée sur tous les appareils). */
    onChangeView = (list: TodoList, view: ListView): void => {
        if (list.default_view !== view) void this.updateList(list.id, { default_view: view })
    }

    deleteList = async (list: TodoList): Promise<void> => {
        const remaining = this.state.lists.filter(l => l.id !== list.id)
        this.setState({ editingList: null, lists: remaining })

        // Si la liste était affichée : on ferme sa moitié (vue scindée) ou on ouvre la première qui reste
        const paneIndex = this.state.panes.findIndex(pane => pane.listId === list.id)
        if (paneIndex !== -1) {
            if (this.state.panes.length === 2) {
                this.closePane(paneIndex)
            } else if (remaining.length > 0) {
                this.setState({ panes: [] })
                void this.openList(remaining[0].id, 0)
            } else {
                this.setState({ panes: [] })
            }
            if (this.state.mobile) this.onMobileBack() // Mobile : retour à l'accueil
        }

        try {
            await api.deleteList(list.id)
        } catch (error) {
            this.handleError(error)
            void this.refreshLists()
        }
    }

    // =========================================================================
    // Vues d'une liste (TaskViewActions) : appelées par Board, SectionsView, TaskCard, TaskRow
    // =========================================================================

    toggleTask = async (task: Task): Promise<void> => {
        const done = !task.done
        // Cocher coche les sous-tâches : on note leur état pour pouvoir le remettre
        const before = this.taskSnapshots([task.id, ...(done ? this.subtasksEverywhere(task.id).map(t => t.id) : [])])
        this.updateBoards(board => setDone(board, task.id, done)) // Cocher coche aussi les sous-tâches
        this.updateDue(tasks => tasks.map(t => (t.id === task.id || (done && t.parent_id === task.id) ? { ...t, done } : t)))

        // Cochée dans une liste intelligente : la ligne s'efface, puis la liste est rechargée
        const inSmart = this.state.panes.some(pane => pane.due?.some(t => t.id === task.id))
        if (done && inSmart) {
            this.setState(state => ({ leavingTaskIds: [...state.leavingTaskIds, task.id] }))
        }

        try {
            const saved = await api.updateTask(task.id, { done })
            this.updateBoards(board => replaceTask(board, saved))
            this.remember({
                label: done ? 'Cocher la tâche' : 'Décocher la tâche',
                undo: () => this.restoreTasks(before, ['done']),
                redo: async () => { await api.updateTask(task.id, { done }) },
            })
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard()
        }

        if (done && inSmart) {
            window.setTimeout(() => {
                this.setState(state => ({ leavingTaskIds: state.leavingTaskIds.filter(id => id !== task.id) }))
                void this.refreshLists()
            }, LEAVING_DELAY)
        } else {
            void this.refreshLists()
        }
    }

    openTask = (task: Task, anchor: DOMRect): void => {
        this.setState({ openTask: { id: task.id, anchor } })
    }

    /** Titre modifié sur la carte : l'écran d'abord, puis l'API. */
    renameTask = (task: Task, title: string): void => {
        this.updateBoards(board => {
            const current = findTask(board, task.id)
            return current ? replaceTask(board, { ...current, title }) : board
        })
        this.updateDue(tasks => tasks.map(t => (t.id === task.id ? { ...t, title } : t)))
        void this.updateTask(task.id, { title })
    }

    // --- Sélection -------------------------------------------------------------

    toggleSelection = (task: Task): void => {
        this.selectionAnchor = task.id
        this.setState(state => ({
            selectedTaskIds: state.selectedTaskIds.includes(task.id)
                ? state.selectedTaskIds.filter(id => id !== task.id)
                : [...state.selectedTaskIds, task.id],
        }))
    }

    /** Maj+clic : ajoute les tâches entre l'ancrage et la tâche cliquée (même liste, ordre de l'écran). */
    selectRange = (task: Task): void => {
        const order = this.visibleOrder(task.id)
        this.setState(state => {
            // Sélection vide : l'ancrage d'avant ne compte plus
            const anchor = state.selectedTaskIds.length > 0 ? this.selectionAnchor : null
            return { selectedTaskIds: selectRange(order, anchor, task.id, state.selectedTaskIds) }
        })
    }

    /** Tâches dans l'ordre de l'écran, dans la liste (ou liste intelligente) qui contient cette tâche. */
    private visibleOrder(taskId: string): string[] {
        for (const pane of this.state.panes) {
            if (pane.board && findTask(pane.board, taskId)) {
                return displayOrder(pane.board, pane.board.list.show_done, this.state.collapsedIds)
            }
            if (pane.due && isSmart(pane.listId) && pane.due.some(task => task.id === taskId)) {
                return smartSections(pane.listId, pane.due, this.findSmartList(pane.listId), this.state.urgencyLevels)
                    .flatMap(section => section.tasks.map(task => task.id))
            }
        }
        return []
    }

    // --- Menu du clic droit ------------------------------------------------------

    openTaskMenu = (task: Task, x: number, y: number, anchor: DOMRect): void => {
        this.setState({ taskMenu: { task, x, y, anchor } })
    }

    closeTaskMenu = (): void => {
        this.setState({ taskMenu: null })
    }

    clearSelection = (): void => {
        this.setState(state => (state.selectedTaskIds.length > 0 ? { selectedTaskIds: [] } : null))
    }

    /** Un clic simple sur une tâche commence la modification du titre : plus de sélection, plus d'overlay. */
    startEditing = (): void => {
        this.setState(state => (
            state.selectedTaskIds.length > 0 || state.openTask ? { selectedTaskIds: [], openTask: null } : null
        ))
    }

    /** Tâches sélectionnées, dans l'ordre d'affichage (liste de gauche puis de droite, groupe par groupe). */
    private selectionInOrder(selectedIds: string[]): string[] {
        return this.boards()
            .flatMap(board => displayOrder(board, true))
            .filter(id => selectedIds.includes(id))
    }

    /** Sous-tâches de cette tâche, cherchées dans tous les boards affichés. */
    private subtasksEverywhere(taskId: string): Task[] {
        return this.boards().flatMap(board => subtasksOf(board, taskId))
    }

    /** Échap → vide la sélection. Suppr / ⌫ → supprime les tâches sélectionnées (sauf dans un champ). */
    onDocumentKeyDown = (event: KeyboardEvent): void => {
        // Cmd/Ctrl+Z : annuler ; Cmd/Ctrl+Maj+Z ou Ctrl+Y : rétablir (étape 12)
        const key = event.key.toLowerCase()
        if ((event.metaKey || event.ctrlKey) && !event.altKey && (key === 'z' || (key === 'y' && event.ctrlKey))) {
            const target = event.target
            if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return // Annule la frappe, pas une action
            if (this.state.settingsOpen || this.state.adminOpen || document.querySelector('.ConfirmDialog-backdrop')) return
            event.preventDefault()
            if (key === 'y' || event.shiftKey) this.onRedo()
            else this.onUndo()
            return
        }
        if (this.state.taskMenu && event.key === 'Escape') {
            this.closeTaskMenu()
            return
        }
        if (this.state.selectedTaskIds.length === 0 || event.defaultPrevented) return
        const target = event.target as Element
        if (target.closest('input, textarea, select, [contenteditable="true"], [data-keep-popovers]')) return

        if (event.key === 'Escape') {
            this.clearSelection()
        } else if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault() // ⌫ ne doit rien faire d'autre (ancien « retour arrière » de certains navigateurs)
            void this.deleteSelection()
        }
    }

    /**
     * Clic dans une moitié : elle devient la moitié active.
     * Un clic dans le vide ne vide PAS la sélection : on en sort par Échap ou en désélectionnant tout.
     */
    onPaneMouseDown = (index: number): void => {
        if (this.state.activePane !== index) this.setState({ activePane: index })
    }

    deleteSelection = async (): Promise<void> => {
        await this.deleteTasks(this.state.selectedTaskIds, 'Supprimer la tâche sélectionnée ?')
    }

    /** Supprime des tâches après confirmation (sélection, ou une tâche depuis le clic droit). */
    private async deleteTasks(ids: string[], singleMessage: string): Promise<void> {
        if (ids.length === 0 || this.confirmingDelete) return

        // Les sous-tâches partent avec leur parent. Une sous-tâche dont le parent est aussi
        // supprimé n'est pas envoyée à l'API : elle n'existerait déjà plus (404).
        const gone = [...new Set([...ids, ...ids.flatMap(id => this.subtasksEverywhere(id).map(t => t.id))])]
        const roots = ids.filter(id => !ids.includes(this.findAnyTask(id)?.parent_id ?? ''))
        const extra = gone.length - ids.length // Sous-tâches pas sélectionnées qui partent avec

        this.confirmingDelete = true
        let message = ids.length === 1 ? singleMessage : `Supprimer les ${ids.length} tâches sélectionnées ?`
        if (extra > 0) message = message.replace(/ \?$/, extra === 1 ? ' et 1 sous-tâche ?' : ` et ${extra} sous-tâches ?`)
        const confirmed = await confirmDialog.ask(message)
        this.confirmingDelete = false
        if (!confirmed) return
        const before = await this.deletionSnapshots(gone) // Avant que l'écran ne les retire

        this.setState(state => ({
            selectedTaskIds: state.selectedTaskIds.filter(id => !gone.includes(id)),
            openTask: state.openTask && gone.includes(state.openTask.id) ? null : state.openTask,
        }))
        this.updateBoards(board => ids.reduce((b, id) => deleteTaskAndSubtasks(b, id), board))
        this.updateDue(tasks => tasks.filter(t => !gone.includes(t.id)))
        try {
            await Promise.all(roots.map(id => api.deleteTask(id)))
            this.remember({
                label: tasksLabel('Supprimer', ids.length),
                undo: () => this.recreateTasks(before),
                redo: async () => { await Promise.all(roots.map(id => api.deleteTask(id))) },
            })
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard()
        }
        void this.refreshLists()
    }

    createTask = async (groupId: string, title: string): Promise<void> => {
        try {
            const task = await api.createTask(groupId, title)
            this.updateBoards(board => appendTask(board, task))
            this.rememberCreated(task)
            void this.refreshLists()
        } catch (error) {
            this.handleError(error)
        }
    }

    /** Annuler une création = supprimer la tâche ; rétablir = la recréer avec le même id. */
    private rememberCreated(task: Task): void {
        this.remember({
            label: 'Ajouter la tâche',
            undo: () => api.deleteTask(task.id),
            redo: () => this.recreateTasks([task]),
        })
    }

    /** Nouvelle sous-tâche (champ de l'overlay), à la fin des sous-tâches de parent. */
    /** Flèche d'une tâche : replie ou rouvre ses sous-tâches. Retenu sur cet appareil. */
    toggleSubtasks = (task: Task): void => {
        this.setState(state => {
            const collapsedIds = toggleCollapsed(state.collapsedIds, task.id)
            writeCollapsed(collapsedIds)
            return { collapsedIds }
        })
    }

    /** Rouvre les sous-tâches d'une tâche repliée (on vient d'y ajouter une sous-tâche : on la montre). */
    private expandSubtasks(taskId: string | null): void {
        this.setState(state => {
            if (taskId === null || !state.collapsedIds.includes(taskId)) return null
            const collapsedIds = state.collapsedIds.filter(id => id !== taskId)
            writeCollapsed(collapsedIds)
            return { collapsedIds }
        })
    }

    createSubtask = async (parent: Task, title: string): Promise<void> => {
        this.expandSubtasks(parent.id)
        try {
            const task = await api.createTask(parent.group_id, title, null, parent.id)
            this.updateBoards(board => appendTask(board, task))
            this.rememberCreated(task)
            void this.refreshLists()
        } catch (error) {
            this.handleError(error)
        }
    }

    // --- Glisser-déposer : l'état est ici, au-dessus des deux moitiés -----------

    /**
     * Une tâche de la sélection → on glisse toute la sélection.
     * Une tâche hors sélection → on ne glisse qu'elle, et la sélection est vidée.
     */
    startTaskDrag = (task: Task): void => {
        const { taskIds, withSelection } = this.dragTaskIds(task)
        const canNest = this.canNest(taskIds)

        // setTimeout : laisse le navigateur faire sa « photo » de la carte avant de la griser
        window.setTimeout(() => this.setState(state => ({
            drag: { taskIds, canNest, target: null },
            openTask: null,
            selectedTaskIds: withSelection ? state.selectedTaskIds : [],
        })), 0)
    }

    /** Tâches glissées : toute la sélection si la tâche en fait partie (et qu'il y en a plusieurs), sinon elle seule. */
    private dragTaskIds(task: Task): { taskIds: string[], withSelection: boolean } {
        const selected = this.state.selectedTaskIds
        const withSelection = selected.length > 1 && selected.includes(task.id)
        // Une sous-tâche dont le parent est aussi glissé n'est pas glissée à part : elle suit son parent
        const taskIds = withSelection
            ? this.selectionInOrder(selected).filter(id => !selected.includes(this.findAnyTask(id)?.parent_id ?? ''))
            : [task.id]
        return { taskIds, withSelection }
    }

    /** Les tâches glissées peuvent devenir des sous-tâches si aucune n'a de sous-tâches (un seul niveau). */
    private canNest(taskIds: string[]): boolean {
        return taskIds.every(id => this.subtasksEverywhere(id).length === 0)
    }

    endTaskDrag = (): void => {
        this.setState({ drag: null })
    }

    // --- Glisser au doigt (mode mobile) -----------------------------------------
    //
    // Pas d'API glisser-déposer du navigateur au doigt : TaskCard / TaskRow suivent le doigt
    // (LongPress) et appellent touchDragStart / Move / End. Pendant le glisser, une boucle
    // requestAnimationFrame (onTouchDragFrame) cherche le groupe sous le doigt, fait défiler
    // près des bords, et met à jour la cible (setDropTarget) : la ligne bleue s'affiche comme à la souris.

    private touchPoint: { x: number, y: number } | null = null // Position du doigt
    private touchFrame: number | undefined                     // Boucle requestAnimationFrame en cours
    private sideSince: number | null = null                    // Vue colonnes : depuis quand le doigt est contre un bord
    private sideDirection: number = 0                          // -1 bord gauche, 1 bord droit

    touchDragStart = (task: Task, x: number, y: number): void => {
        const { taskIds, withSelection } = this.dragTaskIds(task)
        const canNest = this.canNest(taskIds)
        this.setState(state => ({
            drag: { taskIds, canNest, target: null },
            openTask: null,
            selectedTaskIds: withSelection ? state.selectedTaskIds : [],
            touchGhost: { x, y, title: task.title, count: taskIds.length },
        }))
        this.touchPoint = { x, y }
        this.sideSince = null
        this.touchFrame = requestAnimationFrame(this.onTouchDragFrame)
    }

    touchDragMove = (x: number, y: number): void => {
        this.touchPoint = { x, y }
        this.setState(state => (state.touchGhost ? { touchGhost: { ...state.touchGhost, x, y } } : null))
    }

    /** Doigt levé (drop = true) ou geste annulé par le navigateur (drop = false). */
    touchDragEnd = (drop: boolean): void => {
        this.stopTouchDrag()
        this.setState({ touchGhost: null })
        if (drop) {
            this.dropTask()
        } else {
            this.endTaskDrag()
        }
    }

    private stopTouchDrag(): void {
        if (this.touchFrame !== undefined) cancelAnimationFrame(this.touchFrame)
        this.touchFrame = undefined
        this.touchPoint = null
        this.sideSince = null
    }

    /** Une image (environ 60 par seconde) pendant le glisser au doigt. */
    private onTouchDragFrame = (time: number): void => {
        const point = this.touchPoint
        if (!point) return
        const under = document.elementFromPoint(point.x, point.y) // L'étiquette qui suit le doigt est ignorée (pointer-events: none)

        // Près du haut ou du bas : la colonne (vue colonnes) ou la vue sections défile toute seule
        const scroller = under?.closest<HTMLElement>('.board-column, .SectionsView')
        if (scroller) {
            const rect = scroller.getBoundingClientRect()
            scroller.scrollTop += autoScrollSpeed(point.y, rect.top, rect.bottom)
        }

        // Vue colonnes : doigt gardé contre le bord gauche ou droit → groupe voisin
        const board = document.querySelector<HTMLElement>('.Workspace.mobile .board-scroll')
        if (board) {
            const rect = board.getBoundingClientRect()
            const side = sideEdge(point.x, rect.left, rect.right)
            if (side === 0) {
                this.sideSince = null
            } else if (this.sideSince === null || side !== this.sideDirection) {
                this.sideSince = time
                this.sideDirection = side
            } else if (time - this.sideSince >= AUTO_SCROLL.sideDelay) {
                const column = board.querySelector<HTMLElement>('.board-column')
                const gap = parseFloat(getComputedStyle(board).columnGap) || 0
                if (column) board.scrollBy({ left: side * (column.offsetWidth + gap), behavior: 'smooth' })
                this.sideSince = time // Encore une demi-seconde contre le bord → encore un groupe
            }
        }

        // Cible : le groupe sous le doigt, et l'index entre ses tâches
        const zone = under?.closest<HTMLElement>('[data-drop-group]')
        const drag = this.state.drag
        if (zone && drag) {
            const groupId = zone.dataset.dropGroup!
            const { index, parentId } = computeDropPlace(zone, point.y, drag.taskIds, drag.canNest)
            const target = drag.target
            if (target?.groupId !== groupId || target.index !== index || target.parentId !== parentId) {
                this.setDropTarget({ groupId, index, parentId })
            }
        }

        this.touchFrame = requestAnimationFrame(this.onTouchDragFrame)
    }

    setDropTarget = (target: DropTarget | null): void => {
        this.setState(state => (state.drag ? { drag: { ...state.drag, target } } : null))
    }

    dropTask = (): void => {
        const drag = this.state.drag
        this.setState({ drag: null })
        if (drag?.target) {
            void this.moveTasks(drag.taskIds, drag.target)
        }
    }

    /**
     * Déplace une ou plusieurs tâches dans un groupe, éventuellement d'une AUTRE liste (vue scindée).
     * Elles arrivent côte à côte, dans l'ordre de taskIds :
     *   - parmi les tâches normales du groupe (place.parentId = null) : une sous-tâche en sort ;
     *   - parmi les sous-tâches de place.parentId : elles deviennent ses sous-tâches (9-3).
     * place.index : compté parmi les voisines affichées, sans les tâches déplacées.
     */
    private async moveTasks(taskIds: string[], place: DropTarget): Promise<void> {
        const { groupId, parentId, index: visibleIndex } = place
        const boards = this.boards()
        const target = boardWithGroup(boards, groupId)
        const group = target?.groups.find(g => g.id === groupId)
        const tasks = taskIds
            .map(id => boardWithTask(boards, id))
            .map((board, i) => (board ? findTask(board, taskIds[i]) : undefined))
            .filter(task => task !== undefined)
        if (!target || !group || tasks.length === 0) return

        // Voisines à l'arrivée : les tâches normales du groupe, ou les sous-tâches du parent visé
        const siblings = parentId === null ? group.tasks : subtasksOf(target, parentId)

        // Les tâches iront juste avant beforeId : on calcule la position de chacune pour l'API
        const movedIds = tasks.map(task => task.id)
        const beforeId = dropAnchor(siblings, movedIds, visibleIndex, target.list.show_done)
        const positions = multiMovePositions(siblings.map(t => t.id), movedIds, beforeId)

        // Reposées à leur place : rien à faire
        let order = siblings.map(t => t.id)
        movedIds.forEach((id, i) => {
            order = order.filter(other => other !== id)
            order.splice(positions[i], 0, id)
        })
        const samePlace = tasks.every(task => task.group_id === groupId && task.parent_id === parentId)
        if (samePlace && order.join() === siblings.map(t => t.id).join()) return
        this.expandSubtasks(parentId) // Déposées dans une tâche repliée : on la rouvre pour les voir

        const children = tasks.map(task => this.subtasksEverywhere(task.id)) // Elles suivent leur parent
        this.updateBoards(board => tasks.reduce((b, task, i) => placeTask(b, task, groupId, positions[i], children[i], parentId), board))
        const fromOtherList = tasks.some(task => boardWithTask(boards, task.id)?.list.id !== target.list.id)

        // Une requête après l'autre : chaque position suppose que les précédentes sont déjà faites
        const before = this.taskSnapshots(movedIds)
        const sent: Array<[string, TaskChanges]> = []
        try {
            for (let i = 0; i < tasks.length; i++) {
                const changes: TaskChanges = { position: positions[i] }
                if (tasks[i].parent_id !== parentId) changes.parent_id = parentId // Devenir une sous-tâche, ou en sortir
                // Le groupe d'une sous-tâche est celui de son parent : on ne l'envoie que pour une tâche normale
                if (tasks[i].group_id !== groupId && parentId === null) changes.group_id = groupId
                await api.updateTask(tasks[i].id, changes)
                sent.push([tasks[i].id, changes])
            }
            this.remember({
                label: tasksLabel('Déplacer', tasks.length),
                undo: () => this.restoreTasks(before, ['position']),
                redo: () => this.sendAll(sent),
            })
        } catch (error) {
            this.handleError(error)
        }
        void this.reloadBoard() // Récupère les positions renumérotées par le serveur
        if (fromOtherList) void this.refreshLists() // Compteurs des listes
    }

    // --- Déposer des tâches sur une liste de la barre latérale (10-4) ------------

    onTaskDropOnList = (listId: string): void => {
        const drag = this.state.drag
        this.setState({ drag: null })
        if (drag) void this.moveTasksToList(drag.taskIds, listId)
    }

    /**
     * Envoie des tâches à la fin du premier groupe d'une liste, affichée ou non.
     * Le serveur range à la fin une tâche dont on change le groupe sans position ;
     * une sous-tâche sort de son parent (parent_id null), une tâche normale emmène ses sous-tâches.
     */
    private async moveTasksToList(taskIds: string[], listId: string): Promise<void> {
        const boards = this.boards()
        const tasks = taskIds
            .map(id => boardWithTask(boards, id))
            .map((board, i) => (board ? findTask(board, taskIds[i]) : undefined))
            .filter(task => task !== undefined)
        if (tasks.length === 0) return

        try {
            // Premier groupe : pris dans le board s'il est affiché, sinon demandé au serveur
            const target = boards.find(board => board.list.id === listId) ?? await api.getBoard(listId)
            const groupId = target.groups[0]?.id
            if (!groupId) {
                await confirmDialog.inform(`La liste « ${target.list.name} » n'a aucun groupe : crée-en un d'abord.`)
                return
            }

            // L'écran d'abord : les tâches quittent leur liste (la liste d'arrivée est rechargée ensuite)
            const leaving = tasks.filter(task => boardWithTask(boards, task.id)?.list.id !== listId)
            this.updateBoards(board => leaving.reduce((b, task) => deleteTaskAndSubtasks(b, task.id), board))

            // Une requête après l'autre : chacune arrive à la fin, l'ordre est gardé
            const before = this.taskSnapshots(tasks.map(task => task.id))
            const sent: Array<[string, TaskChanges]> = []
            for (const task of tasks) {
                const changes: TaskChanges = { group_id: groupId }
                if (task.parent_id !== null) changes.parent_id = null
                await api.updateTask(task.id, changes)
                sent.push([task.id, changes])
            }
            this.remember({
                label: `${tasksLabel('Déplacer', tasks.length)} vers « ${target.list.name} »`,
                undo: () => this.restoreTasks(before, ['position']),
                redo: () => this.sendAll(sent),
            })
        } catch (error) {
            this.handleError(error)
        }
        this.setState({ selectedTaskIds: [] })
        void this.reloadBoard()
        void this.refreshLists() // Compteurs des listes
    }

    createGroup = async (listId: string, name: string): Promise<void> => {
        try {
            const group = await api.createGroup(listId, name)
            this.updateBoards(board => (
                board.list.id === listId ? { ...board, groups: [...board.groups, { ...group, tasks: [], subtasks: [] }] } : board
            ))
        } catch (error) {
            this.handleError(error)
        }
    }

    renameGroup = async (groupId: string, name: string): Promise<void> => {
        const oldName = this.boards().flatMap(board => board.groups).find(g => g.id === groupId)?.name
        this.updateBoards(board => ({
            ...board,
            groups: board.groups.map(g => (g.id === groupId ? { ...g, name } : g)),
        }))
        try {
            await api.renameGroup(groupId, name)
            if (oldName !== undefined && oldName !== name) {
                this.remember({
                    label: 'Renommer le groupe',
                    undo: async () => { await api.renameGroup(groupId, oldName) },
                    redo: async () => { await api.renameGroup(groupId, name) },
                })
            }
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard()
        }
    }

    // --- Déplacer un groupe (10-3, 11-2) ------------------------------------------
    //
    // On glisse l'en-tête du groupe (glisser-déposer HTML5, ordinateur seulement) ; TaskDropZone
    // dit quel groupe est survolé et de quel côté (setGroupDropTarget), dropGroup le range.
    // Il peut changer de liste (11-2) : groupe survolé dans l'autre moitié de la vue scindée,
    // ou liste de la barre latérale (onGroupDropOnList, à la fin de la liste).

    startGroupDrag = (group: BoardGroup, listId: string): void => {
        // setTimeout : laisse le navigateur faire sa « photo » de l'en-tête avant d'estomper le groupe
        window.setTimeout(() => this.setState({ groupDrag: { groupId: group.id, listId, overId: null, after: false }, openTask: null }), 0)
    }

    setGroupDropTarget = (overId: string, after: boolean): void => {
        this.setState(state => {
            if (!state.groupDrag) return null
            const target = overId === state.groupDrag.groupId ? null : overId // Sur lui-même : pas de trait
            return { groupDrag: { ...state.groupDrag, overId: target, after } }
        })
    }

    endGroupDrag = (): void => {
        this.setState({ groupDrag: null })
    }

    dropGroup = (): void => {
        const drag = this.state.groupDrag
        this.setState({ groupDrag: null })
        if (!drag || drag.overId === null) return

        // Le board du groupe survolé : celui du groupe glissé, ou l'autre moitié de la vue scindée
        const board = this.boards().find(b => b.groups.some(group => group.id === drag.overId))
        if (!board) return
        const ids = board.groups.map(group => group.id)
        const position = groupDropPosition(ids, drag.groupId, drag.overId, drag.after)
        if (board.list.id !== drag.listId) {
            void this.moveGroupToList(drag.groupId, board.list.id, position)
        } else if (position !== ids.indexOf(drag.groupId)) {
            void this.moveGroup(drag.groupId, position)
        }
    }

    /** Groupe déposé sur une liste de la barre latérale (11-2) : à la fin de cette liste. */
    onGroupDropOnList = (listId: string): void => {
        const drag = this.state.groupDrag
        this.setState({ groupDrag: null })
        if (drag && drag.listId !== listId) void this.moveGroupToList(drag.groupId, listId, null)
    }

    /**
     * Envoie un groupe, avec ses tâches, dans une autre liste (11-2), à position ou à la fin (null).
     * Optimiste : il quitte son board et arrive dans celui de la liste si elle est affichée.
     */
    private async moveGroupToList(groupId: string, listId: string, position: number | null): Promise<void> {
        const group = this.boards().flatMap(board => board.groups).find(g => g.id === groupId)
        if (!group) return
        const from = this.boards().find(board => board.groups.some(g => g.id === groupId))
        const oldIndex = from?.groups.findIndex(g => g.id === groupId) ?? 0
        this.updateBoards(board => sendGroupToList(board, group, listId, position))
        try {
            await api.moveGroupToList(groupId, listId, position)
            const listName = this.state.lists.find(list => list.id === listId)?.name ?? ''
            this.remember({
                label: `Envoyer le groupe vers « ${listName} »`,
                undo: async () => { await api.moveGroupToList(groupId, group.list_id, oldIndex) },
                redo: async () => { await api.moveGroupToList(groupId, listId, position) },
            })
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard()
        }
        void this.refreshLists() // Compteurs des deux listes
        // Listes intelligentes affichées : leurs tâches montrent le nom de la liste d'origine
        for (const pane of this.state.panes) {
            if (isSmart(pane.listId)) void this.reloadBoard(pane.listId)
        }
    }

    /** Optimiste : l'écran d'abord (toutes les moitiés), puis le serveur. */
    private async moveGroup(groupId: string, position: number): Promise<void> {
        const oldIndex = this.boards().find(board => board.groups.some(g => g.id === groupId))?.groups.findIndex(g => g.id === groupId) ?? 0
        this.updateBoards(board => (
            board.groups.some(group => group.id === groupId) ? { ...board, groups: moveGroupTo(board.groups, groupId, position) } : board
        ))
        try {
            await api.moveGroup(groupId, position)
            this.remember({
                label: 'Déplacer le groupe',
                undo: async () => { await api.moveGroup(groupId, oldIndex) },
                redo: async () => { await api.moveGroup(groupId, position) },
            })
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard()
        }
    }

    deleteGroup = async (group: BoardGroup): Promise<void> => {
        const count = group.tasks.length + group.subtasks.length
        let message = `Supprimer le groupe « ${group.name} » ?`
        if (count === 1) message = `Supprimer le groupe « ${group.name} » et sa tâche ?`
        if (count > 1) message = `Supprimer le groupe « ${group.name} » et ses ${count} tâches ?`
        if (!(await confirmDialog.ask(message))) return

        this.updateBoards(board => ({ ...board, groups: board.groups.filter(g => g.id !== group.id) }))
        try {
            await api.deleteGroup(group.id)
            void this.refreshLists()
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard()
        }
    }

    // --- Tâches faites : masquer / vider ----------------------------------------

    onToggleShowDone = (list: TodoList): void => {
        void this.updateList(list.id, { show_done: !list.show_done })
    }

    onClearDone = async (board: BoardData): Promise<void> => {
        const count = countDoneTasks(board)
        if (count === 0) {
            await confirmDialog.inform('Aucune tâche faite à vider dans cette liste.')
            return
        }
        const word = count > 1 ? `les ${count} tâches faites` : 'la tâche faite'
        if (!(await confirmDialog.ask(`Supprimer définitivement ${word} de « ${board.list.name} » ?`, { confirmLabel: 'Vider' }))) return

        const listId = board.list.id
        this.setState({ openTask: null })
        this.updateBoards(b => (b.list.id === listId ? clearDoneTasks(b) : b)) // Avec les sous-tâches d'une tâche faite
        try {
            await api.clearDoneTasks(listId)
            void this.refreshLists()
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard(listId)
        }
    }

    // =========================================================================
    // Overlay d'une tâche
    // =========================================================================

    private async updateTask(taskId: string, changes: TaskChanges): Promise<void> {
        const fields = changedFields(changes)
        const before = this.taskSnapshots([taskId, ...(changes.done ? this.subtasksEverywhere(taskId).map(t => t.id) : [])])

        // Changement de groupe : la tâche part tout de suite à la fin du nouveau groupe
        if (changes.group_id) {
            const groupId = changes.group_id
            this.updateBoards(board => moveTask(board, taskId, groupId, Number.MAX_SAFE_INTEGER))
        }
        // Devenir une sous-tâche ou en sortir : rangée tout de suite
        if (changes.parent_id !== undefined) {
            const parentId = changes.parent_id
            this.updateBoards(board => setParent(board, taskId, parentId))
        }
        // Cochée depuis l'overlay : ses sous-tâches aussi
        if (changes.done !== undefined) {
            const done = changes.done
            this.updateBoards(board => setDone(board, taskId, done))
        }

        try {
            const saved = await api.updateTask(taskId, changes)
            this.updateBoards(board => replaceTask(board, saved))
            // Frappes de suite dans le même champ (notes…) : une seule entrée
            this.remember({
                label: 'Modifier la tâche',
                mergeKey: `task:${taskId}:${fields.join()}`,
                undo: () => this.restoreTasks(before, fields),
                redo: async () => { await api.updateTask(taskId, changes) },
            })
            // Listes intelligentes : on garde la liste et le groupe d'origine, on met à jour le reste
            this.updateDue(tasks => tasks.map(t => (t.id === saved.id ? { ...t, ...saved } : t)))
            if (changes.done !== undefined || changes.due_date !== undefined) void this.refreshLists()
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard()
        }
    }

    private async deleteTask(taskId: string): Promise<void> {
        const before = await this.deletionSnapshots([taskId])
        this.setState({ openTask: null })
        this.updateBoards(board => deleteTaskAndSubtasks(board, taskId))
        this.updateDue(tasks => tasks.filter(t => t.id !== taskId && t.parent_id !== taskId))
        try {
            await api.deleteTask(taskId)
            this.remember({
                label: 'Supprimer la tâche',
                undo: () => this.recreateTasks(before),
                redo: () => api.deleteTask(taskId),
            })
            void this.refreshLists()
        } catch (error) {
            this.handleError(error)
            void this.reloadBoard()
        }
    }

    // =========================================================================
    // Erreurs et rendu
    // =========================================================================

    /** Session expirée → retour à la connexion. Autre erreur → message en haut de l'écran. */
    private handleError(error: unknown): void {
        if (error instanceof ApiError && error.status === 401) {
            this.props.onSessionExpired()
            return
        }
        const message = error instanceof ApiError ? error.message : 'Impossible de joindre le serveur.'
        this.setState({ error: message, loading: false })
    }

    render(): React.ReactNode {
        if (this.state.mobile) return this.renderMobile()

        const { lists, panes, activePane, error, loading } = this.state
        // Fenêtre trop étroite : seule la moitié active est affichée (l'autre reste ouverte)
        const shown = this.splitVisible() ? [0, 1] : panes.length > 0 ? [Math.min(activePane, panes.length - 1)] : []

        return (
            <div className="Workspace">
                {this.renderSidebar()}

                <main className="workspace-main">
                    {error && (
                        <div className="workspace-error">
                            {error}
                            <button onClick={() => this.setState({ error: '' })}>Fermer</button>
                        </div>
                    )}

                    <div className="panes">
                        {shown.map(index => this.renderPane(index))}
                        {this.state.listDrag && this.renderListDropZones()}
                    </div>

                    {!loading && lists.length === 0 && (
                        <div className="workspace-empty">Crée ta première liste avec le + de la barre latérale.</div>
                    )}
                </main>

                {this.renderOverlays()}
            </div>
        )
    }

    /**
     * Mode mobile : un seul écran à la fois (accueil, ou la liste de la moitié active).
     * Mêmes données et mêmes actions qu'en mode bureau, seul l'affichage change.
     */
    private renderMobile(): React.ReactNode {
        const { panes, activePane, error, mobileScreen, selectedTaskIds } = this.state
        const paneIndex = Math.min(activePane, panes.length - 1)
        const showList = mobileScreen === 'list' && paneIndex >= 0
        // Sélection (appui long) : l'en-tête de la liste est remplacé, une barre d'actions apparaît en bas
        const selecting = showList && selectedTaskIds.length > 0
        const movePlace = this.state.moveOpen && selecting ? this.firstSelectedPlace() : null

        return (
            <div className={selecting ? 'Workspace mobile selecting' : 'Workspace mobile'}>
                {error && (
                    <div className="workspace-error">
                        {error}
                        <button onClick={() => this.setState({ error: '' })}>Fermer</button>
                    </div>
                )}

                {showList ? (
                    <main className="workspace-main">
                        {selecting && (
                            <SelectionHeader count={selectedTaskIds.length} onCancel={this.clearSelection} onSelectAll={this.selectAllVisible} />
                        )}
                        <div className="panes">{this.renderPane(paneIndex)}</div>
                        {selecting && (
                            <SelectionActions
                                canMove={this.state.lists.length > 0}
                                onMove={() => this.setState({ moveOpen: true })}
                                onDelete={() => void this.deleteSelection()}
                            />
                        )}
                    </main>
                ) : (
                    <MobileHome
                        user={this.props.user}
                        folders={this.state.folders}
                        lists={this.state.lists}
                        dueCounts={this.state.dueCounts}
                        smartLists={this.state.smartLists}
                        onSelectList={this.onMobileSelectList}
                        onToggleFolder={this.onToggleFolder}
                        onCreateList={this.onCreateList}
                        onCreateFolder={this.onCreateFolder}
                        onRenameFolder={this.onRenameFolder}
                        onDeleteFolder={this.onDeleteFolder}
                        onOpenSettings={this.onOpenSettings}
                        onOpenAdmin={this.onOpenAdmin}
                        onLogout={this.props.onLogout}
                        onQuickTask={this.onOpenQuickTask}
                    />
                )}

                {this.state.quickTaskOpen && (
                    <QuickTaskSheet
                        folders={this.state.folders}
                        lists={this.state.lists}
                        defaultDue={this.props.user.quick_task_due}
                        onLoadGroups={this.loadGroups}
                        onCreate={this.createQuickTask}
                        onClose={this.onCloseQuickTask}
                    />
                )}
                {this.state.touchGhost && (
                    <div className="touch-drag-ghost" style={{ left: this.state.touchGhost.x, top: this.state.touchGhost.y }}>
                        <span className="touch-drag-title">{this.state.touchGhost.title}</span>
                        {this.state.touchGhost.count > 1 && <span className="touch-drag-count">+{this.state.touchGhost.count - 1}</span>}
                    </div>
                )}
                {movePlace && (
                    <MoveTasksSheet
                        count={selectedTaskIds.length}
                        folders={this.state.folders}
                        lists={this.state.lists}
                        initialListId={movePlace.listId}
                        initialGroupId={movePlace.groupId}
                        onLoadGroups={this.loadGroups}
                        onMove={this.moveSelection}
                        onClose={() => this.setState({ moveOpen: false })}
                    />
                )}
                {this.renderOverlays()}
            </div>
        )
    }

    /** Ce qui s'affiche par-dessus l'écran, dans les deux modes. */
    private renderOverlays(): React.ReactNode {
        return (
            <>
                {this.state.notice && (
                    <div className="workspace-notice" role="status">
                        {this.state.notice}
                        <button onClick={() => this.setState({ notice: '' })}>OK</button>
                    </div>
                )}
                {this.renderSelectionBar()}
                {this.renderTaskMenu()}
                {this.renderPopover()}
                {this.renderListEditor()}
                {this.state.settingsOpen && (
                    <SettingsDialog
                        user={this.props.user}
                        urgencyLevels={this.state.urgencyLevels}
                        onUserChanged={this.props.onUserChanged}
                        onUrgencyLevelsChanged={urgencyLevels => this.setState({ urgencyLevels })}
                        onSmartListsChanged={this.onSmartListsChanged}
                        onClose={this.onCloseSettings}
                    />
                )}
                {this.state.adminOpen && <AdminDialog user={this.props.user} onClose={this.onCloseAdmin} />}
            </>
        )
    }

    /** Bouton « Fermer cette moitié » : deux listes ouvertes (jamais en mode mobile, une seule y est visible). */
    private canClosePane(): boolean {
        return this.state.panes.length === 2 && !this.state.mobile
    }

    /** Une moitié : en-tête de la liste + vue colonnes ou sections. */
    private renderPane(index: number): React.ReactNode {
        const pane = this.state.panes[index]
        const board = pane.board
        const split = this.splitVisible()

        const classes = ['pane']
        if (split && index === this.state.activePane) classes.push('active')

        return (
            <section
                key={pane.listId}
                className={classes.join(' ')}
                onMouseDown={() => this.onPaneMouseDown(index)}
            >
                {(isBuiltInSmart(pane.listId) || this.findSmartList(pane.listId)) && (
                    <SmartView
                        paneId={pane.listId}
                        smartList={this.findSmartList(pane.listId)}
                        tasks={pane.due}
                        urgencyLevels={this.state.urgencyLevels}
                        openTaskId={this.state.openTask?.id ?? null}
                        selectedTaskIds={this.state.selectedTaskIds}
                        menuTaskId={this.state.taskMenu?.task.id ?? null}
                        leavingTaskIds={this.state.leavingTaskIds}
                        onToggle={this.toggleTask}
                        onOpen={this.openTask}
                        onRename={this.renameTask}
                        onToggleSelection={this.toggleSelection}
                        onSelectRange={this.selectRange}
                        onOpenMenu={this.openTaskMenu}
                        onStartEditing={this.startEditing}
                        onClosePane={this.canClosePane() ? () => this.closePane(index) : undefined}
                        mobile={this.state.mobile}
                        onBack={this.state.mobile ? this.onMobileBack : undefined}
                    />
                )}
                {board && board.list.id === pane.listId && (
                    <>
                        <ListHeader
                            list={board.list}
                            openTasks={countOpenTasks(board)}
                            doneTasks={countDoneTasks(board)}
                            onNewGroup={() => this.setState({ addingGroupListId: board.list.id })}
                            onChangeView={view => this.onChangeView(board.list, view)}
                            onEditList={anchor => this.onEditList(board.list, anchor)}
                            onRename={name => void this.updateList(board.list.id, { name })}
                            onToggleShowDone={() => this.onToggleShowDone(board.list)}
                            onClearDone={() => void this.onClearDone(board)}
                            onClosePane={this.canClosePane() ? () => this.closePane(index) : undefined}
                            onBack={this.state.mobile ? this.onMobileBack : undefined}
                        />
                        {this.renderView(board)}
                    </>
                )}
            </section>
        )
    }

    /**
     * Pendant qu'on glisse une liste depuis la barre latérale : des zones de dépôt
     * par-dessus les moitiés. Une seule liste ouverte → « Ouvrir ici » / « Ouvrir à droite ».
     * Deux listes → « Remplacer » à gauche / à droite.
     */
    private renderListDropZones(): React.ReactNode {
        const canSplit = this.canSplit()
        const twoPanes = this.state.panes.length === 2

        // Fenêtre étroite : une seule moitié est visible, la liste remplace celle-là
        const zones = canSplit
            ? [
                { pane: 0, label: twoPanes ? 'Remplacer à gauche' : 'Ouvrir ici' },
                { pane: 1, label: twoPanes ? 'Remplacer à droite' : 'Ouvrir à droite' },
            ]
            : [{ pane: Math.min(this.state.activePane, Math.max(0, this.state.panes.length - 1)), label: 'Ouvrir ici' }]

        return (
            <div className="list-drop-zones">
                {zones.map(zone => (
                    <div
                        key={zone.pane}
                        className={this.state.dropPane === zone.pane ? 'list-drop-zone over' : 'list-drop-zone'}
                        onDragOver={event => {
                            event.preventDefault() // Accepte le dépôt
                            if (this.state.dropPane !== zone.pane) this.setState({ dropPane: zone.pane })
                        }}
                        onDragLeave={() => this.setState({ dropPane: null })}
                        onDrop={event => {
                            event.preventDefault()
                            this.onListDrop(zone.pane)
                        }}
                    >
                        <span className="list-drop-label">{zone.label}</span>
                        {!canSplit && (
                            <span className="list-drop-hint">
                                Pas assez de place pour la vue scindée : agrandis la fenêtre ou réduis la barre latérale.
                            </span>
                        )}
                    </div>
                ))}
            </div>
        )
    }

    /**
     * Trois cas :
     *   - fenêtre large : barre à la largeur choisie + poignée pour la redimensionner ;
     *   - fenêtre étroite : barre en icônes (60 px) ;
     *   - fenêtre étroite + « Agrandir » : barre normale par-dessus le contenu,
     *     avec un fond qui la referme au clic. Un espace de 60 px garde la place.
     */
    private renderSidebar(): React.ReactNode {
        const { windowWidth, sidebarWidth, sidebarPeek, panes, activePane } = this.state
        const mode = sidebarMode(windowWidth, sidebarWidth)
        const peek = mode === 'narrow' && sidebarPeek

        let width = sidebarWidth
        if (mode === 'narrow') width = peek ? SIDEBAR.default : SIDEBAR.min

        const sidebar = (
            <Sidebar
                user={this.props.user}
                folders={this.state.folders}
                lists={this.state.lists}
                dueCounts={this.state.dueCounts}
                smartLists={this.state.smartLists}
                selectedListId={panes[activePane]?.listId ?? null}
                secondaryListId={this.splitVisible() ? panes[1 - activePane]?.listId ?? null : null}
                width={width}
                compact={mode !== 'expanded' && !peek}
                peek={peek}
                onExpand={this.onSidebarExpand}
                onCollapse={this.onSidebarCollapse}
                onSelectList={this.onSelectList}
                onListDragStart={this.onListDragStart}
                onListDragEnd={this.onListDragEnd}
                taskDragging={this.state.drag !== null}
                onTaskDrop={this.onTaskDropOnList}
                groupDragListId={this.state.groupDrag?.listId ?? null}
                onGroupDrop={this.onGroupDropOnList}
                onMoveList={this.onMoveList}
                onMoveFolder={this.onMoveFolder}
                onToggleFolder={this.onToggleFolder}
                onCreateList={this.onCreateList}
                onCreateFolder={this.onCreateFolder}
                onRenameFolder={this.onRenameFolder}
                onDeleteFolder={this.onDeleteFolder}
                onEditList={this.onEditList}
                onOpenSettings={this.onOpenSettings}
                onOpenAdmin={this.onOpenAdmin}
                onLogout={this.props.onLogout}
            />
        )

        if (peek) {
            return (
                <>
                    <div className="sidebar-spacer" style={{ width: SIDEBAR.min }} />
                    <div className="sidebar-backdrop" onClick={this.onSidebarCollapse} />
                    {sidebar}
                </>
            )
        }

        return (
            <>
                {sidebar}
                {mode !== 'narrow' && (
                    <SidebarResizer
                        width={sidebarWidth}
                        onResize={this.onSidebarResize}
                        onResizeEnd={this.onSidebarResizeEnd}
                        onToggle={this.onSidebarToggle}
                    />
                )}
            </>
        )
    }

    /** Vue colonnes ou sections, selon le choix enregistré sur la liste. */
    private renderView(board: BoardData): React.ReactNode {
        const props: TaskViewProps = {
            board: board.list.show_done ? board : hideDoneTasks(board), // Le board complet reste dans l'état
            urgencyLevels: this.state.urgencyLevels,
            actions: this,
            openTaskId: this.state.openTask?.id ?? null,
            selectedTaskIds: this.state.selectedTaskIds,
            menuTaskId: this.state.taskMenu?.task.id ?? null,
            drag: this.state.drag,
            groupDrag: this.state.groupDrag,
            collapsedIds: this.state.collapsedIds,
            addingGroup: this.state.addingGroupListId === board.list.id,
            onAddingGroupDone: () => this.setState({ addingGroupListId: null }),
            mobile: this.state.mobile,
        }
        return board.list.default_view === 'sections' ? <SectionsView {...props} /> : <Board {...props} />
    }

    /**
     * Menu du clic droit sur une tâche. Supprimer agit sur toute la sélection si la tâche
     * en fait partie, sinon sur cette tâche seulement. Le clic droit ne change pas la sélection.
     * Pendant une sélection, pas de « Ouvrir le détail » : on ne modifie pas de tâche en sélection.
     */
    private renderTaskMenu(): React.ReactNode {
        const menu = this.state.taskMenu
        if (!menu) return null
        const task = menu.task
        const selecting = this.state.selectedTaskIds.length > 0
        const selected = this.state.selectedTaskIds.includes(task.id)
        const deleteIds = selected ? this.state.selectedTaskIds : [task.id]

        const items: MenuItem[] = [{
            label: selected ? 'Retirer de la sélection' : 'Ajouter à la sélection',
            icon: selected ? SquareMinus : SquareCheck,
            kbd: selecting ? 'clic' : SELECT_KEY,
            onSelect: () => this.toggleSelection(task),
        }]
        if (!selecting) {
            items.push({
                label: 'Ouvrir le détail',
                icon: PanelRightOpen,
                kbd: 'Entrée',
                onSelect: () => this.openTask(task, menu.anchor),
            })
        }
        if (!selecting && task.parent_id) {
            items.push({
                label: 'Retirer du parent',
                icon: ListIndentDecrease,
                onSelect: () => void this.updateTask(task.id, { parent_id: null }),
            })
        }
        items.push({
            label: deleteIds.length > 1 ? `Supprimer les ${deleteIds.length} tâches` : 'Supprimer',
            icon: Trash2,
            kbd: '⌫',
            danger: true,
            onSelect: () => void this.deleteTasks(deleteIds, 'Supprimer cette tâche ?'),
        })

        return <Menu at={{ x: menu.x, y: menu.y }} onClose={this.closeTaskMenu} items={items} />
    }

    /** Barre en bas de l'écran tant que des tâches sont sélectionnées. */
    private renderSelectionBar(): React.ReactNode {
        const count = this.state.selectedTaskIds.length
        if (count === 0 || this.state.drag || this.state.mobile) return null // Mobile : SelectionActions (renderMobile)
        // Dans une liste intelligente, on ne glisse pas : pas d'astuce
        const canDrag = this.state.selectedTaskIds.some(id => boardWithTask(this.boards(), id) !== undefined)

        return (
            <div className="selection-bar" role="status">
                <span className="selection-count">
                    {count > 1 ? `${count} tâches sélectionnées` : '1 tâche sélectionnée'}
                </span>
                <span className="selection-hint">
                    {canDrag && (count > 1 ? 'Glisse-les pour les déplacer · ' : 'Glisse-la pour la déplacer · ')}
                    Maj+clic : plage · clic droit : menu
                </span>
                <button className="selection-delete" onClick={() => void this.deleteSelection()}>
                    <Trash2 size={14} />
                    Supprimer
                </button>
                <button className="selection-close" onClick={this.clearSelection} title="Tout désélectionner (Échap)" aria-label="Tout désélectionner">
                    <X size={16} />
                </button>
            </div>
        )
    }

    private renderListEditor(): React.ReactNode {
        const editing = this.state.editingList
        const list = editing ? this.state.lists.find(l => l.id === editing.id) : undefined
        if (!editing || !list) return null

        return (
            <ListEditPopover
                key={list.id}
                list={list}
                folders={this.state.folders}
                anchor={editing.anchor}
                onUpdate={changes => void this.updateList(list.id, changes)}
                onDelete={() => void this.deleteList(list)}
                onClose={() => this.setState({ editingList: null })}
            />
        )
    }

    private renderPopover(): React.ReactNode {
        const open = this.state.openTask
        if (!open) return null

        // La tâche vient d'une liste affichée, ou d'une liste intelligente
        const board = boardWithTask(this.boards(), open.id)
        const due = this.state.panes.flatMap(pane => pane.due ?? []).find(t => t.id === open.id)
        const task = board ? findTask(board, open.id) : due
        if (!task) return null

        // Depuis une liste intelligente, on ne connaît que le groupe de la tâche (pas toute sa liste)
        const groups = board
            ? board.groups
            : [{ id: task.group_id, list_id: due!.list.id, name: due!.group_name, position: 0 }]
        // Sous-tâches : connues seulement dans une liste ouverte (null = on ne les montre pas)
        const subtasks = board ? subtasksOf(board, task.id) : null
        const parent = board && task.parent_id ? findTask(board, task.parent_id) : undefined
        const parentTitle = board ? parent?.title ?? null : due!.parent_title

        return (
            <TaskPopover
                key={task.id} // Nouvelle tâche → nouveau composant (repart de son titre et ses notes)
                task={task}
                groups={groups}
                urgencyLevels={this.state.urgencyLevels}
                anchor={open.anchor}
                sheet={this.state.mobile}
                subtasks={subtasks}
                parentTitle={parentTitle}
                onAddSubtask={title => this.createSubtask(task, title)}
                onToggleSubtask={this.toggleTask}
                onOpenSubtask={subtask => this.openTask(subtask, open.anchor)}
                onOpenParent={parent ? () => this.openTask(parent, open.anchor) : undefined}
                onUpdate={changes => this.updateTask(task.id, changes)}
                onDelete={() => void this.deleteTask(task.id)}
                onClose={() => this.setState({ openTask: null })}
            />
        )
    }
}

/** Largeur enregistrée de la barre latérale, ou la largeur par défaut. */
function readSidebarWidth(): number {
    const width = Number(readStorage(SIDEBAR_WIDTH_KEY))
    return width >= SIDEBAR.min && width <= SIDEBAR.max ? width : SIDEBAR.default
}

/** Listes ouvertes lors de la dernière visite (1 ou 2 identifiants). */
function readSavedPanes(): string[] {
    try {
        const saved = JSON.parse(readStorage(PANES_KEY) ?? '[]')
        if (Array.isArray(saved) && saved.every(id => typeof id === 'string')) return saved.slice(0, 2)
    } catch {
        // Valeur abîmée : on l'ignore
    }
    const old = readStorage(OLD_SELECTED_LIST_KEY) // Avant la vue scindée, une seule liste était retenue
    return old ? [old] : []
}

function savePanes(listIds: string[]): void {
    writeStorage(PANES_KEY, JSON.stringify(listIds))
}

// localStorage peut être indisponible (navigation privée, stockage bloqué) : on l'ignore alors.
function readStorage(key: string): string | null {
    try {
        return localStorage.getItem(key)
    } catch {
        return null
    }
}

function writeStorage(key: string, value: string): void {
    try {
        localStorage.setItem(key, value)
    } catch {
        // Pas grave : on ne se souviendra simplement pas de ce réglage
    }
}
