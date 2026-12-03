package postgres

import (
	"context"
	"database/sql"
	"errors"

	"github.com/jackc/pgx/v5/pgconn"

	"openlobby/services/calendar/internal/application"
	"openlobby/services/calendar/internal/domain"
)

const (
	// A new upload replaces the picture, so a group has at most one.
	saveGroupPictureSQL = `INSERT INTO group_pictures (group_id, media_type, version, image) VALUES ($1, $2, $3, $4)
		ON CONFLICT (group_id) DO UPDATE SET media_type = EXCLUDED.media_type, version = EXCLUDED.version, image = EXCLUDED.image`
	deleteGroupPictureSQL = `DELETE FROM group_pictures WHERE group_id = $1`
	findGroupPictureSQL   = `SELECT media_type, version, image FROM group_pictures WHERE group_id = $1 AND version = $2`
)

// groupPicturesGroupFK is the foreign key that a write for a missing group breaks (ADR 0031 point 1).
const groupPicturesGroupFK = "group_pictures_group_id_fkey"

// groupPictureRepo implements application.GroupPictureRepository.
type groupPictureRepo struct{ s *Store }

var _ application.GroupPictureRepository = groupPictureRepo{}

// GroupPictures returns the group picture repository.
func (s *Store) GroupPictures() groupPictureRepo { return groupPictureRepo{s} }

// Save stores the picture, or gives domain.ErrGroupNotFound when no group has the ID.
func (r groupPictureRepo) Save(ctx context.Context, groupID string, picture domain.GroupPicture) error {
	_, err := r.s.db.ExecContext(ctx, saveGroupPictureSQL, groupID, picture.MediaType, picture.Version, picture.Data)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == foreignKeyViolation && pgErr.ConstraintName == groupPicturesGroupFK {
		return domain.ErrGroupNotFound
	}
	return translate(err)
}

// Delete removes the picture. A group without one is no error.
func (r groupPictureRepo) Delete(ctx context.Context, groupID string) error {
	_, err := r.s.db.ExecContext(ctx, deleteGroupPictureSQL, groupID)
	return translate(err)
}

// Find returns the picture at the version with its bytes, and false when there is none, so a stale version never loads
// the bytes.
func (r groupPictureRepo) Find(ctx context.Context, groupID, version string) (domain.GroupPicture, bool, error) {
	var picture domain.GroupPicture
	err := r.s.db.QueryRowContext(ctx, findGroupPictureSQL, groupID, version).Scan(&picture.MediaType, &picture.Version, &picture.Data)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return domain.GroupPicture{}, false, nil
	case err != nil:
		return domain.GroupPicture{}, false, translate(err)
	}
	return picture, true, nil
}
