import { describe, expect, it } from 'vitest'
import type { Board, Task } from '../api/types'
import {
    appendTask, boardWithGroup, boardWithTask, clearDoneTasks, countDoneTasks, countOpenTasks, deleteTaskAndSubtasks,
    displayOrder, dropAnchor, findTask, hideDoneTasks, indexInGroup, moveTask, multiMovePositions, placeTask, removeTask,
    replaceTask, setDone, setParent, splitSubtasks, subtaskProgress, subtasksOf, visibleToFullIndex,
} from './board'

/** Crée une tâche minimale pour les tests. */
function task(id: string, groupId: string, done = false): Task {
    return {
        id, group_id: groupId, title: id, notes: '', due_date: null, due_time: null, urgency_id: null,
        parent_id: null, done, done_at: null, position: 0, tags: [], created_at: '', updated_at: '',
    }
}

/** Board de test : groupe g1 = [a, b, c], groupe g2 = [d] */
function makeBoard(): Board {
    return {
        list: {
            id: 'l', folder_id: null, name: 'L', color: '#000000', icon: 'list',
            default_view: 'columns', show_done: true, position: 0, open_tasks: 4,
        },
        groups: [
            { id: 'g1', list_id: 'l', name: 'G1', position: 0, tasks: [task('a', 'g1'), task('b', 'g1'), task('c', 'g1')], subtasks: [] },
            { id: 'g2', list_id: 'l', name: 'G2', position: 1, tasks: [task('d', 'g2', true)], subtasks: [] },
        ],
    }
}

const ids = (board: Board, groupIndex: number) => board.groups[groupIndex].tasks.map(t => t.id)

describe('moveTask', () => {
    it('déplace vers le bas dans le même groupe', () => {
        // a en position 2 : sans a → [b, c], insertion en 2 → [b, c, a]
        expect(ids(moveTask(makeBoard(), 'a', 'g1', 2), 0)).toEqual(['b', 'c', 'a'])
    })

    it('déplace vers le haut dans le même groupe', () => {
        expect(ids(moveTask(makeBoard(), 'c', 'g1', 0), 0)).toEqual(['c', 'a', 'b'])
    })

    it('déplace dans un autre groupe et met à jour group_id', () => {
        const board = moveTask(makeBoard(), 'b', 'g2', 0)
        expect(ids(board, 0)).toEqual(['a', 'c'])
        expect(ids(board, 1)).toEqual(['b', 'd'])
        expect(findTask(board, 'b')?.group_id).toBe('g2')
    })

    it('un index trop grand met à la fin', () => {
        expect(ids(moveTask(makeBoard(), 'a', 'g2', 99), 1)).toEqual(['d', 'a'])
    })

    it('ne modifie pas le board de départ', () => {
        const board = makeBoard()
        moveTask(board, 'a', 'g2', 0)
        expect(ids(board, 0)).toEqual(['a', 'b', 'c'])
    })
})

describe('autres fonctions', () => {
    it('replaceTask garde la place', () => {
        const board = replaceTask(makeBoard(), { ...task('b', 'g1'), title: 'B modifié' })
        expect(board.groups[0].tasks[1].title).toBe('B modifié')
    })

    it('removeTask et appendTask', () => {
        expect(ids(removeTask(makeBoard(), 'b'), 0)).toEqual(['a', 'c'])
        expect(ids(appendTask(makeBoard(), task('e', 'g2')), 1)).toEqual(['d', 'e'])
    })

    it('indexInGroup', () => {
        expect(indexInGroup(makeBoard(), 'c')).toBe(2)
        expect(indexInGroup(makeBoard(), 'inconnue')).toBe(-1)
    })

    it('countOpenTasks ignore les tâches faites', () => {
        expect(countOpenTasks(makeBoard())).toBe(3)
    })
})

