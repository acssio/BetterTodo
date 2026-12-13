# Étape 9-3 : site, glisser pour créer et ranger les sous-tâches

## Objectif

Créer, réordonner et sortir des sous-tâches **en glissant**, à la souris comme au doigt (mode mobile). On garde le même geste que pour déplacer une tâche : c'est **l'endroit où on lâche** qui décide.

## Ce qu'on voit

Une tâche normale est coupée en trois bandes :

| Où on lâche | Résultat | Repère |
|---|---|---|
| Quart du **haut** | juste avant elle, parmi les tâches normales | ligne bleue |
| **Milieu** | dedans : à la fin de ses sous-tâches | tâche surlignée + ligne bleue en retrait sous sa dernière sous-tâche |
| Quart du **bas**, si ses sous-tâches sont dessous | en tête de ses sous-tâches | tâche surlignée + ligne en retrait |
| Quart du **bas**, sans sous-tâche | on passe à la tâche suivante (avant elle) | ligne bleue |

Sur une sous-tâche, la **moitié du haut** place juste avant elle, parmi ses sœurs. La moitié du bas passe à la suivante. Sous la dernière sous-tâche, on retombe entre deux tâches normales, ce qui **fait sortir** une sous-tâche de son parent.

Le reste :
- **Une sous-tâche se glisse** maintenant comme une tâche, à la souris et au doigt (appui long puis glisser).
- **Une tâche qui a des sous-tâches ne peut pas devenir une sous-tâche** (un seul niveau). Quand on la glisse, il n'y a pas de bande du milieu : chaque tâche normale est coupée en deux, comme avant. Ses sous-tâches la suivent.
- **Une sélection** se glisse entière, sous-tâches comprises. Une sous-tâche dont le parent est aussi sélectionné n'est pas glissée à part : elle suit son parent.
- **Entre deux listes** (vue scindée), on peut aussi déposer dans une tâche de l'autre liste.

## Comment c'est rangé dans le code

### `utils/dragDrop.ts`

- `DropTarget` gagne **`parentId`** : `null` = parmi les tâches normales du groupe, sinon parmi les sous-tâches de ce parent. `index` est compté parmi les voisines **de ce niveau**, sans les tâches glissées.
- `DragState` gagne **`canNest`** : vrai si aucune tâche glissée n'a de sous-tâches.
- **`dropPlace(items, y, canNest)`** est une fonction pure (testée) qui applique le tableau ci-dessus. `NEST_BAND = 0.25` est la taille des bandes du haut et du bas.
- **`computeDropPlace(container, y, dragIds, canNest)`** lit la place des tâches affichées (`data-task-id`, `data-parent-id`) et appelle `dropPlace`. Elle ignore les tâches glissées **et leurs sous-tâches**.
- `computeDropIndex` reste pour les niveaux d'urgence des Paramètres.

### Les vues

- `TaskDropZone` dessine la ligne bleue seulement quand `target.parentId === null`.
- `Board.renderTask` / `SectionsView.renderTask` dessinent la ligne **parmi les sous-tâches** (`.drop-indicator.drop-subtask`, en retrait) et passent `dropInto` à la tâche visée.
- `TaskCard` / `TaskRow` : la prop `dropInto` ajoute la classe `drop-into` (bord ou trait `--accent`, fond `--selected`). Les sous-tâches ne sont plus exclues de `draggable` ni du glisser au doigt.

### `utils/board.ts`

`placeTask(board, task, groupId, index, children, parentId)` : avec un `parentId`, la tâche devient une sous-tâche, insérée avant la sœur n° `index` (ou à la fin).

### Workspace

- `startTaskDrag` / `touchDragStart` calculent `canNest`, et `dragTaskIds` garde les sous-tâches de la sélection sauf celles dont le parent est sélectionné.
- `moveTasks(taskIds, place)` :
  - les voisines sont `group.tasks` ou `subtasksOf(board, parentId)` ;
  - puis le même calcul qu'avant (`dropAnchor`, `multiMovePositions`) ;
  - chaque `PATCH` envoie `position`, plus :
    - **`parent_id`** s'il change ;
    - `group_id` seulement pour une tâche qui reste normale : le serveur met une sous-tâche dans le groupe de son parent.

Aucun changement côté serveur : tout passe par le `PATCH /tasks/{id}` de la 9-1.

## Lancer et tester

```bash
cd web && npm test && npx oxlint src && npx tsc -b
```

### Vérifié

- `npm test` : **109 tests** (7 sur `dropPlace`, 2 sur `placeTask` avec parent) ; `oxlint` et `tsc` sans erreur.
- Dans le navigateur, sur la pile de test :
  - **à la souris** : on envoie aux éléments de la page les événements `dragstart` / `dragover` / `drop`, et ce sont les gestionnaires du site qui tournent. L'outil de test ne sait pas faire un vrai glisser HTML5. Cas vérifiés :
    - milieu d'une tâche → sous-tâche ;
    - moitié haute d'une sous-tâche → en tête de ses sœurs ;
    - sous-tâche dans une tâche d'un autre groupe ;
    - haut d'une tâche normale → la sous-tâche sort ;
    - une tâche qui a des sous-tâches, lâchée au milieu d'une autre → reste normale.
  - Le serveur a le même arbre que l'écran après chaque dépôt.
  - Repères vus à l'écran en vue colonnes et en vue sections.
  - **Au doigt**, en taille mobile, avec des `PointerEvent` de type `touch` (appui de 650 ms, puis glisser) :
    - haut d'une tâche → ligne bleue, la sous-tâche sort ;
    - milieu → tâche surlignée, elle redevient une sous-tâche.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Impossible de déposer « dedans » | `canNest` faux (une tâche glissée a des sous-tâches) | `Workspace.canNest` |
| La ligne bleue est au mauvais endroit parmi les sous-tâches | Index mal compté | `dropPlace` (tests dans `dragDrop.test.ts`) puis `renderTask` (qui saute les tâches glissées) |
| Erreur 400 « Une tâche qui a des sous-tâches ne peut pas devenir une sous-tâche » | `canNest` pas à jour | `subtasksEverywhere` |
| Sous-tâche revenue à sa place après le dépôt | Le PATCH a échoué et le board a été rechargé | Onglet Réseau : corps du `PATCH /tasks/{id}` (`parent_id`, `position`) |
| Bandes trop petites ou trop grandes | `NEST_BAND` | `utils/dragDrop.ts` |
