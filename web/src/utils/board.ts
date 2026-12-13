// =============================================================================
// Fonctions de modification du board, SANS effet de bord : elles renvoient un
// nouveau board au lieu de modifier l'ancien (React ne voit un changement d'état
// que si l'objet change). Testées dans board.test.ts.
//
// Sous-tâches (9-2) : chaque groupe a ses tâches normales dans tasks, et ses
// sous-tâches à part dans subtasks. Ainsi tout ce qui compte des positions
// (glisser-déposer, sélection) ne voit que les tâches normales, comme l'API.
// =============================================================================

import type { Board, BoardGroup, Task } from '../api/types'

/** Range les sous-tâches envoyées par l'API (toutes dans tasks) à part, dans subtasks. */
export function splitSubtasks(board: Board): Board {
    return mapGroups(board, group => ({
        ...group,
        tasks: group.tasks.filter(t => t.parent_id === null),
        subtasks: group.tasks.filter(t => t.parent_id !== null),
    }))
}

/** Cherche une tâche (ou une sous-tâche) dans tous les groupes. */
export function findTask(board: Board, taskId: string): Task | undefined {
    for (const group of board.groups) {
        const task = group.tasks.find(t => t.id === taskId) ?? group.subtasks.find(t => t.id === taskId)
        if (task) return task
    }
    return undefined
}

/** Les sous-tâches d'une tâche, dans l'ordre (faites comprises). */
export function subtasksOf(board: Board, parentId: string): Task[] {
    return board.groups.flatMap(group => group.subtasks.filter(t => t.parent_id === parentId))
}

/** Avancement des sous-tâches d'une tâche : faites / total (total = 0 : pas de sous-tâche). */
export function subtaskProgress(subtasks: Task[]): { done: number, total: number } {
    return { done: subtasks.filter(t => t.done).length, total: subtasks.length }
}

/**
 * Ordre de l'écran (sélection au Maj+clic, « Tout ») : chaque tâche normale suivie de ses
 * sous-tâches, groupe par groupe. Sans showDone, les tâches faites (et les sous-tâches d'une
 * tâche faite) sont absentes, comme à l'écran. Les sous-tâches des tâches de collapsed
 * (repliées, 9-6) aussi.
 */
export function displayOrder(board: Board, showDone: boolean, collapsed: string[] = []): string[] {
    return board.groups.flatMap(group => group.tasks
        .filter(task => showDone || !task.done)
        .flatMap(task => (collapsed.includes(task.id) ? [task] : [
            task, ...group.subtasks.filter(t => t.parent_id === task.id && (showDone || !t.done)),
        ]))
        .map(task => task.id))
}

/** Applique fn à chaque groupe et renvoie un nouveau board. */
function mapGroups(board: Board, fn: (group: BoardGroup) => BoardGroup): Board {
    return { ...board, groups: board.groups.map(fn) }
}

/**
 * Remplace une tâche (même id) par sa nouvelle version, sans changer sa place.
 * Si elle a changé de parent (réponse de l'API), elle est rangée à la fin de ses nouvelles voisines.
 */
export function replaceTask(board: Board, task: Task): Board {
    const current = findTask(board, task.id)
    if (current && current.parent_id !== task.parent_id) {
        return appendTask(removeTask(board, task.id), task)
    }
    return mapGroups(board, group => ({
        ...group,
        tasks: group.tasks.map(t => (t.id === task.id ? task : t)),
        subtasks: group.subtasks.map(t => (t.id === task.id ? task : t)),
    }))
}

/** Enlève une tâche du board (ses sous-tâches restent : voir deleteTaskAndSubtasks). */
export function removeTask(board: Board, taskId: string): Board {
    return mapGroups(board, group => ({
        ...group,
        tasks: group.tasks.filter(t => t.id !== taskId),
        subtasks: group.subtasks.filter(t => t.id !== taskId),
    }))
}

/** Tâche supprimée : ses sous-tâches partent avec elle (comme sur le serveur). */
export function deleteTaskAndSubtasks(board: Board, taskId: string): Board {
    return mapGroups(board, group => ({
        ...group,
        tasks: group.tasks.filter(t => t.id !== taskId),
        subtasks: group.subtasks.filter(t => t.id !== taskId && t.parent_id !== taskId),
    }))
}

/** Ajoute une tâche à la fin de son groupe (task.group_id), ou de ses sous-tâches sœurs si elle a un parent. */
export function appendTask(board: Board, task: Task): Board {
    return mapGroups(board, group => {
        if (group.id !== task.group_id) return group
        return task.parent_id === null
            ? { ...group, tasks: [...group.tasks, task] }
            : { ...group, subtasks: [...group.subtasks, task] }
    })
}

