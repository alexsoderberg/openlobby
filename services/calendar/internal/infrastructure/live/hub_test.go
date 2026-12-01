package live

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	"openlobby/services/calendar/internal/application"
)

const (
	aliceID  = "11111111-1111-4111-8111-111111111111"
	bobID    = "22222222-2222-4222-8222-222222222222"
	fridayID = "33333333-3333-4333-8333-333333333333"
)

// bubbleClock reads the time of the synctest bubble, so the hub's lifetime runs on the fake clock.
type bubbleClock struct{}

func (bubbleClock) Now() time.Time { return time.Now() }

// next returns the next message, and false when the stream is closed. Nothing waiting fails the test.
func next(t *testing.T, sub application.LiveSubscription) (application.LiveMessage, bool) {
	t.Helper()
	synctest.Wait()
	select {
	case message, ok := <-sub.Messages:
		return message, ok
	default:
		t.Fatal("no message is waiting")
		return application.LiveMessage{}, false
	}
}

func assertNothingWaiting(t *testing.T, sub application.LiveSubscription) {
	t.Helper()
	synctest.Wait()
	select {
	case message, ok := <-sub.Messages:
		t.Fatalf("got %+v (open %v), want nothing", message, ok)
	default:
	}
}

func TestSendReachesOnlyTheGivenUsers(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		hub := NewHub(t.Context(), bubbleClock{})
		alice, bob := hub.Subscribe(aliceID), hub.Subscribe(bobID)

		hub.Send(fridayID, []string{aliceID})

		if message, ok := next(t, alice); !ok || message.GroupID != fridayID {
			t.Fatalf("alice got %+v (open %v), want the Friday signal", message, ok)
		}
		assertNothingWaiting(t, bob)
	})
}

func TestFullBufferClosesThatStream(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		hub := NewHub(t.Context(), bubbleClock{})
		slow, other := hub.Subscribe(aliceID), hub.Subscribe(bobID)

		for range bufferSize + 1 {
			hub.Send(fridayID, []string{aliceID})
		}

		for range bufferSize {
			if _, ok := next(t, slow); !ok {
				t.Fatal("a buffered signal was lost")
			}
		}
		if _, ok := next(t, slow); ok {
			t.Fatal("the full stream is still open")
		}
		hub.Send(fridayID, []string{bobID})
		if _, ok := next(t, other); !ok {
			t.Fatal("another stream was closed")
		}
	})
}

func TestHeartbeatEvery25Seconds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		sub := NewHub(t.Context(), bubbleClock{}).Subscribe(aliceID)

		time.Sleep(25*time.Second - time.Nanosecond)
		assertNothingWaiting(t, sub)
		time.Sleep(time.Nanosecond)
		if message, ok := next(t, sub); !ok || !message.Heartbeat {
			t.Fatalf("got %+v (open %v), want a heartbeat", message, ok)
		}
	})
}

func TestLifetimeEndsStreamAtFakeClock(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		sub := NewHub(t.Context(), bubbleClock{}).Subscribe(aliceID)

		for range maxLifetime/heartbeat - 1 {
			time.Sleep(heartbeat)
			if _, ok := next(t, sub); !ok {
				t.Fatal("the stream ended before its lifetime")
			}
		}
		time.Sleep(heartbeat)
		if _, ok := next(t, sub); ok {
			t.Fatal("the stream is open after 10 minutes")
		}
	})
}

func TestContextEndClosesAllSubscriptions(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		hub := NewHub(ctx, bubbleClock{})
		alice, bob := hub.Subscribe(aliceID), hub.Subscribe(bobID)

		cancel()

		for _, sub := range []application.LiveSubscription{alice, bob} {
			if _, ok := next(t, sub); ok {
				t.Fatal("a stream is open after the context ended")
			}
		}
		if _, ok := next(t, hub.Subscribe(aliceID)); ok {
			t.Fatal("a stream opened after the context ended stays open")
		}
	})
}

func TestCloseAllAndCancelCloseOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		hub := NewHub(t.Context(), bubbleClock{})
		sub := hub.Subscribe(aliceID)

		hub.CloseAll()
		sub.Cancel()

		if _, ok := next(t, sub); ok {
			t.Fatal("the stream is open after CloseAll")
		}
	})
}
