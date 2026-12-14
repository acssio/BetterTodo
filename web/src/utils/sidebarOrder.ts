/**
 * Réordonner la barre latérale en glissant (11-3) : les listes (dans leur groupe de listes
 * ou hors groupe) et les groupes de listes. Fonctions pures, testées dans sidebarOrder.test.ts.
 * Les groupes de listes utilisent groupDropPosition / moveGroupTo de groupOrder.ts.
 */
import { groupDropPosition } from './groupOrder'

/** Ce qui est glissé dans la barre latérale. */
export type SideDragKind = 'list' | 'folder'

/** Ce qui est survolé, et de quel côté. */
export type SideOver =
    | { kind: 'list', id: string, after: boolean } // Avant / après une liste
    | { kind: 'folder', id: string, after: boolean } // En-tête d'un groupe de listes (une liste y entre, à la fin)
    | { kind: 'root' }                             // Titre « Listes » : en tête des listes hors groupe

/** Glisser en cours dans la barre latérale. */
export interface SideDrag {
    kind: SideDragKind
    id: string
    over: SideOver | null
}

/** Ce qu'il faut d'une liste pour la ranger (TodoList en pratique). */
interface Placed {
    id: string
    folder_id: string | null
    position: number
}

/** Place d'une liste : son groupe de listes et sa position, comptée sans elle (comme le serveur). */
export interface ListPlace {
    folderId: string | null
    position: number
}

/** Les listes d'un groupe de listes (null = hors groupe), dans l'ordre d'affichage. */
function listsIn<T extends Placed>(lists: T[], folderId: string | null): T[] {
    return lists.filter(list => list.folder_id === folderId).sort((a, b) => a.position - b.position)
}

/**
 * Où va la liste glissée selon ce qui est survolé :
 *  - une liste : même groupe de listes qu'elle, juste avant ou après ;
 *  - un groupe de listes : à la fin de ses listes ;
 *  - le titre « Listes » : en tête des listes hors groupe.
 */
export function listDropPlace<T extends Placed>(lists: T[], draggedId: string, over: SideOver): ListPlace {
    if (over.kind === 'root') return { folderId: null, position: 0 }
    if (over.kind === 'folder') {
        const count = listsIn(lists, over.id).filter(list => list.id !== draggedId).length
        return { folderId: over.id, position: count }
    }
    const target = lists.find(list => list.id === over.id)
    const folderId = target?.folder_id ?? null
    const ids = listsIn(lists, folderId).map(list => list.id)
    return { folderId, position: groupDropPosition(ids, draggedId, over.id, over.after) }
}

/** La liste est-elle déjà à cette place ? (rien à envoyer au serveur) */
export function sameListPlace<T extends Placed>(lists: T[], listId: string, place: ListPlace): boolean {
    const list = lists.find(l => l.id === listId)
    if (!list || list.folder_id !== place.folderId) return false
    return listsIn(lists, place.folderId).findIndex(l => l.id === listId) === place.position
}

/**
 * Les listes avec celle-ci rangée à sa nouvelle place (écran optimiste) : les listes de son
 * nouveau groupe de listes sont renumérotées 0, 1, 2…, les autres ne changent pas.
 */
export function moveListTo<T extends Placed>(lists: T[], listId: string, place: ListPlace): T[] {
    const moved = lists.find(list => list.id === listId)
    if (!moved) return lists
    const siblings = listsIn(lists, place.folderId).filter(list => list.id !== listId)
    const at = Math.max(0, Math.min(place.position, siblings.length))
    const ordered = [...siblings.slice(0, at), { ...moved, folder_id: place.folderId }, ...siblings.slice(at)]
    const renumbered = new Map(ordered.map((list, position) => [list.id, { ...list, position }]))
    return lists
        .map(list => renumbered.get(list.id) ?? list)
        .sort((a, b) => a.position - b.position) // La barre latérale filtre par groupe de listes : l'ordre suffit
}
