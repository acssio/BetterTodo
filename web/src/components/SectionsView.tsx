import * as React from 'react'
import type { BoardGroup, Task } from '../api/types'
import { subtaskProgress } from '../utils/board'
import type { TaskViewProps } from './actions'
import { AddTask } from './AddTask'
import { GroupHeader } from './GroupHeader'
import { NewGroup } from './NewGroup'
import { TaskDropZone } from './TaskDropZone'
import { TaskRow } from './TaskRow'
import './SectionsView.css'

/**
 * Vue sections : les groupes empilés verticalement, une ligne par tâche.
 * Mêmes props et mêmes actions que la vue colonnes (Board) : seul l'affichage change.
 */
export class SectionsView extends React.Component<TaskViewProps> {
    /** Une tâche normale suivie de ses sous-tâches en retrait (les faites seulement si la liste les montre). */
    private renderTask(group: BoardGroup, task: Task, dragging: boolean): React.ReactNode {
        const children = group.subtasks.filter(t => t.parent_id === task.id)
        const shown = this.props.board.list.show_done ? children : children.filter(t => !t.done)
        const drag = this.props.drag
        const into = drag?.target?.parentId === task.id // Dépôt parmi ses sous-tâches : ligne bleue + tâche surlignée
        const collapsed = shown.length > 0 && this.props.collapsedIds.includes(task.id) // Repliées : on ne les dessine pas

        // Comme TaskDropZone : la ligne de dépôt à l'index visé, en sautant les sous-tâches glissées
        const items: React.ReactNode[] = []
        let visibleIndex = 0
        for (const child of collapsed ? [] : shown) {
            const childDragging = dragging || (drag?.taskIds.includes(child.id) ?? false)
            if (!childDragging) {
                if (into && drag?.target?.index === visibleIndex) items.push(<div key="drop" className="drop-indicator drop-subtask" />)
                visibleIndex++
            }
            items.push(this.renderRow(child, childDragging))
        }
        if (into && !collapsed && drag?.target?.index === visibleIndex) items.push(<div key="drop" className="drop-indicator drop-subtask" />)
        const toggle = shown.length > 0 ? collapsed : undefined // Flèche seulement s'il y a des sous-tâches à montrer

        return (
            <React.Fragment key={task.id}>
                {this.renderRow(task, dragging, subtaskProgress(children), into, toggle)}
                {items}
            </React.Fragment>
        )
    }

    /** Une ligne : tâche normale (avec le compteur de ses sous-tâches) ou sous-tâche (sans progress). */
    private renderRow(
        task: Task, dragging: boolean, progress?: { done: number, total: number }, dropInto = false, collapsed?: boolean,
    ): React.ReactNode {
        const { urgencyLevels, actions, openTaskId, selectedTaskIds } = this.props
        const subtask = task.parent_id !== null
        return (
            <TaskRow
                key={task.id}
                task={task}
                urgency={urgencyLevels.find(level => level.id === task.urgency_id)}
                opened={task.id === openTaskId}
                selected={selectedTaskIds.includes(task.id)}
                menuOpen={task.id === this.props.menuTaskId}
                dragging={dragging}
                subtask={subtask}
                progress={progress}
                dropInto={dropInto}
                collapsed={collapsed}
                onToggleSubtasks={collapsed === undefined ? undefined : actions.toggleSubtasks}
                tapToOpen={this.props.mobile}
                selecting={selectedTaskIds.length > 0}
                onTouchDragStart={this.props.mobile ? actions.touchDragStart : undefined}
                onTouchDragMove={actions.touchDragMove}
                onTouchDragEnd={actions.touchDragEnd}
                onToggle={actions.toggleTask}
                onOpen={actions.openTask}
                onRename={actions.renameTask}
                onToggleSelection={actions.toggleSelection}
                onSelectRange={actions.selectRange}
                onOpenMenu={actions.openTaskMenu}
                onStartEditing={actions.startEditing}
                onDragStart={actions.startTaskDrag}
                onDragEnd={actions.endTaskDrag}
            />
        )
    }

    render(): React.ReactNode {
        const { board, actions, drag } = this.props

        return (
            <div className="SectionsView">
                {board.groups.map(group => (
                    <TaskDropZone
                        key={group.id}
                        className="section"
                        groupId={group.id}
                        listId={board.list.id}
                        groupDrag={this.props.groupDrag}
                        groupAxis="y"
                        tasks={group.tasks}
                        drag={drag}
                        actions={actions}
                        header={<div className="section-head"><GroupHeader group={group} listId={board.list.id} actions={actions} draggable={!this.props.mobile} /></div>}
                        footer={<div className="section-foot"><AddTask groupId={group.id} actions={actions} /></div>}
                        renderTask={(task, dragging) => this.renderTask(group, task, dragging)}
                    />
                ))}

                <NewGroup view={this.props} className="section section-new" />
            </div>
        )
    }
}
