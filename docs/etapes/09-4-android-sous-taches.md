# Étape 9-4 : app Android, sous-tâches (données et affichage)

## Objectif

L'app Android gère les sous-tâches comme le site, avec ou sans serveur. On peut les voir, les créer, les cocher, les ouvrir, les sortir de leur parent et les supprimer. Le **glisser** (créer une sous-tâche en lâchant une tâche au milieu d'une autre, glisser une sous-tâche) vient à la 9-5.

## Ce qu'on voit

- **Liste, vue colonnes** : les sous-tâches sont des cartes en retrait sous leur parent. Le parent affiche un compteur **« 1/3 »** (icône `list-checks`), vert quand tout est fait.
- **Liste, vue sections** : des lignes en retrait. Le fond de la ligne va jusqu'au bord, et c'est la case qui est décalée.
- **Tâches faites masquées** : une sous-tâche faite disparaît, mais le compteur la compte toujours.
- **Aujourd'hui, Planifié, listes intelligentes** : une sous-tâche apparaît seule, avec « Liste › Parent ».
- **Panneau d'une tâche normale** (depuis sa liste) : une partie **« Sous-tâches 1/3 »** entre Tags et Notes.
  - Chaque sous-tâche a sa case, et toucher son titre ouvre son panneau.
  - Le champ **« Ajouter une sous-tâche »** crée à chaque ↵ et reste ouvert pour enchaîner.
- **Panneau d'une sous-tâche** :
  - à la place de « Groupe », **« Sous-tâche de »** suivi du titre du parent (touchable depuis la liste) et de **« Retirer du parent »** ;
  - depuis Aujourd'hui, le titre n'est pas touchable, et il n'y a pas de partie « Sous-tâches » : on n'y connaît pas toute la liste, comme sur le site.
- **Cocher le parent** coche ses sous-tâches ; le décocher ne les décoche pas.
- **Supprimer le parent** : « « Salon » et sa sous-tâche seront supprimées définitivement. ». Ses sous-tâches partent avec lui.
- **« Vider les tâches faites (N) »** compte aussi les sous-tâches d'une tâche faite.
- **Appui long sur une sous-tâche** = sélection. « Supprimer » et « Déplacer » marchent. Une sous-tâche déplacée dans un autre groupe devient une tâche normale ; si son parent est aussi sélectionné, elle le suit.

## Comment c'est rangé dans le code

### Données (base du téléphone et synchro)

- `TaskEntity.parentId` porte une clé étrangère vers `tasks`, avec **`ON DELETE CASCADE`** comme PostgreSQL. Supprimer un parent, ou « vider les faites », emporte donc ses sous-tâches sans code en plus.
- Base **v5**, `MIGRATION_4_5` : `ALTER TABLE tasks ADD COLUMN parentId … REFERENCES tasks(id) ON DELETE CASCADE`, plus l'index `index_tasks_parentId`. Au démarrage, Room vérifie que la clé et l'index sont bien ceux de l'entité.
- `LocalApi` recopie les règles du serveur (`TaskHandler` de la 9-1), avec les mêmes messages :
  - `checkParent` :
    - « Une tâche ne peut pas être sa propre sous-tâche » ;
    - « Une sous-tâche ne peut pas avoir de sous-tâches » ;
    - « Une tâche qui a des sous-tâches ne peut pas devenir une sous-tâche ».
  - `siblings(groupe, parent)` : les positions sont comptées entre voisines du même niveau.
  - `updateTask` reprend la logique du serveur :
    - un `group_id` d'un autre groupe fait sortir une sous-tâche ;
    - un parent qui change de groupe emmène ses sous-tâches ;
    - `done: true` coche les sous-tâches.
  - `parentTitle` est rempli dans `dueTasks` et `smartTasks`, comme `parent_title` de l'API.
