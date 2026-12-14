import * as React from 'react'
import {
    Check, ChevronDown, ChevronRight, Ellipsis, FolderPlus, LogOut, PanelLeftClose, PanelLeftOpen,
    Pencil, Plus, Settings, ShieldUser, Trash2,
} from 'lucide-react'
import type { DueCounts, Folder, SmartList, TodoList, User } from '../api/types'
import { SMART_SCHEDULED, SMART_TODAY, smartPaneId, type SmartKind } from '../utils/smartLists'
import { InlineInput } from './InlineInput'
import { ListIcon } from './ListIcon'
import { Menu } from './Menu'
import { SMART_INFO } from './smartInfo'
import './Sidebar.css'

interface SidebarProps {
    user: User
    folders: Folder[]
    lists: TodoList[]
    dueCounts: DueCounts | null // Compteurs « Aujourd'hui » / « Planifié »
    smartLists: SmartList[]     // Listes intelligentes perso (seules les visibles sont affichées)
    selectedListId: string | null  // Liste de la moitié active
    secondaryListId: string | null // Liste de l'autre moitié (vue scindée), ou null
    width: number     // Largeur en pixels
    compact: boolean  // true = icônes seules
    peek: boolean     // true = ouverte par-dessus le contenu (fenêtre étroite)
    onExpand: () => void
    onCollapse: () => void
    onSelectList: (listId: string, toSide: boolean) => void // toSide : Cmd/Ctrl+clic → ouvrir à côté
    onListDragStart: (listId: string) => void                // Glisser une liste vers la zone principale
    onListDragEnd: () => void
    taskDragging: boolean                   // Une tâche est glissée : les listes acceptent le dépôt (10-4)
    groupDragListId: string | null          // Un groupe est glissé (sa liste) : les autres listes acceptent le dépôt (11-2)
    onTaskDrop: (listId: string) => void    // Tâche(s) déposée(s) sur une liste : fin de son premier groupe
    onGroupDrop: (listId: string) => void   // Groupe déposé sur une liste : à la fin de cette liste (11-2)
    onToggleFolder: (folder: Folder) => void
    onCreateList: (name: string, folderId: string | null) => Promise<void>
    onCreateFolder: (name: string) => Promise<void>
    onRenameFolder: (folderId: string, name: string) => Promise<void>
    onDeleteFolder: (folder: Folder) => void
    onEditList: (list: TodoList, anchor: DOMRect) => void
    onOpenSettings: () => void
    onOpenAdmin: () => void // Console admin (bouton visible seulement pour l'admin)
    onLogout: () => void
}

/** Ce qu'on est en train d'ajouter : une liste (hors groupe ou dans un groupe de listes), ou un groupe de listes. */
type Adding =
    | { kind: 'list', folderId: string | null }
    | { kind: 'folder' }
    | null

class SidebarState {
    adding: Adding = null
    folderMenuId: string | null = null // Groupe de listes dont le menu « … » est ouvert
    renamingFolderId: string | null = null
    taskDropListId: string | null = null // Liste survolée par une tâche glissée (fond bleu)
}

/**
 * Barre latérale : les listes hors groupe en haut, puis chaque groupe de listes
 * (repliable) avec ses listes.
 *
 * En mode compact (classe CSS "compact"), les textes sont cachés : il reste les icônes,
 * avec le nom en info-bulle. Pour ajouter une liste, on repasse d'abord en mode normal.
 *
 * Une tâche glissée depuis une liste peut être déposée sur une liste (10-4) : elle va
 * à la fin du premier groupe de cette liste. Pas sur les listes intelligentes.
 */
export class Sidebar extends React.Component<SidebarProps, SidebarState> {
    constructor(props: SidebarProps) {
        super(props)
        this.state = new SidebarState()
    }

    onAddingDone = (): void => {
        this.setState({ adding: null })
    }

    /** Ouvre un champ d'ajout (en élargissant la barre si elle est en icônes). */
    private startAdding(adding: Adding): void {
        if (this.props.compact) this.props.onExpand()
        this.setState({ adding })
    }

