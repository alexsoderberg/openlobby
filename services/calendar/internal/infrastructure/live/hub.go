// Package live keeps the open live update streams of this calendar instance in memory (ADR 0019 point 5).
//
// shortcut: live updates are in-process in calendar; the 5-second target holds for one calendar replica only, and
// nothing enforces one replica (docker compose up --scale calendar=2 works silently), upgrade to LISTEN/NOTIFY before
// running more replicas.
package live

import (
	"context"
	"sync"
	"time"

	"openlobby/services/calendar/internal/application"
)

// The stream limits of ADR 0019 points 5 and 6. The heartbeat stays below edge's 60-second read timeout.
const (
	bufferSize  = 16
	heartbeat   = 25 * time.Second
	maxLifetime = 10 * time.Minute
)

// Hub fans a group change out to the subscriptions of the given users. Sending never blocks: a subscription whose
// buffer is full is closed, and its client reconnects and reloads, so no signal is dropped silently.
//
// shortcut: no cap on open streams per user, add one if the Pi shows pressure.
type Hub struct {
	clock  application.Clock
	mu     sync.Mutex
	byUser map[string]map[*subscription]struct{}
	closed bool
}

type subscription struct {
	userID   string
	opened   time.Time
	messages chan application.LiveMessage
}

var _ application.LiveHub = (*Hub)(nil)

// NewHub returns a hub that sends heartbeats until ctx ends, and then closes every subscription, so a shutdown does
// not wait for the streams (ADR 0019 point 11).
func NewHub(ctx context.Context, clock application.Clock) *Hub {
	h := &Hub{clock: clock, byUser: map[string]map[*subscription]struct{}{}}
	go h.run(ctx)
	return h
}

func (h *Hub) run(ctx context.Context) {
	ticker := time.NewTicker(heartbeat)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			h.shutDown()
			return
		case <-ticker.C:
			h.beat()
		}
	}
}

// Subscribe opens a stream for the user. On a hub that has shut down the stream is closed at once.
func (h *Hub) Subscribe(userID string) application.LiveSubscription {
	s := &subscription{userID: userID, opened: h.clock.Now(), messages: make(chan application.LiveMessage, bufferSize)}
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		close(s.messages)
	} else {
		if h.byUser[userID] == nil {
			h.byUser[userID] = map[*subscription]struct{}{}
		}
		h.byUser[userID][s] = struct{}{}
	}
	return application.LiveSubscription{Messages: s.messages, Cancel: func() { h.remove(s) }}
}

// Send gives the group's signal to every open stream of the users.
func (h *Hub) Send(groupID string, userIDs []string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, userID := range userIDs {
		for s := range h.byUser[userID] {
			h.offerLocked(s, application.LiveMessage{GroupID: groupID})
		}
	}
}

// CloseAll ends every open stream.
func (h *Hub) CloseAll() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.closeAllLocked()
}

func (h *Hub) shutDown() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.closed = true
	h.closeAllLocked()
}

// beat ends the streams that reached their lifetime and sends a heartbeat to the others. The lifetime is checked at
// each heartbeat, so a stream ends at the first one after 10 minutes, at most one heartbeat late.
func (h *Hub) beat() {
	now := h.clock.Now()
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, subs := range h.byUser {
		for s := range subs {
			if now.Sub(s.opened) >= maxLifetime {
				h.removeLocked(s)
				continue
			}
			h.offerLocked(s, application.LiveMessage{Heartbeat: true})
		}
	}
}

func (h *Hub) offerLocked(s *subscription, message application.LiveMessage) {
	select {
	case s.messages <- message:
	default:
		h.removeLocked(s)
	}
}

func (h *Hub) closeAllLocked() {
	for _, subs := range h.byUser {
		for s := range subs {
			h.removeLocked(s)
		}
	}
}

func (h *Hub) remove(s *subscription) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.removeLocked(s)
}

// removeLocked closes the subscription once, however many reasons end it.
func (h *Hub) removeLocked(s *subscription) {
	subs := h.byUser[s.userID]
	if _, open := subs[s]; !open {
		return
	}
	delete(subs, s)
	if len(subs) == 0 {
		delete(h.byUser, s.userID)
	}
	close(s.messages)
}
