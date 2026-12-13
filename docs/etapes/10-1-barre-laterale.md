# Étape 10-1 : barre latérale (bouton de repli, vue scindée)

## Objectif

Deux retouches de la barre latérale du site, demandées dans les PDF :

1. **Mode icônes** : le bouton qui agrandit la barre est maintenant **juste sous le logo**. C'est là que se trouve son jumeau « Réduire » quand la barre est ouverte, au lieu d'être plus bas, sous Aujourd'hui / Planifié.
2. **Vue scindée** : plus de **trait bleu** à gauche de la liste ouverte dans l'autre moitié.
   - Les **deux listes ouvertes ont le même fond gris**.
   - **La liste de la moitié active** (celle où s'ouvre une liste cliquée) est **en gras**.

Rien ne change sur le serveur, ni sur Android (qui n'a ni barre latérale ni vue scindée).

## Comment c'est rangé dans le code

- `components/Sidebar.tsx` :
  - l'en-tête `.sidebar-brand` affiche « Réduire » (barre ouverte) ou « Agrandir » (mode icônes) ;
  - en mode icônes, `.sidebar-label` reste vide : il garde l'espace entre les listes intelligentes et les listes.
- `components/Sidebar.css` :
  - `.Sidebar.compact .sidebar-brand` passe en colonne : le logo, puis le bouton dessous ;
  - `.sidebar-item.active` et `.sidebar-item.open-side` ont le même fond gris (`--hover`) ;
  - seul `.active` est en gras (600) ;
  - le `box-shadow` bleu de `.open-side` est retiré.
- Les classes viennent toujours des props `selectedListId` (moitié active) et `secondaryListId` (autre moitié), données par `Workspace`.

## Lancer et tester

```bash
cd web && npx tsc -b && npx oxlint src && npm test
```

### Vérifié

- tsc et oxlint sans erreur.
- Dans le navigateur, avec de vrais clics :
  - Cmd+clic sur « Aujourd'hui » ouvre la vue scindée : les deux listes ont le même fond gris, sans trait bleu, et « Aujourd'hui » (moitié active) est en gras ;
  - un clic dans la moitié gauche passe le gras sur « Déménagement » (styles calculés : 600 contre 400, même fond, pas d'ombre) ;
  - « Réduire la barre » : le bouton « Agrandir » apparaît sous le logo, et les deux listes ouvertes restent grises en icônes ;
  - « Agrandir » rouvre la barre ;
  - console : aucune nouvelle erreur (seulement le 401 d'un chargement d'avant la connexion).

## Où regarder en cas de problème

| Symptôme | Cause probable | Que faire |
|---|---|---|
| Le bouton « Agrandir » n'apparaît pas en mode icônes | Condition `compact` dans `.sidebar-brand` | `Sidebar.tsx`, `render` |
| La mauvaise liste est en gras | `activePane` dans `Workspace` (un clic dans une moitié la rend active) | `onPaneMouseDown`, `selectedListId` |
| Les deux listes ne sont pas grises | `secondaryListId` non transmis | Props de `Sidebar` dans `Workspace` |
