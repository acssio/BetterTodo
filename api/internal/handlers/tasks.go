package handlers

import (
	"context"
	"net/http"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"bettertodo/api/internal/httpjson"
)

// TaskHandler gère les tâches et leurs tags.
type TaskHandler struct {
	pool *pgxpool.Pool
}

// NewTaskHandler crée le handler des tâches.
func NewTaskHandler(pool *pgxpool.Pool) *TaskHandler {
	return &TaskHandler{pool: pool}
}

// task : une tâche telle que renvoyée au client.
type task struct {
	ID        string     `json:"id"`
	GroupID   string     `json:"group_id"`
	ParentID  *string    `json:"parent_id"` // Tâche parente (sous-tâche, étape 9-1), ou null
	Title     string     `json:"title"`
	Notes     string     `json:"notes"`
	DueDate   *string    `json:"due_date"`   // "2026-11-18", ou null
	DueTime   *string    `json:"due_time"`   // "14:30", ou null (jamais d'heure sans date)
	UrgencyID *string    `json:"urgency_id"` // null = pas d'urgence
	Done      bool       `json:"done"`
	DoneAt    *time.Time `json:"done_at"`
	Position  int        `json:"position"`
	Tags      []string   `json:"tags"` // Noms des tags, triés
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
}

// taskSelect lit les tâches avec leurs tags regroupés dans un tableau.
// Toujours suivi d'un WHERE puis de taskGroupBy.
const taskSelect = `
	SELECT t.id, t.group_id, t.parent_id, t.title, t.notes, t.due_date::text, to_char(t.due_time, 'HH24:MI'),
	       t.urgency_id, t.done, t.done_at, t.position,
	       COALESCE(array_agg(tg.name ORDER BY tg.name) FILTER (WHERE tg.id IS NOT NULL), '{}'),
	       t.created_at, t.updated_at
	FROM tasks t
	JOIN task_groups g     ON g.id = t.group_id
	LEFT JOIN task_tags tt ON tt.task_id = t.id
	LEFT JOIN tags tg      ON tg.id = tt.tag_id`

const taskGroupBy = ` GROUP BY t.id`

// Les tâches sont ordonnées dans leur groupe ($1), entre tâches du même parent ($2, NULL = tâches normales)
var taskOrdering = ordering{
	table:    "tasks",
	column:   "position",
	siblings: `SELECT id FROM tasks WHERE group_id = $1 AND parent_id IS NOT DISTINCT FROM $2 ORDER BY position, created_at`,
}

func scanTask(row pgx.Row) (task, error) {
	var t task
	err := row.Scan(&t.ID, &t.GroupID, &t.ParentID, &t.Title, &t.Notes, &t.DueDate, &t.DueTime, &t.UrgencyID, &t.Done, &t.DoneAt,
		&t.Position, &t.Tags, &t.CreatedAt, &t.UpdatedAt)
	return t, err
}

// get lit une tâche par son id.
func (h *TaskHandler) get(ctx context.Context, q querier, id string) (task, error) {
	return scanTask(q.QueryRow(ctx, taskSelect+` WHERE t.id = $1`+taskGroupBy, id))
}

type createTaskRequest struct {
	ID        *string  `json:"id"`        // Facultatif : id choisi par l'app (création hors ligne, 8-4)
	ParentID  *string  `json:"parent_id"` // Facultatif : crée une sous-tâche de cette tâche (même groupe)
	Title     string   `json:"title"`
	Notes     string   `json:"notes"`
	DueDate   *string  `json:"due_date"`
	DueTime   *string  `json:"due_time"` // "14:30" ; demande une due_date
	UrgencyID *string  `json:"urgency_id"`
	Tags      []string `json:"tags"`
	Position  *int     `json:"position"`
}

