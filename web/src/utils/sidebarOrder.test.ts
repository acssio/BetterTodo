import { describe, expect, it } from 'vitest'
import { currentIndex, folderDropPosition, listDropPlace, moveFolderTo, moveListTo, sameListPlace, topLevel } from './sidebarOrder'

// Premier niveau : a, F (groupe de listes : c, d, e), b, G (vide)
const lists = [
    { id: 'a', folder_id: null, position: 0 },
    { id: 'b', folder_id: null, position: 2 },
    { id: 'c', folder_id: 'F', position: 0 },
    { id: 'd', folder_id: 'F', position: 1 },
    { id: 'e', folder_id: 'F', position: 2 },
]
const folders = [
    { id: 'F', position: 1 },
    { id: 'G', position: 3 },
]
type Lists = typeof lists
type Folders = typeof folders

/** Le premier niveau en texte, ex. « a0 F1 b2 G3 ». */
const top = (all: { lists: Lists, folders: Folders }) =>
    topLevel(all.lists, all.folders).map(item => `${item.item.id}${item.item.position}`).join(' ')
/** Les listes d'un groupe de listes en texte. */
const inside = (all: Lists, folderId: string) =>
    all.filter(l => l.folder_id === folderId).sort((x, y) => x.position - y.position).map(l => `${l.id}${l.position}`).join(' ')

describe('topLevel', () => {
    it('mélange listes hors groupe et groupes de listes par position', () => {
        expect(top({ lists, folders })).toBe('a0 F1 b2 G3')
    })
    it('à égalité (données d\'avant), les listes d\'abord', () => {
        const old = [{ id: 'x', folder_id: null, position: 0 }, { id: 'y', folder_id: null, position: 1 }]
        expect(topLevel(old, [{ id: 'H', position: 0 }]).map(item => item.item.id)).toEqual(['x', 'H', 'y'])
    })
})

describe('listDropPlace', () => {
    it('après une liste du même groupe de listes, comptée sans la liste glissée', () => {
        expect(listDropPlace(lists, folders, 'c', { kind: 'list', id: 'e', after: true })).toEqual({ folderId: 'F', position: 2 })
    })
    it('avant une liste d\'un groupe de listes : on y entre', () => {
        expect(listDropPlace(lists, folders, 'a', { kind: 'list', id: 'd', after: false })).toEqual({ folderId: 'F', position: 1 })
    })
    it('après une liste hors groupe : au premier niveau', () => {
        expect(listDropPlace(lists, folders, 'd', { kind: 'list', id: 'b', after: true })).toEqual({ folderId: null, position: 3 })
    })
    it('avant / après un groupe de listes : au premier niveau, à côté de lui', () => {
        expect(listDropPlace(lists, folders, 'b', { kind: 'folder', id: 'F', after: false })).toEqual({ folderId: null, position: 1 })
        expect(listDropPlace(lists, folders, 'c', { kind: 'folder', id: 'G', after: true })).toEqual({ folderId: null, position: 4 })
    })
    it('sur l\'en-tête d\'un groupe de listes : à la fin de ses listes', () => {
        expect(listDropPlace(lists, folders, 'a', { kind: 'into', id: 'F' })).toEqual({ folderId: 'F', position: 3 })
        expect(listDropPlace(lists, folders, 'c', { kind: 'into', id: 'F' })).toEqual({ folderId: 'F', position: 2 })
    })
    it('titre « Listes » = tout en haut, vide du bas = tout en bas', () => {
        expect(listDropPlace(lists, folders, 'd', { kind: 'root' })).toEqual({ folderId: null, position: 0 })
        expect(listDropPlace(lists, folders, 'a', { kind: 'end' })).toEqual({ folderId: null, position: 3 })
    })
})

describe('folderDropPosition', () => {
    it('avant / après une liste hors groupe', () => {
        expect(folderDropPosition(lists, folders, 'G', { kind: 'list', id: 'a', after: false })).toBe(0)
        expect(folderDropPosition(lists, folders, 'F', { kind: 'list', id: 'b', after: true })).toBe(2)
    })
    it('avant un autre groupe de listes, tout en haut, tout en bas', () => {
        expect(folderDropPosition(lists, folders, 'G', { kind: 'folder', id: 'F', after: false })).toBe(1)
        expect(folderDropPosition(lists, folders, 'G', { kind: 'root' })).toBe(0)
        expect(folderDropPosition(lists, folders, 'F', { kind: 'end' })).toBe(3)
    })
})

describe('sameListPlace / currentIndex', () => {
    it('juste à côté de soi : pas de changement', () => {
        expect(sameListPlace(lists, folders, 'c', listDropPlace(lists, folders, 'c', { kind: 'list', id: 'd', after: false }))).toBe(true)
        expect(sameListPlace(lists, folders, 'b', listDropPlace(lists, folders, 'b', { kind: 'folder', id: 'G', after: false }))).toBe(true)
    })
    it('autre groupe de listes : changement', () => {
        expect(sameListPlace(lists, folders, 'a', { folderId: 'F', position: 0 })).toBe(false)
    })
    it('place actuelle : dans son groupe de listes ou au premier niveau', () => {
        expect(currentIndex(lists, folders, 'd')).toBe(1)
        expect(currentIndex(lists, folders, 'b')).toBe(2)
        expect(currentIndex(lists, folders, 'G')).toBe(3)
    })
})

describe('moveListTo', () => {
    it('dans son groupe de listes : renumérote, le premier niveau ne bouge pas', () => {
        const result = moveListTo(lists, folders, 'c', { folderId: 'F', position: 2 })
        expect(inside(result.lists, 'F')).toBe('d0 e1 c2')
        expect(top(result)).toBe('a0 F1 b2 G3')
    })
    it('entre dans un groupe de listes : le premier niveau garde un trou', () => {
        const result = moveListTo(lists, folders, 'a', { folderId: 'F', position: 1 })
        expect(inside(result.lists, 'F')).toBe('c0 a1 d2 e3')
        expect(top(result)).toBe('F1 b2 G3')
    })
    it('sort d\'un groupe de listes, entre deux groupes de listes', () => {
        const result = moveListTo(lists, folders, 'e', { folderId: null, position: 3 })
        expect(top(result)).toBe('a0 F1 b2 e3 G4')
        expect(inside(result.lists, 'F')).toBe('c0 d1')
    })
})

describe('moveFolderTo', () => {
    it('un groupe de listes tout en haut, puis entre deux listes', () => {
        expect(top(moveFolderTo(lists, folders, 'G', 0))).toBe('G0 a1 F2 b3')
        expect(top(moveFolderTo(lists, folders, 'F', 2))).toBe('a0 b1 F2 G3')
    })
})
