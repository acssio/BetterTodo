# Étape 10-4 : glisser une tâche sur une liste de la barre latérale

## Objectif

Sur le site (ordinateur), on peut **déposer une tâche sur une liste de la barre latérale**. Elle va **à la fin du premier groupe** de cette liste, même si cette liste n'est pas ouverte.

- La liste survolée prend un **fond bleu** (même couleur que la colonne survolée pendant un glisser).
- Une **sélection** de plusieurs tâches se glisse ensemble, dans l'ordre de l'écran.
- Une **tâche normale emmène ses sous-tâches** ; une **sous-tâche sort de son parent** et devient une tâche normale.
- Les listes intelligentes (Aujourd'hui, Planifié, perso) n'acceptent pas le dépôt.
- La barre en mode icônes marche aussi (on dépose sur l'icône).

Pas d'Android (pas de barre latérale), pas de mode mobile du site (pas de barre latérale non plus). Rien ne change sur le serveur : un `PATCH /tasks/{id}` avec `group_id` et sans `position` range déjà la tâche à la fin du groupe.

## Comment c'est rangé dans le code

- `components/Sidebar.tsx` :
  - props `taskDragging` (une tâche est glissée) et `onTaskDrop(listId)` ;
  - état `taskDropListId` (liste survolée) ;
  - `onTaskDragOver` / `onTaskDragLeave` / `onTaskDropped` sur chaque liste. Ils ne réagissent que si une tâche est glissée : glisser une liste vers la vue scindée marche comme avant.
- `components/Sidebar.css` : `.sidebar-item.task-drop` (fond `--drop-over`, bord `--accent`).
- `components/Workspace.tsx` :
  - `onTaskDropOnList` reprend les tâches de `state.drag` (déjà calculées par `startTaskDrag` : la sélection, sans les sous-tâches dont le parent est aussi glissé) ;
  - `moveTasksToList` prend le premier groupe dans le board s'il est affiché, sinon le demande au serveur (`getBoard`). L'écran est mis à jour d'abord : les tâches quittent leur liste (`deleteTaskAndSubtasks`). Ensuite, un PATCH par tâche, l'un après l'autre (`group_id`, plus `parent_id: null` pour une sous-tâche), puis `reloadBoard` et `refreshLists` (compteurs) ;
  - une liste sans aucun groupe : message (`confirmDialog.inform`), rien ne bouge.

## Lancer et tester

```bash
cd web && npx tsc -b && npx oxlint src && npm test
```

### Vérifié

- tsc et oxlint sans erreur, Vitest 121 tests passés.
- Navigateur, avec une liste de test « Test 10-4 », supprimée à la fin. Comme aux étapes 9-3 et 10-3, le glisser HTML5 a été joué avec de vrais `DragEvent` aux vraies coordonnées :
  - survol : fond bleu sur la liste ; lâcher ailleurs l'efface ;
  - tâche simple, puis sous-tâche (sortie de son parent) : à la fin de « Tâches », l'une après l'autre ;
  - tâche avec 3 sous-tâches : arrivée avec ses sous-tâches, compteurs de la barre latérale à jour ;
  - vue scindée : une tâche de la moitié droite déposée sur la liste de gauche, les deux moitiés se mettent à jour ;
  - deux tâches sélectionnées (Cmd+clic) : déplacées ensemble, dans l'ordre ;
  - ordre du serveur identique à l'écran, console sans erreur ;
  - glisser une liste (« Aujourd'hui ») vers la droite ouvre toujours la vue scindée.
- Les tâches de « Déménagement » ont été remises à leur place d'origine.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| La liste ne s'allume pas au survol | `taskDragging` faux (`Workspace.state.drag` vide) | `startTaskDrag`, props de `Sidebar` |
| La tâche n'arrive pas en fin de groupe | Position envoyée avec le PATCH | `moveTasksToList` : n'envoyer que `group_id` (et `parent_id`) |
| Les compteurs de la barre latérale ne bougent pas | `refreshLists` pas appelé | Fin de `moveTasksToList` |
| Glisser une liste vers la vue scindée ne marche plus | Les gestionnaires de dépôt de tâche bloquent le glisser de liste | `onTaskDragOver` doit sortir si `taskDragging` est faux |
