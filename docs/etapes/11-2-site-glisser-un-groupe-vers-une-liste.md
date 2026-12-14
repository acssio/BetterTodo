# Étape 11-2 : glisser un groupe vers une autre liste (site)

## Objectif

Sur ordinateur, on glisse déjà l'en-tête d'un groupe pour le changer de place dans sa liste (10-3). On peut maintenant l'envoyer, **avec toutes ses tâches**, dans une autre liste :

- **sur une liste de la barre latérale** : il va **à la fin** de cette liste, qu'elle soit ouverte ou non. La liste survolée prend le même fond que pour une tâche (10-4). Sa propre liste n'accepte pas le dépôt ;
- **en vue scindée, dans l'autre moitié** : il va **à la place visée**, avant ou après le groupe survolé, avec le même trait bleu qu'en 10-3.

Une liste qui n'a plus aucun groupe ne peut recevoir un groupe que par la barre latérale (il n'y a pas d'en-tête à survoler).

Le site en mode mobile ne change pas (en-têtes non glissables).

## Comment c'est rangé dans le code (`web/src`)

- `api/ApiClient.ts` : `moveGroupToList(groupId, listId, position | null)` → `PATCH /groups/{id}` avec `list_id` (11-1).
- `utils/groupOrder.ts` : `sendGroupToList(board, group, listId, position)` (pure, testée) : le groupe quitte le board de son ancienne liste et arrive dans celui de `listId`, à `position` ou à la fin. Appliquée à chaque board affiché par `updateBoards`.
- `Workspace.tsx` :
  - `dropGroup` cherche le board du **groupe survolé** (et non plus celui du groupe glissé) : si c'est une autre liste, `moveGroupToList` ; sinon, le déplacement dans la liste de 10-3 ;
  - `onGroupDropOnList(listId)` : dépôt sur la barre latérale, à la fin ;
  - `moveGroupToList` : écran d'abord, puis l'API ; en cas d'erreur, message et rechargement. Ensuite, les compteurs des listes (`refreshLists`) et les listes intelligentes affichées (le nom de la liste d'origine de leurs tâches a changé).
- `TaskDropZone.tsx` : un groupe d'une autre liste est accepté (avant : refusé).
- `Sidebar.tsx` : props `groupDragListId` (liste du groupe glissé, ou null) et `onGroupDrop` ; `acceptsDrop(listId)` décide pour une tâche comme pour un groupe.

## Lancer et tester

```bash
cd web && npx tsc -b && npx oxlint src && npm test
```

Il faut l'API de 11-1 (`docker compose up -d --build --wait api`).

### Vérifié

- tsc et oxlint sans erreur, Vitest 125 tests passés (4 nouveaux pour `sendGroupToList`).
- Navigateur, avec l'API de test. Le glisser HTML5 ne se pilote pas à la souris dans le navigateur intégré : il a été joué avec de vrais `DragEvent` aux vraies coordonnées. La vue scindée a été ouverte par un vrai Cmd+clic.
  - « Légumes » sur sa propre liste dans la barre latérale : pas de fond, rien ne bouge ;
  - « Légumes » sur « Maison » : fond de dépôt, le groupe quitte Courses, compteurs Courses 2 / Maison 2 ;
  - vue scindée : « Fruits » déposé sur la moitié gauche de « Tâches » de Maison : trait bleu à gauche, ordre Fruits, Tâches, Légumes, le même sur le serveur ;
  - retour de « Fruits » dans Courses, qui n'avait plus de groupe, par la barre latérale ;
  - toujours bon : réordonner les groupes dans une liste (10-3) et déposer une tâche sur une liste (10-4) ;
  - console sans erreur.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| La liste de la barre latérale ne réagit pas | C'est la liste du groupe glissé | Normal : `Sidebar.acceptsDrop` |
| Le groupe revient dans sa liste | Erreur de l'API (rechargement) | Console, réponse du PATCH |
| Le groupe arrive au mauvais endroit dans l'autre moitié | Groupe survolé mal retrouvé | `Workspace.dropGroup`, `groupDropPosition` |
