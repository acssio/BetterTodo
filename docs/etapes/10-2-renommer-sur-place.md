# Étape 10-2 : renommer sur place la liste et les groupes

## Objectif

Renommer la liste et ses groupes **en touchant leur nom**, sans passer par un menu ni une boîte de dialogue. Le nom est remplacé par un champ à la même place, le texte est sélectionné : on tape par-dessus.

| | Site | Android |
|---|---|---|
| Titre de la liste | clic sur le nom dans l'en-tête | toucher le nom dans la barre du haut |
| Groupe, vue sections | clic sur le nom du groupe | toucher le nom du groupe |
| Groupe, vue colonnes | clic sur le nom en haut de la colonne | toucher **l'onglet du groupe déjà affiché** : le champ prend la place des onglets |
| Enregistrer | Entrée, ou clic ailleurs | ↵ du clavier, ou toucher ailleurs (un autre champ) |
| Annuler | Échap | retour d'Android (le premier retour ferme le clavier, le second annule) |

Un nom vide ou inchangé ne change rien. Les anciens chemins restent : « Modifier la liste » et le menu « … » d'un groupe (« Renommer »).

Rien ne change sur le serveur : les routes `PATCH /lists/{id}` (`name`) et `PATCH /groups/{id}` existaient déjà.

## Comment c'est rangé dans le code

### Site (`web/src/components`)

- `ListHeader.tsx` : état `renaming` ; le `<h1>` devient un `InlineInput` (classe `header-name-input`). Nouvelle prop `onRename(name)`, branchée par `Workspace` sur `updateList(id, { name })` : la barre latérale et l'autre moitié suivent, comme avec « Modifier la liste ».
- `GroupHeader.tsx` : le clic sur `.group-name` passe dans l'état `renaming` qui existait déjà pour le menu (même `InlineInput`, classe `group-name-input`, même `renameGroup`).
- `ListHeader.css` / `GroupHeader.css` : curseur texte et souligné en pointillés au survol ; le champ garde la taille et la graisse du nom (18 px / 14 px, 16 px minimum sur téléphone pour qu'iOS ne zoome pas).

### Android (`android/.../ui`)

- `InlineNameField.kt` (nouveau) : un `BasicTextField` d'une ligne, focus et texte sélectionné à l'ouverture. ↵ ou perte du focus = enregistrer, `BackHandler` = annuler, drapeau `done` pour ne pas enregistrer deux fois.
- `BoardModel` : états `renamingList` et `renamingGroupId` ; `renameGroup` devient public (déjà utilisé par la boîte « Renommer »).
- `ListScreen.kt` :
  - titre de la barre du haut : `InlineNameField` à la place du `Text`, puis `setListName` ;
  - vue colonnes : toucher l'onglet du groupe affiché (`settledPage`) met `renamingGroupId` ; **le champ remplace toute la barre d'onglets** le temps du renommage ;
  - vue sections : le champ remplace le titre du groupe, à côté de son « … ».

**Pourquoi pas le champ dans l'onglet :** essayé d'abord, l'app tournait en boucle (processus à ~40 % de CPU en continu, puis « BetterTodo ne répond pas »). La barre d'onglets défilante recentre l'onglet choisi pendant que le champ demande à rester visible, et chacun relance l'autre. Hors de la barre d'onglets, plus de boucle.

## Lancer et tester

```bash
cd web && npx tsc -b && npx oxlint src && npm test
```

```bash
cd android && ./gradlew assembleDebug testDebugUnitTest
```

### Vérifié

- Site : tsc et oxlint sans erreur, Vitest 113 tests passés.
- Navigateur, vrais clics :
  - vue sections : nom de la liste changé avec Entrée (en-tête, barre latérale et serveur à jour) ; groupe changé en cliquant ailleurs ; Échap garde l'ancien nom ;
  - vue colonnes : groupe renommé avec Entrée ;
  - mode mobile (375 × 812) : nom de la liste changé, champ en 18 px.
- Android : `testDebugUnitTest` sans échec. Émulateur, vrais appuis :
  - titre de la liste : champ sélectionné, ↵ enregistre ; toucher « Ajouter une tâche » enregistre aussi ;
  - onglet du groupe affiché : le champ remplace les onglets, retour annule, ↵ enregistre ;
  - vue sections : nom du groupe changé ;
  - noms gardés après redémarrage de l'app.
- L'émulateur venait de démarrer et était saturé (charge > 30) : deux « ne répond pas » au début n'avaient rien à voir avec l'app. Il a été redémarré et on a attendu que la charge redescende avant les tests.

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Site : le nom revient à l'ancien | Erreur de l'API (rechargement du board) | Console, réponse du PATCH |
| Site : le champ reste grisé après Entrée | `onSubmit` qui ne ferme pas l'état `renaming` | `ListHeader` / `GroupHeader` |
| Android : l'app ne répond plus pendant un renommage | Champ remis dans un `Tab` (boucle de défilement) | Garder le champ hors de `PrimaryScrollableTabRow` |
| Android : toucher un onglet renomme au lieu de changer de groupe | `settledPage` pas encore à jour pendant l'animation | Condition `index == pager.settledPage` dans `ColumnsView` |
