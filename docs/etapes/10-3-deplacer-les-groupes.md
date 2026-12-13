# Étape 10-3 : déplacer les groupes d'une liste

## Objectif

Changer l'ordre des groupes d'une liste :

- **site (ordinateur)** : on **glisse l'en-tête du groupe** (son nom) et on le dépose avant ou après un autre groupe. Un trait bleu montre où il ira, le groupe glissé est estompé ;
- **Android** : des entrées **« Monter / Descendre »** dans le menu « … » du groupe en vue sections, et **« Déplacer à gauche / à droite »** dans le menu de la liste pour le groupe affiché en vue colonnes. Une entrée n'apparaît que si le groupe peut aller de ce côté.

Le site en mode mobile ne change pas : l'en-tête n'y est pas glissable (le glisser au doigt sert aux tâches).

Rien ne change sur le serveur : `PATCH /groups/{id}` acceptait déjà `position` (place finale, comptée sans le groupe, via `ordering.move`).

## Comment c'est rangé dans le code

### Site (`web/src`)

- `utils/groupOrder.ts` (nouveau, testé par `groupOrder.test.ts`) :
  - `GroupDrag` : groupe glissé, sa liste, groupe survolé, avant / après ;
  - `groupDropPosition` : place finale du groupe déposé, comptée sans lui (comme le serveur) ;
  - `moveGroupTo` : la liste des groupes réordonnée (écran optimiste).
- `GroupHeader.tsx` : `draggable` (ordinateur seulement) ; `dragstart` → `actions.startGroupDrag`, `dragend` → `actions.endGroupDrag`.
- `TaskDropZone.tsx` : pendant un glisser de groupe, `dragover` regarde la moitié survolée (gauche / droite en colonnes, haut / bas en sections, prop `groupAxis`) et appelle `setGroupDropTarget` ; `drop` appelle `dropGroup`. Classes `group-dragging`, `group-drop-before`, `group-drop-after` (trait bleu en `box-shadow`, `TaskDropZone.css`).
- `Workspace.tsx` : état `groupDrag` ; `dropGroup` calcule la position et `moveGroup` met à jour toutes les moitiés (`updateBoards`), puis `api.moveGroup`. En cas d'erreur : message et rechargement du board.
- Un groupe ne se dépose que dans **sa** liste (vue scindée : pas d'une liste à l'autre).

### Android (`android/.../`)

- `TodoApi.moveGroup(groupId, position)`, dans `ApiClient` (PATCH `position`) et `LocalApi` (`Ordering.move` sur les groupes de la liste, `LocalDao.setGroupPosition`, requête notée dans la file de synchro).
- `BoardModel.canMoveGroup(group, delta)` et `moveGroup(group, delta)` : d'un cran, optimiste, retour en arrière si l'appel échoue.
- `ListMenus.kt` : entrées du menu de groupe (sections) et du menu de la liste (colonnes). En colonnes, la page reste sur le groupe déplacé (le pager suit les pages par leur clé).

## Lancer et tester

```bash
cd web && npx tsc -b && npx oxlint src && npm test
```

```bash
cd android && ./gradlew assembleDebug testDebugUnitTest
```

```bash
cd android && ./gradlew connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=io.github.acssio.bettertodo.LocalApiTest
```

(Les tests instrumentés désinstallent l'app : les données de l'émulateur sont perdues.)

### Vérifié

- Site : tsc et oxlint sans erreur, Vitest 121 tests passés (8 nouveaux).
- Navigateur : le glisser HTML5 ne se pilote pas à la souris dans le navigateur intégré, il a été joué avec de vrais `DragEvent` aux vraies coordonnées :
  - colonnes : trait bleu à gauche du groupe visé, groupe glissé estompé ; déposé avant / après → ordre à l'écran = ordre du serveur (positions 0, 1, 2) ;
  - sections : trait en haut du groupe visé, dépôts avant / après corrects ;
  - lâcher sans déposer (`dragend`) efface les repères ;
  - le glisser des tâches et le renommage sur place (clic sur le nom) marchent toujours ;
  - mode mobile : en-têtes non glissables ;
  - console sans erreur.
- Android : `testDebugUnitTest` sans échec ; `LocalApiTest` 14 tests passés, dont `deplacerDesGroupes`. Émulateur, vrais appuis :
  - colonnes : le dernier groupe ne propose que « Déplacer à gauche » ; après le déplacement, il reste affiché et propose les deux côtés ;
  - sections : « Monter » puis « Descendre » (le premier groupe ne propose que « Descendre ») ;
  - ordre gardé après redémarrage de l'app.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Site : le groupe ne se glisse pas | En-tête en mode mobile, ou en train d'être renommé | Prop `draggable` de `GroupHeader` |
| Site : pas de trait bleu | `groupDrag.listId` différent de la liste de la zone | `TaskDropZone.onDragOver` |
| Site : le groupe revient à sa place | Erreur de l'API (rechargement) | Console, réponse du PATCH |
| Android : mauvais ordre après synchro | Position envoyée ≠ place finale | `BoardModel.moveGroup`, `Ordering.move` |
