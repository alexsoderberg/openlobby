package transport_test

import (
	"net/http"
	"strings"
	"testing"

	"openlobby/services/calendar/internal/domain"
)

var avatarTag = `"` + strings.Repeat("c0", 32) + `"`

func avatarPath(userID string) string { return "/api/users/" + userID + "/avatar" }

func TestGetUserAvatarSendsThePictureWithItsHeaders(t *testing.T) {
	directory := &fakeDirectory{picture: domain.Avatar{Data: []byte("png bytes"), ETag: avatarTag}}

	response := call(newRouter(fridayStore(), directory), http.MethodGet, avatarPath(alexID), asUser(otherID), "")

	want := map[string]string{"Content-Type": "image/png", "ETag": avatarTag, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff"}
	if response.Code != http.StatusOK || response.Body.String() != "png bytes" {
		t.Fatalf("status %d, body %q; want 200 with the picture", response.Code, response.Body.String())
	}
	for name, value := range want {
		if got := response.Header().Get(name); got != value {
			t.Errorf("%s %q, want %q", name, got, value)
		}
	}
}

func TestGetUserAvatarForwards304WithoutABody(t *testing.T) {
	directory := &fakeDirectory{picture: domain.Avatar{ETag: avatarTag, NotModified: true}}

	response := call(newRouter(fridayStore(), directory), http.MethodGet, avatarPath(alexID), map[string]string{"X-User-Id": alexID, "If-None-Match": avatarTag}, "")

	if response.Code != http.StatusNotModified || response.Body.Len() != 0 || response.Header().Get("ETag") != avatarTag ||
		response.Header().Get("Cache-Control") != "private, no-cache" {
		t.Fatalf("status %d, headers %v, body %q; want 304 with the tag and no body", response.Code, response.Header(), response.Body.String())
	}
}

// Every refusal is the same 404, so no group information is revealed (ADR 0018 point 3).
func TestGetUserAvatarRefusals(t *testing.T) {
	tests := []struct {
		name       string
		target     string
		directory  *fakeDirectory
		wantStatus int
		wantCode   string
		wantCalls  int
	}{
		{name: "no shared group", target: avatarPath(missingID), directory: &fakeDirectory{picture: domain.Avatar{Data: []byte("png")}}, wantStatus: http.StatusNotFound, wantCode: "avatar_not_found"},
		{name: "userId not a uuid", target: avatarPath("alex"), directory: &fakeDirectory{}, wantStatus: http.StatusNotFound, wantCode: "avatar_not_found"},
		{name: "no picture in auth", target: avatarPath(otherID), directory: &fakeDirectory{err: domain.ErrAvatarNotFound}, wantStatus: http.StatusNotFound, wantCode: "avatar_not_found", wantCalls: 1},
		{name: "auth down", target: avatarPath(otherID), directory: &fakeDirectory{err: domain.ErrUnavailable}, wantStatus: http.StatusServiceUnavailable, wantCode: "service_unavailable", wantCalls: 1},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			response := call(newRouter(fridayStore(), tc.directory), http.MethodGet, tc.target, asUser(alexID), "")

			assertErrorEnvelope(t, response, tc.wantStatus, tc.wantCode)
			if tc.directory.calls != tc.wantCalls {
				t.Fatalf("auth asked %d times, want %d", tc.directory.calls, tc.wantCalls)
			}
		})
	}
}

// hasAvatar is always sent, also when false (ADR 0018 point 4).
func TestGroupAndLobbyReadsSendHasAvatar(t *testing.T) {
	directory := fridayDirectory()
	directory.avatars = map[string]bool{alexID: true}
	router := newRouter(upcomingStore(), directory)

	for _, target := range []string{"/api/groups/" + fridayID, lobbiesPath + "/" + otherLobby} {
		body := call(router, http.MethodGet, target, asUser(otherID), "").Body.String()

		if !strings.Contains(body, `"hasAvatar":true`) || !strings.Contains(body, `"hasAvatar":false`) {
			t.Errorf("%s body %q, want hasAvatar true for Alex and false for Bo", target, body)
		}
	}
}
