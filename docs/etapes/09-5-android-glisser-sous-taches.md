# Étape 9-5 : app Android, glisser pour créer et ranger les sous-tâches

## Objectif

Le même geste que sur le site (9-3), au doigt : on fait un appui long, puis on glisse. **L'endroit où on lâche** décide du résultat. C'est la fin de l'étape 9 : les sous-tâches marchent partout (serveur, MCP, site, Android).

## Ce qu'on voit

Une tâche normale est coupée en trois bandes :

| Où on lâche | Résultat | Repère |
|---|---|---|
| Quart du **haut** | juste avant elle | ligne bleue pleine largeur |
| **Milieu** | dedans : à la fin de ses sous-tâches | tâche surlignée (bord et fond bleus) + ligne en retrait sous sa dernière sous-tâche |
| Quart du **bas**, si elle a des sous-tâches | en tête de ses sous-tâches | tâche surlignée + ligne en retrait |
| Quart du **bas**, sans sous-tâche | juste après elle | ligne bleue |

Sur une sous-tâche :
- la **moitié haute** place juste avant elle ;
- la moitié basse place après elle ;
- sous la **dernière**, la tâche **sort** de son parent et se place après lui.

Le reste :
- **Une tâche qui a des sous-tâches** ne peut pas devenir une sous-tâche (un seul niveau). Elle se range seulement entre les tâches normales, et ses sous-tâches la suivent, estompées avec elle.
- **Une sélection** se glisse entière. Une sous-tâche dont le parent est aussi sélectionné suit son parent.
- Comme avant : défilement automatique près du haut et du bas, groupe voisin après 0,5 s contre le bord en vue colonnes. Pas de glisser dans les listes intelligentes.

## Comment c'est rangé dans le code

- **`DragDrop.computeDrop`** (pur, testé) applique le tableau ci-dessus.
  - Nouveaux paramètres :
    - `children` : pour chaque tâche, ses sous-tâches affichées ;
    - `canNest` ;
    - `indent` : retrait de la ligne, en px.
  - `DropElement.parentId` : une sous-tâche connaît son parent.
  - `DropTarget.parentId` : `null` = parmi les tâches normales.
  - `NEST_BAND = 0.25f` (comme le site).
  - Les tâches glissées **et leurs sous-tâches** ne reçoivent pas le dépôt.
  - `familyBottom` met la ligne « après une tâche » sous sa dernière sous-tâche.
- **`TaskDragState`** : `canNest` est fixé au départ (`start(…, nest)`), et `updateTarget` reçoit les sous-tâches affichées. `track(…, parentId)` déclare une sous-tâche.
- **`BoardModel`** :
  - `canNest(ids)` ; `visibleChildren()` ;
  - `idsToDrag` garde les sous-tâches, sauf celles dont le parent est glissé ;
  - `dropTasks(ids, groupe, index, parentId)` :
    - voisines = tâches normales du groupe ou sous-tâches du parent ;
    - puis `dropAnchor` / `multiMovePositions` comme avant ;
    - un PATCH par tâche : `position`, plus `parent_id` s'il change, plus `group_id` pour une tâche normale (une sous-tâche va toujours dans le groupe de son parent).
  - `reorder(…, parentId)` :
    - insère parmi les tâches normales ou parmi les sœurs ;
    - les sous-tâches d'une tâche déplacée ne bougent que si elle change de groupe ;
    - « rien n'a bougé » se compare niveau par niveau (`shape`) : déposer une tâche à sa place n'envoie rien.
- **`TaskItem(dropInto)`** : la tâche visée est surlignée. `ListScreen` le passe dans les deux vues.

Rien ne change dans la base ni sur le serveur : tout passe par le `PATCH /tasks/{id}` de la 9-1, recopié dans `LocalApi` à la 9-4.

## Lancer et tester

```bash
cd android && ./gradlew testDebugUnitTest
```

### Vérifié

- `testDebugUnitTest` : **119 tests**, dont 11 nouveaux :
  - 7 dans `DragDropTest` : haut, milieu, bas, sur une sous-tâche, sortie sous la dernière, sœur glissée, sans `canNest`, sous-tâches d'une tâche glissée ;
  - 4 dans `BoardModelTest` : devenir sous-tâche, autre groupe, sortir, réordonner les sœurs et « rien n'a bougé ».
- **Vrais gestes sur l'émulateur**, avec `input motionevent DOWN / MOVE / UP` (appui de 0,9 s puis glisser en 10 pas) :
  - vue colonnes :
    - « beta » au milieu de « alpha » : surlignage et ligne en retrait pendant le geste, puis sous-tâche ;
    - « gamma » dans « alpha » puis avant « beta » (moitié haute) ;
    - « gamma » sous la dernière sous-tâche : elle sort ;
    - le parent « alpha » au milieu de « delta » : il reste une tâche normale, ligne pleine largeur, sa sous-tâche le suit.
  - Ordre intact après redémarrage de l'app.
  - Vue sections : « gamma » au milieu de « alpha » rejoint ses sous-tâches.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Impossible de déposer « dedans » | `canNest` faux (une tâche glissée a des sous-tâches) | `BoardModel.canNest`, `drag.start(…, nest)` |
| Ligne au mauvais endroit parmi les sous-tâches | Mauvais index ou sous-tâches mal déclarées | `DragDropTest`, puis `track(…, parentId)` dans `ListScreen` |
| La tâche revient à sa place après le dépôt | Le PATCH a été refusé et la liste rechargée | Bandeau d'erreur ; corps du PATCH (`parent_id`, `position`) |
| Une requête part alors que rien n'a bougé | Comparaison de `reorder` | `BoardModel.shape` |
| Bandes trop sensibles au doigt | `NEST_BAND` | `ui/DragDrop.kt` (et `utils/dragDrop.ts` sur le site, à garder pareils) |
