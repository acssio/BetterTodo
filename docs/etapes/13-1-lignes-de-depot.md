# Étape 13-1 : une ligne bleue entre deux éléments

## Objectif

Quand on glisse un groupe (vue colonnes ou sections), une liste ou un groupe de listes (barre latérale), l'endroit où il ira était montré par un **trait sur le bord** de l'élément visé. On le voyait mal, et ce n'était pas le même repère que pour les tâches.

Maintenant, c'est une **ligne à part, au milieu de l'espace** entre les deux éléments. Elle a le même style que la ligne de dépôt d'une tâche (`.drop-indicator` : bleu `--accent`, 3 px, bouts arrondis) :

- vue colonnes : ligne verticale au milieu des 16 px entre deux colonnes, de la hauteur de la colonne visée ;
- vue sections : ligne horizontale au milieu des 16 px entre deux sections ;
- barre latérale : ligne horizontale entre deux listes ou deux groupes de listes. Elle est en retrait pour les listes d'un groupe de listes, et apparaît sous le titre « Listes » quand on y dépose une liste.

Une liste déposée **sur** l'en-tête d'un groupe de listes (pour y entrer) garde son fond bleuté : c'est « dedans », pas « entre ».

## Comment c'est fait

**CSS seulement**, rien dans la logique : les classes `group-drop-before/after`, `list-drop-before/after`, `folder-drop-before/after` et `root-drop` existaient déjà (10-3, 11-3).

- La ligne est un pseudo-élément (`::before` pour « avant », `::after` pour « après ») en `position: absolute`, placé dans l'espace : `-9.5px` pour un espace de 16 px (16 / 2 + 3 / 2), `-10.5px` pour une section (sa bordure de 1 px), `-2.5px` dans la barre latérale (2 px d'espace).
- `pointer-events: none` : la ligne ne gêne pas le glisser.
- Pas d'élément ajouté dans la page, donc rien ne bouge pendant le glisser.
- Fichiers : `TaskDropZone.css` (groupes), `Sidebar.css` (listes, groupes de listes, titre).
- `.section` n'a plus `overflow: hidden`, qui aurait coupé la ligne. L'en-tête de section garde ses coins arrondis par son propre `border-radius`.

## Tester

Glisser un groupe par son en-tête, une liste ou un groupe de listes par son nom : la ligne apparaît entre les deux éléments où il ira.

Vérifié dans le navigateur (vrais `DragEvent` envoyés à de vraies coordonnées), en colonnes, en sections et dans la barre latérale (liste dans un groupe de listes, groupe de listes avant un autre). Au relâchement, plus aucun repère ne reste.

## Où regarder en cas de problème

| Symptôme | Où regarder |
|---|---|
| Ligne coupée | Un parent avec `overflow: hidden` (comme l'était `.section`) |
| Ligne mal centrée | Les décalages `-9.5px` / `-10.5px` / `-2.5px` doivent suivre les `gap` (`.board-scroll`, `.SectionsView`, `.sidebar-lists`) |
| Coins de l'en-tête de section carrés | `.section-head` `border-radius` dans `SectionsView.css` |
