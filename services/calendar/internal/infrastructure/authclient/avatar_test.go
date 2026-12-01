package authclient_test

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"openlobby/pkg/requestid"
	"openlobby/services/calendar/internal/domain"
)

// maxAvatarBytes mirrors auth's limit (ADR 0018 point 1).
const maxAvatarBytes = 65536

var pictureTag = `"` + strings.Repeat("ab", 32) + `"`

// pictureStub answers like auth's GET /internal/users/{userId}/avatar and records the request.
type pictureStub struct {
	t       *testing.T
	status  int
	body    []byte
	request *http.Request
}

func (s *pictureStub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.request = r
	w.Header().Set("ETag", pictureTag)
	if s.status == http.StatusOK {
		w.Header().Set("Content-Type", "image/png")
	}
	w.WriteHeader(s.status)
	if _, err := w.Write(s.body); err != nil {
		s.t.Errorf("write stub body: %v", err)
	}
}

func fetchPicture(t *testing.T, stub *pictureStub, ifNoneMatch string) (domain.Avatar, error) {
	t.Helper()
	stub.t = t
	server := httptest.NewServer(stub)
	defer server.Close()
	return newDirectory(t, server.URL).Fetch(context.Background(), aliceID, ifNoneMatch)
}

func TestFetchReturnsThePictureWithItsTag(t *testing.T) {
	stub := &pictureStub{status: http.StatusOK, body: []byte("png bytes")}

	got, err := fetchPicture(t, stub, "")

	if err != nil || string(got.Data) != "png bytes" || got.ETag != pictureTag || got.NotModified {
		t.Fatalf("picture %+v, error %v; want the bytes and the tag", got, err)
	}
	if stub.request.URL.Path != "/internal/users/"+aliceID+"/avatar" || stub.request.Header.Get("If-None-Match") != "" {
		t.Fatalf("asked %s with If-None-Match %q, want alice's avatar path and no tag", stub.request.URL.Path, stub.request.Header.Get("If-None-Match"))
	}
}

func TestFetchForwardsTheTagAndMapsNotModified(t *testing.T) {
	stub := &pictureStub{status: http.StatusNotModified}

	got, err := fetchPicture(t, stub, pictureTag)

	if err != nil || !got.NotModified || got.ETag != pictureTag || len(got.Data) != 0 {
		t.Fatalf("picture %+v, error %v; want not modified with the tag", got, err)
	}
	if sent := stub.request.Header.Get("If-None-Match"); sent != pictureTag {
		t.Fatalf("If-None-Match sent %q, want %q", sent, pictureTag)
	}
}

func TestFetchMapsTheOtherAnswersOfAuth(t *testing.T) {
	tests := []struct {
		name string
		stub *pictureStub
		want error
	}{
		{name: "no picture (404)", stub: &pictureStub{status: http.StatusNotFound, body: []byte(`{"error":{"code":"avatar_not_found","requestId":"r"}}`)}, want: domain.ErrAvatarNotFound},
		{name: "auth unavailable (503)", stub: &pictureStub{status: http.StatusServiceUnavailable}, want: domain.ErrUnavailable},
		{name: "auth internal error (500)", stub: &pictureStub{status: http.StatusInternalServerError}},
		{name: "too large", stub: &pictureStub{status: http.StatusOK, body: bytes.Repeat([]byte{1}, maxAvatarBytes+1)}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, err := fetchPicture(t, tc.stub, "")

			if err == nil || (tc.want != nil && !errors.Is(err, tc.want)) {
				t.Fatalf("error %v, want %v", err, tc.want)
			}
			if tc.want == nil && (errors.Is(err, domain.ErrUnavailable) || errors.Is(err, domain.ErrAvatarNotFound)) {
				t.Fatalf("error %v, want a plain error", err)
			}
		})
	}
}

func TestFetchIsUnavailableWhenAuthIsDown(t *testing.T) {
	server := httptest.NewServer(http.NotFoundHandler())
	server.Close()

	_, err := newDirectory(t, server.URL).Fetch(context.Background(), aliceID, "")

	if !errors.Is(err, domain.ErrUnavailable) {
		t.Fatalf("error %v, want ErrUnavailable", err)
	}
}

func TestFetchSendsRequestIDToAuth(t *testing.T) {
	stub := &pictureStub{t: t, status: http.StatusOK, body: []byte("png")}
	server := httptest.NewServer(stub)
	defer server.Close()
	directory := newDirectory(t, server.URL)
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	request.Header.Set(requestid.Header, testRequestID)

	requestid.Middleware(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		if _, err := directory.Fetch(r.Context(), aliceID, ""); err != nil {
			t.Errorf("Fetch: %v", err)
		}
	})).ServeHTTP(httptest.NewRecorder(), request)

	if got := stub.request.Header.Get(requestid.Header); got != testRequestID {
		t.Fatalf("X-Request-Id sent to auth = %q, want %q", got, testRequestID)
	}
}
