package transport_test

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"testing"

	"openlobby/services/calendar/internal/domain"
)

const picturePath = "/api/groups/" + fridayID + "/picture"

// memoryGroupPictures stores the pictures of memoryGroups with the adapter's rules: an unknown group is not found, and
// the group read carries the version, as the join does.
type memoryGroupPictures struct{ store *memoryGroups }

func (m memoryGroupPictures) Save(_ context.Context, groupID string, picture domain.GroupPicture) error {
	group, ok := m.store.groups[groupID]
	if !ok {
		return domain.ErrGroupNotFound
	}
	m.store.pictures[groupID] = picture
	group.PictureVersion = &picture.Version
	m.store.groups[groupID] = group
	return nil
}

func (m memoryGroupPictures) Delete(_ context.Context, groupID string) error {
	delete(m.store.pictures, groupID)
	if group, ok := m.store.groups[groupID]; ok {
		group.PictureVersion = nil
		m.store.groups[groupID] = group
	}
	return nil
}

func (m memoryGroupPictures) Find(_ context.Context, groupID, version string) (domain.GroupPicture, bool, error) {
	picture, found := m.store.pictures[groupID]
	return picture, found && picture.Version == version, nil
}

func pictureStore() *memoryGroups {
	store := fridayStore()
	store.pictures = map[string]domain.GroupPicture{}
	return store
}

func versionOf(data string) string {
	sum := sha256.Sum256([]byte(data))
	return hex.EncodeToString(sum[:])
}

// A 100 KiB picture is stored although every other body is limited to 16 KiB, the Content-Type does not matter, and
// the group read then carries its version (ADR 0031 points 3, 5).
func TestSetGroupPictureAcceptsAPictureOverTheJSONLimit(t *testing.T) {
	store := pictureStore()
	router := newRouter(store, fridayDirectory())
	headers := asUser(alexID)
	headers["Content-Type"] = "text/plain"
	body := pngOf(100 << 10)
	if version := groupField(t, router, "pictureVersion"); version != nil {
		t.Fatalf("pictureVersion %v without a picture; want null", version)
	}

	response := call(router, http.MethodPut, picturePath, headers, body)

	if response.Code != http.StatusNoContent || response.Body.Len() != 0 {
		t.Fatalf("status %d, body %q; want 204 and no body", response.Code, response.Body.String())
	}
	if version := groupField(t, router, "pictureVersion"); version != versionOf(body) {
		t.Fatalf("pictureVersion %v; want %s", version, versionOf(body))
	}
}

// groupField reads one field of Friday as a member sees it, and fails when the key is missing, because the server always
// sends pictureVersion (ADR 0031 point 5).
func groupField(t *testing.T, router http.Handler, key string) any {
	t.Helper()
	response := call(router, http.MethodGet, "/api/groups/"+fridayID, asUser(otherID), "")
	var group map[string]any
	if err := json.Unmarshal(response.Body.Bytes(), &group); err != nil {
		t.Fatalf("decode %q: %v", response.Body.String(), err)
	}
	value, present := group[key]
	if !present {
		t.Fatalf("group %v has no key %s", group, key)
	}
	return value
}

// Membership, then admin before the bytes, then size, then type (ADR 0031 point 3).
func TestSetGroupPictureRefusals(t *testing.T) {
	tests := []struct {
		name       string
		path       string
		userID     string
		body       string
		wantStatus int
		wantCode   string
	}{
		{name: "one byte over the limit", path: picturePath, userID: alexID, body: pngOf(domain.MaxImageBytes + 1), wantStatus: http.StatusRequestEntityTooLarge, wantCode: "image_too_large"},
		{name: "member who is not admin, invalid bytes", path: picturePath, userID: otherID, body: "text", wantStatus: http.StatusForbidden, wantCode: "not_allowed"},
		{name: "member who is not admin, too large", path: picturePath, userID: otherID, body: pngOf(domain.MaxImageBytes + 1), wantStatus: http.StatusForbidden, wantCode: "not_allowed"},
		{name: "non-member", path: picturePath, userID: createdID, body: pngOf(100), wantStatus: http.StatusNotFound, wantCode: "group_not_found"},
		{name: "unknown group", path: "/api/groups/" + missingID + "/picture", userID: alexID, body: pngOf(100), wantStatus: http.StatusNotFound, wantCode: "group_not_found"},
		{name: "invalid group ID", path: "/api/groups/nope/picture", userID: alexID, body: pngOf(100), wantStatus: http.StatusNotFound, wantCode: "group_not_found"},
		{name: "not an image", path: picturePath, userID: alexID, body: "GIF89a", wantStatus: http.StatusBadRequest, wantCode: "invalid_image_type"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			store := pictureStore()

			response := call(newRouter(store, fridayDirectory()), http.MethodPut, tc.path, asUser(tc.userID), tc.body)

			assertErrorEnvelope(t, response, tc.wantStatus, tc.wantCode)
			if len(store.pictures) != 0 {
				t.Fatal("a refused upload stored a picture")
			}
		})
	}
}

