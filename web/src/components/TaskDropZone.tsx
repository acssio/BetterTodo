import * as React from 'react'
import type { Task } from '../api/types'
import { computeDropPlace, type DragState } from '../utils/dragDrop'
import type { GroupDrag } from '../utils/groupOrder'
import type { TaskViewActions } from './actions'
import './TaskDropZone.css'

interface TaskDropZoneProps {
    groupId: string
    listId: string
    tasks: Task[]
    drag: DragState | null
    groupDrag: GroupDrag | null // Un groupe glissé par son en-tête (10-3)
    groupAxis: 'x' | 'y'        // Groupes côte à côte (colonnes) ou empilés (sections)
    actions: TaskViewActions
    className: string        // "board-column" (colonnes) ou "section" (sections)
    header: React.ReactNode  // En-tête du groupe
    footer: React.ReactNode  // « Ajouter une tâche »
    renderTask: (task: Task, dragging: boolean) => React.ReactNode
}

/**
 * Un groupe dans lequel on peut déposer une tâche. Utilisé par les DEUX vues :
 * colonnes (TaskCard) et sections (TaskRow), puisque dans les deux cas les
 * tâches sont empilées verticalement.
 *
 *   dragover → calcule la place sous la souris → actions.setDropTarget → ligne bleue
 *   drop     → actions.dropTask()
 * Sous-tâches (9-3) : le milieu d'une tâche dépose dedans (computeDropPlace). Cette ligne-ci
 * n'est dessinée qu'entre les tâches normales ; la vue dessine celle des sous-tâches (renderTask).
 *
 * Un groupe glissé (10-3) : la moitié survolée (gauche / droite en colonnes, haut / bas en sections)
 * dit s'il va avant ou après ce groupe ; un trait bleu sur ce bord le montre. Le groupe glissé
 * peut venir d'une autre liste (vue scindée, 11-2).
 */
export class TaskDropZone extends React.Component<TaskDropZoneProps> {
    onDragOver = (event: React.DragEvent<HTMLElement>): void => {
        const { drag, groupId, groupDrag } = this.props
        if (groupDrag !== null) {
            // Aussi depuis l'autre moitié de la vue scindée : le groupe changera de liste (11-2)
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            const rect = event.currentTarget.getBoundingClientRect()
            const after = this.props.groupAxis === 'x'
                ? event.clientX > rect.left + rect.width / 2
                : event.clientY > rect.top + rect.height / 2
            if (groupDrag.overId !== groupId || groupDrag.after !== after) this.props.actions.setGroupDropTarget(groupId, after)
            return
        }
        if (drag === null) return // Pas une de nos tâches (un fichier, un texte…)
        event.preventDefault()    // Sans ça, le navigateur refuse le dépôt
        event.dataTransfer.dropEffect = 'move'

        const { index, parentId } = computeDropPlace(event.currentTarget, event.clientY, drag.taskIds, drag.canNest)
        const target = drag.target
        if (!target || target.groupId !== groupId || target.index !== index || target.parentId !== parentId) {
            this.props.actions.setDropTarget({ groupId, index, parentId })
        }
    }

    onDragLeave = (event: React.DragEvent<HTMLElement>): void => {
        // dragleave se déclenche aussi en passant sur un enfant : on ne réagit qu'en sortant vraiment
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        if (this.props.drag?.target?.groupId === this.props.groupId) {
            this.props.actions.setDropTarget(null)
        }
    }

    onDrop = (event: React.DragEvent<HTMLElement>): void => {
        event.preventDefault()
        if (this.props.groupDrag !== null) {
            this.props.actions.dropGroup()
            return
        }
        this.props.actions.dropTask()
    }

    render(): React.ReactNode {
        const { drag, groupId, tasks } = this.props
        const target = drag?.target
        const isDropZone = target !== undefined && target !== null && target.groupId === groupId
        const between = isDropZone && target.parentId === null // Ligne entre deux tâches normales

        // On insère la ligne de dépôt à l'index visé, en sautant les tâches glissées
        const items: React.ReactNode[] = []
        let visibleIndex = 0
        for (const task of tasks) {
            const dragging = drag?.taskIds.includes(task.id) ?? false
            if (!dragging) {
                if (between && target.index === visibleIndex) {
                    items.push(<div key="drop" className="drop-indicator" />)
                }
                visibleIndex++
            }
            items.push(this.props.renderTask(task, dragging))
        }
        if (between && target.index === visibleIndex) {
            items.push(<div key="drop" className="drop-indicator" />)
        }

        // Groupe glissé : celui-ci estompé, ou trait bleu sur le bord où il ira
        const { groupDrag } = this.props
        let groupClass = ''
        if (groupDrag?.groupId === groupId) groupClass = ' group-dragging'
        else if (groupDrag?.overId === groupId) groupClass = groupDrag.after ? ' group-drop-after' : ' group-drop-before'

        return (
            <section
                className={this.props.className + (isDropZone ? ' drop-over' : '') + groupClass}
                data-drop-group={groupId} // Glisser au doigt : Workspace retrouve le groupe sous le doigt
                onDragOver={this.onDragOver}
                onDragLeave={this.onDragLeave}
                onDrop={this.onDrop}
            >
                {this.props.header}
                {items}
                {this.props.footer}
            </section>
        )
    }
}
