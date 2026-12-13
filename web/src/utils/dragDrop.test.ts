import { describe, expect, it } from 'vitest'
import { AT_END, AUTO_SCROLL, autoScrollSpeed, dropPlace, sideEdge, type DropItem } from './dragDrop'

describe('autoScrollSpeed', () => {
    // Zone de 100 à 700 px
    it('ne défile pas au milieu', () => {
        expect(autoScrollSpeed(400, 100, 700)).toBe(0)
        expect(autoScrollSpeed(100 + AUTO_SCROLL.edge, 100, 700)).toBe(0)
    })

    it('remonte près du haut, d\'autant plus vite qu\'on est près du bord', () => {
        const near = autoScrollSpeed(110, 100, 700)
        const far = autoScrollSpeed(150, 100, 700)
        expect(near).toBeLessThan(0)
        expect(far).toBeLessThan(0)
        expect(Math.abs(near)).toBeGreaterThan(Math.abs(far))
    })

    it('descend près du bas', () => {
        expect(autoScrollSpeed(690, 100, 700)).toBeGreaterThan(0)
    })

    it('ne dépasse jamais la vitesse maximale, même hors de la zone', () => {
        expect(autoScrollSpeed(0, 100, 700)).toBe(-AUTO_SCROLL.maxSpeed)
        expect(autoScrollSpeed(900, 100, 700)).toBe(AUTO_SCROLL.maxSpeed)
    })
})

describe('sideEdge', () => {
    it('repère les bords gauche et droit', () => {
        expect(sideEdge(5, 0, 375)).toBe(-1)
        expect(sideEdge(370, 0, 375)).toBe(1)
        expect(sideEdge(180, 0, 375)).toBe(0)
    })
})

describe('dropPlace (sous-tâches, 9-3)', () => {
    // a (0-40), ses sous-tâches a1 (40-80) et a2 (80-120), puis b (120-160) — tâches de 40 px
    const items: DropItem[] = [
        { id: 'a', parentId: null, top: 0, height: 40 },
        { id: 'a1', parentId: 'a', top: 40, height: 40 },
        { id: 'a2', parentId: 'a', top: 80, height: 40 },
        { id: 'b', parentId: null, top: 120, height: 40 },
    ]

    it('haut d\'une tâche normale : juste avant elle', () => {
        expect(dropPlace(items, 5, true)).toEqual({ index: 0, parentId: null })
        expect(dropPlace(items, 125, true)).toEqual({ index: 1, parentId: null })
    })

    it('milieu d\'une tâche normale : à la fin de ses sous-tâches', () => {
        expect(dropPlace(items, 20, true)).toEqual({ index: 2, parentId: 'a' })
        expect(dropPlace(items, 140, true)).toEqual({ index: 0, parentId: 'b' })
    })

    it('bas d\'une tâche suivie de ses sous-tâches : en tête de ses sous-tâches', () => {
        expect(dropPlace(items, 35, true)).toEqual({ index: 0, parentId: 'a' })
    })

    it('bas d\'une tâche sans sous-tâche : continue (avant la suivante ou à la fin)', () => {
        expect(dropPlace(items, 158, true)).toEqual({ index: 2, parentId: null })
    })

    it('entre les sous-tâches : moitié du haut = juste avant', () => {
        expect(dropPlace(items, 50, true)).toEqual({ index: 0, parentId: 'a' })
        expect(dropPlace(items, 90, true)).toEqual({ index: 1, parentId: 'a' })
    })

    it('bas de la dernière sous-tâche : avant la tâche normale suivante', () => {
        expect(dropPlace(items, 115, true)).toEqual({ index: 1, parentId: null })
    })

    it('sans canNest : seulement entre les tâches normales, par moitiés', () => {
        expect(dropPlace(items, 10, false)).toEqual({ index: 0, parentId: null })
        expect(dropPlace(items, 30, false)).toEqual({ index: 1, parentId: null }) // Bas de a : après a
        expect(dropPlace(items, 60, false)).toEqual({ index: 1, parentId: null }) // Sur une sous-tâche : avant b
        expect(dropPlace(items, 150, false)).toEqual({ index: 2, parentId: null })
    })
})

describe('dropPlace et tâche repliée (9-6)', () => {
    // a (0-40) repliée : ses sous-tâches ne sont pas à l'écran ; b (40-80)
    const items: DropItem[] = [
        { id: 'a', parentId: null, top: 0, height: 40, collapsed: true },
        { id: 'b', parentId: null, top: 40, height: 40 },
    ]

    it('le milieu dépose à la fin de ses sous-tâches cachées', () => {
        expect(dropPlace(items, 20, true)).toEqual({ index: AT_END, parentId: 'a' })
    })

    it('le quart du bas dépose après elle (ses sous-tâches ne la suivent pas à l\'écran)', () => {
        expect(dropPlace(items, 38, true)).toEqual({ index: 1, parentId: null })
    })
})
