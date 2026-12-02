package transport

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"time"

	"openlobby/services/calendar/internal/application"
	publicapi "openlobby/services/calendar/internal/transport/gen/publicapi"
)

// The wire format of a live update stream (ADR 0019 point 2).
const (
	eventStreamContentType = "text/event-stream"
	liveCacheControl       = "no-store"
	liveHeartbeatLine      = ": keep-alive\n\n"
	liveGroupChangedFormat = "event: groupChanged\ndata: %s\n\n"
)

// liveWriteTimeout bounds each write of a stream, so a client that stops reading ends it instead of holding the
// handler past its lifetime and the shutdown.
const liveWriteTimeout = 10 * time.Second

// liveSubscriber opens a live update stream for a user.
type liveSubscriber interface {
	Subscribe(userID string) application.LiveSubscription
}

// StreamLiveUpdates answers with the caller's stream. requireUserID has already given 401 without a caller.
func (h publicHandler) StreamLiveUpdates(ctx context.Context, _ publicapi.StreamLiveUpdatesRequestObject) (publicapi.StreamLiveUpdatesResponseObject, error) {
	return liveStream{ctx: ctx, live: h.live, userID: userIDFrom(ctx), logger: h.logger}, nil
}

// liveStream writes the stream by hand, because the generated response can neither clear the server's write deadline
// nor subscribe before the headers (ADR 0019 Amendment 2026-12-01, point 5).
type liveStream struct {
	ctx    context.Context
	live   liveSubscriber
	userID string
	logger *slog.Logger
}

// VisitStreamLiveUpdatesResponse subscribes before it writes the headers, so no change after the client's open is
// missed. The server's WriteTimeout is replaced by a bound on each write.
func (s liveStream) VisitStreamLiveUpdatesResponse(w http.ResponseWriter) error {
	controller := http.NewResponseController(w)
	if err := controller.SetWriteDeadline(time.Now().Add(liveWriteTimeout)); err != nil {
		return fmt.Errorf("set write deadline: %w", err)
	}
	subscription := s.live.Subscribe(s.userID)
	defer subscription.Cancel()
	w.Header().Set("Content-Type", eventStreamContentType)
	w.Header().Set("Cache-Control", liveCacheControl)
	w.WriteHeader(http.StatusOK)
	if err := s.send(w, controller, subscription.Messages); err != nil {
		// After the headers a failed write means the client went away or stopped reading; the stream just ends.
		s.logger.DebugContext(s.ctx, "live update stream cut", "error", err.Error())
	}
	return nil
}

// send writes a heartbeat first, because a proxy passes the headers on only with body bytes (httputil.ReverseProxy),
// and then each message, until the client goes away or the hub ends the stream (lifetime, full buffer, shutdown).
func (s liveStream) send(w io.Writer, controller *http.ResponseController, messages <-chan application.LiveMessage) error {
	line := liveHeartbeatLine
	for {
		if err := writeLine(w, controller, line); err != nil {
			return err
		}
		select {
		case <-s.ctx.Done():
			return nil
		case message, open := <-messages:
			if !open {
				return nil
			}
			line = liveLine(message)
		}
	}
}

// writeLine writes and flushes one line within liveWriteTimeout.
func writeLine(w io.Writer, controller *http.ResponseController, line string) error {
	if err := controller.SetWriteDeadline(time.Now().Add(liveWriteTimeout)); err != nil {
		return fmt.Errorf("set write deadline: %w", err)
	}
	if _, err := io.WriteString(w, line); err != nil {
		return fmt.Errorf("write: %w", err)
	}
	if err := controller.Flush(); err != nil {
		return fmt.Errorf("flush: %w", err)
	}
	return nil
}

func liveLine(message application.LiveMessage) string {
	if message.Heartbeat {
		return liveHeartbeatLine
	}
	return fmt.Sprintf(liveGroupChangedFormat, message.GroupID)
}
