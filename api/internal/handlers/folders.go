package handlers

import (
	"context"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"bettertodo/api/internal/auth"
	"bettertodo/api/internal/httpjson"
)

// FolderHandler gère les groupes de listes (« Personnel », « Travail »… dans la barre latérale).
type FolderHandler struct {
	pool *pgxpool.Pool
}

// NewFolderHandler crée le handler des groupes de listes.
func NewFolderHandler(pool *pgxpool.Pool) *FolderHandler {
	return &FolderHandler{pool: pool}
}

// folder : un groupe de listes tel que renvoyé au client.
type folder struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Position  int    `json:"position"`
	Collapsed bool   `json:"collapsed"`
}

const folderSelect = `SELECT id, name, position, collapsed FROM list_folders`

// Premier niveau de la barre latérale (13-2) : les listes hors groupe et les groupes de listes
// partagent un seul ordre (0, 1, 2…), par utilisateur ($1). À égalité, les listes d'abord
// (c'était l'affichage avant 13-2).
const sqlTopLevel = `
	SELECT id, kind FROM (
		SELECT id, 'list' AS kind, position, created_at FROM lists WHERE user_id = $1 AND folder_id IS NULL
		UNION ALL
		SELECT id, 'folder' AS kind, position, created_at FROM list_folders WHERE user_id = $1
	) top
	ORDER BY position, kind DESC, created_at`

// sqlTopLevelEnd : la position « à la fin » du premier niveau ($1 = utilisateur)
const sqlTopLevelEnd = `
	(SELECT COALESCE(MAX(position) + 1, 0) FROM (
		SELECT position FROM lists WHERE user_id = $1 AND folder_id IS NULL
		UNION ALL
		SELECT position FROM list_folders WHERE user_id = $1
	) top)`

// topLevelItem : une liste hors groupe ou un groupe de listes
type topLevelItem struct {
	ID   string
	Kind string // "list" ou "folder"
}

// moveTopLevel fait comme ordering.move, mais sur le premier niveau, qui mélange deux tables :
// place movedID à l'index position (une position trop grande = à la fin), puis renumérote 0, 1, 2…
func moveTopLevel(ctx context.Context, tx pgx.Tx, userID, movedID string, position int) error {
	rows, err := tx.Query(ctx, sqlTopLevel, userID)
	if err != nil {
		return err
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[topLevelItem])
	if err != nil {
		return err
	}

	// Retire l'élément déplacé… (s'il n'est pas au premier niveau, on renumérote seulement)
	var moved *topLevelItem
	others := make([]topLevelItem, 0, len(items))
	for _, item := range items {
		if item.ID == movedID {
			moved = &item
		} else {
			others = append(others, item)
		}
	}

	// …puis le réinsère à la bonne place
	ordered := others
	if moved != nil {
		position = max(0, min(position, len(others)))
		ordered = slices.Insert(others, position, *moved)
	}

	// Renumérote seulement les lignes qui changent (évite de toucher updated_at pour rien)
	for index, item := range ordered {
		table := "lists"
		if item.Kind == "folder" {
			table = "list_folders"
		}
		sql := "UPDATE " + table + " SET position = $1 WHERE id = $2 AND position <> $1"
		if _, err := tx.Exec(ctx, sql, index, item.ID); err != nil {
			return err
		}
	}
	return nil
}

func scanFolder(row pgx.Row) (folder, error) {
	var f folder
	err := row.Scan(&f.ID, &f.Name, &f.Position, &f.Collapsed)
	return f, err
}

// List : GET /api/v1/folders
func (h *FolderHandler) List(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(),
		folderSelect+` WHERE user_id = $1 ORDER BY position, created_at`, auth.UserID(r.Context()))
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}

	folders, err := collect(rows, scanFolder)
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}
	httpjson.Write(w, http.StatusOK, folders)
}

type createFolderRequest struct {
	ID       *string `json:"id"` // Facultatif : id choisi par l'app (création hors ligne, 8-4)
	Name     string  `json:"name"`
	Position *int    `json:"position"` // Facultatif : à la fin par défaut
}

