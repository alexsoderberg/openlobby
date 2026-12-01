//go:build integration

package postgres

import (
	"bytes"
	"context"
	"errors"
	"testing"

	"openlobby/services/auth/internal/application"
	"openlobby/services/auth/internal/domain"
)

func TestUserAvatarsMigrationUpAndDown(t *testing.T) {
	store := migratedStore(t)
	ctx := context.Background()
	tableExists := func() bool {
		var exists bool
		if err := store.db.QueryRowContext(ctx, `SELECT to_regclass('user_avatars') IS NOT NULL`).Scan(&exists); err != nil {
			t.Fatal(err)
		}
		return exists
	}
	if !tableExists() {
		t.Fatal("user_avatars missing after up")
	}
	if err := store.Migrate(ctx, true); err != nil {
		t.Fatalf("migrate down: %v", err)
	}
	if tableExists() {
		t.Fatal("user_avatars still there after down")
	}
}

func TestUserAvatarsSizeCheck(t *testing.T) {
	store := migratedStore(t)
	ctx := context.Background()
	user := upsertUser(t, store, "1")
	for _, size := range []int{0, 65537} {
		if err := store.Avatars().Save(ctx, user.ID, make([]byte, size)); err == nil {
			t.Fatalf("%d bytes accepted", size)
		}
	}
	if err := store.Avatars().Save(ctx, user.ID, make([]byte, 65536)); err != nil {
		t.Fatalf("65536 bytes: %v", err)
	}
}

func TestAvatarRepository(t *testing.T) {
	store := migratedStore(t)
	ctx := context.Background()
	user := upsertUser(t, store, "1")
	other := upsertUser(t, store, "2")
	avatars := store.Avatars()

	if exists, err := avatars.Exists(ctx, user.ID); err != nil || exists {
		t.Fatalf("Exists before save = %v, %v", exists, err)
	}
	if _, err := avatars.Find(ctx, user.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("Find before save: err = %v", err)
	}
	for _, image := range [][]byte{{1}, {2, 2}} {
		if err := avatars.Save(ctx, user.ID, image); err != nil {
			t.Fatal(err)
		}
	}
	if image, err := avatars.Find(ctx, user.ID); err != nil || !bytes.Equal(image, []byte{2, 2}) {
		t.Fatalf("Find after replace = %v, %v", image, err)
	}
	if exists, err := avatars.Exists(ctx, user.ID); err != nil || !exists {
		t.Fatalf("Exists after save = %v, %v", exists, err)
	}

	profiles, err := store.Users().FindByIDs(ctx, []string{user.ID, other.ID})
	if err != nil {
		t.Fatal(err)
	}
	flags := map[string]bool{}
	for _, profile := range profiles {
		flags[profile.ID] = profile.HasAvatar
	}
	if len(flags) != 2 || !flags[user.ID] || flags[other.ID] {
		t.Fatalf("lookup flags = %v", flags)
	}

	if err := avatars.Delete(ctx, user.ID); err != nil {
		t.Fatal(err)
	}
	if err := avatars.Delete(ctx, user.ID); err != nil {
		t.Fatalf("second delete: %v", err)
	}
	if exists, err := avatars.Exists(ctx, user.ID); err != nil || exists {
		t.Fatalf("Exists after delete = %v, %v", exists, err)
	}
}

func TestDeletingUserDeletesAvatar(t *testing.T) {
	store := migratedStore(t)
	ctx := context.Background()
	user := upsertUser(t, store, "1")
	if err := store.Avatars().Save(ctx, user.ID, []byte{1}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.ExecContext(ctx, `DELETE FROM users WHERE id = $1`, user.ID); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := store.db.QueryRowContext(ctx, `SELECT count(*) FROM user_avatars`).Scan(&count); err != nil || count != 0 {
		t.Fatalf("pictures after user delete = %d, %v", count, err)
	}
}

func upsertUser(t *testing.T, store *Store, subject string) domain.User {
	t.Helper()
	user, err := store.Users().Upsert(context.Background(),
		application.ExternalIdentity{Provider: "discord", SubjectID: subject, DisplayName: "A"})
	if err != nil {
		t.Fatal(err)
	}
	return user
}
