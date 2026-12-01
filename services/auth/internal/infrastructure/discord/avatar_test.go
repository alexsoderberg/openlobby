package discord

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"openlobby/services/auth/internal/application"
	"openlobby/services/auth/internal/domain"
)

const (
	stillHash    = "0123456789abcdef0123456789abcdef"
	animatedHash = "a_0123456789abcdef0123456789abcdef"
)

var pngBytes = []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13}

// fakeCDN stands in for Discord's image CDN and records the paths it was asked for.
type fakeCDN struct {
	status      int
	contentType string
	body        []byte
	delay       time.Duration
	requests    []string
}

func newCDNAdapter(t *testing.T, cdn *fakeCDN) *Adapter {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cdn.requests = append(cdn.requests, r.URL.RequestURI())
		if cdn.delay > 0 {
			select {
			case <-time.After(cdn.delay):
			case <-r.Context().Done():
				return
			}
		}
		w.Header().Set("Content-Type", cdn.contentType)
		w.WriteHeader(cdn.status)
		if _, err := w.Write(cdn.body); err != nil {
			t.Errorf("write fake image: %v", err)
		}
	}))
	t.Cleanup(server.Close)
	return newWithEndpoints(Config{}, endpoints{cdn: server.URL}, server.Client())
}

// paddedPNG is a valid PNG signature followed by zeros up to size bytes, so only the size rule can reject it.
func paddedPNG(size int) []byte {
	return append(append([]byte{}, pngBytes...), make([]byte, size-len(pngBytes))...)
}

func identityWith(hash string) application.ExternalIdentity {
	return application.ExternalIdentity{Provider: ProviderName, SubjectID: "80351110224678912", AvatarRef: hash}
}

func TestFetchAcceptsStillAndAnimatedHashes(t *testing.T) {
	for _, hash := range []string{stillHash, animatedHash} {
		t.Run(hash, func(t *testing.T) {
			cdn := &fakeCDN{status: http.StatusOK, contentType: "image/png", body: pngBytes}
			image, err := newCDNAdapter(t, cdn).Fetch(context.Background(), identityWith(hash))
			if err != nil {
				t.Fatalf("Fetch: %v", err)
			}
			if !bytes.Equal(image, pngBytes) {
				t.Fatalf("image = %v", image)
			}
			want := "/avatars/80351110224678912/" + hash + ".png?size=128"
			if len(cdn.requests) != 1 || cdn.requests[0] != want {
				t.Fatalf("requests = %v, want %q", cdn.requests, want)
			}
		})
	}
}

func TestFetchRejectsInvalidReferenceWithoutRequest(t *testing.T) {
	tests := []struct{ name, subject, hash string }{
		{name: "uppercase", subject: "1", hash: strings.ToUpper(stillHash)},
		{name: "too short", subject: "1", hash: stillHash[:31]},
		{name: "too long", subject: "1", hash: stillHash + "0"},
		{name: "path traversal", subject: "1", hash: "../" + stillHash[3:]},
		{name: "subject not a snowflake", subject: "../1", hash: stillHash},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			cdn := &fakeCDN{status: http.StatusOK, contentType: "image/png", body: pngBytes}
			identity := application.ExternalIdentity{SubjectID: tc.subject, AvatarRef: tc.hash}
			_, err := newCDNAdapter(t, cdn).Fetch(context.Background(), identity)
			if err == nil {
				t.Fatal("Fetch accepted an invalid reference")
			}
			if strings.Contains(err.Error(), tc.hash) {
				t.Fatalf("error %q holds the value", err)
			}
			if len(cdn.requests) != 0 {
				t.Fatalf("the CDN got %v", cdn.requests)
			}
		})
	}
}

func TestFetchFailures(t *testing.T) {
	tests := []struct {
		name string
		cdn  *fakeCDN
	}{
		{name: "timeout", cdn: &fakeCDN{status: http.StatusOK, contentType: "image/png", body: pngBytes, delay: time.Second}},
		{name: "not found", cdn: &fakeCDN{status: http.StatusNotFound, contentType: "image/png", body: pngBytes}},
		{name: "server error", cdn: &fakeCDN{status: http.StatusInternalServerError, contentType: "image/png", body: pngBytes}},
		{name: "JPEG type", cdn: &fakeCDN{status: http.StatusOK, contentType: "image/jpeg", body: pngBytes}},
		{name: "too large", cdn: &fakeCDN{status: http.StatusOK, contentType: "image/png", body: paddedPNG(domain.MaxAvatarBytes + 1)}},
		{name: "PNG type, other bytes", cdn: &fakeCDN{status: http.StatusOK, contentType: "image/png", body: []byte("GIF89a")}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			adapter := newCDNAdapter(t, tc.cdn)
			adapter.avatarTimeout = 50 * time.Millisecond
			_, err := adapter.Fetch(context.Background(), identityWith(stillHash))
			if err == nil {
				t.Fatal("Fetch succeeded")
			}
			if strings.Contains(err.Error(), "http") || strings.Contains(err.Error(), stillHash) {
				t.Fatalf("error %q holds the URL", err)
			}
		})
	}
}

func TestFetchAcceptsTheSizeLimit(t *testing.T) {
	cdn := &fakeCDN{status: http.StatusOK, contentType: "image/png", body: paddedPNG(domain.MaxAvatarBytes)}
	image, err := newCDNAdapter(t, cdn).Fetch(context.Background(), identityWith(stillHash))
	if err != nil || len(image) != domain.MaxAvatarBytes {
		t.Fatalf("Fetch = %d bytes, %v", len(image), err)
	}
}