// Create : POST /api/v1/folders
func (h *FolderHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req createFolderRequest
	if !httpjson.Read(w, r, &req) {
		return
	}

	name, ok := cleanText(req.Name, 1, maxNameLength)
	if !ok {
		badRequest(w, nameError("Le nom"))
		return
	}

	ctx := r.Context()
	userID := auth.UserID(ctx)

	replay, ok := checkClientID(w, r, h.pool, "list_folders", sqlOwnsFolder, req.ID)
	if !ok {
		return
	}
	if replay {
		existing, err := scanFolder(h.pool.QueryRow(ctx, folderSelect+` WHERE id = $1`, *req.ID))
		if err != nil {
			httpjson.ServerError(w, err)
			return
		}
		httpjson.Write(w, http.StatusOK, existing)
		return
	}

	var created folder
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var id string
		err := tx.QueryRow(ctx,
			`INSERT INTO list_folders (id, user_id, name, position)
			 VALUES (COALESCE($3::uuid, gen_random_uuid()), $1, $2, `+sqlTopLevelEnd+`)
			 RETURNING id`, userID, name, req.ID).Scan(&id)
		if err != nil {
			return err
		}

		if req.Position != nil {
			if err := moveTopLevel(ctx, tx, userID, id, *req.Position); err != nil {
				return err
			}
		}

		created, err = scanFolder(tx.QueryRow(ctx, folderSelect+` WHERE id = $1`, id))
		return err
	})
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}

	httpjson.Write(w, http.StatusCreated, created)
}

type updateFolderRequest struct {
	Name      Optional[string] `json:"name"`
	Position  Optional[int]    `json:"position"`
	Collapsed Optional[bool]   `json:"collapsed"`
}

// Update : PATCH /api/v1/folders/{id}
func (h *FolderHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}

	var req updateFolderRequest
	if !httpjson.Read(w, r, &req) {
		return
	}
	if !requireOwned(w, r, h.pool, sqlOwnsFolder, id) {
		return
	}

	// Validation et construction de l'UPDATE
	changes := newUpdate("list_folders")
	if req.Name.Set {
		name, ok := cleanText(deref(req.Name.Value), 1, maxNameLength)
		if !ok {
			badRequest(w, nameError("Le nom"))
			return
		}
		changes.set("name", name)
	}
	if req.Collapsed.Set {
		if req.Collapsed.IsNull() {
			badRequest(w, "collapsed ne peut pas être null")
			return
		}
		changes.set("collapsed", *req.Collapsed.Value)
	}
	if req.Position.IsNull() {
		badRequest(w, "position ne peut pas être null")
		return
	}

	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := changes.exec(ctx, tx, id); err != nil {
			return err
		}
		if req.Position.Set {
			return moveTopLevel(ctx, tx, auth.UserID(ctx), id, *req.Position.Value)
		}
		return nil
	})
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}

	updated, err := scanFolder(h.pool.QueryRow(ctx, folderSelect+` WHERE id = $1`, id))
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}
	httpjson.Write(w, http.StatusOK, updated)
}

// Delete : DELETE /api/v1/folders/{id}
// Les listes du groupe ne sont pas supprimées : elles passent « hors groupe » (folder_id = NULL).
func (h *FolderHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}

	ctx := r.Context()
	userID := auth.UserID(ctx)
	found := false
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		// Place du groupe de listes au premier niveau, et ses listes dans l'ordre (13-2)
		rows, err := tx.Query(ctx, sqlTopLevel, userID)
		if err != nil {
			return err
		}
		top, err := pgx.CollectRows(rows, pgx.RowToStructByPos[topLevelItem])
		if err != nil {
			return err
		}
		index := slices.IndexFunc(top, func(item topLevelItem) bool { return item.ID == id })
		rows, err = tx.Query(ctx, `SELECT id FROM lists WHERE folder_id = $1 AND user_id = $2 ORDER BY position, created_at`, id, userID)
		if err != nil {
			return err
		}
		lists, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}

		result, err := tx.Exec(ctx, `DELETE FROM list_folders WHERE id = $1 AND user_id = $2`, id, userID)
		if err != nil || result.RowsAffected() == 0 {
			return err
		}
		found = true

		// Ses listes passent hors groupe (ON DELETE SET NULL) et prennent sa place, dans leur ordre
		for i, listID := range lists {
			if err := moveTopLevel(ctx, tx, userID, listID, index+i); err != nil {
				return err
			}
		}
		return recordDeletion(ctx, tx, userID, entityFolder, id) // Pour les autres appareils (8-4)
	})
	if err != nil {
		httpjson.ServerError(w, err)
		return
	}
	if !found {
		notFound(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deref retourne la valeur pointée, ou la valeur zéro du type si le pointeur est nil.
func deref[T any](p *T) T {
	var zero T
	if p == nil {
		return zero
	}
	return *p
}