describe('tâches faites masquées', () => {
    // a, x (faite), b, y (faite), c
    const tasks = [task('a', 'g'), task('x', 'g', true), task('b', 'g'), task('y', 'g', true), task('c', 'g')]

    it('hideDoneTasks et countDoneTasks', () => {
        expect(ids(hideDoneTasks(makeBoard()), 1)).toEqual([])
        expect(countDoneTasks(makeBoard())).toBe(1)
    })

    it('convertit un index visible en index réel', () => {
        // On déplace c. Visibles sans c : [a, b] ; toutes sans c : [a, x, b, y]
        expect(visibleToFullIndex(tasks, 'c', 0)).toBe(0) // avant a
        expect(visibleToFullIndex(tasks, 'c', 1)).toBe(2) // avant b (donc après x)
        expect(visibleToFullIndex(tasks, 'c', 2)).toBe(3) // après b (avant y)
    })

    it('groupe sans tâche visible : en tête', () => {
        expect(visibleToFullIndex([task('x', 'g', true)], 'z', 0)).toBe(0)
    })
})

describe('vue scindée : placeTask entre deux boards', () => {
    // Deuxième board : liste m, groupe h = [e]
    function otherBoard(): Board {
        const board = makeBoard()
        return {
            list: { ...board.list, id: 'm' },
            groups: [{ id: 'h', list_id: 'm', name: 'H', position: 0, tasks: [task('e', 'h')], subtasks: [] }],
        }
    }

    it('retire la tâche du board source et l\'insère dans le board cible', () => {
        const source = makeBoard()
        const moving = findTask(source, 'b')!
        const newSource = placeTask(source, moving, 'h', 0)
        const newTarget = placeTask(otherBoard(), moving, 'h', 0)

        expect(ids(newSource, 0)).toEqual(['a', 'c'])
        expect(ids(newTarget, 0)).toEqual(['b', 'e'])
        expect(findTask(newTarget, 'b')?.group_id).toBe('h')
    })

    it('boardWithGroup et boardWithTask', () => {
        const boards = [makeBoard(), otherBoard()]
        expect(boardWithGroup(boards, 'h')?.list.id).toBe('m')
        expect(boardWithTask(boards, 'a')?.list.id).toBe('l')
        expect(boardWithTask(boards, 'zz')).toBeUndefined()
    })
})

describe('déplacer plusieurs tâches', () => {
    it('trouve la tâche qui suivra le dépôt', () => {
        const tasks = [task('a', 'g'), task('b', 'g'), task('c', 'g')]
        expect(dropAnchor(tasks, ['a'], 0, true)).toBe('b')     // [b, c] : avant b
        expect(dropAnchor(tasks, ['a', 'c'], 1, true)).toBe(null) // [b] : à la fin
        expect(dropAnchor([], ['x'], 0, true)).toBe(null)          // Groupe vide
    })

    it('se place après la dernière tâche visible quand les faites sont masquées', () => {
        const tasks = [task('a', 'g'), task('x', 'g', true), task('b', 'g'), task('y', 'g', true)]
        expect(dropAnchor(tasks, ['m'], 2, false)).toBe('y') // Après b, avant y (masquée)
        expect(dropAnchor([task('x', 'g', true)], ['m'], 0, false)).toBe('x') // Rien de visible : en tête
    })

    it('calcule les positions une par une', () => {
        // Deux tâches d'un autre groupe, déposées avant b dans [a, b, c]
        expect(multiMovePositions(['a', 'b', 'c'], ['m', 'n'], 'b')).toEqual([1, 2])
        // À la fin
        expect(multiMovePositions(['a'], ['m', 'n'], null)).toEqual([1, 2])
    })

    it('gère des tâches qui sont déjà dans le groupe cible', () => {
        // [a, b, c, d] : on dépose d puis a avant c → [b, d, a, c]
        const positions = multiMovePositions(['a', 'b', 'c', 'd'], ['d', 'a'], 'c')
        expect(positions).toEqual([2, 2])
        // Rejoue comme l'API (position comptée sans la tâche) pour vérifier l'ordre final
        let order = ['a', 'b', 'c', 'd']
        ;['d', 'a'].forEach((id, i) => {
            order = order.filter(x => x !== id)
            order.splice(positions[i], 0, id)
        })
        expect(order).toEqual(['b', 'd', 'a', 'c'])
    })
})

// =============================================================================
// Sous-tâches (étape 9-2)
// =============================================================================