/**
 * Coche ou décoche une tâche. Cocher une tâche coche aussi ses sous-tâches (comme le serveur) ;
 * décocher ne touche pas aux sous-tâches.
 */
export function setDone(board: Board, taskId: string, done: boolean): Board {
    const update = (t: Task): Task => (t.id === taskId || (done && t.parent_id === taskId) ? { ...t, done } : t)
    return mapGroups(board, group => ({ ...group, tasks: group.tasks.map(update), subtasks: group.subtasks.map(update) }))
}

/**
 * Change le parent d'une tâche (null = en sortir) : elle va à la fin de ses nouvelles voisines,
 * dans le groupe du parent. Le parent doit être dans ce board.
 */
export function setParent(board: Board, taskId: string, parentId: string | null): Board {
    const task = findTask(board, taskId)
    const parent = parentId === null ? undefined : findTask(board, parentId)
    if (!task || (parentId !== null && !parent)) return board
    const groupId = parent ? parent.group_id : task.group_id
    return appendTask(removeTask(board, taskId), { ...task, parent_id: parentId, group_id: groupId })
}

/** Sous-tâches qui suivent leur parent dans groupId (enlevées de leur groupe, ajoutées à la fin de groupId). */
function moveSubtasks(board: Board, children: Task[], groupId: string): Board {
    const ids = children.map(t => t.id)
    return mapGroups(board, group => {
        const subtasks = group.subtasks.filter(t => !ids.includes(t.id))
        if (group.id === groupId) subtasks.push(...children.map(t => ({ ...t, group_id: groupId })))
        return { ...group, subtasks }
    })
}

/**
 * Déplace une tâche dans groupId, à l'index donné (compté SANS la tâche déplacée,
 * comme le fait l'API). Un index trop grand la met à la fin.
 */
export function moveTask(board: Board, taskId: string, groupId: string, index: number): Board {
    const task = findTask(board, taskId)
    if (!task) return board

    // Comme le serveur : une sous-tâche envoyée ailleurs devient une tâche normale,
    // une tâche normale emmène ses sous-tâches
    const moved: Task = { ...task, group_id: groupId, parent_id: groupId === task.group_id ? task.parent_id : null }
    if (moved.parent_id !== null) return board // Sous-tâche restée dans son groupe : rien à faire ici
    const without = moveSubtasks(removeTask(board, taskId), subtasksOf(board, taskId), groupId)

    return mapGroups(without, group => {
        if (group.id !== groupId) return group
        const tasks = [...group.tasks]
        tasks.splice(Math.max(0, Math.min(index, tasks.length)), 0, moved)
        return { ...group, tasks }
    })
}

/** Index actuel d'une tâche dans son groupe, ou -1. */
export function indexInGroup(board: Board, taskId: string): number {
    for (const group of board.groups) {
        const index = group.tasks.findIndex(t => t.id === taskId)
        if (index !== -1) return index
    }
    return -1
}

/** Nombre de tâches (sous-tâches comprises) pas encore faites dans tout le board, comme open_tasks de l'API. */
export function countOpenTasks(board: Board): number {
    return board.groups.reduce((sum, group) => sum + [...group.tasks, ...group.subtasks].filter(t => !t.done).length, 0)
}

/** Nombre de tâches qu'emporte « vider les faites » : les faites, et toutes les sous-tâches d'une tâche faite. */
export function countDoneTasks(board: Board): number {
    const count = (b: Board) => b.groups.reduce((sum, group) => sum + group.tasks.length + group.subtasks.length, 0)
    return count(board) - count(clearDoneTasks(board))
}

/** « Vider les faites » : enlève les tâches faites et les sous-tâches d'une tâche faite (comme le serveur). */
export function clearDoneTasks(board: Board): Board {
    return mapGroups(board, group => {
        const doneIds = group.tasks.filter(t => t.done).map(t => t.id)
        return {
            ...group,
            tasks: group.tasks.filter(t => !t.done),
            subtasks: group.subtasks.filter(t => !t.done && !doneIds.includes(t.parent_id ?? '')),
        }
    })
}

/**
 * Board sans les tâches faites (affichage quand la liste les masque). Seules les tâches normales
 * sont filtrées : les vues cachent elles-mêmes les sous-tâches faites, et gardent toutes les
 * sous-tâches pour le compteur « 1/3 ».
 */
export function hideDoneTasks(board: Board): Board {
    return mapGroups(board, group => ({ ...group, tasks: group.tasks.filter(t => !t.done) }))
}

/**
 * Quand les tâches faites sont masquées, l'index de dépôt est compté parmi les tâches
 * VISIBLES, mais l'API attend un index parmi TOUTES les tâches du groupe (sans la tâche
 * déplacée). Cette fonction fait la conversion.
 *
 * Exemple : [A, x, B] (x faite, masquée), on dépose C en position visible 1 (avant B)
 * → index réel 2 (après x, avant B).
 */
