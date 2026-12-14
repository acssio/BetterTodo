# Étape 11-1 : envoyer un groupe dans une autre liste (serveur, MCP, Android)

## Objectif

Préparer le glisser d'un groupe de tâches vers une autre liste (11-2 sur le site, 11-4 sur Android) : le serveur doit savoir **changer la liste d'un groupe**. Jusqu'ici, `PATCH /groups/{id}` ne changeait que le nom et la place dans la liste (10-3).

## Ce qui a été fait

### Serveur (`api/internal/handlers/groups.go`)

`PATCH /api/v1/groups/{id}` accepte un nouveau champ **`list_id`** :

```json
{ "list_id": "…" }                  // à la fin de la nouvelle liste
{ "list_id": "…", "position": 0 }   // à cette place (comptée sans le groupe, comme en 10-3)
```

- Les **tâches et sous-tâches suivent toutes seules** : elles sont rattachées au groupe (`tasks.group_id`), pas à la liste. Une seule ligne change en base.
- La liste doit appartenir au compte, sinon **400 « Liste inconnue »** (règle des ids envoyés dans le corps). `list_id: null` → 400.
- **Même liste, sans `position` → le groupe ne bouge pas** (pour qu'un client qui renvoie la liste actuelle ne mette pas le groupe à la fin par erreur).
- L'ancienne liste n'est pas renumérotée : ses positions gardent un trou, sans effet puisqu'on trie par position. C'est déjà le cas quand une liste change de groupe de listes.
- Synchro : rien à faire. Le trigger `set_updated_at` met à jour `updated_at` du groupe, `GET /sync` le renvoie avec son nouveau `list_id`.

### MCP (`mcp/tools_structure.go`)

Nouvel outil **`move_group`** (`group_id`, `list_id`, `position` facultatif). Toujours aucun outil de suppression.

### Android

- `TodoApi.moveGroupToList(groupId, listId, position = null)` :
  - `ApiClient` : le même PATCH ;
  - `LocalApi` : mêmes règles que le serveur (`Liste inconnue`, même liste sans position = rien), `Ordering.move` dans la nouvelle liste, requête notée dans la file de synchro (même transaction).
- La synchro (`SyncEngine`, `@Upsert` des groupes) prenait déjà le `list_id` reçu : un groupe déplacé depuis le site arrive dans la bonne liste sur le téléphone.
- Pas encore d'écran : les menus arrivent en 11-4.

## Lancer et tester

```bash
cd api && go vet ./... && go test ./...
```

```bash
cd mcp && go vet ./... && go test ./...
```

```bash
docker compose up -d --build --wait api
```

```bash
/Users/acssiociardo/.local/bin/postman collection run api/tests/bettertodo-api-donnees.postman_collection.json --env-var adminEmail=… --env-var adminPassword=…
```

```bash
cd android && ./gradlew assembleDebug testDebugUnitTest
```

```bash
cd android && ./gradlew connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=io.github.acssio.bettertodo.LocalApiTest
```

(Les tests instrumentés désinstallent l'app : les données de l'émulateur sont perdues.)

### Vérifié

- `go vet` et `go test` (API et MCP).
- Postman, sur une pile Docker à part avec une base neuve (`docker compose -p bettertodo-etape11`) :
  - collection « compte » : 66 requêtes, 72 assertions, aucune en échec ;
  - collection « données » : 204 requêtes, 314 assertions, aucune en échec. La nouvelle partie « Déplacer un groupe vers une autre liste » vérifie :
    - le groupe à la fin de la nouvelle liste, avec sa tâche et sa sous-tâche ;
    - l'ancienne liste vidée de ce groupe et les compteurs des deux listes ;
    - le nouveau `list_id` dans `/sync` ;
    - même liste sans position = rien ne bouge ;
    - le retour en tête avec `position: 0` ;
    - les refus : `null`, liste d'un autre compte (« Liste inconnue »), groupe d'un autre compte (404).
- MCP lancé pour de vrai (stdio) contre l'API : `move_group` déplace le groupe, et une liste inconnue donne « BetterTodo a répondu 400 : Liste inconnue ».
- Android : `testDebugUnitTest` sans échec ; `LocalApiTest` 15 tests passés, dont le nouveau `deplacerUnGroupeVersUneAutreListe`.

**Toujours pas corrigé** (signalé en 8-4) : le test de la requête 89 de la collection « données » a une erreur de syntaxe (apostrophe dans `'avec la liste d'origine'`).

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| 400 « Liste inconnue » | Liste d'un autre compte, ou id faux | Vérifier l'id avec `GET /lists` |
| Le groupe va à la fin alors qu'on voulait une place | `position` absent | Envoyer `position` avec `list_id` |
| Android : le groupe revient dans l'ancienne liste | Requête de la file abandonnée (400 / 404) | Logcat `SyncEngine`, table `outbox` |
