# Étape 11-4 : déplacer groupes et listes sur Android (menus)

## Objectif

Les mêmes changements de place que sur le site (11-2, 11-3), avec des **menus** plutôt qu'un glisser au doigt, comme en 10-3 :

- **groupe de tâches → une autre liste** :
  - vue sections : « … » du groupe › **« Envoyer vers une autre liste… »** ;
  - vue colonnes : menu de la liste › **« Envoyer « Groupe » vers… »** (le groupe affiché).

  Une boîte affiche les autres listes (icône et nom) : le groupe part avec ses tâches et sous-tâches, **à la fin** de la liste choisie ;
- **liste**, par **appui long** sur l'accueil (vibration, puis menu) :
  - « Monter » / « Descendre » dans son groupe de listes ;
  - « Mettre dans « X » » pour chaque autre groupe de listes (à la fin) ;
  - « Sortir du groupe ».

  Une entrée n'apparaît que si elle a un effet. Le toucher simple ouvre toujours la liste ;
- **groupe de listes** : « … » › **« Monter » / « Descendre »**.

Tout marche aussi **sans serveur** (base locale), et passe par la file de synchro sinon.

## Comment c'est rangé dans le code (`android/.../`)

- `api/` :
  - `TodoApi.moveGroupToList` (ajouté en 11-1) ;
  - `TodoApi.moveFolder(folderId, position)` : `ApiClient` envoie le PATCH `/folders/{id}`, `LocalApi` fait `Ordering.move` et note la requête dans la file de synchro ;
  - `ListChanges.position` : `LocalApi.updateList` gérait déjà `position`.
- `ui/HomeOrder.kt` (nouveau, testé par `HomeOrderTest`) : `siblings`, `canMove`, `moveList` (écran optimiste, positions renumérotées dans le groupe de listes d'arrivée).
- `ui/HomeScreen.kt` :
  - `HomeViewModel` : `canMoveList` / `moveList` / `moveListToFolder` (même PATCH que le site : `position`, ou `folder_id` seul = à la fin) et `canMoveFolder` / `moveFolder` ;
  - `ListRow` : `combinedClickable` (toucher = ouvrir, appui long = menu) ;
  - `FolderMenu` : Monter / Descendre.
- `ui/BoardModel.kt` : `ListDialog.MoveGroupToList`, `askMoveGroupToList`, `moveGroupToList`. Optimiste : le groupe quitte l'écran tout de suite, et revient en cas d'erreur. Les compteurs de l'accueil sont relus au retour.
- `ui/ListMenus.kt` : entrées de menu et `ListPickerDialog` (choisir une liste). `ListDialogs` reçoit les listes.

## Lancer et tester

```bash
cd android && ./gradlew assembleDebug testDebugUnitTest
```

```bash
cd android && ./gradlew connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=io.github.acssio.bettertodo.LocalApiTest
```

(Les tests instrumentés désinstallent l'app : les données de l'émulateur sont perdues.)

### Vérifié

- `testDebugUnitTest` sans échec, dont `HomeOrderTest` (3 tests).
- `LocalApiTest` : 16 tests passés, dont le nouveau `ordreDesListesEtDesGroupesDeListes`.
- Émulateur, vrais appuis (repérés par texte avec `uiautomator dump`), app connectée à l'API de test par `adb reverse tcp:8080 tcp:8080` et `http://localhost:8080` (`10.0.2.2` ne répondait pas) :
  - appui long sur Maison : « Monter » et « Mettre dans … » seulement (pas de « Descendre » pour la dernière) ; Monter → Maison passe avant Lectures ;
  - « … » de Projets : seulement « Descendre » ; touché → Perso, Projets ;
  - Lectures › « Mettre dans « Projets » » : Lectures sous Projets ;
  - Maison (colonnes) › menu de la liste › « Envoyer « Légumes » vers… » › Lectures : le groupe quitte l'écran, compteurs de l'accueil Maison 0 / Lectures 1 ;
  - Lectures en vue sections › « … » de Légumes › « Envoyer vers une autre liste… » › Maison ;
  - à chaque fois, le serveur a le même ordre et les mêmes groupes, grâce à la file de synchro ;
  - dans l'autre sens : un groupe déplacé par l'API, comme depuis le site, arrive dans la bonne liste sur le téléphone après avoir tiré pour actualiser.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Pas de menu à l'appui long | Appui trop court, ou toucher simple | `ListRow` (`combinedClickable`) |
| L'ordre revient après la synchro | Requête de la file abandonnée (400 / 404) | Logcat `SyncEngine`, table `outbox` |
| Le groupe réapparaît dans l'ancienne liste | Erreur de `moveGroupToList` (retour en arrière) | Message en haut de l'écran, Logcat `ApiClient` |
