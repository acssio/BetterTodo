package io.github.acssio.bettertodo.ui

import androidx.compose.ui.geometry.Rect
import io.github.acssio.bettertodo.api.Task
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.min

// =============================================================================
// Glisser au doigt (étape 6-5b) : les calculs, sans Compose, testés dans DragDropTest.
// Comme utils/dragDrop.ts et dropAnchor / multiMovePositions de utils/board.ts sur le site.
// =============================================================================

/** Ce qui peut recevoir un dépôt, mesuré à l'écran (coordonnées de la fenêtre). */
enum class DropKind {
    TASK, // Une tâche : dépôt avant ou après elle
    HEAD, // Le haut d'un groupe (titre en vue sections, haut de la page en vue colonnes) : en tête
    END,  // Le bas d'un groupe (« Ajouter une tâche ») : à la fin
    SUBTASK, // Une sous-tâche (9-4) : dépôt avant / après elle, parmi les sous-tâches de son parent (9-5)
}

/** parentId : pour une sous-tâche (SUBTASK), sa tâche parente. */
data class DropElement(val kind: DropKind, val groupId: String, val taskId: String?, val rect: Rect, val parentId: String? = null)

/**
 * Où les tâches glissées seraient déposées.
 * @param visibleIndex place parmi les voisines AFFICHÉES, comptée sans les tâches glissées :
 *   les tâches normales du groupe (parentId null), ou les sous-tâches de parentId (9-5)
 * @param lineY hauteur de la ligne bleue ; lineLeft / lineRight : sa largeur (la colonne, en retrait parmi des sous-tâches)
 * @param parentId null = parmi les tâches normales ; sinon les tâches deviennent des sous-tâches de parentId
 */
data class DropTarget(
    val groupId: String,
    val visibleIndex: Int,
    val lineY: Float,
    val lineLeft: Float,
    val lineRight: Float,
    val parentId: String? = null,
)

object DragDrop {

    /** Part de la hauteur d'une tâche, en haut et en bas, qui place ENTRE deux tâches ; le milieu place dedans (comme NEST_BAND du site). */
    const val NEST_BAND = 0.25f

    /** Index « à la fin » : dépôt dans une tâche repliée, dont les sous-tâches ne sont pas à l'écran (9-6, AT_END du site). */
    const val AT_END = Int.MAX_VALUE

    /**
     * La cible sous le doigt (x, y) :
     *  - on ne garde que les éléments visibles de la colonne sous le doigt (vue colonnes : la page affichée),
     *    sans les tâches glissées ni leurs sous-tâches (elles les suivent) ;
     *  - l'élément sous le doigt, sinon le plus proche en hauteur ;
     *  - puis, comme dropPlace du site (9-3) :
     *      tâche normale : quart du haut = avant elle ; milieu = dedans (fin de ses sous-tâches) ;
     *                      quart du bas = en tête de ses sous-tâches si elle en a, sinon après elle ;
     *      sous-tâche    : moitié haute = avant elle ; moitié basse = après elle,
     *                      et sous la dernière : après son parent (la tâche sort) ;
     *  - sans canNest (une tâche glissée a des sous-tâches : un seul niveau), seulement entre tâches normales,
     *    par moitiés ; sur une sous-tâche = après son parent.
     *
     * @param visibleIds pour chaque groupe, les ids des tâches normales affichées dans l'ordre (y compris hors de l'écran)
     * @param children pour chaque tâche, les ids de ses sous-tâches affichées dans l'ordre
     * @param indent retrait de la ligne bleue parmi des sous-tâches, en px
     * @param collapsed tâches aux sous-tâches repliées : leur milieu dépose à la fin (AT_END), leur bas après elles
     * @return null si rien ne peut recevoir le dépôt sous le doigt
     */
    fun computeDrop(
        elements: Collection<DropElement>,
        x: Float,
        y: Float,
        visibleIds: Map<String, List<String>>,
        dragged: Set<String>,
        children: Map<String, List<String>> = emptyMap(),
        canNest: Boolean = false,
        indent: Float = 0f,
        collapsed: Set<String> = emptySet(),
    ): DropTarget? {
        val candidates = elements.filter { element ->
            !element.rect.isEmpty && x >= element.rect.left && x <= element.rect.right &&
                (element.taskId == null || element.taskId !in dragged) && element.parentId !in dragged
        }
        val element = candidates.firstOrNull { y >= it.rect.top && y <= it.rect.bottom }
            ?: candidates.minByOrNull { distance(y, it.rect) }
            ?: return null

        val rect = element.rect
        val group = element.groupId
        val tops = visibleIds[group].orEmpty().filter { it !in dragged }
        fun kidsOf(parentId: String) = children[parentId].orEmpty().filter { it !in dragged }

        /** Bas de la dernière sous-tâche affichée de parentId (sinon le bas de rect) : là où la ligne se met « après » la famille. */
        fun familyBottom(parentId: String, fallback: Float): Float {
            val last = kidsOf(parentId).lastOrNull() ?: return fallback
            return elements.firstOrNull { it.taskId == last && !it.rect.isEmpty }?.rect?.bottom ?: fallback
        }

        fun between(index: Int, lineY: Float) = DropTarget(group, index, lineY, rect.left, rect.right)
        fun inside(parentId: String, index: Int, lineY: Float) = DropTarget(group, index, lineY, rect.left + indent, rect.right, parentId)

        return when (element.kind) {
            DropKind.HEAD -> between(0, rect.bottom)
            DropKind.END -> between(tops.size, rect.top)
            DropKind.TASK -> {
                val id = element.taskId ?: return null
                val index = tops.indexOf(id).coerceAtLeast(0)
                val kids = kidsOf(id)
                val band = rect.height * NEST_BAND
                when {
                    !canNest -> if (y < rect.center.y) between(index, rect.top) else between(index + 1, familyBottom(id, rect.bottom))
                    y < rect.top + band -> between(index, rect.top)
                    y < rect.bottom - band -> inside(id, if (id in collapsed) AT_END else kids.size, familyBottom(id, rect.bottom))
                    kids.isNotEmpty() && id !in collapsed -> inside(id, 0, rect.bottom)
                    else -> between(index + 1, rect.bottom)
                }
            }
            DropKind.SUBTASK -> {
                val parentId = element.parentId ?: return null
                val parentIndex = tops.indexOf(parentId).coerceAtLeast(0)
                val kids = kidsOf(parentId)
                val index = kids.indexOf(element.taskId).coerceAtLeast(0)
                when {
                    !canNest -> between(parentIndex + 1, familyBottom(parentId, rect.bottom))
                    y < rect.center.y -> inside(parentId, index, rect.top)
                    index < kids.size - 1 -> inside(parentId, index + 1, rect.bottom)
                    else -> between(parentIndex + 1, rect.bottom) // Sous la dernière sous-tâche : elle sort de son parent
                }
            }
        }
    }

