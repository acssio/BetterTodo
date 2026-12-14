/**
 * Déplacer un groupe dans sa liste (10-3) : glissé par son en-tête, déposé avant ou après un autre groupe.
 * Fonctions pures, testées dans groupOrder.test.ts.
 */

/** Glisser d'un groupe en cours. */
export interface GroupDrag {
    groupId: string        // Groupe glissé
    listId: string         // Sa liste : on ne dépose que dans la même liste
    overId: string | null  // Groupe survolé (null = aucun, ou le groupe glissé lui-même)
    after: boolean         // Dépôt après le groupe survolé (à droite / en dessous), sinon avant
}

/**
 * Place finale du groupe glissé, comptée sans lui (comme ordering.move du serveur).
 * Si le groupe survolé est introuvable, le groupe reste où il est.
 */
export function groupDropPosition(ids: string[], draggedId: string, overId: string, after: boolean): number {
    const others = ids.filter(id => id !== draggedId)
    const index = others.indexOf(overId)
    if (index < 0) return ids.indexOf(draggedId)
    return after ? index + 1 : index
}

/** Les groupes avec celui-ci remis à la position donnée (comptée sans lui). */
export function moveGroupTo<T extends { id: string }>(groups: T[], groupId: string, position: number): T[] {
    const moved = groups.find(group => group.id === groupId)
    if (!moved) return groups
    const others = groups.filter(group => group.id !== groupId)
    const place = Math.max(0, Math.min(position, others.length))
    return [...others.slice(0, place), moved, ...others.slice(place)]
}

/** Ce qu'il faut d'un board pour y ranger un groupe (BoardData en pratique). */
interface GroupBoard<G> {
    list: { id: string }
    groups: G[]
}

/**
 * Un groupe envoyé dans une autre liste (11-2), sur un board affiché (écran optimiste) :
 * il quitte le board de son ancienne liste et arrive dans celui de listId,
 * à position (comptée sans lui, comme le serveur) ou à la fin si position est null.
 * Les autres boards ne changent pas.
 */
export function sendGroupToList<G extends { id: string; list_id: string }, B extends GroupBoard<G>>(
    board: B, group: G, listId: string, position: number | null,
): B {
    const others = board.groups.filter(g => g.id !== group.id)
    if (board.list.id !== listId) {
        return others.length === board.groups.length ? board : { ...board, groups: others }
    }
    const place = position === null ? others.length : Math.max(0, Math.min(position, others.length))
    const moved = { ...group, list_id: listId }
    return { ...board, groups: [...others.slice(0, place), moved, ...others.slice(place)] }
}
