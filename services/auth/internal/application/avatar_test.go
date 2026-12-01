package application_test

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"

	"openlobby/services/auth/internal/application"
	"openlobby/services/auth/internal/domain"
)

var (
	oldPicture = []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1}
	newPicture = []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 2}
)

// avatarFixture is a fixture whose log is kept, so tests can check the warning.
type avatarFixture struct {
	fixture
	log *bytes.Buffer
}

func newAvatarFixture() avatarFixture {
	f := newFixture(nil)
	var log bytes.Buffer
	f.auth = application.NewAuth(f.store.Ports(nil), slog.New(slog.NewTextHandler(&log, nil)))
	f.store.Identity.Result.AvatarRef = "0123456789abcdef0123456789abcdef"
	return avatarFixture{fixture: f, log: &log}
}

// loginWithPicture logs in once with a picture, so later logins start with a stored one.
func (f avatarFixture) loginWithPicture(t *testing.T) string {
	t.Helper()
	f.store.AvatarSource.Image = oldPicture
	_, account := f.loginAs(t)
	if image, _ := f.store.Avatar(account.UserID); !bytes.Equal(image, oldPicture) {
		t.Fatalf("first login stored %v", image)
	}
	return account.UserID
}

func TestLoginWithoutPictureDeletesStoredOne(t *testing.T) {
	f := newAvatarFixture()
	userID := f.loginWithPicture(t)
	f.store.Identity.Result.AvatarRef = ""
	f.store.AvatarSource.Calls = 0

	f.loginAs(t)
	if _, exists := f.store.Avatar(userID); exists {
		t.Fatal("picture kept after the provider reported none")
	}
	if f.store.AvatarSource.Calls != 0 {
		t.Fatal("source called without a reference")
	}
}

func TestLoginStoresFetchedPicture(t *testing.T) {
	f := newAvatarFixture()
	userID := f.loginWithPicture(t)
	f.store.AvatarSource.Image = newPicture

	f.loginAs(t)
	if image, _ := f.store.Avatar(userID); !bytes.Equal(image, newPicture) {
		t.Fatalf("stored %v, want the new picture", image)
	}
}

// avatarFailures are the ways a fetch can fail. The adapter reports the first five as errors; the last is bytes that
// pass the adapter but are not a PNG.
var avatarFailures = []struct {
	name  string
	err   error
	image []byte
}{
	{name: "timeout", err: errors.New("avatar request timed out")},
	{name: "error status", err: errors.New("avatar status 500: avatar request failed")},
	{name: "wrong type", err: errors.New("avatar is not image/png")},
	{name: "too large", err: errors.New("avatar is too large")},
	{name: "rejected hash", err: errors.New("avatar reference has an invalid form")},
	{name: "not PNG", image: []byte("GIF89a")},
	{name: "larger than stored", image: append(append([]byte{}, newPicture...), make([]byte, domain.MaxAvatarBytes)...)},
}

func TestFailedFetchKeepsStoredPictureAndLogsWithoutURL(t *testing.T) {
	for _, tc := range avatarFailures {
		t.Run(tc.name, func(t *testing.T) {
			f := newAvatarFixture()
			userID := f.loginWithPicture(t)
			f.store.AvatarSource.Image, f.store.AvatarSource.Err = tc.image, tc.err
			f.log.Reset()

			_, account := f.loginAs(t)
			if account.UserID != userID {
				t.Fatal("login did not succeed for the same user")
			}
			if image, _ := f.store.Avatar(userID); !bytes.Equal(image, oldPicture) {
				t.Fatalf("stored %v, want the old picture", image)
			}
			if !strings.Contains(f.log.String(), "avatar not updated") {
				t.Fatalf("no warning in log %q", f.log.String())
			}
			if strings.Contains(f.log.String(), "http") || strings.Contains(f.log.String(), f.store.Identity.Result.AvatarRef) {
				t.Fatalf("log holds the URL or the reference: %q", f.log.String())
			}
		})
	}
}

func TestFirstLoginWithFailedFetchStoresNoPicture(t *testing.T) {
	for _, tc := range avatarFailures {
		t.Run(tc.name, func(t *testing.T) {
			f := newAvatarFixture()
			f.store.AvatarSource.Image, f.store.AvatarSource.Err = tc.image, tc.err

			_, account := f.loginAs(t)
			if _, exists := f.store.Avatar(account.UserID); exists {
				t.Fatal("a picture was stored")
			}
		})
	}
}

func TestCurrentUserReportsPicture(t *testing.T) {
	f := newAvatarFixture()
	f.store.Identity.Result.AvatarRef = ""
	_, account := f.loginAs(t)
	ctx := context.Background()

	without, err := f.auth.CurrentUser(ctx, account.UserID)
	if err != nil || without.HasAvatar {
		t.Fatalf("without picture: %+v, %v", without, err)
	}
	f.store.SetAvatar(account.UserID, newPicture)
	with, err := f.auth.CurrentUser(ctx, account.UserID)
	if err != nil || !with.HasAvatar {
		t.Fatalf("with picture: %+v, %v", with, err)
	}
}

// TestValidateSessionSkipsPictureFlag pins the gateway path: it runs on every call and does not read the picture flag
// (ADR 0018, Amendment 2026-12-01 item 11).
func TestValidateSessionSkipsPictureFlag(t *testing.T) {
	f := newAvatarFixture()
	f.store.AvatarSource.Image = newPicture
	result, _ := f.loginAs(t)
	f.store.AvatarExistsCalls = 0

	account, err := f.auth.ValidateSession(context.Background(), result.SessionToken)
	if err != nil || account.HasAvatar || f.store.AvatarExistsCalls != 0 {
		t.Fatalf("ValidateSession = %+v, %v, %d flag queries", account, err, f.store.AvatarExistsCalls)
	}
	if current, err := f.auth.CurrentUser(context.Background(), account.UserID); err != nil || !current.HasAvatar {
		t.Fatalf("CurrentUser = %+v, %v", current, err)
	}
	if f.store.AvatarExistsCalls != 1 {
		t.Fatalf("CurrentUser made %d flag queries, want 1", f.store.AvatarExistsCalls)
	}
}

func TestLookupUsersReportsPicture(t *testing.T) {
	f := newAvatarFixture()
	userID := f.loginWithPicture(t)

	users, err := f.auth.LookupUsers(context.Background(), []string{userID})
	if err != nil || len(users) != 1 || !users[0].HasAvatar {
		t.Fatalf("users = %+v, %v", users, err)
	}
}

func TestAvatarReturnsPictureOrNotFound(t *testing.T) {
	f := newAvatarFixture()
	userID := f.loginWithPicture(t)
	ctx := context.Background()

	if image, err := f.auth.Avatar(ctx, userID); err != nil || !bytes.Equal(image, oldPicture) {
		t.Fatalf("Avatar = %v, %v", image, err)
	}
	if _, err := f.auth.Avatar(ctx, "00000000-0000-4000-8000-999999999999"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("unknown user: err = %v", err)
	}
}
