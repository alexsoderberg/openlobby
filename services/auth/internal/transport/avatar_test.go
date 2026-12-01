package transport_test

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"testing"
)

var picture = []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7}

func TestInternalAvatarResponses(t *testing.T) {
	s := newServer(t, nil)
	_, userID := s.login("/")
	s.store.SetAvatar(userID, picture)
	sum := sha256.Sum256(picture)
	etag := `"` + hex.EncodeToString(sum[:]) + `"`
	path := "/internal/users/" + userID + "/avatar"

	response := s.do(http.MethodGet, path, "", nil)
	if response.Code != http.StatusOK || response.Body.String() != string(picture) {
		t.Fatalf("status %d, body %q", response.Code, response.Body.String())
	}
	assertAvatarHeaders(t, response.Header(), etag)
	if response.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("Content-Type %q", response.Header().Get("Content-Type"))
	}

	notModified := s.do(http.MethodGet, path, "", map[string]string{"If-None-Match": etag})
	if notModified.Code != http.StatusNotModified || notModified.Body.Len() != 0 {
		t.Fatalf("matching tag: status %d, body %q", notModified.Code, notModified.Body.String())
	}
	assertAvatarHeaders(t, notModified.Header(), etag)

	if other := s.do(http.MethodGet, path, "", map[string]string{"If-None-Match": `"other"`}); other.Code != http.StatusOK {
		t.Fatalf("other tag: status %d", other.Code)
	}
}

func assertAvatarHeaders(t *testing.T, header http.Header, etag string) {
	t.Helper()
	if header.Get("ETag") != etag || header.Get("Cache-Control") != "private, no-cache" ||
		header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("headers %v, want ETag %s", header, etag)
	}
}

func TestInternalAvatarNotFound(t *testing.T) {
	s := newServer(t, nil)
	_, userID := s.login("/")
	for name, id := range map[string]string{
		"no picture":   userID,
		"unknown user": "00000000-0000-4000-8000-999999999999",
		"invalid ID":   "not-a-uuid",
	} {
		t.Run(name, func(t *testing.T) {
			assertErrorEnvelope(t, s.do(http.MethodGet, "/internal/users/"+id+"/avatar", "", nil),
				http.StatusNotFound, "avatar_not_found")
		})
	}
}

func TestInternalAvatarReturns503WhenDatabaseDown(t *testing.T) {
	s := newServer(t, nil)
	_, userID := s.login("/")
	s.store.Down = true
	assertErrorEnvelope(t, s.do(http.MethodGet, "/internal/users/"+userID+"/avatar", "", nil),
		http.StatusServiceUnavailable, "service_unavailable")
}

func TestCurrentUserAndLookupCarryHasAvatar(t *testing.T) {
	s := newServer(t, nil)
	_, userID := s.login("/")
	lookupBody := fmt.Sprintf(`{"userIds":[%q]}`, userID)

	for _, want := range []bool{false, true} {
		if want {
			s.store.SetAvatar(userID, picture)
		}
		var me map[string]any
		decode(t, s.do(http.MethodGet, "/api/auth/me", "", map[string]string{"X-User-Id": userID}), &me)
		if me["hasAvatar"] != want {
			t.Fatalf("me %v, want hasAvatar %v", me, want)
		}
		var lookup struct {
			Users []map[string]any `json:"users"`
		}
		decode(t, s.do(http.MethodPost, "/internal/users/lookup", lookupBody, jsonHeader()), &lookup)
		if len(lookup.Users) != 1 || lookup.Users[0]["hasAvatar"] != want {
			t.Fatalf("lookup %v, want hasAvatar %v", lookup.Users, want)
		}
	}
}
