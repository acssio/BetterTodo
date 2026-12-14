package io.github.acssio.bettertodo.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.composables.icons.lucide.R // Icônes de la bibliothèque icons-lucide-android
import io.github.acssio.bettertodo.api.BoardGroup
import io.github.acssio.bettertodo.api.Folder
import io.github.acssio.bettertodo.api.Task
import io.github.acssio.bettertodo.api.TodoList
import io.github.acssio.bettertodo.ui.theme.Palette
import kotlinx.coroutines.launch

/**
 * Écran d'une liste : en-tête (‹, icône, nom), puis ses groupes selon la vue de la liste :
 *  - colonnes : un groupe à la fois en pleine largeur, on glisse pour changer (onglets en haut) ;
 *  - sections : les groupes empilés.
 * Même rendu que l'écran de liste mobile du site.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ListScreen(model: BoardModel, lists: List<TodoList>, folders: List<Folder>, onBack: () -> Unit) {
    val list = model.currentList

    // Pendant une sélection, le bouton retour d'Android l'annule (au lieu de revenir à l'accueil)
    BackHandler(enabled = model.selecting, onBack = model::clearSelection)

    // Glisser au doigt : l'état, et à chaque image le défilement automatique et la cible
    val drag = remember(model) { TaskDragState() }
    val haptic = LocalHapticFeedback.current
    TaskDragLoop(drag, visibleIds = model::visibleIdsByGroup, children = model::visibleChildren, collapsed = { model.collapsedIds })

    Scaffold(
        topBar = {
            // Pas de « return » anticipé dans un lambda @Composable : l'écran entier restait blanc (bug testé)
            if (model.selecting) {
                SelectionTopBar(model)
            } else TopAppBar(
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(painterResource(R.drawable.lucide_ic_chevron_left), contentDescription = "Retour à l'accueil")
                    }
                },
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        ListIconBox(list)
                        // Toucher le nom = le renommer sur place (10-2)
                        if (model.renamingList) {
                            InlineNameField(
                                list.name,
                                style = LocalTextStyle.current.copy(fontWeight = FontWeight.SemiBold),
                                onSave = { name -> model.renamingList = false; model.setListName(name) },
                                onCancel = { model.renamingList = false },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        } else {
                            Text(
                                list.name,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.clickable(onClickLabel = "Renommer la liste") { model.renamingList = true },
                            )
                        }
                    }
                },
                actions = { ListMenu(model) },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Palette.header), // Grise, pas teintée par la liste
            )
        },
        bottomBar = {
            if (model.selecting) SelectionBottomBar(model, lists)
        },
    ) { padding ->
        // imePadding : la liste s'arrête au-dessus du clavier (sinon le champ « Ajouter » est caché dessous)
        // Le geste du glisser est suivi ici, sur tout l'écran, pas sur la tâche (voir TaskDrag)
        Box(
            Modifier
                .fillMaxSize()
                .padding(padding)
                .consumeWindowInsets(padding)
                .imePadding()
                .taskDragGesture(
                    drag,
                    haptic,
                    onSelect = { taskId -> model.toggleSelection(taskId) },
                    onDragStart = { taskId ->
                        val ids = model.idsToDrag(taskId)
                        drag.start(ids, model.titleOf(taskId), drag.pointer, nest = model.canNest(ids))
                    },
                    onDrop = {
                        drag.target?.let { target -> model.dropTasks(drag.draggedIds, target.groupId, target.visibleIndex, target.parentId) }
                        drag.stop()
                    },
                ),
        ) {
            when (model.state) {
                LoadState.Loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                LoadState.Failed -> FailedMessage(model.error ?: "Erreur", onRetry = model::load)
                LoadState.Ready -> Column(Modifier.fillMaxSize()) {
                    model.error?.let { Box(Modifier.padding(horizontal = 12.dp)) { Notice(it) } }
                    PullToRefreshBox(
                        isRefreshing = model.refreshing,
                        onRefresh = model::refresh,
                        modifier = Modifier.weight(1f),
                    ) {
                        val groups = model.board?.groups ?: emptyList()
                        if (list.defaultView == TodoList.VIEW_SECTIONS) {
                            SectionsView(model, groups, drag)
                        } else {
                            ColumnsView(model, groups, drag)
                        }
                    }
                }
            }
            TaskDragOverlay(drag) // Ligne bleue et fantôme, par-dessus la liste
        }
    }

    // Tâche touchée : panneau du bas par-dessus la liste
    model.openedTask?.let { task ->
        TaskSheet(model, task, onClose = model::closeTask)
    }

    // Gérer la liste (étape 6-6b) : panneau « Modifier la liste », boîtes de nom et confirmations
    if (model.editingList) {
        ListEditSheet(model, folders)
    }
    ListDialogs(model, lists)
}

/** Vue colonnes : onglets des groupes, puis un groupe par page (glisser à gauche / à droite). */
@Composable
private fun ColumnsView(model: BoardModel, groups: List<BoardGroup>, drag: TaskDragState) {
    if (groups.isEmpty()) {
        EmptyList()
        return
    }

    // Les groupes à jour : le nombre de pages est relu à chaque fois (sinon, après « Nouveau groupe »,
    // le pager croyait encore avoir l'ancien nombre de pages et ne pouvait pas aller sur la nouvelle)
    val currentGroups by rememberUpdatedState(groups)
    val pager = rememberPagerState { currentGroups.size }
    val scope = rememberCoroutineScope()

    // Le groupe affiché, pour le menu de la liste (renommer / supprimer « le groupe affiché ») :
    // mis à jour quand la page change (pas à chaque recomposition, sinon il écraserait un groupe tout juste créé)
    LaunchedEffect(pager) {
        // settledPage, pas currentPage : pendant une animation, currentPage passe par les pages intermédiaires,
        // ce qui réécrivait le groupe affiché et coupait l'animation vers un groupe tout juste créé (bug testé)
        snapshotFlow { pager.settledPage }.collect { page -> currentGroups.getOrNull(page)?.let { model.shownGroupId = it.id } }
    }
    // Groupe tout juste créé : on va à sa page
    LaunchedEffect(model.shownGroupId) {
        val index = groups.indexOfFirst { it.id == model.shownGroupId }
        if (index >= 0 && index != pager.currentPage) pager.animateScrollToPage(index)
    }

    // Glisser : doigt gardé 0,5 s contre le bord gauche / droit → groupe voisin
    SideEffect {
        drag.onEdge = { direction ->
            scope.launch { pager.animateScrollToPage((pager.currentPage + direction).coerceIn(0, groups.size - 1)) }
        }
    }

    Column(Modifier.fillMaxSize()) {
        // Renommer le groupe affiché (10-2) : le champ prend la place des onglets.
        // Pas dans l'onglet : la barre d'onglets et le champ se disputaient le défilement, l'app tournait en boucle (bug testé)
        val renaming = groups.firstOrNull { it.id == model.renamingGroupId }
        if (renaming != null) {
            Box(
                Modifier.fillMaxWidth().height(48.dp).background(Palette.surface).padding(horizontal = 16.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                InlineNameField(
                    renaming.name,
                    style = LocalTextStyle.current.copy(fontWeight = FontWeight.SemiBold, fontSize = 14.sp),
                    onSave = { name -> model.renamingGroupId = null; model.renameGroup(renaming, name) },
                    onCancel = { model.renamingGroupId = null },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            HorizontalDivider(color = Palette.border)
        } else {
            PrimaryScrollableTabRow(
                selectedTabIndex = pager.currentPage.coerceIn(0, groups.size - 1),
                edgePadding = 12.dp,
                containerColor = Palette.surface, // Onglets sur fond blanc, sous la barre grise (.board-tabs du site)
                divider = { HorizontalDivider(color = Palette.border) },
            ) {
                groups.forEachIndexed { index, group ->
                    // Toucher l'onglet du groupe déjà affiché = le renommer sur place (10-2)
                    Tab(
                        selected = index == pager.currentPage,
                        onClick = {
                            if (index == pager.settledPage) model.renamingGroupId = group.id
                            else scope.launch { pager.animateScrollToPage(index) }
                        },
                        text = { GroupTitle(group, selected = index == pager.currentPage) },
                    )
                }
            }
        }

        HorizontalPager(pager, Modifier.weight(1f), key = { groups[it].id }) { index ->
            val group = groups[index]
            val tasks = model.visibleTasks(group)
            val listState = rememberLazyListState()
            LazyColumn(
                Modifier.fillMaxSize().then(drag.trackScroller("column-" + group.id, listState)),
                state = listState,
                contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                // Haut de la colonne : déposer ici = en tête du groupe
                item(key = "head-" + group.id) {
                    Spacer(Modifier.fillMaxWidth().height(4.dp).then(drag.track("head-" + group.id, DropKind.HEAD, group.id)))
                }
                // Chaque tâche, et ses sous-tâches dans la même carte (9-6)
                items(tasks, key = { it.id }) { task ->
                    TaskFamily(model, group, task, drag, Modifier.animateItem()) // Fondu quand une tâche cochée disparaît
                }
                // Bas de la colonne : déposer ici = à la fin du groupe
                item(key = "add-" + group.id) {
                    Box(drag.track("end-" + group.id, DropKind.END, group.id)) {
                        if (model.selecting) {
                            Spacer(Modifier.fillMaxWidth().height(48.dp)) // Pas d'ajout pendant une sélection
                        } else {
                            AddTaskRow(onAdd = { title -> model.createTask(group.id, title) })
                        }
                    }
                }
            }
        }
    }
}

/**
 * Vue colonnes : une tâche normale et ses sous-tâches affichées, dans une seule carte (9-6).
 * Sans sous-tâche à montrer (aucune, ou repliées) : la carte de la tâche seule, comme avant.
 */
@Composable
private fun TaskFamily(model: BoardModel, group: BoardGroup, task: Task, drag: TaskDragState, modifier: Modifier) {
    val children = model.shownSubtasks(group, task.id)
    val dragged = task.id in drag.draggedIds // Ses sous-tâches la suivent : estompées avec elle
    val into = drag.target?.parentId == task.id // Les tâches glissées iront dans ses sous-tâches

    @Composable
    fun parent(inFamily: Boolean, itemModifier: Modifier) {
        TaskItem(
            task,
            urgency = task.urgencyId?.let { model.urgencies[it] },
            card = true,
            onToggleDone = { model.toggleDone(task) },
            onOpen = { model.tap(task) },
            onLongPress = null, // Géré par le glisser (appui long sans bouger = sélection)
            selected = task.id in model.selectedIds,
            progress = model.progressOf(group, task.id),
            dropInto = into,
            collapsed = model.collapsedState(group, task.id),
            onToggleSubtasks = { model.toggleSubtasks(task.id) },
            inFamily = inFamily,
            modifier = itemModifier.then(drag.track("task-" + task.id, DropKind.TASK, group.id, task.id)),
        )
    }

    if (children.isEmpty()) {
        parent(inFamily = false, itemModifier = modifier.alpha(if (dragged) 0.35f else 1f))
    } else {
        val shape = RoundedCornerShape(10.dp)
        Column(
            modifier
                .alpha(if (dragged) 0.35f else 1f) // Tâches glissées : estompées
                .clip(shape)
                .background(Palette.surface)
                .border(1.dp, if (into) Palette.accent else Palette.border, shape),
        ) {
            parent(inFamily = true, itemModifier = Modifier)
            for (child in children) {
                HorizontalDivider(Modifier.padding(start = 40.dp, end = 12.dp), color = Palette.border)
                TaskItem(
                    child,
                    urgency = child.urgencyId?.let { model.urgencies[it] },
                    card = true,
                    onToggleDone = { model.toggleDone(child) },
                    onOpen = { model.tap(child) },
                    onLongPress = null,
                    selected = child.id in model.selectedIds,
                    subtask = true,
                    inFamily = true,
                    modifier = Modifier
                        .then(drag.track("task-" + child.id, DropKind.SUBTASK, group.id, child.id, task.id))
                        .alpha(if (!dragged && child.id in drag.draggedIds) 0.35f else 1f),
                )
            }
        }
    }
}

/** Vue sections : chaque groupe avec son titre, ses tâches en lignes en dessous. */
@Composable
private fun SectionsView(model: BoardModel, groups: List<BoardGroup>, drag: TaskDragState) {
    if (groups.isEmpty()) {
        EmptyList()
        return
    }

    val listState = rememberLazyListState()
    LazyColumn(
        Modifier.fillMaxSize().then(drag.trackScroller("sections", listState)),
        state = listState,
        contentPadding = PaddingValues(vertical = 8.dp),
    ) {
        for (group in groups) {
            sectionItems(model, group, drag)
        }
    }
}

private fun LazyListScope.sectionItems(model: BoardModel, group: BoardGroup, drag: TaskDragState) {
    // Titre du groupe : déposer ici = en tête du groupe
    item(key = "group-" + group.id) {
        Box(
            Modifier
                .fillMaxWidth()
                .then(drag.track("head-" + group.id, DropKind.HEAD, group.id))
                .padding(start = 16.dp, end = 4.dp, top = 8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                // Toucher le nom = le renommer sur place (10-2)
                if (model.renamingGroupId == group.id) {
                    InlineNameField(
                        group.name,
                        style = LocalTextStyle.current.copy(fontWeight = FontWeight.SemiBold, fontSize = 14.sp),
                        onSave = { name -> model.renamingGroupId = null; model.renameGroup(group, name) },
                        onCancel = { model.renamingGroupId = null },
                        modifier = Modifier.weight(1f),
                    )
                } else {
                    Box(Modifier.weight(1f).clickable(onClickLabel = "Renommer le groupe") { model.renamingGroupId = group.id }) {
                        GroupTitle(group, selected = true)
                    }
                }
                GroupMenu(group, model) // Renommer / supprimer le groupe
            }
        }
    }

    // Chaque tâche, puis ses sous-tâches en retrait (9-4)
    for (task in model.visibleTasks(group)) {
        item(key = task.id) {
            Column(
                Modifier
                    .animateItem()
                    .then(drag.track("task-" + task.id, DropKind.TASK, group.id, task.id))
                    .alpha(if (task.id in drag.draggedIds) 0.35f else 1f), // Tâches glissées : estompées
            ) {
                TaskItem(
                    task,
                    urgency = task.urgencyId?.let { model.urgencies[it] },
                    card = false,
                    onToggleDone = { model.toggleDone(task) },
                    onOpen = { model.tap(task) },
                    onLongPress = null, // Géré par le glisser (appui long sans bouger = sélection)
                    selected = task.id in model.selectedIds,
                    progress = model.progressOf(group, task.id),
                    dropInto = drag.target?.parentId == task.id, // Les tâches glissées iront dans ses sous-tâches
                    collapsed = model.collapsedState(group, task.id),
                    onToggleSubtasks = { model.toggleSubtasks(task.id) },
                )
                HorizontalDivider(color = Palette.border)
            }
        }
        val dragged = task.id in drag.draggedIds // Ses sous-tâches la suivent : estompées avec elle
        items(model.shownSubtasks(group, task.id), key = { it.id }) { child ->
            Column(
                Modifier
                    .animateItem()
                    .then(drag.track("task-" + child.id, DropKind.SUBTASK, group.id, child.id, task.id))
                    .alpha(if (dragged || child.id in drag.draggedIds) 0.35f else 1f),
            ) {
                TaskItem(
                    child,
                    urgency = child.urgencyId?.let { model.urgencies[it] },
                    card = false,
                    onToggleDone = { model.toggleDone(child) },
                    onOpen = { model.tap(child) },
                    onLongPress = null,
                    selected = child.id in model.selectedIds,
                    subtask = true,
                )
                HorizontalDivider(color = Palette.border)
            }
        }
    }
    // Bas du groupe : déposer ici = à la fin du groupe
    item(key = "add-" + group.id) {
        Box(drag.track("end-" + group.id, DropKind.END, group.id)) {
            if (model.selecting) {
                Spacer(Modifier.fillMaxWidth().height(24.dp)) // Pas d'ajout pendant une sélection
            } else {
                AddTaskRow(onAdd = { title -> model.createTask(group.id, title) }, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
    }
}

/** Nom du groupe et nombre de tâches à faire, comme l'en-tête de colonne du site. */
@Composable
private fun GroupTitle(group: BoardGroup, selected: Boolean) {
    val open = group.tasks.count { !it.done }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            group.name,
            fontWeight = FontWeight.SemiBold,
            fontSize = 14.sp,
            color = if (selected) Palette.text else Palette.muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (open > 0) {
            Text(
                open.toString(),
                fontSize = 12.sp,
                color = Palette.muted,
                modifier = Modifier.background(Palette.hover, RoundedCornerShape(8.dp)).padding(horizontal = 6.dp),
            )
        }
    }
}

/** Liste sans groupe (rare : le serveur en crée un à la création). Défilable pour que « tirer » marche. */
@Composable
private fun EmptyList() {
    LazyColumn(Modifier.fillMaxSize()) {
        item { Text("Cette liste n'a aucun groupe.", color = Palette.muted, modifier = Modifier.padding(24.dp)) }
    }
}
