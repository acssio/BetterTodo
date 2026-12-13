-- =============================================================================
-- Migration 013 : sous-tâches (étape 9-1)
--
--   parent_id : la tâche parente, ou NULL pour une tâche « normale ».
--   Supprimer le parent supprime ses sous-tâches (ON DELETE CASCADE).
--
--   Règles vérifiées par l'API (TaskHandler), pas par la base :
--     - un seul niveau : le parent n'a pas lui-même de parent ;
--     - une sous-tâche est toujours dans le groupe de son parent ;
--     - les positions sont comptées entre tâches du même parent
--       (les tâches normales d'un groupe : 0, 1, 2… ; les sous-tâches d'un parent : 0, 1, 2…).
-- =============================================================================

ALTER TABLE tasks
    ADD COLUMN parent_id UUID REFERENCES tasks(id) ON DELETE CASCADE,   -- NULL = pas une sous-tâche
    ADD CONSTRAINT tasks_not_own_parent CHECK (parent_id <> id);

CREATE INDEX tasks_parent ON tasks (parent_id);
