-- =============================================================================
-- Migration 014 : un seul ordre pour le premier niveau de la barre latérale (étape 13-2)
--
--   Avant : les listes hors groupe (folder_id NULL) avaient leurs positions 0, 1, 2…,
--   les groupes de listes les leurs ; l'affichage mettait toutes les listes hors groupe
--   en haut, puis les groupes de listes.
--   Maintenant : listes hors groupe et groupes de listes partagent la même numérotation,
--   pour pouvoir placer un groupe de listes entre deux listes (et l'inverse).
--
--   Renumérotation qui garde l'affichage actuel : d'abord les listes hors groupe,
--   puis les groupes de listes, chacun dans son ordre. Les listes rangées dans un
--   groupe de listes gardent leurs positions (comptées dans leur groupe).
--   Le trigger met à jour updated_at : les téléphones récupèrent les nouvelles positions.
-- =============================================================================

WITH top AS (
    SELECT id, 'list' AS kind, user_id, position, created_at FROM lists WHERE folder_id IS NULL
    UNION ALL
    SELECT id, 'folder' AS kind, user_id, position, created_at FROM list_folders
),
numbered AS (
    SELECT id, kind,
           ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY kind DESC, position, created_at) - 1 AS pos
    FROM top
)
UPDATE lists l SET position = n.pos
FROM numbered n
WHERE n.kind = 'list' AND l.id = n.id AND l.position <> n.pos;

WITH top AS (
    SELECT id, 'list' AS kind, user_id, position, created_at FROM lists WHERE folder_id IS NULL
    UNION ALL
    SELECT id, 'folder' AS kind, user_id, position, created_at FROM list_folders
),
numbered AS (
    SELECT id, kind,
           ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY kind DESC, position, created_at) - 1 AS pos
    FROM top
)
UPDATE list_folders f SET position = n.pos
FROM numbered n
WHERE n.kind = 'folder' AND f.id = n.id AND f.position <> n.pos;