// Create : POST /api/v1/groups/{id}/tasks
func (h *TaskHandler) Create(w http.ResponseWriter, r *http.Request) {
	groupID, ok := pathID(w, r)
	if !ok {
		return
	}

	var req createTaskRequest
	if !httpjson.Read(w, r, &req) {
		return
	}
	if !requireOwned(w, r, h.pool, sqlOwnsGroup, groupID) {
		return
	}

	// Validation
	title, ok := cleanText(req.Title, 1, maxTitleLength)
	if !ok {
		badRequest(w, "Le titre doit faire entre 1 et 500 caractères")
		return
	}
	if utf8.RuneCountInString(req.Notes) > maxNotesLength {
		badRequest(w, "Les notes sont trop longues (10 000 caractères maximum)")
		return
	}
	if req.DueDate != nil && !validDate(*req.DueDate) {
		badRequest(w, "due_date doit être une date au format AAAA-MM-JJ")
		return
	}
	if req.DueTime != nil && !validTime(*req.DueTime) {
		badRequest(w, "due_time doit être une heure au format HH:MM")
		return
	}
	if req.DueTime != nil && req.DueDate == nil {
		badRequest(w, "due_time demande une due_date")
		return
	}
	tags, message := normalizeTags(req.Tags)
	if message != "" {
		badRequest(w, message)
		return
	}
	if req.UrgencyID != nil && !requireOwnedRef(w, r, h.pool, sqlOwnsUrgency, *req.UrgencyID, "Niveau d'urgence inconnu") {
		return
	}

	ctx := r.Context()

	// Sous-tâche : le parent doit être une tâche normale de ce groupe
	if req.ParentID != nil {
		if !requireOwnedRef(w, r, h.pool, sqlOwnsTask, *req.ParentID, "Tâche parente inconnue") {
			return
		}
		parentGroup, message, err := h.checkParent(ctx, *req.ParentID, "")
		if err != nil {
			httpjson.ServerError(w, err)
			return
		}
		if message == "" && parentGroup != groupID {
			message = "La tâche parente doit être dans ce groupe"
		}
		if message != "" {
			badRequest(w, message)
			return
		}
	}

	replay, ok := checkClientID(w, r, h.pool, "tasks", sqlOwnsTask, req.ID)
	if !ok {
		return
	}
	if replay {
		existing, err := h.get(ctx, h.pool, *req.ID)
		if err != nil {
			httpjson.ServerError(w, err)
			return
		}
		httpjson.Write(w, http.StatusOK, existing)
		return
	}

	var created task
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var id string
		err := tx.QueryRow(ctx,
			`INSERT INTO tasks (id, group_id, parent_id, title, notes, due_date, due_time, urgency_id, position)
			 VALUES (COALESCE($7::uuid, gen_random_uuid()), $1, $8, $2, $3, $4, $5, $6,
			         (SELECT COALESCE(MAX(position) + 1, 0) FROM tasks
			          WHERE group_id = $1 AND parent_id IS NOT DISTINCT FROM $8::uuid))
			 RETURNING id`,
			groupID, title, req.Notes, req.DueDate, req.DueTime, req.UrgencyID, req.ID, req.ParentID).Scan(&id)
		if err != nil {
			return err
		}

		if err := setTaskTags(ctx, tx, userOf(r), id, tags); err != nil {
			return err
		}
		// Tâche recréée avec son ancien id (annuler une suppression, étape 12) : on oublie la
		// suppression notée, sinon un téléphone la recevrait avec la tâche et la supprimerait encore
		if req.ID != nil {
			if _, err := tx.Exec(ctx, `DELETE FROM sync_deletions WHERE entity = 'task' AND entity_id = $1`, id); err != nil {
				return err
			}
		}
		if req.Position != nil {
			if err := taskOrdering.move(ctx, tx, []any{groupID, req.ParentID}, id, *req.Position); err != nil {
				return err
			}
		}

		created, err = h.get(ctx, tx, id)
		return err
	})
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}

	httpjson.Write(w, http.StatusCreated, created)
}

// Get : GET /api/v1/tasks/{id}
func (h *TaskHandler) Get(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if !requireOwned(w, r, h.pool, sqlOwnsTask, id) {
		return
	}

	t, err := h.get(r.Context(), h.pool, id)
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}
	httpjson.Write(w, http.StatusOK, t)
}

type updateTaskRequest struct {
	Title     Optional[string]   `json:"title"`
	Notes     Optional[string]   `json:"notes"`
	DueDate   Optional[string]   `json:"due_date"`   // null = enlever l'échéance (et l'heure)
	DueTime   Optional[string]   `json:"due_time"`   // null = enlever l'heure ; demande une échéance
	UrgencyID Optional[string]   `json:"urgency_id"` // null = enlever l'urgence
	Done      Optional[bool]     `json:"done"`
	GroupID   Optional[string]   `json:"group_id"`  // Déplacer dans un autre groupe (même d'une autre liste)
	ParentID  Optional[string]   `json:"parent_id"` // Devenir la sous-tâche de cette tâche ; null = en sortir
	Position  Optional[int]      `json:"position"`
	Tags      Optional[[]string] `json:"tags"` // Remplace TOUS les tags de la tâche
}

