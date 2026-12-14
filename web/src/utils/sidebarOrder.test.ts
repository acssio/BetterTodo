import { describe, expect, it } from 'vitest'
import { listDropPlace, moveListTo, sameListPlace } from './sidebarOrder'

// Hors groupe : a, b ; groupe F : c, d, e
const lists = [
    { id: 'a', folder_id: null, position: 0 },
    { id: 'b', folder_id: null, position: 1 },
    { id: 'c', folder_id: 'F', position: 0 },
    { id: 'd', folder_id: 'F', position: 1 },
    { id: 'e', folder_id: 'F', position: 2 },
]
const order = (all: typeof lists, folderId: string | null) =>
    all.filter(l => l.folder_id === folderId).map(l => `${l.id}${l.position}`).join(' ')

describe('listDropPlace', () => {
    it('après une liste du même groupe, comptée sans la liste glissée', () => {
        expect(listDropPlace(lists, 'c', { kind: 'list', id: 'e', after: true })).toEqual({ folderId: 'F', position: 2 })
    })
    it('avant une liste d\'un autre groupe : on entre dans ce groupe', () => {
        expect(listDropPlace(lists, 'a', { kind: 'list', id: 'd', after: false })).toEqual({ folderId: 'F', position: 1 })
    })
    it('sur un groupe de listes : à la fin de ses listes', () => {
        expect(listDropPlace(lists, 'a', { kind: 'folder', id: 'F', after: false })).toEqual({ folderId: 'F', position: 3 })
        expect(listDropPlace(lists, 'c', { kind: 'folder', id: 'F', after: true })).toEqual({ folderId: 'F', position: 2 })
    })
    it('sur le titre « Listes » : en tête des listes hors groupe', () => {
        expect(listDropPlace(lists, 'd', { kind: 'root' })).toEqual({ folderId: null, position: 0 })
    })
})

describe('sameListPlace', () => {
    it('juste à côté de soi : pas de changement', () => {
        expect(sameListPlace(lists, 'c', listDropPlace(lists, 'c', { kind: 'list', id: 'd', after: false }))).toBe(true)
    })
    it('autre groupe : changement', () => {
        expect(sameListPlace(lists, 'a', { folderId: 'F', position: 0 })).toBe(false)
    })
})

describe('moveListTo', () => {
    it('dans son groupe : renumérote', () => {
        const result = moveListTo(lists, 'c', { folderId: 'F', position: 2 })
        expect(order(result, 'F')).toBe('d0 e1 c2')
        expect(order(result, null)).toBe('a0 b1')
    })
    it('vers un autre groupe : change de groupe, l\'ancien garde son ordre', () => {
        const result = moveListTo(lists, 'a', { folderId: 'F', position: 1 })
        expect(order(result, 'F')).toBe('c0 a1 d2 e3')
        expect(order(result, null)).toBe('b1')
    })
    it('sort d\'un groupe, en tête', () => {
        const result = moveListTo(lists, 'e', { folderId: null, position: 0 })
        expect(order(result, null)).toBe('e0 a1 b2')
    })
})
