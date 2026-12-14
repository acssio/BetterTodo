/**
 * Annuler / rétablir (étape 12) : Ctrl+Z / Cmd+Z, Ctrl+Maj+Z / Cmd+Maj+Z (et Ctrl+Y).
 * Classe UndoHistory et fonctions pures, testées dans undo.test.ts.
 *
 * Chaque action annulable laisse une entrée : un libellé (« Déplacer 3 tâches ») et deux
 * fonctions qui refont les appels à l'API dans un sens ou dans l'autre. Workspace les exécute,
 * puis recharge ce qui est affiché.
 */
import type { Task, TaskChanges } from '../api/types'

/** Une action annulable. */
export interface UndoEntry {
    label: string                 // Affiché après coup : « Annulé : … » / « Rétabli : … »
    mergeKey?: string             // Deux entrées de suite avec la même clé, rapprochées, n'en font qu'une
    undo: () => Promise<void>
    redo: () => Promise<void>
}

/**
 * Deux piles : les actions faites (à annuler) et les actions annulées (à rétablir).
 * Une nouvelle action vide la pile « à rétablir », comme dans un éditeur de texte.
 */
export class UndoHistory {
    private _done: UndoEntry[] = []
    private _undone: UndoEntry[] = []
    private _lastPush = 0 // Heure de la dernière entrée (pour regrouper les frappes)
    private readonly _limit: number
    private readonly _mergeMs: number

    /**
     * @param limit   nombre d'actions gardées (les plus anciennes sont oubliées)
     * @param mergeMs délai pendant lequel deux entrées de même mergeKey se regroupent
     */
    constructor(limit = 100, mergeMs = 3000) {
        this._limit = limit
        this._mergeMs = mergeMs
    }

    /** Note une action. Même mergeKey que la précédente, peu après : on garde son undo, on prend le nouveau redo. */
    push(entry: UndoEntry, now = Date.now()): void {
        const last = this._done[this._done.length - 1]
        const merge = last !== undefined && entry.mergeKey !== undefined && last.mergeKey === entry.mergeKey
            && now - this._lastPush < this._mergeMs
        if (merge) {
            this._done[this._done.length - 1] = { ...entry, undo: last.undo }
        } else {
            this._done.push(entry)
            if (this._done.length > this._limit) this._done.shift()
        }
        this._lastPush = now
        this._undone = []
    }

    /** L'action à annuler (passe dans la pile « à rétablir »), ou null. */
    takeUndo(): UndoEntry | null {
        const entry = this._done.pop()
        if (!entry) return null
        this._undone.push(entry)
        this._lastPush = 0 // Une action après une annulation ne se regroupe jamais avec elle
        return entry
    }

    /** L'action à rétablir (repasse dans la pile « à annuler »), ou null. */
    takeRedo(): UndoEntry | null {
        const entry = this._undone.pop()
        if (!entry) return null
        this._done.push(entry)
        this._lastPush = 0
        return entry
    }

    clear(): void {
        this._done = []
        this._undone = []
    }
}

/** Champs d'une tâche qu'on sait remettre. */
export type TaskField = 'title' | 'notes' | 'due_date' | 'due_time' | 'urgency_id' | 'done' | 'tags' | 'group_id' | 'parent_id' | 'position'

/** Les champs d'une modification de tâche (PATCH). */
export function changedFields(changes: TaskChanges): TaskField[] {
    return (Object.keys(changes) as TaskField[]).filter(key => changes[key] !== undefined)
}

/**
 * Le PATCH qui remet ces champs comme dans before. Champs liés, remis ensemble :
 *  - l'échéance et l'heure (enlever la date enlève l'heure) ;
 *  - groupe, parent et position (changer l'un fait bouger la tâche).
 * Le groupe n'est pas envoyé pour une sous-tâche : c'est celui de son parent.
 */
export function restoreChanges(before: Task, fields: TaskField[]): TaskChanges {
    const keys = new Set(fields)
    if (keys.has('due_date') || keys.has('due_time')) {
        keys.add('due_date')
        keys.add('due_time')
    }
    if (keys.has('group_id') || keys.has('parent_id') || keys.has('position')) {
        keys.add('group_id')
        keys.add('parent_id')
        keys.add('position')
    }

    const changes: TaskChanges = {}
    if (keys.has('title')) changes.title = before.title
    if (keys.has('notes')) changes.notes = before.notes
    if (keys.has('due_date')) {
        changes.due_date = before.due_date
        changes.due_time = before.due_time
    }
    if (keys.has('urgency_id')) changes.urgency_id = before.urgency_id
    if (keys.has('done')) changes.done = before.done
    if (keys.has('tags')) changes.tags = [...before.tags]
    if (keys.has('position')) {
        changes.parent_id = before.parent_id
        changes.position = before.position
        if (before.parent_id === null) changes.group_id = before.group_id
    }
    return changes
}

/**
 * L'ordre pour remettre des tâches : les tâches normales d'abord (une sous-tâche a besoin de son
 * parent), puis par position croissante : chacune retrouve sa place, les suivantes se rangent après.
 */
export function restoreOrder<T extends Task>(tasks: T[]): T[] {
    return [...tasks].sort((a, b) => {
        const level = Number(a.parent_id !== null) - Number(b.parent_id !== null)
        return level !== 0 ? level : a.position - b.position
    })
}

/** Libellé court d'une action sur des tâches : « Supprimer la tâche » / « Supprimer 3 tâches ». */
export function tasksLabel(verb: string, count: number): string {
    return count === 1 ? `${verb} la tâche` : `${verb} ${count} tâches`
}
