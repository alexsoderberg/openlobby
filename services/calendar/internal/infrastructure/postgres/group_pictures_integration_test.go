//go:build integration

package postgres

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"

	"openlobby/services/calendar/internal/domain"
)

func pictureOf(t *testing.T, data []byte) domain.GroupPicture {
	t.Helper()
	picture, err := domain.NewGroupPicture(data)
	if err != nil {
		t.Fatal(err)
	}
	return picture
}

// pictureVersions reads the picture version of Friday from the group read and from Alex's group overview read.
func pictureVersions(t *testing.T, store *Store) (fromGroup, fromOverview *string) {
	t.Helper()
	group, err := store.Groups().Group(context.Background(), fridayID)
	if err != nil {
		t.Fatal(err)
	}
	for _, overview := range overviews(t, store, alexID) {
		if overview.Group.ID == fridayID {
			fromOverview = overview.Group.PictureVersion
		}
	}
	return group.PictureVersion, fromOverview
}

// A save replaces the one picture, a find gives the bytes at the current version only, and both group reads carry the
// version, nil without a picture (ADR 0031 points 1, 5).
func TestGroupPictureSaveReplaceFindAndVersions(t *testing.T) {
	store := migratedStore(t)
	seedGroups(t, store)
	ctx := context.Background()
	first, second := pictureOf(t, []byte{0xff, 0xd8, 0xff, 1}), pictureOf(t, []byte("\x89PNG\r\n\x1a\nmore"))

	if group, overview := pictureVersions(t, store); group != nil || overview != nil {
		t.Fatalf("versions %v, %v without a picture; want nil", group, overview)
	}
	for _, picture := range []domain.GroupPicture{first, second} {
		if err := store.GroupPictures().Save(ctx, fridayID, picture); err != nil {
			t.Fatal(err)
		}
	}
	if n := count(t, store, `SELECT count(*) FROM group_pictures WHERE group_id = $1`, fridayID); n != 1 {
		t.Fatalf("%d rows, want one per group", n)
	}
	found, ok, err := store.GroupPictures().Find(ctx, fridayID, second.Version)
	if err != nil || !ok || found.MediaType != "image/png" || !bytes.Equal(found.Data, second.Data) {
		t.Fatalf("found %+v, %v, error %v; want the second picture", found, ok, err)
	}
	for _, stale := range []string{first.Version, ""} {
		if _, ok, err := store.GroupPictures().Find(ctx, fridayID, stale); ok || err != nil {
			t.Fatalf("version %q: found %v, error %v; want nothing", stale, ok, err)
		}
	}
	if _, ok, err := store.GroupPictures().Find(ctx, sundayID, second.Version); ok || err != nil {
		t.Fatalf("group without picture: found %v, error %v", ok, err)
	}
	group, overview := pictureVersions(t, store)
	if group == nil || overview == nil || *group != second.Version || *overview != second.Version {
		t.Fatalf("versions %v, %v; want %s in both reads", group, overview, second.Version)
	}
}

// A write for a missing group is group_not_found by the foreign key; a delete is idempotent.
func TestGroupPictureMissingGroupAndIdempotentDelete(t *testing.T) {
	store := migratedStore(t)
	seedGroups(t, store)
	ctx := context.Background()
	const missing = "66666666-6666-4666-8666-666666666666"

	if err := store.GroupPictures().Save(ctx, missing, pictureOf(t, []byte{0xff, 0xd8, 0xff})); !errors.Is(err, domain.ErrGroupNotFound) {
		t.Fatalf("save: error %v, want ErrGroupNotFound", err)
	}
	if err := store.GroupPictures().Save(ctx, fridayID, pictureOf(t, []byte{0xff, 0xd8, 0xff})); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := store.GroupPictures().Delete(ctx, fridayID); err != nil {
			t.Fatalf("delete: %v", err)
		}
	}
	if group, overview := pictureVersions(t, store); group != nil || overview != nil {
		t.Fatalf("versions %v, %v after the delete; want nil", group, overview)
	}
}

// The checks of migration 0014 refuse what the domain refuses, and a removed group takes its picture (ADR 0031 point 1).
func TestGroupPictureConstraintsAndCascade(t *testing.T) {
	store := migratedStore(t)
	seedGroups(t, store)
	ctx := context.Background()
	version := strings.Repeat("a", 64)
	for name, row := range map[string][]any{
		"unknown media type": {fridayID, "image/svg+xml", version, []byte{1}},
		"non-hex version":    {fridayID, "image/png", strings.Repeat("g", 64), []byte{1}},
		"short version":      {fridayID, "image/png", "abc", []byte{1}},
		"empty image":        {fridayID, "image/png", version, []byte{}},
		"over the limit":     {fridayID, "image/png", version, make([]byte, domain.MaxImageBytes+1)},
	} {
		if _, err := store.db.ExecContext(ctx, `INSERT INTO group_pictures (group_id, media_type, version, image) VALUES ($1, $2, $3, $4)`, row...); err == nil {
			t.Errorf("%s: stored, want a check violation", name)
		}
	}
	atTheLimit := pictureOf(t, append([]byte{0xff, 0xd8, 0xff}, make([]byte, domain.MaxImageBytes-3)...))
	if err := store.GroupPictures().Save(ctx, fridayID, atTheLimit); err != nil {
		t.Fatalf("picture at the limit: %v", err)
	}

	exec(t, store, `DELETE FROM groups WHERE id = $1`, fridayID)
	if n := count(t, store, `SELECT count(*) FROM group_pictures`); n != 0 {
		t.Fatalf("%d pictures left after the group was removed", n)
	}
}

// Migration 0014 rolls back to the schema without pictures and applies again (ADR 0031 point 1).
func TestGroupPictureMigrationDownAndUp(t *testing.T) {
	store := migratedStore(t)
	migrateDownTo(t, store, 13)
	if n := count(t, store, `SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'group_pictures'`); n != 0 {
		t.Fatal("group_pictures is still there after the down migration")
	}
	if err := store.Migrate(context.Background(), false); err != nil {
		t.Fatal(err)
	}
	seedGroups(t, store)
	if err := store.GroupPictures().Save(context.Background(), fridayID, pictureOf(t, []byte{0xff, 0xd8, 0xff})); err != nil {
		t.Fatal(err)
	}
}
