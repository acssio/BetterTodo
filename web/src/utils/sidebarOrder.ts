/**
 * Réordonner la barre latérale en glissant (11-3) : les listes (dans leur groupe de listes
 * ou hors groupe) et les groupes de listes. Fonctions pures, testées dans sidebarOrder.test.ts.
 *
 * Premier niveau (13-3) : les listes hors groupe et les groupes de listes partagent un seul ordre
 * (positions 0, 1, 2… comptées ensemble, comme sqlTopLevel du serveur). Les listes rangées dans
 * un groupe de listes ont leur propre ordre.
 */
import { groupDropPosition } from './groupOrder'

/** Ce qui est glissé dans la barre latérale. */
export type SideDragKind = 'list' | 'folder'

/** Ce qui est survolé, et de quel côté. */
export type SideOver =
    | { kind: 'list', id: string, after: boolean }   // Avant / après une liste
    | { kind: 'folder', id: string, after: boolean } // Avant / après un groupe de listes (premier niveau)
    | { kind: 'into', id: string }                   // Dans un groupe de listes, à la fin (liste glissée sur son en-tête)
    | { kind: 'root' }                               // Titre « Listes » : tout en haut
    | { kind: 'end' }                                // Le vide sous la dernière : tout en bas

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

/** Ce qu'il faut d'un groupe de listes (Folder en pratique). */
interface FolderPlaced {
    id: string
    position: number
}

/** Un élément du premier niveau : une liste hors groupe ou un groupe de listes. */
export type TopItem<L, F> = { kind: 'list', item: L } | { kind: 'folder', item: F }

/** Place d'une liste : son groupe de listes et sa position, comptée sans elle (comme le serveur). */
export interface ListPlace {
    folderId: string | null
    position: number
}

/**
 * Le premier niveau dans l'ordre d'affichage : par position, et à égalité les listes d'abord
 * (données d'avant 13-2, comme le serveur).
 */
export function topLevel<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[]): TopItem<L, F>[] {
    const items: TopItem<L, F>[] = [
        ...lists.filter(list => list.folder_id === null).map(item => ({ kind: 'list' as const, item })),
        ...folders.map(item => ({ kind: 'folder' as const, item })),
    ]
    return items.sort((a, b) => a.item.position - b.item.position || (a.kind === b.kind ? 0 : a.kind === 'list' ? -1 : 1))
}

/** Les id du premier niveau, dans l'ordre. */
function topIds<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[]): string[] {
    return topLevel(lists, folders).map(top => top.item.id)
}

/** Les listes d'un groupe de listes, dans l'ordre d'affichage. */
function listsIn<T extends Placed>(lists: T[], folderId: string): T[] {
    return lists.filter(list => list.folder_id === folderId).sort((a, b) => a.position - b.position)
}

/**
 * Place actuelle d'une liste (dans son groupe de listes) ou d'un groupe de listes / liste hors groupe
 * (au premier niveau). Sert à remettre l'élément à sa place en annulant (Cmd+Z).
 */
export function currentIndex<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[], id: string): number {
    const list = lists.find(l => l.id === id)
    if (list && list.folder_id !== null) return listsIn(lists, list.folder_id).findIndex(l => l.id === id)
    return topIds(lists, folders).indexOf(id)
}

/**
 * Où va la liste glissée selon ce qui est survolé :
 *  - une liste : même groupe de listes qu'elle (ou premier niveau), juste avant ou après ;
 *  - un groupe de listes, avant / après : au premier niveau, à côté de lui ;
 *  - l'en-tête d'un groupe de listes (« into ») : à la fin de ses listes ;
 *  - le titre « Listes » : tout en haut ; le vide sous la dernière : tout en bas.
 */
export function listDropPlace<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[], draggedId: string, over: SideOver): ListPlace {
    const top = topIds(lists, folders)
    switch (over.kind) {
        case 'root':
            return { folderId: null, position: 0 }
        case 'end':
            return { folderId: null, position: top.filter(id => id !== draggedId).length }
        case 'into':
            return { folderId: over.id, position: listsIn(lists, over.id).filter(list => list.id !== draggedId).length }
        case 'folder':
            return { folderId: null, position: groupDropPosition(top, draggedId, over.id, over.after) }
        case 'list': {
            const folderId = lists.find(list => list.id === over.id)?.folder_id ?? null
            const ids = folderId === null ? top : listsIn(lists, folderId).map(list => list.id)
            return { folderId, position: groupDropPosition(ids, draggedId, over.id, over.after) }
        }
    }
}

/** Où va le groupe de listes glissé (au premier niveau, position comptée sans lui). */
export function folderDropPosition<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[], draggedId: string, over: SideOver): number {
    const top = topIds(lists, folders)
    switch (over.kind) {
        case 'root':
            return 0
        case 'end':
            return top.filter(id => id !== draggedId).length
        case 'into':
            return top.indexOf(draggedId) // Pas pour un groupe de listes : il reste où il est
        case 'folder':
        case 'list':
            return groupDropPosition(top, draggedId, over.id, over.after)
    }
}

/** La liste est-elle déjà à cette place ? (rien à envoyer au serveur) */
export function sameListPlace<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[], listId: string, place: ListPlace): boolean {
    const list = lists.find(l => l.id === listId)
    if (!list || list.folder_id !== place.folderId) return false
    return currentIndex(lists, folders, listId) === place.position
}

/** Renumérote 0, 1, 2… les éléments du premier niveau dans cet ordre. */
function renumberTop<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[], ordered: string[]): { lists: L[], folders: F[] } {
    const position = new Map(ordered.map((id, index) => [id, index]))
    return {
        lists: lists.map(list => (list.folder_id === null && position.has(list.id) ? { ...list, position: position.get(list.id)! } : list)),
        folders: folders.map(folder => (position.has(folder.id) ? { ...folder, position: position.get(folder.id)! } : folder)),
    }
}

/** Insère id à l'index position dans ids (sans son ancienne place). */
function insertAt(ids: string[], id: string, position: number): string[] {
    const others = ids.filter(other => other !== id)
    const at = Math.max(0, Math.min(position, others.length))
    return [...others.slice(0, at), id, ...others.slice(at)]
}

/**
 * Les listes et groupes de listes avec cette liste rangée à sa nouvelle place (écran optimiste) :
 * son nouveau groupe de listes (ou le premier niveau) est renuméroté 0, 1, 2…, le reste ne change pas.
 */
export function moveListTo<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[], listId: string, place: ListPlace): { lists: L[], folders: F[] } {
    if (!lists.some(list => list.id === listId)) return { lists, folders }
    const moved = lists.map(list => (list.id === listId ? { ...list, folder_id: place.folderId } : list))

    if (place.folderId === null) {
        return renumberTop(moved, folders, insertAt(topIds(moved, folders), listId, place.position))
    }
    const ordered = insertAt(listsIn(moved, place.folderId).map(list => list.id), listId, place.position)
    const position = new Map(ordered.map((id, index) => [id, index]))
    return { lists: moved.map(list => (position.has(list.id) ? { ...list, position: position.get(list.id)! } : list)), folders }
}

/** Les listes et groupes de listes avec ce groupe de listes à sa nouvelle place (premier niveau). */
export function moveFolderTo<L extends Placed, F extends FolderPlaced>(lists: L[], folders: F[], folderId: string, position: number): { lists: L[], folders: F[] } {
    if (!folders.some(folder => folder.id === folderId)) return { lists, folders }
    return renumberTop(lists, folders, insertAt(topIds(lists, folders), folderId, position))
}
