import { describe, expect, it } from 'vitest'
import { parseCollapsed, toggleCollapsed } from './collapsed'

describe('sous-tâches repliées', () => {
    it('lit la liste enregistrée, et ignore ce qui est abîmé', () => {
        expect(parseCollapsed('["a","b"]')).toEqual(['a', 'b'])
        expect(parseCollapsed(null)).toEqual([])
        expect(parseCollapsed('pas du json')).toEqual([])
        expect(parseCollapsed('{"a":1}')).toEqual([])
        expect(parseCollapsed('["a",3]')).toEqual(['a'])
    })

    it('replie puis rouvre', () => {
        expect(toggleCollapsed([], 'a')).toEqual(['a'])
        expect(toggleCollapsed(['a', 'b'], 'a')).toEqual(['b'])
    })
})