// Remove is for group admins and is idempotent.
func TestRemoveGroupPicture(t *testing.T) {
	store := pictureStore()
	router := newRouter(store, fridayDirectory())
	call(router, http.MethodPut, picturePath, asUser(alexID), pngOf(100))

	assertErrorEnvelope(t, call(router, http.MethodDelete, picturePath, asUser(otherID), ""), http.StatusForbidden, "not_allowed")
	assertErrorEnvelope(t, call(router, http.MethodDelete, picturePath, asUser(createdID), ""), http.StatusNotFound, "group_not_found")
	for range 2 {
		if response := call(router, http.MethodDelete, picturePath, asUser(alexID), ""); response.Code != http.StatusNoContent {
			t.Fatalf("status %d, want 204", response.Code)
		}
	}
	if len(store.pictures) != 0 {
		t.Fatal("picture left after remove")
	}
}

// A member gets the bytes with the member-only cache headers, and 304 for a matching ETag (ADR 0031 point 6).
func TestGetGroupPictureHeadersAnd304(t *testing.T) {
	store := pictureStore()
	router := newRouter(store, fridayDirectory())
	body := "\xff\xd8\xff\xe0jpeg"
	call(router, http.MethodPut, picturePath, asUser(alexID), body)
	target := picturePath + "?v=" + versionOf(body)
	etag := `"` + versionOf(body) + `"`

	response := call(router, http.MethodGet, target, asUser(otherID), "")
	header := response.Header()
	if response.Code != http.StatusOK || response.Body.String() != body || header.Get("Content-Type") != "image/jpeg" ||
		header.Get("Cache-Control") != "private, no-cache" || header.Get("ETag") != etag || header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("status %d, headers %v; want 200 with the bytes and the member-only headers", response.Code, header)
	}

	notModified := call(router, http.MethodGet, target, map[string]string{"X-User-Id": otherID, "If-None-Match": etag}, "")
	if notModified.Code != http.StatusNotModified || notModified.Body.Len() != 0 || notModified.Header().Get("ETag") != etag ||
		notModified.Header().Get("Cache-Control") != "private, no-cache" {
		t.Fatalf("matching If-None-Match: status %d, body %q, headers %v; want 304 without a body", notModified.Code, notModified.Body.String(), notModified.Header())
	}
	other := call(router, http.MethodGet, target, map[string]string{"X-User-Id": otherID, "If-None-Match": `"` + versionOf("old") + `"`}, "")
	if other.Code != http.StatusOK || other.Body.String() != body {
		t.Fatalf("other If-None-Match: status %d; want 200 with the bytes", other.Code)
	}
}

// Every refusal of GET is the same 404, so membership is not revealed (ADR 0031 point 3).
func TestGetGroupPictureRefusalsAreOneAnswer(t *testing.T) {
	store := pictureStore()
	router := newRouter(store, fridayDirectory())
	body := pngOf(100)
	call(router, http.MethodPut, picturePath, asUser(alexID), body)
	current := "?v=" + versionOf(body)

	for name, tc := range map[string]struct{ target, userID string }{
		"old version":      {picturePath + "?v=" + versionOf("old"), otherID},
		"no version":       {picturePath, otherID},
		"non-member":       {picturePath + current, createdID},
		"unknown group":    {"/api/groups/" + missingID + "/picture" + current, alexID},
		"invalid group ID": {"/api/groups/nope/picture" + current, alexID},
	} {
		t.Run(name, func(t *testing.T) {
			response := call(router, http.MethodGet, tc.target, asUser(tc.userID), "")

			assertErrorEnvelope(t, response, http.StatusNotFound, "group_picture_not_found")
			if response.Header().Get("Cache-Control") != "" || response.Header().Get("ETag") != "" {
				t.Fatalf("404 with caching headers %v", response.Header())
			}
		})
	}
}
