# Étape 11-3 : réordonner les listes et les groupes de listes (site)

## Objectif

Dans la barre latérale, sur ordinateur, on change l'ordre en glissant :

- **une liste** :
  - **avant / après une autre liste** : elle prend sa place et entre dans son groupe de listes (ou en sort). C'est la moitié survolée qui décide du côté ;
  - **sur l'en-tête d'un groupe de listes** : elle va à la fin de ses listes (même replié). L'en-tête prend le fond de dépôt ;
  - **sur le titre « Listes »** : en tête des listes hors groupe. C'est le moyen de sortir d'un groupe quand il n'y a aucune liste hors groupe ;
- **un groupe de listes** (glissé par son en-tête) : avant / après un autre groupe de listes.

Un trait bleu montre où l'élément ira, et l'élément glissé est estompé. Le **même glisser d'une liste** l'ouvre toujours en vue scindée s'il se termine dans la zone principale : seule la cible change.

Rien ne change sur le serveur : `PATCH /lists/{id}` (`folder_id`, `position`) et `PATCH /folders/{id}` (`position`) existaient déjà.

## Comment c'est rangé dans le code (`web/src`)

- `utils/sidebarOrder.ts` (nouveau, testé par `sidebarOrder.test.ts`) :
  - `SideDrag` / `SideOver` : ce qui est glissé, ce qui est survolé (liste, groupe de listes, titre « Listes ») et de quel côté ;
  - `listDropPlace` : groupe de listes et position d'arrivée, comptée sans la liste (comme le serveur) ;
  - `sameListPlace` : rien à envoyer si la liste ne bouge pas ;
  - `moveListTo` : les listes réordonnées pour l'écran optimiste.
  - Les groupes de listes réutilisent `groupDropPosition` / `moveGroupTo` de `groupOrder.ts` (10-3).
- `Sidebar.tsx` : état `sideDrag`, géré par la barre elle-même. Méthodes :
  - `startSideDrag` / `endSideDrag` ;
  - `onSideDragOver(event, kind, target)` : la cible n'accepte que le `kind` attendu (`'list'` ou `'folder'`), avec `stopPropagation` pour qu'une liste dans un groupe ne déclenche pas aussi le groupe ;
  - `onSideDrop` calcule la place, puis appelle `onMoveList` / `onMoveFolder`.

  Les lignes de liste gardent aussi les dépôts de tâche (10-4) et de groupe (11-2). `effectAllowed = 'copyMove'` sur une liste : `copy` pour la vue scindée, `move` pour réordonner.
- `Sidebar.css` : `list-drop-before/after`, `folder-drop-before/after`, `root-drop`, `side-dragging`.
- `Workspace.tsx` : `onMoveList` (écran, `PATCH /lists`, puis `refreshLists`) et `onMoveFolder` (écran, `PATCH /folders`, rechargement des groupes de listes en cas d'erreur).

## Lancer et tester

```bash
cd web && npx tsc -b && npx oxlint src && npm test
```

### Vérifié

- tsc et oxlint sans erreur, Vitest 134 tests passés (9 nouveaux).
- Navigateur, avec de vrais `DragEvent` aux vraies coordonnées (le glisser HTML5 ne se pilote pas à la souris dans le navigateur intégré) ; à chaque fois, l'ordre affiché = l'ordre du serveur :
  - Maison sur le haut de Courses : trait au-dessus, Maison passe avant ;
  - Courses sur l'en-tête « Perso » : fond sur l'en-tête, Courses à la fin de Perso ;
  - Lectures (dans Perso) sur le titre « Listes » : trait sous le titre, Lectures en tête hors groupe ;
  - Travail sur le bas de Courses, dans Perso : Courses, Travail ;
  - groupe « Projets » sur le haut de « Perso » : Projets passe avant ;
  - sur soi-même : pas de trait, rien ne bouge ;
  - lâcher sans déposer : plus aucun repère ;
  - toujours bon : glisser une liste dans la zone principale ouvre la vue scindée, et un vrai clic sur un groupe de listes le replie ;
  - console sans erreur.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Pas de trait bleu | `sideDrag` pas encore posé (setTimeout du dragstart) ou mauvais `kind` | `Sidebar.onSideDragOver` |
| La liste arrive un cran trop loin | Position comptée avec la liste glissée | `listDropPlace` (comptée sans elle) |
| L'ordre revient après rechargement | Erreur du PATCH | Console, réponse de l'API |
