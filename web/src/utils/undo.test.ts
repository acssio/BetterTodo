import { describe, expect, it } from 'vitest'
import type { Task } from '../api/types'
import { UndoHistory, changedFields, restoreChanges, restoreOrder, tasksLabel, type UndoEntry } from './undo'

const entry = (label: string, mergeKey?: string): UndoEntry => ({
    label, mergeKey, undo: async () => {}, redo: async () => {},
})

describe('UndoHistory', () => {
    it('annule puis rétablit dans l\'ordre inverse', () => {
        const history = new UndoHistory()
        history.push(entry('A'), 0)
        history.push(entry('B'), 10_000)
        expect(history.takeUndo()?.label).toBe('B')
        expect(history.takeUndo()?.label).toBe('A')
        expect(history.takeUndo()).toBeNull()
        expect(history.takeRedo()?.label).toBe('A')
        expect(history.takeRedo()?.label).toBe('B')
        expect(history.takeRedo()).toBeNull()
    })
    it('une nouvelle action vide « à rétablir »', () => {
        const history = new UndoHistory()
        history.push(entry('A'), 0)
        history.takeUndo()
        history.push(entry('B'), 10_000)
        expect(history.takeRedo()).toBeNull()
    })
    it('regroupe les frappes rapprochées : garde le premier undo, prend le dernier redo', () => {
        const history = new UndoHistory()
        const first = entry('notes 1', 'notes:t1')
        const second = entry('notes 2', 'notes:t1')
        history.push(first, 0)
        history.push(second, 1000)
        const merged = history.takeUndo()
        expect(merged?.undo).toBe(first.undo)
        expect(merged?.redo).toBe(second.redo)
        expect(history.takeUndo()).toBeNull()
    })
    it('ne regroupe pas après le délai, ni avec une autre clé', () => {
        const history = new UndoHistory(100, 3000)
        history.push(entry('a', 'k'), 0)
        history.push(entry('b', 'k'), 5000)
        history.push(entry('c', 'autre'), 5100)
        expect([history.takeUndo()?.label, history.takeUndo()?.label, history.takeUndo()?.label]).toEqual(['c', 'b', 'a'])
    })
    it('oublie les plus anciennes au-delà de la limite', () => {
        const history = new UndoHistory(2)
        history.push(entry('A'), 0)
        history.push(entry('B'), 10_000)
        history.push(entry('C'), 20_000)
        expect([history.takeUndo()?.label, history.takeUndo()?.label, history.takeUndo()]).toEqual(['C', 'B', null])
    })
})

const task = (id: string, extra: Partial<Task> = {}): Task => ({
    id, group_id: 'g', parent_id: null, title: id, notes: '', due_date: null, due_time: null, urgency_id: null,
    done: false, done_at: null, position: 0, tags: [], created_at: '', updated_at: '', ...extra,
})

describe('restoreChanges', () => {
    it('seulement les champs modifiés', () => {
        expect(restoreChanges(task('a', { title: 'Avant' }), ['title'])).toEqual({ title: 'Avant' })
    })
    it("l'échéance revient avec son heure", () => {
        const before = task('a', { due_date: '2026-12-14', due_time: '09:30' })
        expect(restoreChanges(before, ['due_date'])).toEqual({ due_date: '2026-12-14', due_time: '09:30' })
    })
    it('déplacement : groupe, parent et position', () => {
        expect(restoreChanges(task('a', { position: 2 }), ['group_id'])).toEqual({ group_id: 'g', parent_id: null, position: 2 })
    })
    it("sous-tâche : pas de groupe (c'est celui du parent)", () => {
        expect(restoreChanges(task('a', { parent_id: 'p', position: 1 }), ['parent_id'])).toEqual({ parent_id: 'p', position: 1 })
    })
    it('les tags sont copiés', () => {
        const before = task('a', { tags: ['maison'] })
        const changes = restoreChanges(before, ['tags'])
        expect(changes.tags).toEqual(['maison'])
        expect(changes.tags).not.toBe(before.tags)
    })
})

describe('changedFields / restoreOrder / tasksLabel', () => {
    it('champs présents seulement', () => {
        expect(changedFields({ title: 'x', due_date: null, notes: undefined })).toEqual(['title', 'due_date'])
    })
    it('tâches normales puis sous-tâches, par position', () => {
        const tasks = [task('s', { parent_id: 'b', position: 0 }), task('b', { position: 1 }), task('a', { position: 0 })]
        expect(restoreOrder(tasks).map(t => t.id)).toEqual(['a', 'b', 's'])
    })
    it('libellés', () => {
        expect(tasksLabel('Supprimer', 1)).toBe('Supprimer la tâche')
        expect(tasksLabel('Déplacer', 3)).toBe('Déplacer 3 tâches')
    })
})
