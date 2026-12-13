// =============================================================================
// Glisser-déposer des tâches : types et calcul de l'index de dépôt.
// L'état du glisser-déposer est rangé dans Workspace, au-dessus de toutes les
// vues : c'est ce qui permettra de glisser d'une liste à l'autre (vue scindée).
// =============================================================================

/**
 * Où les tâches glissées seraient déposées : groupe, niveau (parentId) et index.
 * index est compté parmi les voisines AFFICHÉES du même niveau, SANS les tâches glissées :
 * les tâches normales du groupe (parentId = null), ou les sous-tâches de parentId.
 */
export interface DropTarget {
    groupId: string
    index: number
    parentId: string | null
}

/** Glisser-déposer en cours. */
export interface DragState {
    taskIds: string[]         // Tâches déplacées : celle qu'on tient, ou toute la sélection (dans l'ordre d'affichage)
    canNest: boolean          // Elles peuvent devenir des sous-tâches (aucune n'a elle-même de sous-tâches)
    target: DropTarget | null // null tant que la souris n'est au-dessus d'aucun groupe
}

// =============================================================================
// Sous-tâches (9-3) : le haut et le bas d'une tâche = entre deux tâches, le milieu = dedans
// =============================================================================

/** Part de la hauteur d'une tâche, en haut et en bas, qui place ENTRE deux tâches. Le reste (le milieu) place dedans. */
export const NEST_BAND = 0.25

/** Index « à la fin » : dépôt dans une tâche repliée, dont les sous-tâches ne sont pas à l'écran (9-6). */
export const AT_END = Number.MAX_SAFE_INTEGER

/** Une tâche affichée dans un groupe (sans les tâches glissées) : sa place à l'écran. */
export interface DropItem {
    id: string
    parentId: string | null // null = tâche normale
    top: number
    height: number
    collapsed?: boolean     // Tâche dont les sous-tâches sont repliées (cachées) : dedans = à leur fin
}

/**
 * Où déposer dans un groupe, d'après la hauteur y du pointeur. items : dans l'ordre de l'écran.
 * On parcourt les tâches de haut en bas :
 *   - tâche normale, quart du haut          → juste avant elle ;
 *   - tâche normale, milieu (canNest)       → dedans : à la fin de ses sous-tâches ;
 *   - tâche normale, quart du bas, quand ses sous-tâches sont affichées juste dessous (canNest)
 *                                           → en tête de ses sous-tâches ;
 *   - sous-tâche, moitié du haut (canNest)  → juste avant elle, parmi les sous-tâches de son parent ;
 *   - sinon on passe à la suivante ; sous la dernière → à la fin des tâches normales.
 * Sans canNest (on glisse une tâche qui a des sous-tâches), seules les tâches normales comptent,
 * coupées en deux moitiés comme avant les sous-tâches.
 */
export function dropPlace(items: DropItem[], y: number, canNest: boolean): { index: number, parentId: string | null } {
    let index = 0                              // Tâches normales passées
    const seen = new Map<string, number>()     // Sous-tâches passées, par parent

    for (let i = 0; i < items.length; i++) {
        const item = items[i]
        const bottom = item.top + item.height

        if (item.parentId === null) {
            if (!canNest) {
                if (y < item.top + item.height / 2) return { index, parentId: null }
            } else {
                const band = item.height * NEST_BAND
                if (y < item.top + band) return { index, parentId: null }
                if (y < bottom - band) {
                    const children = items.filter(other => other.parentId === item.id).length
                    return { index: item.collapsed ? AT_END : children, parentId: item.id }
                }
                if (y < bottom && items[i + 1]?.parentId === item.id) return { index: 0, parentId: item.id }
            }
            index++
        } else if (canNest) {
            const childIndex = seen.get(item.parentId) ?? 0
            if (y < item.top + item.height / 2) return { index: childIndex, parentId: item.parentId }
            seen.set(item.parentId, childIndex + 1)
        }
    }
    return { index, parentId: null }
}

/**
 * dropPlace sur les tâches d'un groupe affiché (data-task-id, data-parent-id).
 * Les tâches glissées sont ignorées, et les sous-tâches d'une tâche glissée aussi (elles la suivent).
 */
export function computeDropPlace(
    container: HTMLElement, y: number, dragIds: string[], canNest: boolean,
): { index: number, parentId: string | null } {
    const items = Array.from(container.querySelectorAll<HTMLElement>('[data-task-id]'))
        .filter(item => !dragIds.includes(item.dataset.taskId ?? '') && !dragIds.includes(item.dataset.parentId ?? ''))
        .map(item => {
            const rect = item.getBoundingClientRect()
            return {
                id: item.dataset.taskId ?? '',
                parentId: item.dataset.parentId ?? null,
                top: rect.top,
                height: rect.height,
                collapsed: item.dataset.collapsed !== undefined,
            }
        })
    return dropPlace(items, y, canNest)
}

/**
 * Index de dépôt dans un conteneur : avant le premier élément portant attribute
 * (par défaut data-task-id) dont le milieu est sous la souris. Les éléments glissés sont ignorés,
 * ainsi que les sous-tâches (data-parent-id) : les positions ne comptent que les tâches normales.
 */
export function computeDropIndex(
    container: HTMLElement, mouseY: number, dragIds: string[], attribute: string = 'data-task-id',
): number {
    const items = Array.from(container.querySelectorAll<HTMLElement>(`[${attribute}]:not([data-parent-id])`))
        .filter(item => !dragIds.includes(item.getAttribute(attribute) ?? ''))

    for (let i = 0; i < items.length; i++) {
        const rect = items[i].getBoundingClientRect()
        if (mouseY < rect.top + rect.height / 2) {
            return i
        }
    }
    return items.length
}

// =============================================================================
// Glisser au doigt (mode mobile) : défilement automatique près des bords
// =============================================================================

export const AUTO_SCROLL = {
    edge: 56,         // px : zone près du haut / du bas où la liste défile toute seule
    maxSpeed: 14,     // px par image au plus près du bord
    sideEdge: 28,     // px : bord gauche / droit qui fait passer au groupe voisin (vue colonnes)
    sideDelay: 500,   // ms à garder le doigt sur ce bord
}

/**
 * Vitesse de défilement (px par image) quand le doigt est près du haut (négatif)
 * ou du bas (positif) de la zone [start, end]. 0 au milieu. Plus on est près du bord, plus ça va vite.
 */
export function autoScrollSpeed(pointer: number, start: number, end: number): number {
    if (pointer < start + AUTO_SCROLL.edge) {
        const depth = Math.min(1, (start + AUTO_SCROLL.edge - pointer) / AUTO_SCROLL.edge)
        return -Math.ceil(depth * AUTO_SCROLL.maxSpeed)
    }
    if (pointer > end - AUTO_SCROLL.edge) {
        const depth = Math.min(1, (pointer - (end - AUTO_SCROLL.edge)) / AUTO_SCROLL.edge)
        return Math.ceil(depth * AUTO_SCROLL.maxSpeed)
    }
    return 0
}

/** Le doigt est-il contre le bord gauche (-1), droit (1), ou ni l'un ni l'autre (0) ? */
export function sideEdge(x: number, left: number, right: number): number {
    if (x < left + AUTO_SCROLL.sideEdge) return -1
    if (x > right - AUTO_SCROLL.sideEdge) return 1
    return 0
}
