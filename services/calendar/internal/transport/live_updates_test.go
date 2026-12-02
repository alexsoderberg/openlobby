package transport_test

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"openlobby/services/calendar/internal/application"
)

const (
	liveWait     = 5 * time.Second
	keepAlive    = ": keep-alive\n\n"
	fridaySignal = "event: groupChanged\ndata: " + fridayID + "\n\n"
)

// fakeLive is the hub with one stream that the test feeds.
type fakeLive struct {
	subscribed chan string
	messages   chan application.LiveMessage
	cancelled  chan struct{}
}

func newFakeLive() *fakeLive {
	return &fakeLive{subscribed: make(chan string, 1), messages: make(chan application.LiveMessage, 1), cancelled: make(chan struct{})}
}

func (f *fakeLive) Subscribe(userID string) application.LiveSubscription {
	f.subscribed <- userID
	return application.LiveSubscription{Messages: f.messages, Cancel: func() { close(f.cancelled) }}
}

// noSignals is a notifier for tests that do not look at live updates.
type noSignals struct{}

func (noSignals) GroupChanged(context.Context, string) {}

// openStream starts a server with the router and opens the caller's stream. It fails when the headers do not come.
func openStream(t *testing.T, live *fakeLive, writeTimeout time.Duration) (*http.Response, *bufio.Reader) {
	t.Helper()
	server := httptest.NewUnstartedServer(newRouterWithLive(fridayStore(), fridayDirectory(), live))
	server.Config.WriteTimeout = writeTimeout
	server.Start()
	t.Cleanup(server.Close)
	ctx, cancel := context.WithTimeout(context.Background(), liveWait)
	t.Cleanup(cancel)
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL+"/api/live-updates", nil)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("X-User-Id", alexID)
	response, err := server.Client().Do(request)
	if err != nil {
		t.Fatalf("no headers before the first signal: %v", err)
	}
	t.Cleanup(func() {
		if err := response.Body.Close(); err != nil {
			t.Errorf("close stream: %v", err)
		}
	})
	return response, bufio.NewReader(response.Body)
}

// readEvent reads one event: the lines up to the blank line that ends it.
func readEvent(t *testing.T, reader *bufio.Reader) string {
	t.Helper()
	event := ""
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			t.Fatalf("read event %q: %v", event, err)
		}
		event += line
		if line == "\n" {
			return event
		}
	}
}

func receiveWithin[T any](t *testing.T, ch <-chan T) T {
	t.Helper()
	select {
	case value := <-ch:
		return value
	case <-time.After(liveWait):
		t.Fatal("nothing arrived")
		var zero T
		return zero
	}
}

func TestLiveUpdates401WithoutUserID(t *testing.T) {
	live := newFakeLive()

	response := call(newRouterWithLive(fridayStore(), fridayDirectory(), live), http.MethodGet, "/api/live-updates", nil, "")

	assertErrorEnvelope(t, response, http.StatusUnauthorized, "unauthenticated")
	if len(live.subscribed) != 0 {
		t.Fatal("a stream was opened without a caller")
	}
}

func TestLiveUpdatesHeaders(t *testing.T) {
	live := newFakeLive()

	response, reader := openStream(t, live, 0)
	opening := readEvent(t, reader)
	live.messages <- application.LiveMessage{GroupID: fridayID}
	signal := readEvent(t, reader)
	live.messages <- application.LiveMessage{Heartbeat: true}
	heartbeat := readEvent(t, reader)
	close(live.messages)

	if response.StatusCode != http.StatusOK || response.Header.Get("Content-Type") != "text/event-stream" || response.Header.Get("Cache-Control") != "no-store" || response.Header.Get("X-Request-Id") == "" {
		t.Fatalf("status %d, headers %v; want 200, text/event-stream, no-store and a request ID", response.StatusCode, response.Header)
	}
	if user := receiveWithin(t, live.subscribed); user != alexID {
		t.Fatalf("stream opened for %q, want the caller", user)
	}
	if opening != keepAlive || signal != fridaySignal || heartbeat != keepAlive {
		t.Fatalf("opening %q, signal %q, heartbeat %q", opening, signal, heartbeat)
	}
	if rest, err := io.ReadAll(reader); err != nil || len(rest) != 0 {
		t.Fatalf("after the hub closed the stream: %q, %v; want the end of the body", rest, err)
	}
}

