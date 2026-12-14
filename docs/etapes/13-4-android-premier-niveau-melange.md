# Étape 13-4 : listes et groupes de listes mélangés sur l'accueil Android

## Objectif

Comme sur le site (13-3), l'accueil de l'app affiche le **premier niveau dans un seul ordre** : un groupe de listes peut être entre deux listes hors groupe. Les menus déplacent les éléments dans cet ordre commun (pas de glisser sur l'accueil, comme en 11-4) :

| Menu | Effet |
|---|---|
| Appui long sur une liste hors groupe › Monter / Descendre | Un cran au premier niveau, **y compris par-dessus un groupe de listes** |
| Appui long sur une liste d'un groupe de listes › Monter / Descendre | Un cran dans son groupe de listes (comme avant) |
| « … » d'un groupe de listes › Monter / Descendre | Un cran au premier niveau, **y compris par-dessus une liste hors groupe** |
| « Mettre dans « X » » | À la fin du groupe de listes X |
| « Sortir du groupe » | À la fin du premier niveau |
| Supprimer un groupe de listes | Ses listes prennent sa place, dans leur ordre |

Les entrées « Monter » / « Descendre » n'apparaissent que si c'est possible.

## Comment c'est rangé dans le code

- `ui/HomeOrder.kt` (réécrit, testé par `HomeOrderTest`) :
  - `HomeTop` (`ListItem` / `FolderItem`) et `HomeLists` (listes + groupes de listes) ;
  - `topLevel` (même ordre que le serveur et `TopLevel.of`) ;
  - `ordered` (ordre des listes pour la Quick task et les menus « Envoyer vers… ») ;
  - `index`, `canMove` ;
  - `moveList`, `moveTop`, `deleteFolder` : écran optimiste, renuméroté comme le serveur.
- `ui/HomeScreen.kt` :
  - l'accueil parcourt `HomeOrder.topLevel` ;
  - `HomeViewModel.moveList` / `moveFolder` comptent au premier niveau ;
  - `moveListToFolder(…, null)` va à la fin du premier niveau ;
  - `confirmDeleteFolder` passe par `HomeOrder.deleteFolder` ;
  - `orderedLists` = `HomeOrder.ordered`.
- `withoutFolder` est supprimé, remplacé par `HomeOrder.deleteFolder`.

## Tester

```bash
cd android && ./gradlew testDebugUnitTest
```

### Vérifié

- `testDebugUnitTest` passe ; `HomeOrderTest` est réécrit (mélange, monter / descendre par-dessus l'autre type, entrer / sortir, suppression).
- Émulateur, de vrais appuis (`uiautomator dump` + `adb shell input`) :
  1. Mode sans serveur : création de « la », « fa » (groupe de listes), « lb ». L'accueil affiche la, [fa], lb.
  2. Paramètres › Se connecter au serveur de test (`adb reverse`). Le **premier lien** garde l'ordre du téléphone : `… Courses4 la5 [fa]6 lb7` sur le serveur (13-2, `SyncEngine.snapshot`).
  3. Appui long « lb » › Monter : passe au-dessus de [fa], à l'écran et sur le serveur.
  4. « … » de « fa » › Monter : repasse au-dessus de « lb ». « … » de « Projets » › Monter : passe au-dessus de la liste « Maison ».
  5. « Maison », puis « la » › Mettre dans « fa » : à la fin de fa.
  6. « Maison » › Sortir du groupe : à la fin du premier niveau.
  7. Supprimer « fa » (confirmation) : « la » prend sa place.
  8. « Projets » mis tout en haut **par l'API** : il arrive en haut de l'accueil après un tirer-pour-actualiser.

## Où regarder en cas de problème

| Symptôme | Où regarder |
|---|---|
| Ordre de l'accueil différent du site | `HomeOrder.topLevel` (à égalité, les listes d'abord) |
| « Monter » absent alors qu'il y a de la place | `HomeOrder.canMove` (premier niveau ou groupe de listes ?) |
| Ordre qui saute après la synchro | Le serveur renumérote : comparer `HomeOrder.moveTop` et `moveTopLevel` (Go) |