/** Sous-tâche de test. */
function sub(id: string, parentId: string, groupId = 'g1', done = false): Task {
    return { ...task(id, groupId, done), parent_id: parentId }
}

/** g1 = [a (sous-tâches a1, a2 faite), b, c] ; g2 = [d (faite, sous-tâche d1 pas faite)] */
function makeSubBoard(): Board {
    const board = makeBoard()
    board.groups[0].subtasks = [sub('a1', 'a'), sub('a2', 'a', 'g1', true)]
    board.groups[1].subtasks = [sub('d1', 'd', 'g2')]
    return board
}

const subIds = (board: Board, groupIndex: number) => board.groups[groupIndex].subtasks.map(t => t.id)

describe('splitSubtasks', () => {
    it('range les sous-tâches de l\'API à part, dans l\'ordre', () => {
        const board = makeBoard()
        board.groups[0].tasks = [sub('a1', 'a'), task('a', 'g1'), sub('a2', 'a'), task('b', 'g1')]
        const split = splitSubtasks(board)
        expect(ids(split, 0)).toEqual(['a', 'b'])
        expect(subIds(split, 0)).toEqual(['a1', 'a2'])
        expect(subIds(split, 1)).toEqual([])
    })
})

describe('sous-tâches : lecture', () => {
    it('findTask trouve aussi une sous-tâche', () => {
        expect(findTask(makeSubBoard(), 'a2')?.parent_id).toBe('a')
    })

    it('subtasksOf et subtaskProgress', () => {
        const children = subtasksOf(makeSubBoard(), 'a')
        expect(children.map(t => t.id)).toEqual(['a1', 'a2'])
        expect(subtaskProgress(children)).toEqual({ done: 1, total: 2 })
        expect(subtaskProgress([])).toEqual({ done: 0, total: 0 })
    })

    it('displayOrder : chaque tâche suivie de ses sous-tâches', () => {
        expect(displayOrder(makeSubBoard(), true)).toEqual(['a', 'a1', 'a2', 'b', 'c', 'd', 'd1'])
        expect(displayOrder(makeSubBoard(), true, ['a'])).toEqual(['a', 'b', 'c', 'd', 'd1']) // a repliée
    })

    it('displayOrder sans les faites : ni a2, ni d et sa sous-tâche', () => {
        expect(displayOrder(makeSubBoard(), false)).toEqual(['a', 'a1', 'b', 'c'])
    })

    it('countOpenTasks compte les sous-tâches à faire', () => {
        expect(countOpenTasks(makeSubBoard())).toBe(5) // a, b, c, a1, d1
    })
})

