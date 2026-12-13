import { describe, expect, it } from 'vitest'
import { groupDropPosition, moveGroupTo } from './groupOrder'

const ids = ['a', 'b', 'c', 'd']

describe('groupDropPosition', () => {
    it('avant le premier groupe', () => {
        expect(groupDropPosition(ids, 'c', 'a', false)).toBe(0)
    })
    it('après le dernier groupe', () => {
        expect(groupDropPosition(ids, 'a', 'd', true)).toBe(3)
    })
    it('vers la droite : après le groupe survolé, compté sans le groupe glissé', () => {
        expect(groupDropPosition(ids, 'a', 'c', true)).toBe(2)
    })
    it('juste à côté : ne bouge pas', () => {
        expect(groupDropPosition(ids, 'b', 'a', true)).toBe(1)
        expect(groupDropPosition(ids, 'b', 'c', false)).toBe(1)
    })
    it('groupe inconnu : reste en place', () => {
        expect(groupDropPosition(ids, 'b', 'z', false)).toBe(1)
    })
})

describe('moveGroupTo', () => {
    const groups = ids.map(id => ({ id }))
    const order = (list: { id: string }[]) => list.map(group => group.id).join('')

    it('déplace en tête', () => {
        expect(order(moveGroupTo(groups, 'c', 0))).toBe('cabd')
    })
    it('déplace à la fin (position trop grande ramenée à la fin)', () => {
        expect(order(moveGroupTo(groups, 'a', 99))).toBe('bcda')
    })
    it('groupe inconnu : rien ne change', () => {
        expect(moveGroupTo(groups, 'z', 0)).toBe(groups)
    })
})