// Update : PATCH /api/v1/tasks/{id}
func (h *TaskHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}

	var req updateTaskRequest
	if !httpjson.Read(w, r, &req) {
		return
	}
	if !requireOwned(w, r, h.pool, sqlOwnsTask, id) {
		return
	}

	if req.Title.IsNull() || req.Notes.IsNull() || req.Done.IsNull() || req.GroupID.IsNull() || req.Position.IsNull() {
		badRequest(w, "title, notes, done, group_id et position ne peuvent pas être null")
		return
	}

	// Validation et construction de l'UPDATE
	changes := newUpdate("tasks")
	if req.Title.Set {
		title, ok := cleanText(*req.Title.Value, 1, maxTitleLength)
		if !ok {
			badRequest(w, "Le titre doit faire entre 1 et 500 caractères")
			return
		}
		changes.set("title", title)
	}
	if req.Notes.Set {
		if utf8.RuneCountInString(*req.Notes.Value) > maxNotesLength {
			badRequest(w, "Les notes sont trop longues (10 000 caractères maximum)")
			return
		}
		changes.set("notes", *req.Notes.Value)
	}
	if req.DueDate.Set {
		if req.DueDate.Value != nil && !validDate(*req.DueDate.Value) {
			badRequest(w, "due_date doit être une date au format AAAA-MM-JJ")
			return
		}
		changes.set("due_date", req.DueDate.Value)
	}
	if req.DueTime.Set {
		if req.DueTime.Value != nil {
			if !validTime(*req.DueTime.Value) {
				badRequest(w, "due_time doit être une heure au format HH:MM")
				return
			}
			// Une heure demande une date : celle envoyée, sinon celle déjà sur la tâche
			hasDate := req.DueDate.Set && req.DueDate.Value != nil
			if !req.DueDate.Set {
				if err := h.pool.QueryRow(r.Context(), `SELECT due_date IS NOT NULL FROM tasks WHERE id = $1`, id).Scan(&hasDate); err != nil {
					httpjson.ServerError(w, err)
					return
				}
			}
			if !hasDate {
				badRequest(w, "due_time demande une due_date")
				return
			}
		}
		changes.set("due_time", req.DueTime.Value)
	} else if req.DueDate.IsNull() {
		changes.set("due_time", nil) // Plus d'échéance : plus d'heure non plus
	}
	if req.UrgencyID.Set {
		if req.UrgencyID.Value != nil &&
			!requireOwnedRef(w, r, h.pool, sqlOwnsUrgency, *req.UrgencyID.Value, "Niveau d'urgence inconnu") {
			return
		}
		changes.set("urgency_id", req.UrgencyID.Value)
	}
	if req.Done.Set {
		changes.set("done", *req.Done.Value)
		// done_at : rempli quand on coche (gardé si déjà cochée), vidé quand on décoche
		changes.setExpr("done_at = CASE WHEN $%d THEN COALESCE(done_at, now()) ELSE NULL END")
	}
	if req.GroupID.Set && !requireOwnedRef(w, r, h.pool, sqlOwnsGroup, *req.GroupID.Value, "Groupe inconnu") {
		return
	}

	// Place de la tâche après la modification : son groupe et son parent
	ctx := r.Context()
	var oldGroup string
	var oldParent *string
	if err := h.pool.QueryRow(ctx, `SELECT group_id, parent_id FROM tasks WHERE id = $1`, id).Scan(&oldGroup, &oldParent); err != nil {
		httpjson.ServerError(w, err)
		return
	}
	newGroup, newParent := oldGroup, oldParent
	if req.GroupID.Set {
		newGroup = *req.GroupID.Value
	}
	if req.ParentID.Set {
		newParent = req.ParentID.Value
	} else if newGroup != oldGroup {
		newParent = nil // Une sous-tâche envoyée dans un autre groupe devient une tâche normale
	}
	if req.ParentID.Set && newParent != nil {
		// Devenir une sous-tâche : le parent décide du groupe
		if !requireOwnedRef(w, r, h.pool, sqlOwnsTask, *newParent, "Tâche parente inconnue") {
			return
		}
		parentGroup, message, err := h.checkParent(ctx, *newParent, id)
		if err != nil {
			httpjson.ServerError(w, err)
			return
		}
		if message == "" && req.GroupID.Set && newGroup != parentGroup {
			message = "group_id doit être celui de la tâche parente"
		}
		if message != "" {
			badRequest(w, message)
			return
		}
		newGroup = parentGroup
	}
	if newGroup != oldGroup {
		changes.set("group_id", newGroup)
	}
	if req.ParentID.Set || (oldParent != nil && newParent == nil) {
		changes.set("parent_id", newParent)
	}
	var tags []string
	if req.Tags.Set {
		var message string
		if tags, message = normalizeTags(deref(req.Tags.Value)); message != "" {
			badRequest(w, message)
			return
		}
	}

	var updated task

	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := changes.exec(ctx, tx, id); err != nil {
			return err
		}
		if req.Tags.Set {
			if err := setTaskTags(ctx, tx, userOf(r), id, tags); err != nil {
				return err
			}
		}

		// Les sous-tâches suivent leur parent : même groupe, et cochées avec lui (pas décochées)
		if newGroup != oldGroup {
			if _, err := tx.Exec(ctx, `UPDATE tasks SET group_id = $1 WHERE parent_id = $2`, newGroup, id); err != nil {
				return err
			}
		}
		if req.Done.Set && *req.Done.Value {
			_, err := tx.Exec(ctx,
				`UPDATE tasks SET done = true, done_at = COALESCE(done_at, now()) WHERE parent_id = $1 AND NOT done`, id)
			if err != nil {
				return err
			}
		}

		// Changement de place : nouvelle position, ou à la fin de ses nouvelles voisines
		if req.Position.Set || req.GroupID.Set || req.ParentID.Set {
			position := endPosition
			if req.Position.Set {
				position = *req.Position.Value
			}
			if err := taskOrdering.move(ctx, tx, []any{newGroup, newParent}, id, position); err != nil {
				return err
			}
		}

		var err error
		updated, err = h.get(ctx, tx, id)
		return err
	})
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}

	httpjson.Write(w, http.StatusOK, updated)
}