    render(): React.ReactNode {
        const { folders, lists, user, compact, peek, width } = this.props
        const { adding } = this.state
        const ungrouped = lists.filter(list => list.folder_id === null)

        const classes = ['Sidebar']
        if (compact) classes.push('compact')
        if (peek) classes.push('peek')

        return (
            <aside className={classes.join(' ')} style={{ width }}>
                <div className="sidebar-brand">
                    <span className="sidebar-logo"><Check size={14} strokeWidth={3} /></span>
                    <span className="sidebar-brand-name">BetterTodo</span>
                    {/* Réduire / agrandir : toujours à côté du logo (en mode icônes, juste dessous) */}
                    {compact ? (
                        <button className="icon-btn" title="Agrandir la barre" onClick={this.props.onExpand}>
                            <PanelLeftOpen size={16} />
                        </button>
                    ) : (
                        <button className="icon-btn" title="Réduire la barre (icônes seules)" onClick={this.props.onCollapse}>
                            <PanelLeftClose size={16} />
                        </button>
                    )}
                </div>

                <nav className="sidebar-smart">
                    {this.props.user.show_today && this.renderSmart(SMART_TODAY)}
                    {this.props.user.show_scheduled && this.renderSmart(SMART_SCHEDULED)}
                    {this.props.smartLists.filter(smart => smart.visible).map(smart => this.renderCustomSmart(smart))}
                </nav>

                {compact ? (
                    <div className="sidebar-label" /> // Mode icônes : pas de titre « Listes », juste l'espace
                ) : (
                    <div className="sidebar-label">
                        <span>Listes</span>
                        <button
                            className="icon-btn"
                            title="Nouveau groupe de listes"
                            onClick={() => this.startAdding({ kind: 'folder' })}
                        >
                            <FolderPlus size={14} />
                        </button>
                        <button
                            className="icon-btn"
                            title="Nouvelle liste"
                            onClick={() => this.startAdding({ kind: 'list', folderId: null })}
                        >
                            <Plus size={14} />
                        </button>
                    </div>
                )}

                <nav className="sidebar-lists">
                    {!compact && adding?.kind === 'folder' && (
                        <div className="sidebar-adding">
                            <InlineInput
                                placeholder="Nom du groupe de listes"
                                onSubmit={async name => {
                                    await this.props.onCreateFolder(name)
                                    this.onAddingDone()
                                }}
                                onCancel={this.onAddingDone}
                            />
                        </div>
                    )}

                    {ungrouped.map(list => this.renderList(list, false))}
                    {!compact && adding?.kind === 'list' && adding.folderId === null && this.renderNewList(null)}

                    {folders.map(folder => this.renderFolder(
                        folder,
                        lists.filter(list => list.folder_id === folder.id),
                    ))}

                    {!compact && lists.length === 0 && adding === null && (
                        <p className="sidebar-empty">Aucune liste : clique sur + pour en créer une.</p>
                    )}
                </nav>

                <div className="sidebar-footer">
                    {user.is_admin && (
                        <button className="sidebar-item" title="Console admin" onClick={this.props.onOpenAdmin}>
                            <ShieldUser size={16} />
                            <span className="sidebar-item-name">Console admin</span>
                        </button>
                    )}
                    <button className="sidebar-item" title="Paramètres" onClick={this.props.onOpenSettings}>
                        <Settings size={16} />
                        <span className="sidebar-item-name">Paramètres</span>
                    </button>
                    <div className="sidebar-user">
                        <span className="sidebar-user-name" title={user.email}>{user.display_name}</span>
                        <button className="icon-btn" title={`Se déconnecter (${user.display_name})`} onClick={this.props.onLogout}>
                            <LogOut size={14} />
                        </button>
                    </div>
                </div>
            </aside>
        )
    }

    /** « Aujourd'hui » ou « Planifié ». */
    private renderSmart(kind: SmartKind): React.ReactNode {
        const info = SMART_INFO[kind]
        const count = kind === SMART_TODAY ? this.props.dueCounts?.today : this.props.dueCounts?.scheduled
        return this.renderSmartItem(kind, info.title, <info.icon size={16} color={info.color} />, count)
    }