// The stream starts with a heartbeat, so every proxy on the way passes the headers on and the client knows that the
// stream is open before any signal; it then loads its data.
func TestFirstBytesBeforeFirstSignal(t *testing.T) {
	live := newFakeLive()

	_, reader := openStream(t, live, 0)

	if first := readEvent(t, reader); first != keepAlive {
		t.Fatalf("first bytes %q, want a heartbeat", first)
	}
	if len(live.subscribed) != 1 {
		t.Fatal("the first bytes came before the subscription")
	}
}

// The server's WriteTimeout would cut the stream; the handler clears it. A client that goes away ends the stream.
func TestWriteDeadlineCleared(t *testing.T) {
	const writeTimeout = 50 * time.Millisecond
	live := newFakeLive()

	response, reader := openStream(t, live, writeTimeout)
	readEvent(t, reader)
	time.Sleep(4 * writeTimeout)
	live.messages <- application.LiveMessage{GroupID: fridayID}

	if event := readEvent(t, reader); event != fridaySignal {
		t.Fatalf("event %q after the write timeout", event)
	}
	if err := response.Body.Close(); err != nil {
		t.Fatal(err)
	}
	receiveWithin(t, live.cancelled)
}

// stubWriter is a ResponseWriter whose deadline, write and flush can fail. With block, a write waits until its
// deadline, as a write to a client that stopped reading does.
type stubWriter struct {
	header                          http.Header
	status                          int
	body                            strings.Builder
	deadline                        time.Time
	deadlineErr, writeErr, flushErr error
	block                           bool
}

func newStubWriter() *stubWriter { return &stubWriter{header: http.Header{}} }

func (s *stubWriter) Header() http.Header { return s.header }

func (s *stubWriter) WriteHeader(status int) { s.status = status }

func (s *stubWriter) Write(p []byte) (int, error) {
	if s.block {
		if s.deadline.IsZero() {
			select {} // no deadline: the write never ends, and synctest reports the deadlock
		}
		time.Sleep(time.Until(s.deadline))
		return 0, os.ErrDeadlineExceeded
	}
	if s.writeErr != nil {
		return 0, s.writeErr
	}
	return s.body.Write(p)
}

func (s *stubWriter) SetWriteDeadline(deadline time.Time) error {
	s.deadline = deadline
	return s.deadlineErr
}

func (s *stubWriter) FlushError() error { return s.flushErr }

func serveStream(live *fakeLive, w *stubWriter) {
	request := httptest.NewRequest(http.MethodGet, "/api/live-updates", nil)
	request.Header.Set("X-User-Id", alexID)
	newRouterWithLive(fridayStore(), fridayDirectory(), live).ServeHTTP(w, request)
}

// A connection whose deadline cannot be set gets 500 before anything is subscribed.
func TestLiveUpdatesDeadlineFailureIs500(t *testing.T) {
	live, w := newFakeLive(), newStubWriter()
	w.deadlineErr = errors.New("connection closed")

	serveStream(live, w)

	if w.status != http.StatusInternalServerError || !strings.Contains(w.body.String(), `"internal_error"`) || len(live.subscribed) != 0 {
		t.Fatalf("status %d, body %q, subscribed %d; want 500 internal_error and no stream", w.status, w.body.String(), len(live.subscribed))
	}
}

// A failed write or flush after the headers ends the stream and its subscription.
func TestLiveUpdatesEndsWhenWriteOrFlushFails(t *testing.T) {
	cut := errors.New("connection reset")
	for name, w := range map[string]*stubWriter{
		"write": {header: http.Header{}, writeErr: cut},
		"flush": {header: http.Header{}, flushErr: cut},
	} {
		t.Run(name, func(t *testing.T) {
			live := newFakeLive()

			serveStream(live, w)

			if w.status != http.StatusOK {
				t.Fatalf("status %d, want 200", w.status)
			}
			receiveWithin(t, live.cancelled)
		})
	}
}

// A client that stops reading ends the stream after one write timeout, well before the server's own 30 seconds.
func TestStalledClientEndsTheStream(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		live, w := newFakeLive(), newStubWriter()
		w.block = true
		start := time.Now()

		serveStream(live, w)

		if elapsed := time.Since(start); elapsed == 0 || elapsed > 30*time.Second {
			t.Fatalf("the stream ended after %v, want within the write timeout", elapsed)
		}
		receiveWithin(t, live.cancelled)
	})
}
