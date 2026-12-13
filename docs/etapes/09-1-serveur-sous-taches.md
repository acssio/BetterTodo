# Étape 9-1 : serveur et MCP, sous-tâches

## Objectif

Une tâche peut avoir des **sous-tâches**. Cette étape prépare le serveur et le serveur MCP. Le site (9-2, 9-3) et l'app Android (9-4, 9-5) viendront ensuite.

Règles validées le 2026-12-13 :

- **un seul niveau** : une sous-tâche ne peut pas avoir de sous-tâches, et une tâche qui en a ne peut pas devenir une sous-tâche ;
- une sous-tâche est **une vraie tâche** (échéance, heure, tags, urgence, notes), **toujours dans le groupe de son parent** ;
- **cocher le parent coche ses sous-tâches**, le décocher ne les décoche pas ;
- **supprimer le parent supprime ses sous-tâches**, et « vider les faites » les emporte aussi ;
- dans Aujourd'hui / Planifié et les listes intelligentes, une sous-tâche apparaît seule si elle correspond, avec le titre de son parent.

## Fichiers

```
api/
  migrations/013_subtasks.sql        → NOUVEAU : tasks.parent_id (ON DELETE CASCADE)
  internal/handlers/tasks.go         → parent_id en création / modification, checkParent, cascade cocher / déplacer / supprimer
  internal/handlers/lists.go         → « vider les faites » emporte les sous-tâches d'une tâche faite
  internal/handlers/due.go           → parent_id et parent_title dans /tasks/due
  internal/handlers/smartlists.go    → pareil dans /smart-lists/{id}/tasks
  internal/handlers/sync.go          → GET /sync envoie les parents avant leurs sous-tâches
  tests/generer_collection_donnees.py, bettertodo-api-donnees.postman_collection.json → partie « Sous-tâches »
mcp/
  types.go, tools.go                 → parent_task_id (create_task, update_task), subtasks (get_list), parent (get_due_tasks)
  tools_test.go                      → TestNestTasks
```

## Ce qui change dans l'API

### Le champ `parent_id`

Chaque tâche renvoyée a maintenant un champ **`parent_id`** : l'id de la tâche parente, ou `null`. Le board (`GET /lists/{id}/board`) reste **à plat** : les sous-tâches sont dans le tableau `tasks` du groupe, à côté des tâches normales. C'est le client qui les range sous leur parent.

### Les positions

Les positions sont comptées **entre tâches du même parent** :

```
Groupe « Courses »
  Emballer          position 0   (tâches normales : 0, 1, 2…)
    Cartons         position 0   (sous-tâches d'Emballer : 0, 1, 2…)
    Camion          position 1
  Ranger            position 1
```

C'est `taskOrdering` qui le fait : ses « voisines » sont les tâches du même groupe **et** du même parent (`parent_id IS NOT DISTINCT FROM $2`, qui compare aussi deux `NULL`). Les clients qui calculent une position (glisser-déposer) doivent donc compter seulement les voisines du même niveau.

### Créer une sous-tâche

`POST /groups/{id}/tasks` avec `"parent_id": "<id du parent>"`. Le parent doit être une tâche normale **de ce groupe**.

| Cas | Réponse |
|---|---|
| parent inconnu, ou d'un autre compte | **400** « Tâche parente inconnue » |
| parent dans un autre groupe | **400** « La tâche parente doit être dans ce groupe » |
| parent qui est lui-même une sous-tâche | **400** « Une sous-tâche ne peut pas avoir de sous-tâches » |

### Modifier : `PATCH /tasks/{id}`

| Envoyé | Effet |
|---|---|
| `"parent_id": "<id>"` | devient la sous-tâche de cette tâche, **dans son groupe**, à la fin de ses sous-tâches (ou à `position`) |
| `"parent_id": null` | sort du parent : tâche normale du même groupe (ou de `group_id`), à la fin |
| `"group_id"` d'un **autre** groupe, sans `parent_id` | une sous-tâche **sort de son parent**, c'est ce qu'il faut pour « Déplacer » vers un autre groupe. Une tâche normale **emmène ses sous-tâches** |
| `"done": true` | coche aussi les sous-tâches pas encore faites |

Refusé avec 400 : être sa propre sous-tâche, prendre une sous-tâche comme parent, donner un parent à une tâche qui a des sous-tâches, ou envoyer un `group_id` différent de celui du parent.

**Pourquoi un autre groupe fait sortir la sous-tâche** : les apps déjà installées (le site jusqu'à la 9-2, Android jusqu'à la 9-4) ne connaissent pas `parent_id`. Quand elles déplacent une tâche dans un autre groupe, le serveur garde ses règles sans leur renvoyer d'erreur.

### Supprimer

`DELETE /tasks/{id}` supprime la tâche **et ses sous-tâches**. **Chacune est notée** dans `sync_deletions`, pas seulement le parent. Une app qui ne connaît pas encore les sous-tâches ne les supprimerait pas d'elle-même. « Vider les faites » supprime les tâches faites et **toutes** leurs sous-tâches, même pas cochées.

