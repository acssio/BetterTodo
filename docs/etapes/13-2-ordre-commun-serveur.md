# Étape 13-2 : un seul ordre pour les listes hors groupe et les groupes de listes (serveur, Android)

## Objectif

Jusqu'ici, la barre latérale affichait **toutes les listes hors groupe en haut, puis tous les groupes de listes**. Ce n'était pas qu'un choix d'affichage : les listes hors groupe et les groupes de listes avaient chacun leurs positions (0, 1, 2…), et rien ne disait où placer un groupe de listes par rapport à une liste.

Maintenant, le **premier niveau** (listes hors groupe + groupes de listes) partage **une seule numérotation**. On peut donc mettre un groupe de listes tout en haut, ou entre deux listes, et une liste peut sortir d'un groupe de listes pour aller entre deux groupes de listes. Les listes **rangées dans** un groupe de listes gardent leur propre ordre, comme avant.

Ce morceau change les données (serveur et base du téléphone). L'affichage mélangé vient en 13-3 (site) et 13-4 (Android).

## Les règles

- `position` d'une liste hors groupe ou d'un groupe de listes = sa place parmi **tous** les éléments du premier niveau.
- Les routes ne changent pas. `PATCH /lists/{id}` `{position}` (liste hors groupe), `PATCH /folders/{id}` `{position}` et `POST` avec `position` comptent sur le premier niveau. La position est la place finale, comptée sans l'élément (comme `ordering.move`).
- Une nouvelle liste hors groupe ou un nouveau groupe de listes va **à la fin du premier niveau**, donc après les groupes de listes.
- **Supprimer un groupe de listes** : ses listes passent hors groupe et **prennent sa place**, dans leur ordre. Avant, elles gardaient leur ancienne position, qui ne voulait plus rien dire.
- À égalité de position (données d'avant), les listes passent d'abord, puis le plus ancien.

## Migration

- **Serveur** (`api/migrations/014_top_level_order.sql`) : renumérote le premier niveau en gardant l'affichage actuel (listes hors groupe d'abord, puis les groupes de listes). Le trigger met à jour `updated_at`, donc les téléphones récupèrent les nouvelles positions à la prochaine synchro.
- **Téléphone** (base Room **v6**, `MIGRATION_5_6`) : la même chose, pour un téléphone **sans serveur**. Elle est écrite en Kotlin parce que SQLite n'a pas `ROW_NUMBER()` avant Android 11 (l'app vise Android 8).

**Après la mise à jour, rien ne change à l'écran tant qu'on ne déplace rien.**

## Comment c'est rangé dans le code

### Serveur (`api/internal/handlers`)

- `folders.go` :
  - `sqlTopLevel` : les deux tables réunies (`UNION ALL`), triées par position, les listes d'abord à égalité ;
  - `sqlTopLevelEnd` : la position « à la fin » ;
  - `moveTopLevel` : comme `ordering.move`, mais il renumérote dans les deux tables ;
  - `Delete` : les listes du groupe de listes supprimé prennent sa place.
- `lists.go` : `moveList` choisit `moveTopLevel` (hors groupe) ou `listOrdering.move` (dans un groupe de listes). La création calcule « à la fin » de la même façon.
- `folderOrdering` est supprimé.

### Android

- `local/TopLevel.kt` (nouveau, testé par `TopLevelTest`) : `TopItem`, `TopLevel.of` (ordre commun, copie de `sqlTopLevel`), `TopLevel.end`.
- `LocalApi` : `topLevel()` et `moveTopLevel()`, utilisés pour créer et déplacer listes et groupes de listes et pour supprimer un groupe de listes. Mêmes règles que le serveur, à garder ensemble.
- `SyncEngine.snapshot` (premier lien avec un serveur) : les créations partent **dans l'ordre du premier niveau**. Le serveur met chaque élément à la fin, donc l'ordre du téléphone est gardé. Avant, les groupes de listes partaient d'abord, puis les listes.
- `LocalDatabase` v6 + `MIGRATION_5_6`.

## Tester

```bash
cd api && go vet ./... && go test ./...
```

```bash
/Users/acssiociardo/.local/bin/postman collection run api/tests/bettertodo-api-donnees.postman_collection.json --env-var adminEmail=… --env-var adminPassword=…
```

```bash
cd android && ./gradlew testDebugUnitTest connectedDebugAndroidTest
```

### Vérifié

- `go vet` et `go test` passent.
- Migration 014 sur une base de test qui en était à 013 : Courses 0, Maison 1 (hors groupe), Perso 2, Projets 3 (groupes de listes). Les listes de Perso n'ont pas bougé.
- Postman « données » : 229 requêtes, 355 assertions, **0 échec**. La seule erreur reste l'ancienne erreur de syntaxe de la requête 89, signalée plus tôt. Nouvelle partie « Ordre commun du premier niveau » :
  - un groupe de listes et une liste à la fin ;
  - le groupe de listes passe tout en haut, puis la liste devant lui ;
  - la liste entre dans le groupe de listes, puis en ressort à la place 1 ;
  - le groupe de listes est supprimé et sa liste prend sa place.
- Postman « compte » : 66 requêtes, 72 assertions, 0 échec.
- Android :
  - `testDebugUnitTest` passe, `TopLevelTest` compris ;
  - `LocalApiTest` passe (16/16) ; `ordreDesListesEtDesGroupesDeListes` est réécrit pour l'ordre commun (monter, descendre, entrer, sortir, supprimer un groupe de listes).
- **Migration du téléphone** : avec l'APK de l'étape 12, mode sans serveur, création par de vrais appuis de « fa », « la », « lb », « fb ». Positions avant : la 0, lb 1, fa 0, fb 1. Après installation de la nouvelle APK par-dessus : base en version 6, la 0, lb 1, fa 2, fb 3.

## Où regarder en cas de problème

| Symptôme | Où regarder |
|---|---|
| Un groupe de listes et une liste à la même place | `sqlTopLevel` / `TopLevel.of` (à égalité : les listes d'abord) |
| Ordre différent entre le site et le téléphone | `moveTopLevel` (Go) et `LocalApi.moveTopLevel` doivent faire pareil |
| Ordre perdu au premier lien d'un téléphone | `SyncEngine.snapshot` (ordre de `TopLevel.of`) |
| L'app plante au démarrage après mise à jour | `MIGRATION_5_6` dans `LocalDatabase` |
