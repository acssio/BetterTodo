# Étape 9-2 : site, affichage des sous-tâches et overlay

## Objectif

Le site affiche les sous-tâches que le serveur gère depuis la 9-1, et permet de les créer, cocher, ouvrir, sortir de leur parent et supprimer. Le **glisser** (déposer une tâche au milieu d'une autre pour en faire une sous-tâche, glisser une sous-tâche) vient à la 9-3.

## Ce qu'on voit

- **Vue colonnes** : les sous-tâches sont des cartes **en retrait** (20 px) sous leur parent.
- **Vue sections** : des lignes en retrait, avec la case alignée sous le titre du parent.
- **Compteur « 1/3 »** (icône Lucide `ListChecks`) sur le parent : sous-tâches faites / total, **en vert** quand tout est fait. Il compte aussi les sous-tâches faites masquées.
- **Tâches faites masquées** (l'œil) : une sous-tâche faite disparaît, et une tâche faite disparaît avec toutes ses sous-tâches.
- **Aujourd'hui, Planifié, listes intelligentes** : une sous-tâche apparaît seule, avec le badge **« Liste › Parent »**. Si la place manque, c'est le badge qui se coupe avec « … », pas le titre.
- **Overlay d'une tâche normale** : une partie **Sous-tâches** (avec « 2/5 ») entre Tags et Notes. Chaque sous-tâche a sa case, et son titre ouvre son propre overlay. Le champ **« Ajouter une sous-tâche »** crée à chaque Entrée et garde le focus pour enchaîner.
- **Overlay d'une sous-tâche** : à la place de « Groupe » (une sous-tâche reste dans le groupe de son parent), **« Sous-tâche de »** avec le titre du parent (cliquable pour revenir à son overlay) et **« Retirer du parent »**.
- **Clic droit sur une sous-tâche** : « Retirer du parent ».
- **Suppression** : le message dit combien de sous-tâches partent avec, par exemple « Supprimer cette tâche et 1 sous-tâche ? ». « Vider les tâches faites (N) » compte aussi les sous-tâches emportées.

## Comment c'est rangé dans le code

### Les sous-tâches à part dans chaque groupe

L'API envoie un board **à plat** : toutes les tâches d'un groupe dans `tasks`, chacune avec son `parent_id`. `ApiClient.getBoard` les range avec **`splitSubtasks`** :

```ts
interface BoardGroup extends Group {
    tasks: Task[]    // Tâches normales, dans l'ordre
    subtasks: Task[] // Sous-tâches du groupe (toutes, faites comprises)
}
```

**Pourquoi** : tout le code qui calcule des positions (glisser-déposer, `dropAnchor`, `multiMovePositions`, Maj+clic) lit `group.tasks`. Les positions de l'API ne comptent que les tâches du même niveau (9-1), donc ce code reste juste sans changement. Les sous-tâches sont lues seulement là où il faut : `findTask`, `replaceTask`, les compteurs, l'affichage.

### `utils/board.ts` (fonctions pures, testées)

| Fonction | Rôle |
|---|---|
| `splitSubtasks` | range les sous-tâches de l'API dans `subtasks` |
| `subtasksOf`, `subtaskProgress` | les sous-tâches d'une tâche, et le compteur « faites / total » |
| `displayOrder` | l'ordre de l'écran : chaque tâche suivie de ses sous-tâches (Maj+clic, « Tout ») |
| `setDone` | cocher coche aussi les sous-tâches, décocher non (comme le serveur) |
| `setParent` | devenir une sous-tâche (dans le groupe du parent) ou en sortir, à la fin des voisines |
| `deleteTaskAndSubtasks` | supprimer une tâche et ses sous-tâches (`removeTask` n'enlève qu'elle, pour les déplacements) |
| `clearDoneTasks` | « vider les faites » : les tâches faites et **toutes** les sous-tâches d'une tâche faite |
| `moveTask`, `placeTask` | une tâche emmène ses sous-tâches ; une sous-tâche envoyée dans un autre groupe devient normale |

Changements de fonctions existantes :
- `findTask` / `replaceTask` / `removeTask` / `appendTask` cherchent aussi dans `subtasks` ;
- `countOpenTasks` compte les sous-tâches (comme `open_tasks` de l'API) ;
- `countDoneTasks` compte ce que « vider » emporte ;
- `hideDoneTasks` ne filtre que les tâches normales : les vues cachent elles-mêmes les sous-tâches faites, pour garder le bon compteur.

### Les vues

- `Board` et `SectionsView` ont une méthode `renderTask(group, task, dragging)` qui rend la tâche (avec `progress`) puis ses sous-tâches (prop `subtask`). Les props de `TaskCard` et `TaskRow` ne sont écrites qu'une fois (`renderCard` / `renderRow`).
- Une sous-tâche porte **`data-parent-id`**. `computeDropIndex` l'ignore, donc l'index sous la souris ne compte que les tâches normales.
- **Pas encore de glisser** pour une sous-tâche : `draggable` faux, pas de glisser au doigt. Glisser une sélection laisse ses sous-tâches de côté (`dragTaskIds`). Une sous-tâche se sélectionne quand même, et « Supprimer » et « Déplacer » marchent : déplacée dans un autre groupe, elle devient une tâche normale.

### Workspace

- `createSubtask(parent, title)` : `api.createTask(groupe du parent, title, null, parent.id)`.
- `updateTask` range tout de suite une tâche dont `parent_id` change (`setParent`), et coche les sous-tâches avec `done` (`setDone`).
- `deleteTasks` :
  - calcule ce qui part (les tâches et leurs sous-tâches) pour la sélection, l'overlay et les listes intelligentes ;
  - **n'envoie pas** de DELETE pour une sous-tâche dont le parent est aussi supprimé : le serveur l'a déjà supprimée en cascade, elle répondrait 404.
- `moveTasks` / `moveSelection` passent les sous-tâches (`subtasksEverywhere`, cherchées dans les deux moitiés) à `placeTask`. Une sous-tâche dont le parent est aussi déplacé n'a pas de requête à elle.
- `renderPopover` donne à `TaskPopover` :
  - `subtasks` (`null` depuis une liste intelligente : on ne connaît pas toute la liste) ;
  - `parentTitle` (de la liste ouverte, ou `parent_title` de l'API) ;
  - les rappels `onAddSubtask`, `onToggleSubtask`, `onOpenSubtask`, `onOpenParent`.

## Lancer et tester

```bash
cd web && npm test && npx oxlint src && npx tsc -b
```

```bash
docker compose up -d --build --wait web
```

### Vérifié

- `npm test` : **100 tests** (18 nouveaux sur les sous-tâches dans `board.test.ts`), `oxlint` et `tsc` sans erreur ;
- dans le navigateur, avec de vrais clics, sur une pile Docker de test (base neuve) :
  - vue colonnes et vue sections : retrait, compteur, sous-tâche faite masquée, vert quand tout est fait ;
  - overlay du parent : ajouter deux sous-tâches à la suite (Entrée), cocher depuis l'overlay, ouvrir une sous-tâche ;
  - overlay d'une sous-tâche : « Sous-tâche de », « Retirer du parent » (elle repasse à la fin du groupe) ;
  - cocher le parent sur sa carte : les sous-tâches sont cochées, ce qui est confirmé après rechargement ;
  - « Aujourd'hui » : badge « Déménagement › Changer d'adresse » ;
  - clic droit : « Supprimer » (message avec la sous-tâche, compteurs à jour), « Retirer du parent » ;
  - « Vider les tâches faites (5) » : le parent fait et ses sous-tâches partent ;
  - en taille mobile (375 × 812) : panneau du bas, ajouter une sous-tâche, cocher ;
- glisser-déposer d'un parent (en tête de son groupe, puis dans l'autre groupe) : ses sous-tâches suivent à l'écran et sur le serveur, et les positions sont comptées à part. Le glisser « à la souris » de l'outil de test ne déclenche pas le glisser-déposer HTML5 : les événements `dragstart` / `dragover` / `drop` ont été envoyés aux éléments de la page, et ce sont les gestionnaires du site qui ont tourné.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Une sous-tâche s'affiche comme une tâche normale | Board pas passé par `splitSubtasks` | `ApiClient.getBoard` |
| La ligne bleue de dépôt est décalée sous une tâche qui a des sous-tâches | Sous-tâche sans `data-parent-id` | `TaskCard` / `TaskRow`, `computeDropIndex` |
| Compteur « 0/2 » alors qu'une sous-tâche est faite | Sous-tâches filtrées avant le calcul | `hideDoneTasks` ne doit filtrer que `tasks` |
| Erreur 404 en supprimant une sélection | DELETE envoyé pour une sous-tâche déjà partie avec son parent | `roots` dans `Workspace.deleteTasks` |
| Le titre est coupé dans Aujourd'hui | Le badge prend la place | `.TaskRow:has(.row-list) .row-title` dans `TaskRow.css` |