### Aujourd'hui, Planifié, listes intelligentes

Une sous-tâche y apparaît **seule** si elle correspond, avec `parent_id` et **`parent_title`** (le titre du parent, `null` pour une tâche normale). Les clients pourront afficher « Liste › Parent ». Les compteurs (`open_tasks`, `/tasks/due/counts`) comptent aussi les sous-tâches à faire.

### Synchro

`GET /sync` envoie `parent_id` avec chaque tâche, **les parents d'abord** (`ORDER BY t.parent_id IS NOT NULL, …`). La base du téléphone (9-4) aura la même clé étrangère que PostgreSQL : un enfant enregistré avant son parent serait refusé.

### Où sont vérifiées les règles

La base garantit seulement le lien (`REFERENCES tasks(id) ON DELETE CASCADE`) et « pas son propre parent » (`CHECK`). Le **niveau unique** et le **même groupe** sont vérifiés dans `TaskHandler` (`checkParent`, et les `UPDATE` qui font suivre les sous-tâches), comme les autres règles de l'API.

## MCP

- `get_list` : chaque tâche a ses sous-tâches dans **`subtasks`** (`nestTasks`, testé). Une tâche faite masquée emporte ses sous-tâches ;
- `get_due_tasks` : **`parent`** = titre de la tâche parente ;
- `create_task` : **`parent_task_id`** crée une sous-tâche dans le groupe du parent (`list_id` n'est alors plus nécessaire) ;
- `update_task` : **`parent_task_id`** = devenir une sous-tâche, vide = sortir du parent.

Toujours 13 outils, et toujours aucune suppression.

## Compatibilité

- **Site web** : il ignore `parent_id`. Jusqu'à la 9-2, une sous-tâche y apparaît comme une tâche normale.
- **Android** : `Json { ignoreUnknownKeys = true }` ignore le nouveau champ. Jusqu'à la 9-4, les sous-tâches arrivent comme des tâches normales du groupe.

## Lancer et tester

```bash
cd api && go vet ./... && go test ./...
```

```bash
cd mcp && go vet ./... && go test ./...
```

Reconstruire l'API (la migration 013 s'applique au démarrage) :

```bash
docker compose up -d --build --wait api
```

```bash
/Users/acssiociardo/.local/bin/postman collection run api/tests/bettertodo-api-donnees.postman_collection.json --env-var adminEmail=… --env-var adminPassword=…
```

### Vérifié

- `go vet` et `go test` (API et MCP, dont `TestNestTasks`) ;
- collection « données » : **184 requêtes, 282 assertions, aucune en échec**. La nouvelle partie « Sous-tâches » couvre :
  - la création et les positions à deux niveaux ;
  - les refus (sous-sous-tâche, autre groupe, parent inconnu, parent d'un autre compte, tâche qui a des sous-tâches, soi-même, `group_id` différent du parent) ;
  - devenir une sous-tâche à une position ;
  - le parent déplacé avec ses sous-tâches ;
  - la sortie par `group_id` ou `parent_id: null` ;
  - le cochage en cascade, mais pas le décochage ;
  - `parent_title` dans Planifié ;
  - l'ordre de la synchro ;
  - « vider les faites » ;
  - la suppression en cascade, avec chaque sous-tâche notée ;
- collection « compte » : 66 requêtes, 72 assertions, aucune en échec ;
- MCP lancé pour de vrai (stdio) contre l'API : création d'une sous-tâche, devenir / sortir d'un parent, `get_list` avec `subtasks`, `get_due_tasks` avec `parent`, cochage en cascade, erreurs claires.

Tests lancés sur une pile Docker à part (`docker compose -p bettertodo-test`, base neuve), pour ne pas toucher aux données de l'instance locale.

**Toujours pas corrigé** (signalé en 8-4) : la requête **89** de la collection « données » a une erreur de syntaxe dans son test (apostrophe non échappée dans `'avec la liste d'origine'`).

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Sous-tâches dans le mauvais ordre | Positions comptées sur tout le groupe côté client | Compter seulement les tâches du même `parent_id` |
| Une sous-tâche est dans un autre groupe que son parent | `UPDATE` direct en base, hors de l'API | `SELECT t.id FROM tasks t JOIN tasks p ON p.id = t.parent_id WHERE t.group_id <> p.group_id;` |
| Une sous-tâche est devenue une tâche normale | Un client a envoyé un `group_id` d'un autre groupe | C'est voulu (voir « Modifier ») |
| Un téléphone garde une sous-tâche supprimée | Suppression faite hors de `TaskHandler.Delete` / `ClearDone` | `SELECT * FROM sync_deletions WHERE entity = 'task' ORDER BY deleted_at DESC LIMIT 10;` |
| `migrations appliquées` sans `013_subtasks.sql` | Image pas reconstruite | `docker compose up -d --build api`, puis `docker compose logs api` |