    /** Liste intelligente perso (par tags ou par urgence). */
    private renderCustomSmart(smart: SmartList): React.ReactNode {
        return this.renderSmartItem(smartPaneId(smart.id), smart.name, <ListIcon icon={smart.icon} color={smart.color} />, smart.open_tasks)
    }

    /** Une liste intelligente : s'ouvre comme une liste (clic, Cmd+clic, glisser). */
    private renderSmartItem(paneId: string, title: string, icon: React.ReactNode, count: number | undefined): React.ReactNode {
        const classes = ['sidebar-item']
        if (paneId === this.props.selectedListId) classes.push('active')
        if (paneId === this.props.secondaryListId) classes.push('open-side')

        return (
            <button
                key={paneId}
                className={classes.join(' ')}
                title={this.props.compact ? title : 'Cmd+clic ou glisser à droite : ouvrir à côté'}
                draggable
                onClick={event => this.props.onSelectList(paneId, event.metaKey || event.ctrlKey)}
                onDragStart={event => {
                    event.dataTransfer.setData('text/plain', title)
                    event.dataTransfer.effectAllowed = 'copy'
                    this.props.onListDragStart(paneId)
                }}
                onDragEnd={this.props.onListDragEnd}
            >
                {icon}
                <span className="sidebar-item-name">{title}</span>
                {count !== undefined && count > 0 && <span className="sidebar-count">{count}</span>}
            </button>
        )
    }

    /** Un groupe de listes : son en-tête (cliquable pour replier), puis ses listes s'il est ouvert. */
    private renderFolder(folder: Folder, folderLists: TodoList[]): React.ReactNode {
        const Chevron = folder.collapsed ? ChevronRight : ChevronDown
        const { adding } = this.state
        const addingHere = !this.props.compact && adding?.kind === 'list' && adding.folderId === folder.id

        if (this.state.renamingFolderId === folder.id) {
            return (
                <div key={folder.id} className="sidebar-folder">
                    <div className="sidebar-adding">
                        <InlineInput
                            placeholder="Nom du groupe de listes"
                            initialValue={folder.name}
                            onSubmit={async name => {
                                await this.props.onRenameFolder(folder.id, name)
                                this.setState({ renamingFolderId: null })
                            }}
                            onCancel={() => this.setState({ renamingFolderId: null })}
                        />
                    </div>
                    {!folder.collapsed && folderLists.map(list => this.renderList(list, true))}
                </div>
            )
        }

        return (
            <div key={folder.id} className="sidebar-folder">
                <div className={this.state.folderMenuId === folder.id ? 'sidebar-folder-head menu-open' : 'sidebar-folder-head'}>
                    <button
                        className="sidebar-folder-toggle"
                        title={folder.name}
                        onClick={() => this.props.onToggleFolder(folder)}
                    >
                        <Chevron size={14} />
                        <span className="sidebar-folder-name">{folder.name}</span>
                        {folder.collapsed && (
                            <span className="sidebar-count">
                                {folderLists.length} {folderLists.length > 1 ? 'listes' : 'liste'}
                            </span>
                        )}
                    </button>
                    <button
                        className="icon-btn sidebar-folder-add"
                        title={`Nouvelle liste dans « ${folder.name} »`}
                        onClick={() => {
                            if (folder.collapsed) this.props.onToggleFolder(folder) // On l'ouvre pour voir le champ
                            this.startAdding({ kind: 'list', folderId: folder.id })
                        }}
                    >
                        <Plus size={13} />
                    </button>
                    <div className="menu-anchor sidebar-folder-menu">
                        <button
                            className="icon-btn"
                            title={`Options de « ${folder.name} »`}
                            onClick={() => this.setState({ folderMenuId: folder.id })}
                        >
                            <Ellipsis size={14} />
                        </button>
                        {this.state.folderMenuId === folder.id && (
                            <Menu
                                onClose={() => this.setState({ folderMenuId: null })}
                                items={[
                                    { label: 'Renommer', icon: Pencil, onSelect: () => this.setState({ renamingFolderId: folder.id }) },
                                    { label: 'Supprimer le groupe', icon: Trash2, danger: true, onSelect: () => this.props.onDeleteFolder(folder) },
                                ]}
                            />
                        )}
                    </div>
                </div>

                {!folder.collapsed && folderLists.map(list => this.renderList(list, true))}
                {addingHere && this.renderNewList(folder.id)}
            </div>
        )
    }

