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