    /** Distance verticale entre y et le rectangle (0 si y est dedans). */
    private fun distance(y: Float, rect: Rect): Float = when {
        y < rect.top -> rect.top - y
        y > rect.bottom -> y - rect.bottom
        else -> 0f
    }

    /**
     * L'id de la tâche AVANT laquelle déposer (null = à la fin), à partir de la place parmi les tâches affichées.
     * Les tâches faites masquées comptent pour l'API : on s'accroche donc à une vraie tâche du groupe.
     * Copie de dropAnchor (utils/board.ts).
     */
    fun dropAnchor(tasks: List<Task>, movedIds: List<String>, visibleIndex: Int, showDone: Boolean): String? {
        val others = tasks.filter { it.id !in movedIds }
        val visible = if (showDone) others else others.filter { !it.done }
        if (visibleIndex < visible.size) return visible[visibleIndex].id
        if (visible.isEmpty()) return others.firstOrNull()?.id // Aucune tâche visible : en tête
        return others.getOrNull(others.indexOf(visible.last()) + 1)?.id
    }

    /**
     * Positions à envoyer à l'API pour déplacer les tâches UNE PAR UNE, dans l'ordre de movedIds,
     * juste avant beforeId (null = à la fin). groupTaskIds : les tâches actuelles du groupe cible.
     * L'API compte la position SANS la tâche déplacée : on rejoue les déplacements sur une copie.
     * Copie de multiMovePositions (utils/board.ts).
     */
    fun multiMovePositions(groupTaskIds: List<String>, movedIds: List<String>, beforeId: String?): List<Int> {
        val current = groupTaskIds.toMutableList()
        val positions = mutableListOf<Int>()
        for (id in movedIds) {
            current.remove(id) // Sans elle (si elle était déjà dans ce groupe)
            val position = if (beforeId == null) current.size else current.indexOf(beforeId)
            current.add(position, id)
            positions.add(position)
        }
        return positions
    }

    /**
     * Vitesse de défilement (px par image) quand le doigt est près du haut (négatif)
     * ou du bas (positif) de la zone [start, end]. 0 au milieu. Plus on est près du bord, plus ça va vite.
     * @param edge hauteur de la zone sensible, en px ; maxSpeed : vitesse au plus près du bord
     */
    fun autoScrollSpeed(pointer: Float, start: Float, end: Float, edge: Float, maxSpeed: Float): Float {
        if (pointer < start + edge) {
            val depth = min(1f, (start + edge - pointer) / edge)
            return -ceil(depth * maxSpeed)
        }
        if (pointer > end - edge) {
            val depth = min(1f, (pointer - (end - edge)) / edge)
            return ceil(depth * maxSpeed)
        }
        return 0f
    }

    /** Le doigt est-il contre le bord gauche (-1), droit (1), ou ni l'un ni l'autre (0) ? */
    fun sideEdge(x: Float, left: Float, right: Float, edge: Float): Int = when {
        x < left + edge -> -1
        x > right - edge -> 1
        else -> 0
    }

    /** Le doigt a-t-il bougé de plus de slop depuis le point de départ ? */
    fun movedBeyond(dx: Float, dy: Float, slop: Float): Boolean = abs(dx) > slop || abs(dy) > slop
}