    private renderNewList(folderId: string | null): React.ReactNode {
        return (
            <div className={folderId ? 'sidebar-adding indented' : 'sidebar-adding'}>
                <InlineInput
                    placeholder="Nom de la liste"
                    onSubmit={async name => {
                        await this.props.onCreateList(name, folderId)
                        this.onAddingDone()
                    }}
                    onCancel={this.onAddingDone}
                />
            </div>
        )
    }

    /**
     * Une liste : icône, nom, nombre de tâches à faire (nom en info-bulle en mode compact).
     * Au survol, un crayon remplace le nombre : il ouvre « Modifier la liste ».
     */
    // --- Déposer une tâche (10-4) ou un groupe (11-2) sur une liste -----------------

    /** Cette liste accepte-t-elle ce qui est glissé ? Un groupe : pas sur sa propre liste. */
    private acceptsDrop(listId: string): boolean {
        const { groupDragListId } = this.props
        return this.props.taskDragging || (groupDragListId !== null && groupDragListId !== listId)
    }

    private onTaskDragOver(event: React.DragEvent<HTMLElement>, listId: string): void {
        if (!this.acceptsDrop(listId)) return // Une liste glissée, un fichier… : pas pour ici
        event.preventDefault()               // Sans ça, le navigateur refuse le dépôt
        event.dataTransfer.dropEffect = 'move'
        if (this.state.taskDropListId !== listId) this.setState({ taskDropListId: listId })
    }

    private onTaskDragLeave(event: React.DragEvent<HTMLElement>, listId: string): void {
        // dragleave arrive aussi en passant sur l'icône ou le nom : on ne réagit qu'en sortant vraiment
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        if (this.state.taskDropListId === listId) this.setState({ taskDropListId: null })
    }

    private onTaskDropped(event: React.DragEvent<HTMLElement>, listId: string): void {
        if (!this.acceptsDrop(listId)) return
        event.preventDefault()
        this.setState({ taskDropListId: null })
        if (this.props.taskDragging) this.props.onTaskDrop(listId)
        else this.props.onGroupDrop(listId)
    }

    private renderList(list: TodoList, indented: boolean): React.ReactNode {
        const classes = ['sidebar-item']
        if (indented) classes.push('indented')
        if (list.id === this.props.selectedListId) classes.push('active')
        if (list.id === this.props.secondaryListId) classes.push('open-side')
        if (this.acceptsDrop(list.id) && list.id === this.state.taskDropListId) classes.push('task-drop')

        return (
            <div key={list.id} className="sidebar-row">
                <button
                    className={classes.join(' ')}
                    onDragOver={event => this.onTaskDragOver(event, list.id)}
                    onDragLeave={event => this.onTaskDragLeave(event, list.id)}
                    onDrop={event => this.onTaskDropped(event, list.id)}
                    title={this.props.compact ? list.name : 'Cmd+clic ou glisser à droite : ouvrir à côté'}
                    draggable
                    onClick={event => this.props.onSelectList(list.id, event.metaKey || event.ctrlKey)}
                    onDragStart={event => {
                        event.dataTransfer.setData('text/plain', list.name)
                        event.dataTransfer.effectAllowed = 'copy'
                        this.props.onListDragStart(list.id)
                    }}
                    onDragEnd={this.props.onListDragEnd}
                >
                    <ListIcon icon={list.icon} color={list.color} />
                    <span className="sidebar-item-name">{list.name}</span>
                    {list.open_tasks > 0 && <span className="sidebar-count">{list.open_tasks}</span>}
                </button>
                {!this.props.compact && (
                    <button
                        className="icon-btn sidebar-row-edit"
                        title={`Modifier « ${list.name} »`}
                        data-list-edit
                        onClick={event => this.props.onEditList(list, event.currentTarget.parentElement!.getBoundingClientRect())}
                    >
                        <Pencil size={13} />
                    </button>
                )}
            </div>
        )
    }
}
