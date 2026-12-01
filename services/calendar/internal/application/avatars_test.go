package application_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"openlobby/services/calendar/internal/application"
	"openlobby/services/calendar/internal/domain"
)

var avatarTag = `"` + strings.Repeat("0f", 32) + `"`

// fakeSharing answers whether two users share a group, and records whether it was asked.
type fakeSharing struct {
	shares bool
	err    error
	asked  bool
}

func (f *fakeSharing) SharesGroup(_ context.Context, _, _ string) (bool, error) {
	f.asked = true
	return f.shares, f.err
}

// fakePictures answers one picture and records the call.
type fakePictures struct {
	avatar      domain.Avatar
	err         error
	calls       int
	ownerID     string
	ifNoneMatch string
}

func (f *fakePictures) Fetch(_ context.Context, userID, ifNoneMatch string) (domain.Avatar, error) {
	f.calls++
	f.ownerID, f.ifNoneMatch = userID, ifNoneMatch
	return f.avatar, f.err
}

func TestPictureIsServedToSelfAndToAPersonSharingAGroup(t *testing.T) {
	picture := domain.Avatar{Data: []byte("png"), ETag: avatarTag}
	tests := []struct {
		name     string
		viewerID string
		sharing  *fakeSharing
	}{
		{name: "own picture, in no group", viewerID: aliceID, sharing: &fakeSharing{}},
		{name: "shared group", viewerID: bobID, sharing: &fakeSharing{shares: true}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			pictures := &fakePictures{avatar: picture}

			got, err := application.NewAvatars(tc.sharing, pictures).Picture(context.Background(), tc.viewerID, aliceID, "")

			if err != nil || string(got.Data) != "png" || got.ETag != avatarTag || pictures.ownerID != aliceID {
				t.Fatalf("picture %+v, error %v, asked for %q; want alice's picture", got, err, pictures.ownerID)
			}
		})
	}
}

func TestPictureWithoutASharedGroupIsNotFoundWithoutAskingAuth(t *testing.T) {
	pictures := &fakePictures{avatar: domain.Avatar{Data: []byte("png")}}

	_, err := application.NewAvatars(&fakeSharing{}, pictures).Picture(context.Background(), bobID, aliceID, "")

	if !errors.Is(err, domain.ErrAvatarNotFound) || pictures.calls != 0 {
		t.Fatalf("error %v, auth asked %d times; want ErrAvatarNotFound and no call", err, pictures.calls)
	}
}

func TestPictureKeepsTheErrorsOfItsPorts(t *testing.T) {
	tests := []struct {
		name     string
		sharing  *fakeSharing
		pictures *fakePictures
		want     error
	}{
		{name: "database down", sharing: &fakeSharing{err: domain.ErrUnavailable}, pictures: &fakePictures{}, want: domain.ErrUnavailable},
		{name: "auth down", sharing: &fakeSharing{shares: true}, pictures: &fakePictures{err: domain.ErrUnavailable}, want: domain.ErrUnavailable},
		{name: "no picture in auth", sharing: &fakeSharing{shares: true}, pictures: &fakePictures{err: domain.ErrAvatarNotFound}, want: domain.ErrAvatarNotFound},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, err := application.NewAvatars(tc.sharing, tc.pictures).Picture(context.Background(), bobID, aliceID, "")

			if !errors.Is(err, tc.want) {
				t.Fatalf("error %v, want %v", err, tc.want)
			}
		})
	}
}

func TestPictureForwardsOnlyAValidIfNoneMatch(t *testing.T) {
	tests := []struct {
		name  string
		value string
		want  string
	}{
		{name: "quoted hex SHA-256", value: avatarTag, want: avatarTag},
		{name: "weak tag", value: "W/" + avatarTag, want: ""},
		{name: "list of tags", value: avatarTag + ", " + avatarTag, want: ""},
		{name: "star", value: "*", want: ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			pictures := &fakePictures{avatar: domain.Avatar{ETag: avatarTag, NotModified: true}}

			got, err := application.NewAvatars(&fakeSharing{}, pictures).Picture(context.Background(), aliceID, aliceID, tc.value)

			if err != nil || pictures.ifNoneMatch != tc.want || !got.NotModified {
				t.Fatalf("forwarded %q, answer %+v, error %v; want %q forwarded and the answer kept", pictures.ifNoneMatch, got, err, tc.want)
			}
		})
	}
}
