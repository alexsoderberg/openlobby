package application_test

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"

	"openlobby/services/calendar/internal/application"
	"openlobby/services/calendar/internal/domain"
)

// fakeGroupPictures keeps the pictures in memory with the adapter's rules and counts every call, so a test can show that a
// refused request never reached it.
type fakeGroupPictures struct {
	pictures map[string]domain.GroupPicture
	calls    int
}

func (f *fakeGroupPictures) Save(_ context.Context, groupID string, picture domain.GroupPicture) error {
	f.calls++
	f.pictures[groupID] = picture
	return nil
}

func (f *fakeGroupPictures) Delete(_ context.Context, groupID string) error {
	f.calls++
	delete(f.pictures, groupID)
	return nil
}

func (f *fakeGroupPictures) Find(_ context.Context, groupID, version string) (domain.GroupPicture, bool, error) {
	f.calls++
	picture, found := f.pictures[groupID]
	return picture, found && picture.Version == version, nil
}

// newGroupPictures gives Alice as admin and Bob as member of Friday. Carol is in no group.
func newGroupPictures(logger *slog.Logger) (*application.GroupPictures, *fakeGroupPictures) {
	members := &fakeStore{members: map[string][]domain.Member{fridayID: {
		{UserID: aliceID, Role: domain.RoleAdmin}, {UserID: bobID, Role: domain.RoleMember},
	}}}
	pictures := &fakeGroupPictures{pictures: map[string]domain.GroupPicture{}}
	return application.NewGroupPictures(members, pictures, logger), pictures
}

// Membership, then admin, then size, then type, so a non-member learns nothing and a non-admin learns nothing from the
// bytes (ADR 0031 point 3). The system admin role gives no right inside a group (ADR 0011).
func TestSetGroupPictureChecksInOrder(t *testing.T) {
	tooLarge := make([]byte, domain.MaxImageBytes+1)
	tests := []struct {
		name  string
		actor string
		group string
		data  []byte
		want  error
	}{
		{name: "non-member", actor: carolID, group: fridayID, data: jpegBytes, want: domain.ErrGroupNotFound},
		{name: "unknown group", actor: aliceID, group: missingID, data: jpegBytes, want: domain.ErrGroupNotFound},
		{name: "member with invalid bytes", actor: bobID, group: fridayID, data: []byte("text"), want: domain.ErrNotAllowed},
		{name: "member with a too large image", actor: bobID, group: fridayID, data: tooLarge, want: domain.ErrNotAllowed},
		{name: "size before type", actor: aliceID, group: fridayID, data: tooLarge, want: domain.ErrImageTooLarge},
		{name: "type", actor: aliceID, group: fridayID, data: []byte("GIF89a"), want: domain.ErrImageType},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			pictures, store := newGroupPictures(discardLog())

			err := pictures.Set(context.Background(), tc.actor, tc.group, tc.data)

			if !errors.Is(err, tc.want) || store.calls != 0 {
				t.Fatalf("error %v, %d calls; want %v and no call", err, store.calls, tc.want)
			}
		})
	}
}

// The actor ID is the only identity: a system admin who is not a member is a non-member (ADR 0011). Remove follows the
// same rule as Set.
func TestRemoveGroupPictureRefusesNonAdmins(t *testing.T) {
	pictures, store := newGroupPictures(discardLog())
	ctx := context.Background()
	for actor, want := range map[string]error{carolID: domain.ErrGroupNotFound, bobID: domain.ErrNotAllowed} {
		if err := pictures.Remove(ctx, actor, fridayID); !errors.Is(err, want) {
			t.Fatalf("remove as %s: error %v; want %v", actor, err, want)
		}
	}
	if store.calls != 0 {
		t.Fatalf("%d calls; want none", store.calls)
	}
}

// An admin's picture is stored and logged without its bytes; Remove is idempotent.
func TestSetAndRemoveGroupPicture(t *testing.T) {
	var logged bytes.Buffer
	pictures, store := newGroupPictures(slog.New(slog.NewTextHandler(&logged, nil)))
	ctx := context.Background()

	if err := pictures.Set(ctx, aliceID, fridayID, jpegBytes); err != nil || store.pictures[fridayID].MediaType != "image/jpeg" {
		t.Fatalf("set: error %v, pictures %+v", err, store.pictures)
	}
	for range 2 {
		if err := pictures.Remove(ctx, aliceID, fridayID); err != nil {
			t.Fatalf("remove: %v", err)
		}
	}
	line := logged.String()
	if len(store.pictures) != 0 || !strings.Contains(line, "actorUserId="+aliceID) || !strings.Contains(line, "groupId="+fridayID) ||
		!strings.Contains(line, "action=set") || !strings.Contains(line, "action=remove") {
		t.Fatalf("pictures %+v, log %q", store.pictures, line)
	}
}

// Only a member gets the picture, and only at its current version. Every other case is ErrGroupPictureNotFound, and a
// non-member's request never reads the picture (ADR 0031 point 3).
func TestGroupPictureImage(t *testing.T) {
	pictures, store := newGroupPictures(discardLog())
	ctx := context.Background()
	old, err := domain.NewGroupPicture(jpegBytes)
	if err != nil {
		t.Fatal(err)
	}
	if err := pictures.Set(ctx, aliceID, fridayID, append(bytes.Clone(jpegBytes), 1)); err != nil {
		t.Fatal(err)
	}
	current := store.pictures[fridayID]

	for name, tc := range map[string]struct{ viewer, group, version string }{
		"non-member":    {viewer: carolID, group: fridayID, version: current.Version},
		"unknown group": {viewer: aliceID, group: missingID, version: current.Version},
		"old version":   {viewer: bobID, group: fridayID, version: old.Version},
		"no version":    {viewer: bobID, group: fridayID},
	} {
		calls := store.calls
		picture, err := pictures.Image(ctx, tc.viewer, tc.group, tc.version)
		if !errors.Is(err, domain.ErrGroupPictureNotFound) || picture.Data != nil {
			t.Fatalf("%s: picture %+v, error %v; want ErrGroupPictureNotFound and no bytes", name, picture, err)
		}
		if tc.viewer == carolID && store.calls != calls {
			t.Fatalf("%s: the picture was read", name)
		}
	}
	if err := pictures.Remove(ctx, aliceID, fridayID); err != nil {
		t.Fatal(err)
	}
	if _, err := pictures.Image(ctx, bobID, fridayID, current.Version); !errors.Is(err, domain.ErrGroupPictureNotFound) {
		t.Fatalf("no picture: error %v", err)
	}
	if err := pictures.Set(ctx, aliceID, fridayID, current.Data); err != nil {
		t.Fatal(err)
	}
	picture, err := pictures.Image(ctx, bobID, fridayID, current.Version)
	if err != nil || !bytes.Equal(picture.Data, current.Data) {
		t.Fatalf("member: picture %+v, error %v", picture, err)
	}
}