- Synchro (`SyncEngine`) :
  - la récupération écrit `parentId` (le serveur envoie les parents d'abord) ;
  - au **premier lien**, les tâches normales sont envoyées avant les sous-tâches, avec `parent_id` ;
  - les modifications passent par la file d'attente, comme avant : `TaskChanges.parentId(…)`.
- `TodoApi.createTask(…, parentId)` : `ApiClient` envoie `parent_id`, `LocalApi` le vérifie.

### Écrans

- **`BoardGroup.subtasks`** à part de `tasks`, comme sur le site (9-2) : `BoardModel.splitSubtasks` les range au chargement. Tout le calcul des positions et du glisser (`dropTasks`, `reorder`, `visibleIdsByGroup`) ne voit donc que les tâches normales.
- `BoardModel` (fonctions pures, testées) :
  - `allTasksOf` ;
  - `applyTask` : une tâche change de niveau, ou emmène ses sous-tâches ;
  - `removeTask` : la tâche et ses sous-tâches ;
  - `withoutDone`, `reorder`, `deleteGroupMessage` ;
  - `visibleSubtasks`, `progressOf`.
  - `visibleTaskIds` suit l'ordre de l'écran (chaque tâche suivie de ses sous-tâches).
  - `idsToDrag` laisse les sous-tâches de côté jusqu'à la 9-5.
- `TaskStore` (commun à une liste et à Aujourd'hui) :
  - `subtasksOf`, `knowsSubtasks`, `parentTitleOf` ;
  - `createSubtask`, `openParent`, `detachFromParent` ;
  - `toggleDone`, `deleteTask`, `deleteSelected`, `confirmMove` tiennent compte des sous-tâches. Aucune requête n'est envoyée pour une sous-tâche que le serveur traite déjà avec son parent.
- `TaskItem` reçoit `subtask`, `progress` et `parentTitle`. `SubtaskProgress` affiche le compteur.
- Glisser : une sous-tâche est déclarée avec **`DropKind.SUBTASK`**. `taskAt` la trouve sous le doigt (l'appui long sélectionne), mais `computeDrop` l'ignore : on ne dépose pas encore sur elle.
- `TaskSheet` :
  - `ParentRow`, `SubtasksEditor` ;
  - `deleteMessage(titre, n)` (testée).

### Bug trouvé en testant : le panneau qui passe d'une tâche à une autre

Le panneau peut maintenant passer d'une sous-tâche à son parent **sans se fermer**. Le titre en cours de frappe et l'enregistrement à la fermeture appartenaient au **premier** panneau ouvert. En fermant le panneau du parent, le titre de la sous-tâche était donc écrit sur le parent.

La correction : tout l'état du panneau est dans un bloc **`key(task.id) { … }`**. Chaque tâche ouverte a son propre état, et l'ancien s'enregistre pour la bonne tâche quand on passe à une autre.

## Lancer et tester

```bash
cd android && ./gradlew testDebugUnitTest
```

```bash
./gradlew connectedDebugAndroidTest
```

Le second **désinstalle l'app** de l'émulateur : les données de l'app y sont perdues.

### Vérifié

- `testDebugUnitTest` : **108 tests**, dont 10 nouveaux :
  - 9 sur les sous-tâches dans `BoardModelTest` : rangement, retirer du parent, changement de groupe, glisser, supprimer, vider, messages ;
  - `TaskChangesTest.parentId`.
- `connectedDebugAndroidTest` : **22 tests**, dont deux nouveaux.
  - `LocalApiTest.sousTaches` :
    - positions par niveau et erreurs du serveur ;
    - réordonner, devenir sous-tâche puis en sortir ;
    - le parent qui change de groupe ;
    - cocher en cascade ;
    - `parentTitle` ;
    - vider les faites, supprimer.
  - `SyncEngineTest.sousTachesSynchronisees` : premier lien (parent avant sous-tâche, `parent_id`), modification, récupération.
- **Migration v4 → v5** sur l'émulateur :
  - ancienne app installée (construite depuis le commit précédent dans un `git worktree`), une liste et deux tâches créées sans serveur ;
  - nouvelle app installée par-dessus : les données sont là, sans erreur Room.
- **Vrais appuis sur l'émulateur** :
  - ajouter deux sous-tâches à la suite depuis le panneau ;
  - cocher depuis le panneau (« 1/2 », la faite est masquée) ;
  - passer d'une sous-tâche à son parent puis fermer (titres intacts, après correction) ;
  - « Retirer du parent » ;
  - appui long = sélection d'une sous-tâche ;
  - Aujourd'hui « maison › Cuisine » ;
  - vue sections ;
  - cocher le parent (cascade, « 2/2 » en vert) ;
  - « Vider les tâches faites (3) » (toujours vide après redémarrage) ;
  - supprimer un parent (« et sa sous-tâche »).
- **Pas testé** : la synchro avec le vrai serveur depuis l'émulateur. Elle est couverte par `SyncEngineTest` avec un faux serveur, et le serveur accepte `parent_id` depuis la 9-1 (tests Postman).

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| L'app plante au démarrage après la mise à jour | La migration ne donne pas le schéma de `TaskEntity` | Logcat : `Migration didn't properly handle`, puis `MIGRATION_4_5` |
| Une sous-tâche s'affiche comme une tâche normale | Board pas rangé | `BoardModel.loadData` → `splitSubtasks` |
| « Une sous-tâche ne peut pas avoir de sous-tâches » sur le téléphone | Règle de `LocalApi.checkParent` (comme le serveur) | Normal : un seul niveau |
| Requête abandonnée à la synchro (400) | Sous-tâche envoyée avant son parent | `SyncEngine` (premier lien : `sortedBy { it.parentId != null }`) |
| Un titre écrit sur la mauvaise tâche | État du panneau partagé entre deux tâches | `key(task.id)` dans `TaskSheet` |
