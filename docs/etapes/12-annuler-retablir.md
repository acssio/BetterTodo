# Étape 12 : annuler / rétablir (Cmd+Z / Ctrl+Z) sur le site

## Objectif

Sur ordinateur, **Cmd+Z** (Mac) ou **Ctrl+Z** (Windows / Linux) annule la dernière action, et **Cmd+Maj+Z** / **Ctrl+Maj+Z** (ou **Ctrl+Y**) la rétablit. Un message en bas de l'écran dit ce qui a été fait : « Annulé : Supprimer 2 tâches », « Rétabli : Cocher la tâche ».

### Ce qui s'annule

| Action | Annuler remet… |
|---|---|
| Cocher / décocher une tâche | l'état de la tâche **et** celui de ses sous-tâches (cocher un parent les coche) |
| Modifier une tâche (titre, notes, échéance, heure, urgence, tags, groupe, parent) | les anciennes valeurs. Les frappes de suite dans le même champ (moins de 3 s d'écart) comptent pour une seule action |
| Ajouter une tâche ou une sous-tâche (aussi la Quick task) | la tâche est supprimée ; rétablir la recrée **avec le même id** |
| Supprimer des tâches (sélection, clic droit, overlay) | les tâches et leurs sous-tâches, **avec le même id**, leurs tags, notes, échéance, état « faite », à leur place |
| Glisser des tâches (dans un groupe, vers un autre, dans une tâche, vers une liste de la barre latérale), « Déplacer » sur mobile | groupe, parent et position de chaque tâche |
| Renommer / déplacer un groupe, l'envoyer dans une autre liste | le nom, la place, la liste |
| Modifier une liste (nom, couleur, icône, vue, tâches faites affichées, groupe de listes), la déplacer dans la barre latérale | les anciennes valeurs et la place |
| Renommer / déplacer un groupe de listes | le nom, la place |

### Ce qui ne s'annule pas (choix du 2026-12-14)

- **Supprimer une liste, un groupe, un groupe de listes**, et **vider les tâches faites** : trop de données emportées, et ces actions demandent déjà une confirmation.
- Créer une liste, un groupe, un groupe de listes ; replier un groupe de listes.
- Tout ce qui se fait dans les Paramètres et la console admin (Cmd+Z n'y fait rien).

### Règles

- **Pendant la frappe** (champ de texte, overlay, renommage sur place), Cmd+Z reste celui du navigateur : il annule la frappe, pas une action de l'app.
- Pendant une confirmation, Cmd+Z ne fait rien.
- L'historique est **en mémoire, dans l'onglet** : il disparaît au rechargement. Il garde les 100 dernières actions. Une nouvelle action vide « à rétablir ».
- Si la même tâche a été modifiée ailleurs entre-temps (téléphone, Claude), annuler remet quand même l'ancienne valeur.
- Rien sur Android pour l'instant (pas de clavier).

## Comment c'est rangé dans le code

### Site (`web/src`)

- `utils/undo.ts` (nouveau, testé par `undo.test.ts`) :
  - `UndoHistory` : deux piles, `push` (avec regroupement par `mergeKey`), `takeUndo`, `takeRedo`, limite de 100 ;
  - `UndoEntry` : `label`, `mergeKey`, `undo()`, `redo()` ;
  - `restoreChanges(before, fields)` : le PATCH qui remet ces champs. L'échéance va avec son heure ; groupe, parent et position vont ensemble ; pas de groupe pour une sous-tâche ;
  - `restoreOrder` : tâches normales puis sous-tâches, par position croissante, pour que chacune retrouve sa place ;
  - `changedFields`, `tasksLabel`.
- `components/Workspace.tsx`, partie « Annuler / rétablir » :
  - `history`, `remember(entry)` : appelé **après** le succès de chaque action annulable ;
  - `onUndo` / `onRedo` → `replay` : ferme l'overlay, les menus et la sélection, exécute, affiche le message, puis relit les groupes de listes, les boards et les listes. `replaying` bloque les touches pendant ce temps ;
  - `taskSnapshots(ids)` : copie des tâches **avant** l'action. `deletionSnapshots(ids)` fait de même avec les sous-tâches ; pour une tâche vue seulement dans une liste intelligente, il relit le board de sa liste ;
  - `restoreTasks`, `recreateTasks` (POST avec l'id, puis l'état « faite » : parents d'abord, puis l'état exact des sous-tâches), `sendAll` (rejouer des déplacements) ;
  - `onDocumentKeyDown` : Cmd/Ctrl+Z et Maj / Ctrl+Y, sauf dans un champ, dans les Paramètres, la console admin ou une confirmation.
- `api/ApiClient.ts` : `recreateTask(task)` (POST `/groups/{id}/tasks` avec `id`, `notes`, `tags`, `due_*`, `urgency_id`, `parent_id`, `position`).

### Serveur (`api/internal/handlers/tasks.go`)

Une tâche créée avec un `id` efface la ligne de `sync_deletions` qui la concerne, dans la même transaction. Sans ça, un téléphone qui se synchronise après coup recevrait la tâche **et** sa suppression : il appliquerait la suppression après, et la tâche disparaîtrait chez lui.

## Lancer et tester

```bash
cd web && npx tsc -b && npx oxlint src && npm test
```

```bash
docker compose up -d --build --wait api
```

```bash
/Users/acssiociardo/.local/bin/postman collection run api/tests/bettertodo-api-donnees.postman_collection.json --env-var adminEmail=… --env-var adminPassword=…
```

### Vérifié

- tsc et oxlint sans erreur, Vitest 147 tests passés (13 nouveaux pour `undo.ts`).
- `go vet`, `go test` ; collection « données » : 216 requêtes, 332 assertions, aucune en échec. Nouvelle partie « Annuler une suppression » : recréée avec son id, à sa place ; la suppression disparaît de `/sync`, la tâche y apparaît.
- Navigateur, avec de **vraies touches** Cmd+Z / Cmd+Maj+Z, de vrais clics et une vraie frappe. Le glisser a été joué avec de vrais `DragEvent`.
  - Cocher « Poires » → Cmd+Z : décochée (écran et serveur), « Annulé : Cocher la tâche ». Cmd+Maj+Z : recochée.
  - Sélection de « Pommes » (tags, échéance avec heure, notes, deux sous-tâches dont une faite) et « Ménage », Suppr, confirmation → Cmd+Z : **tout revient à l'identique**, mêmes ids et mêmes positions. Pendant la confirmation, Cmd+Z ne fait rien.
  - Glisser « Ménage » en tête → Cmd+Z : ordre d'origine.
  - Groupe « Fruits » envoyé sur Maison, puis liste Maison déplacée dans Perso → Cmd+Z deux fois : la liste revient hors groupe, en tête ; le groupe revient dans Courses avec toutes ses tâches.
  - Renommer sur place : Cmd+Z **dans le champ** ne déclenche rien dans l'app. Après Entrée, Cmd+Z remet « Ménage ».
  - Ajouter « Bananes » → Cmd+Z : supprimée ; Cmd+Maj+Z : recréée avec le même id.
  - Console : une seule erreur, venue d'un Cmd+Z envoyé par script sur `document` (pas un élément). Elle est corrigée (`target instanceof Element`) ; plus aucune erreur ensuite.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Cmd+Z ne fait rien | Le curseur est dans un champ, ou les Paramètres / une confirmation sont ouverts | Cliquer dans le vide, puis Cmd+Z |
| « Rien à annuler » après un rechargement | L'historique est en mémoire seulement | Normal |
| Une action n'est pas annulable | Elle n'appelle pas `remember()` | Voir le tableau ci-dessus, `Workspace.remember` |
| Une tâche recréée disparaît sur le téléphone | Ligne de `sync_deletions` pas effacée | `TaskHandler.Create` (id fourni) |
| Tâches remises dans le mauvais ordre | Ordre de remise | `restoreOrder` (positions croissantes, parents d'abord) |
