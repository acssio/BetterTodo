# Étape 13-3 : listes et groupes de listes mélangés dans la barre latérale (site)

## Objectif

Avec l'ordre commun du serveur (13-2), la barre latérale (et l'accueil du site mobile) affiche le **premier niveau dans un seul ordre**. Un groupe de listes peut donc être tout en haut, entre deux listes, ou tout en bas. On le place en glissant :

| Ce qu'on glisse | Où on le dépose | Résultat |
|---|---|---|
| Groupe de listes (par son nom) | Moitié haute / basse d'une liste hors groupe | Juste avant / après elle |
| Groupe de listes | Moitié haute / basse d'un autre groupe de listes (en-tête ou ses listes) | Juste avant / après lui |
| Liste | Haut de l'en-tête d'un groupe de listes (30 %) | Avant lui, hors groupe |
| Liste | Bas de l'en-tête d'un groupe de listes **replié** (30 %) | Après lui, hors groupe |
| Liste | Milieu de l'en-tête d'un groupe de listes | Dedans, à la fin (fond bleuté) |
| Liste | Avant / après une liste | À côté d'elle, dans son groupe de listes ou hors groupe |
| Liste ou groupe de listes | Titre « Listes » | Tout en haut |
| Liste ou groupe de listes | Le vide sous la dernière liste | Tout en bas |

La ligne bleue de 13-1 montre où l'élément ira. Cmd+Z annule ces déplacements (étape 12).

Autres changements :
- Le champ « Nouvelle liste » / « Nouveau groupe de listes » s'affiche **en bas**, là où l'élément arrivera : un nouvel élément va à la fin du premier niveau.
- **Supprimer un groupe de listes** : ses listes prennent sa place tout de suite à l'écran, comme sur le serveur.

## Comment c'est rangé dans le code

- `utils/sidebarOrder.ts` (réécrit, testé par `sidebarOrder.test.ts`, 17 tests). Toutes les fonctions reçoivent les listes **et** les groupes de listes.
  - `topLevel(lists, folders)` : le premier niveau dans l'ordre (par position ; à égalité, les listes d'abord, comme le serveur).
  - `SideOver` : la cible survolée. Elle peut être `list` / `folder` (avant / après), `into` (dans un groupe de listes), `root` (titre « Listes ») ou `end` (vide du bas).
  - `listDropPlace`, `folderDropPosition` : où va ce qui est glissé.
  - `currentIndex` : place actuelle (pour `sameListPlace` et pour Cmd+Z).
  - `moveListTo`, `moveFolderTo` : écran optimiste. Ils renvoient `{ lists, folders }`, renumérotés comme le serveur.
- `components/Sidebar.tsx` :
  - le rendu passe par `topLevel` ;
  - `onSideDragOver(event, accepts, target)` : une liste hors groupe accepte aussi un groupe de listes ;
  - `onFolderHeadDragOver` : les trois zones de l'en-tête, avec `EDGE_BAND = 0.3` ;
  - `setOver` ;
  - zone `.sidebar-end-drop`.
- `components/MobileHome.tsx` : même ordre (`topLevel`), pas de glisser (comme avant).
- `components/Workspace.tsx` :
  - `onMoveList` / `onMoveFolder` utilisent `moveListTo` / `moveFolderTo` ;
  - `listIndex` et l'ancienne place notée pour Cmd+Z passent par `currentIndex` ;
  - `refreshLists` relit aussi les groupes de listes, dont les positions changent quand une liste bouge ;
  - `onDeleteFolder` met ses listes à sa place.

## Tester

```bash
cd web && npx tsc -b && npx oxlint src && npm test
```

### Vérifié

- tsc et oxlint sans erreur ; Vitest : 155 tests passés.
- Navigateur, avec la pile de test et de vrais `DragEvent` à de vraies coordonnées (le navigateur intégré ne sait pas glisser à la souris). Écran et serveur vérifiés à chaque fois :
  1. « Projets » sur le haut de « Courses » : tout en haut (`[Projets]0 Courses1 Maison2 [Perso]3`) ;
  2. « Courses » sur le haut de l'en-tête « Perso » : avant lui, hors groupe ;
  3. « Maison » au milieu de l'en-tête « Perso » : dedans, à la fin ;
  4. « Projets » dans le vide du bas : tout en bas ;
  5. « Lectures » (dans Perso) sur le titre « Listes » : tout en haut, hors groupe ;
  6. « Projets » sur le haut de « Perso » : avant lui ;
  7. Cmd+Z (vraie touche) puis Cmd+Z : chaque déplacement est annulé, ligne par ligne ;
  8. « Projets » replié (vrai clic), « Courses » sur le bas de son en-tête : après lui ;
  9. supprimer « Perso » (vrais clics, menu puis confirmation) : Travail, Lectures et Maison prennent sa place, tout de suite à l'écran et sur le serveur.
- Accueil du site mobile (375 × 812) : « Projets » entre « Maison » et « Courses ».
- Non-régression : glisser une liste vers la zone principale ouvre toujours la vue scindée.

## Où regarder en cas de problème

| Symptôme | Où regarder |
|---|---|
| Impossible de poser une liste juste avant un groupe de listes | `onFolderHeadDragOver` (`EDGE_BAND`) |
| L'élément revient à son ancienne place après le dépôt | La réponse du serveur relue par `refreshLists` (`moveTopLevel` côté Go) |
| Ordre différent entre la barre latérale et l'accueil mobile | Les deux doivent passer par `topLevel` |
| Cmd+Z remet au mauvais endroit | `currentIndex` (au premier niveau pour un élément hors groupe) |