// Delete : DELETE /api/v1/tasks/{id}
func (h *TaskHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if !requireOwned(w, r, h.pool, sqlOwnsTask, id) {
		return
	}

	// Les sous-tâches partent avec leur parent. Chacune est notée pour les autres appareils :
	// une app qui ne connaît pas encore les sous-tâches ne les supprimerait pas d'elle-même.
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `DELETE FROM tasks WHERE id = $1 OR parent_id = $1 RETURNING id`, id)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		for _, taskID := range ids {
			if err := recordDeletion(ctx, tx, userOf(r), entityTask, taskID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// checkParent vérifie que parentID peut recevoir taskID comme sous-tâche (taskID vide = nouvelle tâche).
// Retourne le groupe du parent, ou un message d'erreur pour le client. Un seul niveau de sous-tâches.
func (h *TaskHandler) checkParent(ctx context.Context, parentID, taskID string) (string, string, error) {
	if parentID == taskID {
		return "", "Une tâche ne peut pas être sa propre sous-tâche", nil
	}

	var group string
	var grandParent *string
	if err := h.pool.QueryRow(ctx, `SELECT group_id, parent_id FROM tasks WHERE id = $1`, parentID).Scan(&group, &grandParent); err != nil {
		return "", "", err
	}
	if grandParent != nil {
		return "", "Une sous-tâche ne peut pas avoir de sous-tâches", nil
	}

	if taskID != "" {
		var hasChildren bool
		if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM tasks WHERE parent_id = $1)`, taskID).Scan(&hasChildren); err != nil {
			return "", "", err
		}
		if hasChildren {
			return "", "Une tâche qui a des sous-tâches ne peut pas devenir une sous-tâche", nil
		}
	}
	return group, "", nil
}

// setTaskTags remplace les tags de la tâche par names. Les tags inconnus sont créés.
func setTaskTags(ctx context.Context, tx pgx.Tx, userID, taskID string, names []string) error {
	if _, err := tx.Exec(ctx, `DELETE FROM task_tags WHERE task_id = $1`, taskID); err != nil {
		return err
	}

	for _, name := range names {
		_, err := tx.Exec(ctx,
			`INSERT INTO tags (user_id, name) VALUES ($1, $2) ON CONFLICT (user_id, name) DO NOTHING`,
			userID, name)
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx,
			`INSERT INTO task_tags (task_id, tag_id) SELECT $1, id FROM tags WHERE user_id = $2 AND name = $3`,
			taskID, userID, name)
		if err != nil {
			return err
		}
	}

	// Les tags ont changé : la tâche est considérée comme modifiée (utile pour la synchronisation)
	_, err := tx.Exec(ctx, `UPDATE tasks SET updated_at = now() WHERE id = $1`, taskID)
	return err
}

// normalizeTags nettoie les noms (espaces, "#" devant) et enlève les doublons.
// Retourne un message d'erreur si un nom est vide ou trop long.
func normalizeTags(names []string) ([]string, string) {
	seen := map[string]bool{}
	result := []string{}

	for _, name := range names {
		name, ok := cleanTagName(name)
		if !ok {
			return nil, "Un tag doit faire entre 1 et 50 caractères"
		}
		if !seen[name] {
			seen[name] = true
			result = append(result, name)
		}
	}
	return result, ""
}

// validDate vérifie le format AAAA-MM-JJ et que la date existe (pas de 31 février).
func validDate(s string) bool {
	_, err := time.Parse(time.DateOnly, s)
	return err == nil
}

// validTime vérifie le format HH:MM (00:00 à 23:59).
func validTime(s string) bool {
	_, err := time.Parse("15:04", s)
	return err == nil && len(s) == 5
}
