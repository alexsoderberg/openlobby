package application

import (
	"context"
	"log/slog"
	"time"
)

// notifyTimeout bounds the member query of one change. The write waits for it, so it is short (ADR 0019 Amendment
// 2026-12-01, point 3).
const notifyTimeout = 2 * time.Second

// GroupChangeNotifier is told after a commit that a group's lobbies changed (ADR 0019 point 3). It returns nothing:
// the write has committed, so its answer does not depend on the signal.
type GroupChangeNotifier interface {
	GroupChanged(ctx context.Context, groupID string)
}

// MemberIDReader reads the user IDs of a group's members now, in no order.
type MemberIDReader interface {
	GroupMemberIDs(ctx context.Context, groupID string) ([]string, error)
}

// LiveHub holds the open live update streams by user ID (ADR 0019 point 5).
type LiveHub interface {
	// Send gives the group's signal to every open stream of the users. It never blocks.
	Send(groupID string, userIDs []string)
	// CloseAll ends every open stream; the clients reconnect and reload.
	CloseAll()
}

// LiveMessage is one message of a live update stream: a group change, or a heartbeat.
type LiveMessage struct {
	GroupID   string
	Heartbeat bool
}

// LiveSubscription is one open stream. Messages is closed when the stream must end; Cancel ends it from the reader.
type LiveSubscription struct {
	Messages <-chan LiveMessage
	Cancel   func()
}

// LiveNotifier sends a group change to the open streams of the group's members now (ADR 0019 point 4).
type LiveNotifier struct {
	members MemberIDReader
	hub     LiveHub
	logger  *slog.Logger
}

// NewLiveNotifier returns the notifier with its ports.
func NewLiveNotifier(members MemberIDReader, hub LiveHub, logger *slog.Logger) *LiveNotifier {
	return &LiveNotifier{members: members, hub: hub, logger: logger}
}

// GroupChanged reads the members once and signals their streams. The query outlives a client that went away after
// its commit. When it fails, every stream ends, so no signal is lost and none reaches a non-member (fail closed).
func (n *LiveNotifier) GroupChanged(ctx context.Context, groupID string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), notifyTimeout)
	defer cancel()
	userIDs, err := n.members.GroupMemberIDs(ctx, groupID)
	if err != nil {
		n.logger.ErrorContext(ctx, "live update member query failed, closing all streams", "error", err.Error())
		n.hub.CloseAll()
		return
	}
	n.hub.Send(groupID, userIDs)
}

// lockedWrites runs a write under the group lock and returns after its commit, or with the error that rolled it back.
type lockedWrites[T any] interface {
	WithLockedGroup(ctx context.Context, groupID string, fn func(tx T) error) error
}

// SignalAfterCommit wraps the lobby writes so that each committed one signals its group (ADR 0019 Amendment
// 2026-12-01, point 3). A refused or failed write sends nothing.
func SignalAfterCommit[T any](writes lockedWrites[T], notifier GroupChangeNotifier) lockedWrites[T] {
	return signalAfterCommit[T]{writes: writes, notifier: notifier}
}

type signalAfterCommit[T any] struct {
	writes   lockedWrites[T]
	notifier GroupChangeNotifier
}

func (s signalAfterCommit[T]) WithLockedGroup(ctx context.Context, groupID string, fn func(tx T) error) error {
	if err := s.writes.WithLockedGroup(ctx, groupID, fn); err != nil {
		return err
	}
	s.notifier.GroupChanged(ctx, groupID)
	return nil
}
