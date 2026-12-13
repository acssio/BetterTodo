// =============================================================================
// Sous-tâches repliées (9-6) : les tâches dont on a caché les sous-tâches.
// Retenu PAR APPAREIL (localStorage), comme le thème : rien sur le serveur.
// =============================================================================

export const COLLAPSED_KEY = 'bettertodo.collapsedSubtasks'

/** Lit la liste enregistrée (JSON d'ids). Tout ce qui n'est pas une liste de textes donne une liste vide. */
export function parseCollapsed(raw: string | null): string[] {
    if (!raw) return []
    try {
        const value: unknown = JSON.parse(raw)
        return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
    } catch {
        return []
    }
}

/** Replie la tâche si ses sous-tâches sont affichées, sinon les rouvre. */
export function toggleCollapsed(collapsed: string[], taskId: string): string[] {
    return collapsed.includes(taskId) ? collapsed.filter(id => id !== taskId) : [...collapsed, taskId]
}

// localStorage peut être indisponible (navigation privée, stockage bloqué) : on fait alors sans mémoire.
export function readCollapsed(): string[] {
    try {
        return parseCollapsed(localStorage.getItem(COLLAPSED_KEY))
    } catch {
        return []
    }
}

export function writeCollapsed(collapsed: string[]): void {
    try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify(collapsed))
    } catch {
        // Pas grave : le repli sera oublié au prochain chargement
    }
}
