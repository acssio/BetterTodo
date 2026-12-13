import * as React from 'react'
import { Ellipsis, Pencil, Trash2 } from 'lucide-react'
import type { BoardGroup } from '../api/types'
import type { TaskViewActions } from './actions'
import { InlineInput } from './InlineInput'
import { Menu } from './Menu'
import './GroupHeader.css'

interface GroupHeaderProps {
    group: BoardGroup
    listId: string
    actions: TaskViewActions
    draggable: boolean // Ordinateur : l'en-tête se glisse pour déplacer le groupe (10-3). Pas en mode mobile
}

class GroupHeaderState {
    menuOpen: boolean = false
    renaming: boolean = false
}

/**
 * En-tête d'un groupe (colonne ou section) : nom, nombre de tâches, menu « … » (renommer, supprimer).
 * Un clic sur le nom le renomme sur place. Sur ordinateur, on glisse l'en-tête pour déplacer le groupe.
 */
export class GroupHeader extends React.Component<GroupHeaderProps, GroupHeaderState> {
    constructor(props: GroupHeaderProps) {
        super(props)
        this.state = new GroupHeaderState()
    }

    onDragStart = (event: React.DragEvent<HTMLDivElement>): void => {
        event.stopPropagation()
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', this.props.group.name) // Firefox ne glisse rien sans donnée
        this.props.actions.startGroupDrag(this.props.group, this.props.listId)
    }

    render(): React.ReactNode {
        const { group, actions } = this.props

        if (this.state.renaming) {
            return (
                <div className="GroupHeader">
                    <InlineInput
                        className="group-name-input"
                        placeholder="Nom du groupe"
                        initialValue={group.name}
                        onSubmit={async name => {
                            await actions.renameGroup(group.id, name)
                            this.setState({ renaming: false })
                        }}
                        onCancel={() => this.setState({ renaming: false })}
                    />
                </div>
            )
        }

        return (
            <div
                className={this.props.draggable ? 'GroupHeader draggable' : 'GroupHeader'}
                draggable={this.props.draggable}
                onDragStart={this.onDragStart}
                onDragEnd={() => actions.endGroupDrag()}
            >
                <span className="group-name" title={`${group.name} · cliquer pour renommer`} onClick={() => this.setState({ renaming: true })}>{group.name}</span>
                <span className="group-count">{group.tasks.length}</span>
                <div className="menu-anchor">
                    <button className="icon-btn" title="Options du groupe" onClick={() => this.setState({ menuOpen: true })}>
                        <Ellipsis size={16} />
                    </button>
                    {this.state.menuOpen && (
                        <Menu
                            onClose={() => this.setState({ menuOpen: false })}
                            items={[
                                { label: 'Renommer', icon: Pencil, onSelect: () => this.setState({ renaming: true }) },
                                { label: 'Supprimer le groupe', icon: Trash2, danger: true, onSelect: () => actions.deleteGroup(group) },
                            ]}
                        />
                    )}
                </div>
            </div>
        )
    }
}
