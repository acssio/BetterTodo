# Étape 9-6 : replier les sous-tâches, et une seule carte par famille

## Objectif

Deux retouches demandées avant de pousser l'étape 9, sur le site et sur Android :

1. **Une petite flèche pour replier / déplier les sous-tâches** d'une tâche.
2. **En vue colonnes**, la tâche et ses sous-tâches dans **une seule carte** (« bulle »), au lieu d'une carte par sous-tâche.

## Ce qu'on voit

- **La flèche** est sur le compteur « ⌄ ☰ 1/3 » de la tâche parente, dans les deux vues. On la touche ou on la clique :
  - `⌄` : les sous-tâches sont affichées ; `›` : elles sont repliées ;
  - le clic ne modifie pas le titre et n'ouvre pas l'overlay.
- **Sans sous-tâche à montrer** (par exemple, toutes faites et masquées), il n'y a pas de flèche, seulement le compteur.
- **Le repli est retenu par appareil**, comme le thème : rien ne change sur le serveur ni dans la base. Sur le site, c'est `localStorage` `bettertodo.collapsedSubtasks` ; sur Android, la DataStore `collapsed_subtasks`.
- **Vue colonnes** :
  - la tâche et ses sous-tâches affichées sont dans la même carte ;
  - un trait fin sépare chaque sous-tâche, et sa case est alignée sous le titre du parent ;
  - repliée, la carte ne montre que la tâche.
- **Vue sections** : des lignes comme avant, avec la flèche en plus.
- **Glisser** :
  - au milieu d'une tâche **repliée**, les tâches vont **à la fin** de ses sous-tâches cachées, puis la tâche se rouvre pour qu'on les voie ;
  - le quart du bas d'une tâche repliée place après elle ;
  - dans une carte ouverte, toute la carte passe en bleu et la ligne bleue se place en retrait.
- Ajouter une sous-tâche depuis l'overlay ou le panneau rouvre aussi le parent.
- Maj+clic et « Tout » ne prennent que ce qui est à l'écran : les sous-tâches repliées n'en font pas partie.

## Comment c'est rangé dans le code

### Site

- `utils/collapsed.ts` : `parseCollapsed`, `toggleCollapsed`, `readCollapsed` / `writeCollapsed` (testés).
- `Workspace` :
  - état `collapsedIds`, action `toggleSubtasks` ;
  - `expandSubtasks` est appelé par `moveTasks` et `createSubtask` ;
  - `collapsedIds` est passé aux vues par `TaskViewProps`.
- `displayOrder(board, showDone, collapsed)` saute les sous-tâches repliées.
- `SubtaskProgress(collapsed, onToggle)` : avec `onToggle`, le compteur devient un bouton avec la flèche. `TaskCard` et `TaskRow` le passent, et posent `data-collapsed` quand la tâche est repliée.
- `dropPlace` : `DropItem.collapsed`. Le milieu d'une tâche repliée donne l'index `AT_END`, et `dropAnchor` place alors après la dernière sous-tâche affichée.
- `Board.renderTask` entoure la famille d'un `div.task-family` (classes `drop-into` et `dragging`). Le style est dans `TaskCard.css` : les cartes à l'intérieur perdent leur bord et leur ombre.

### Android

- `data/CollapsedStore.kt` (DataStore), créé par `HomeScreen` et passé à `HomeViewModel` puis à `BoardModel`.
- `BoardModel` :
  - `collapsedIds`, `toggleSubtasks`, `expandSubtasks` (appelé par `dropTasks` et `createSubtask`) ;
  - `shownSubtasks` (aucune si repliée) ;
  - `collapsedState` (null = pas de flèche).
- `DragDrop.computeDrop(…, collapsed)` et `DragDrop.AT_END`, comme le site.
- `ListScreen.TaskFamily` (vue colonnes) dessine la carte commune : `Column` avec bord et fond, `TaskItem(inFamily = true)` sans bord, et un séparateur entre les tâches.
- `SubtaskProgress(done, total, collapsed, onToggle)` gère la flèche.

## Lancer et tester

```bash
cd web && npm test
```

```bash
cd android && ./gradlew testDebugUnitTest
```

### Vérifié

- **Site** :
  - tsc et oxlint sans erreur ; Vitest : 113 tests (repli, `displayOrder` avec repli, `dropPlace` sur une tâche repliée) ;
  - dans le navigateur, avec de vrais clics :
    - la carte commune s'affiche en vue colonnes ;
    - la flèche replie sans ouvrir le titre ni l'overlay ;
    - « Vaisselle » déposée au milieu de « Cuisine » repliée : la tâche se rouvre et « Vaisselle » est à la fin ;
    - repère bleu sur toute la carte avec la ligne en retrait ;
    - sortie d'une sous-tâche ;
    - ordre intact après rechargement (serveur) ;
    - repli retenu après rechargement ;
    - flèche en vue sections ;
    - console sans erreur.
  - Les glissers ont été envoyés comme vrais événements `DragEvent` aux bonnes coordonnées : le glisser natif du navigateur ne se pilote pas à la souris dans le panneau.
- **Android** :
  - `testDebugUnitTest` : 120 tests ;
  - sur l'émulateur, avec de vrais gestes :
    - carte commune ;
    - flèche ;
    - dépôt au doigt dans une tâche repliée (surlignage, puis la tâche se rouvre avec la nouvelle sous-tâche à la fin) ;
    - sortie d'une sous-tâche ;
    - repli retenu après redémarrage de l'app ;
    - flèche en vue sections.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Pas de flèche | Aucune sous-tâche affichée (faites masquées) | Normal ; sinon `collapsedState` (Android), `toggle` dans `Board` / `SectionsView` |
| Le repli est oublié | `localStorage` bloqué (navigation privée) ou DataStore | `utils/collapsed.ts`, `data/CollapsedStore.kt` |
| Un dépôt dans une tâche repliée va en tête | `data-collapsed` absent, ou `collapsed` non passé à `computeDrop` | `computeDropPlace`, `TaskDragLoop(collapsed = …)` |
| Une carte dans la carte (double bord) | Style de `.task-family > .TaskCard` | `TaskCard.css` ; `TaskItem(inFamily)` sur Android |