export function visibleToFullIndex(tasks: Task[], movedId: string, visibleIndex: number): number {
    const others = tasks.filter(t => t.id !== movedId)
    const visible = others.filter(t => !t.done)

    if (visibleIndex < visible.length) {
        return others.indexOf(visible[visibleIndex]) // Juste avant la tâche visible visée
    }
    if (visible.length === 0) {
        return 0 // Aucune tâche visible : en tête
    }
    return others.indexOf(visible[visible.length - 1]) + 1 // Juste après la dernière visible
}

/**
 * Place la tâche dans le groupe groupId, à l'index donné (compté sans la tâche).
 * Contrairement à moveTask, la tâche peut venir d'un AUTRE board (vue scindée) :
 *   - si ce board contient la tâche, elle en est retirée ;
 *   - si ce board contient le groupe, elle y est insérée.
 * On appelle donc cette fonction sur chaque board affiché.
 * children : ses sous-tâches (cherchées dans tous les boards), qui la suivent dans groupId.
 * parentId (9-3) : null = parmi les tâches normales ; sinon elle devient une sous-tâche de parentId,
 * et index est compté parmi les sous-tâches de ce parent.
 */
export function placeTask(
    board: Board, task: Task, groupId: string, index: number, children: Task[] = [], parentId: string | null = null,
): Board {
    const moved: Task = { ...task, group_id: groupId, parent_id: parentId }
    const without = moveSubtasks(removeTask(board, task.id), children, groupId) // Ses sous-tâches la suivent
    return mapGroups(without, group => {
        if (group.id !== groupId) return group
        if (parentId === null) {
            const tasks = [...group.tasks]
            tasks.splice(Math.max(0, Math.min(index, tasks.length)), 0, moved)
            return { ...group, tasks }
        }
        // Parmi les sous-tâches de parentId : avant la sœur n° index, ou juste après la dernière
        const subtasks = [...group.subtasks]
        const sisters = subtasks.filter(t => t.parent_id === parentId)
        const before = sisters[Math.max(0, index)]
        const at = before ? subtasks.indexOf(before)
            : sisters.length > 0 ? subtasks.indexOf(sisters[sisters.length - 1]) + 1 : subtasks.length
        subtasks.splice(at, 0, moved)
        return { ...group, subtasks }
    })
}

/** Le board (parmi plusieurs) qui contient le groupe, ou undefined. */
export function boardWithGroup(boards: Board[], groupId: string): Board | undefined {
    return boards.find(board => board.groups.some(group => group.id === groupId))
}

/** Le board (parmi plusieurs) qui contient la tâche, ou undefined. */
export function boardWithTask(boards: Board[], taskId: string): Board | undefined {
    return boards.find(board => findTask(board, taskId) !== undefined)
}

/**
 * Plusieurs tâches déposées dans un groupe : la tâche qui restera juste APRÈS elles
 * (null = elles vont à la fin du groupe).
 * visibleIndex est compté parmi les tâches affichées, sans les tâches déplacées.
 * Si les tâches faites sont masquées (showDone = false), on se place juste après la
 * dernière tâche visible, comme visibleToFullIndex.
 */
export function dropAnchor(tasks: Task[], movedIds: string[], visibleIndex: number, showDone: boolean): string | null {
    const others = tasks.filter(t => !movedIds.includes(t.id))
    const visible = showDone ? others : others.filter(t => !t.done)

    if (visibleIndex < visible.length) return visible[visibleIndex].id
    if (visible.length === 0) return others[0]?.id ?? null // Aucune tâche visible : en tête
    return others[others.indexOf(visible[visible.length - 1]) + 1]?.id ?? null
}

/**
 * Positions à envoyer à l'API pour déplacer les tâches UNE PAR UNE, dans l'ordre de movedIds,
 * juste avant beforeId (null = à la fin). groupTaskIds : les tâches actuelles du groupe cible.
 *
 * L'API compte la position SANS la tâche déplacée. Comme les tâches arrivent l'une après
 * l'autre, on rejoue les déplacements sur une copie pour connaître la position de chacune.
 */
export function multiMovePositions(groupTaskIds: string[], movedIds: string[], beforeId: string | null): number[] {
    let current = [...groupTaskIds]
    const positions: number[] = []
    for (const id of movedIds) {
        current = current.filter(other => other !== id) // Sans elle (si elle était déjà dans ce groupe)
        const position = beforeId === null ? current.length : current.indexOf(beforeId)
        current.splice(position, 0, id)
        positions.push(position)
    }
    return positions
}