describe('sous-tâches : modifications', () => {
    it('appendTask range une sous-tâche avec ses sœurs', () => {
        const board = appendTask(makeSubBoard(), sub('a3', 'a'))
        expect(subIds(board, 0)).toEqual(['a1', 'a2', 'a3'])
        expect(ids(board, 0)).toEqual(['a', 'b', 'c'])
    })

    it('replaceTask remplace une sous-tâche sur place', () => {
        const board = replaceTask(makeSubBoard(), { ...sub('a1', 'a'), title: 'Nouveau' })
        expect(findTask(board, 'a1')?.title).toBe('Nouveau')
        expect(subIds(board, 0)).toEqual(['a1', 'a2'])
    })

    it('replaceTask range une tâche dont le parent a changé', () => {
        const board = replaceTask(makeSubBoard(), sub('b', 'a'))
        expect(ids(board, 0)).toEqual(['a', 'c'])
        expect(subIds(board, 0)).toEqual(['a1', 'a2', 'b'])
    })

    it('deleteTaskAndSubtasks emporte les sous-tâches, removeTask non', () => {
        expect(subIds(deleteTaskAndSubtasks(makeSubBoard(), 'a'), 0)).toEqual([])
        expect(subIds(removeTask(makeSubBoard(), 'a'), 0)).toEqual(['a1', 'a2'])
    })

    it('setDone : cocher coche les sous-tâches, décocher non', () => {
        const checked = setDone(makeSubBoard(), 'a', true)
        expect(subtasksOf(checked, 'a').map(t => t.done)).toEqual([true, true])
        const unchecked = setDone(checked, 'a', false)
        expect(findTask(unchecked, 'a')?.done).toBe(false)
        expect(subtasksOf(unchecked, 'a').map(t => t.done)).toEqual([true, true])
    })

    it('setParent : devenir une sous-tâche, dans le groupe du parent', () => {
        const board = setParent(makeSubBoard(), 'c', 'a')
        expect(ids(board, 0)).toEqual(['a', 'b'])
        expect(findTask(board, 'c')).toMatchObject({ parent_id: 'a', group_id: 'g1' })
        expect(subIds(board, 0)).toEqual(['a1', 'a2', 'c'])
    })

    it('setParent(null) : sortir du parent, à la fin du groupe', () => {
        const board = setParent(makeSubBoard(), 'a1', null)
        expect(ids(board, 0)).toEqual(['a', 'b', 'c', 'a1'])
        expect(subIds(board, 0)).toEqual(['a2'])
    })

    it('moveTask : une tâche emmène ses sous-tâches dans l\'autre groupe', () => {
        const board = moveTask(makeSubBoard(), 'a', 'g2', 0)
        expect(ids(board, 1)).toEqual(['a', 'd'])
        expect(subIds(board, 0)).toEqual([])
        expect(subIds(board, 1)).toEqual(['d1', 'a1', 'a2'])
        expect(findTask(board, 'a1')?.group_id).toBe('g2')
    })

    it('placeTask : une sous-tâche déplacée devient une tâche normale', () => {
        const board = placeTask(makeSubBoard(), sub('a1', 'a'), 'g2', 1)
        expect(ids(board, 1)).toEqual(['d', 'a1'])
        expect(findTask(board, 'a1')?.parent_id).toBe(null)
        expect(subIds(board, 0)).toEqual(['a2'])
    })

    it('placeTask : les sous-tâches données suivent leur parent', () => {
        const board = makeSubBoard()
        const moved = placeTask(board, findTask(board, 'a')!, 'g2', 0, subtasksOf(board, 'a'))
        expect(subIds(moved, 1)).toEqual(['d1', 'a1', 'a2'])
    })

    it('placeTask avec parentId : devient une sous-tâche, à l\'index parmi ses sœurs', () => {
        const board = makeSubBoard()
        const first = placeTask(board, findTask(board, 'c')!, 'g1', 0, [], 'a')
        expect(subIds(first, 0)).toEqual(['c', 'a1', 'a2'])
        expect(ids(first, 0)).toEqual(['a', 'b'])
        expect(findTask(first, 'c')).toMatchObject({ parent_id: 'a', group_id: 'g1' })
        expect(subIds(placeTask(board, findTask(board, 'c')!, 'g1', 1, [], 'a'), 0)).toEqual(['a1', 'c', 'a2'])
        expect(subIds(placeTask(board, findTask(board, 'c')!, 'g1', 9, [], 'a'), 0)).toEqual(['a1', 'a2', 'c'])
    })

    it('placeTask avec parentId : en tête des sous-tâches d\'une tâche d\'un autre groupe', () => {
        const board = makeSubBoard()
        const moved = placeTask(board, findTask(board, 'b')!, 'g2', 0, [], 'd')
        expect(subIds(moved, 1)).toEqual(['b', 'd1']) // Index 0 : avant d1
        expect(ids(moved, 0)).toEqual(['a', 'c'])
    })

    it('clearDoneTasks : les faites et toutes les sous-tâches d\'une tâche faite', () => {
        const board = clearDoneTasks(makeSubBoard())
        expect(ids(board, 1)).toEqual([])
        expect(subIds(board, 1)).toEqual([]) // d1 part avec d, même pas faite
        expect(subIds(board, 0)).toEqual(['a1']) // a2 faite
        expect(countDoneTasks(makeSubBoard())).toBe(3) // d, d1, a2
    })

    it('hideDoneTasks ne filtre que les tâches normales', () => {
        const board = hideDoneTasks(makeSubBoard())
        expect(ids(board, 1)).toEqual([])
        expect(subIds(board, 0)).toEqual(['a1', 'a2'])
    })
})
