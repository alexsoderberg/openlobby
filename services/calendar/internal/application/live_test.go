package application_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"testing/synctest"
	"time"

	"openlobby/services/calendar/internal/application"
	"openlobby/services/calendar/internal/domain"
)

// recordingNotifier records the groups it was told about. onSignal runs at each signal, to look at the store then.
type recordingNotifier struct {
	groups   []string
	onSignal func()
}

func (n *recordingNotifier) GroupChanged(_ context.Context, groupID string) {
	n.groups = append(n.groups, groupID)
	if n.onSignal != nil {
		n.onSignal()
	}
}

// recordingHub records the signals each user's streams would get.
type recordingHub struct {
	received map[string][]string // group IDs by user ID
	closed   bool
}

func (h *recordingHub) Send(groupID string, userIDs []string) {
	if h.received == nil {
		h.received = map[string][]string{}
	}
	for _, userID := range userIDs {
		h.received[userID] = append(h.received[userID], groupID)
	}
}

func (h *recordingHub) CloseAll() { h.closed = true }

// memberIDs answers the member query from a fixed list, or with err.
type memberIDs struct {
	ids []string
	err error
}

func (m *memberIDs) GroupMemberIDs(context.Context, string) ([]string, error) { return m.ids, m.err }

func signallingLobbies(store *lobbyStore, notifier application.GroupChangeNotifier) *application.Lobbies {
	writes := application.SignalAfterCommit[application.LobbyTx](store, notifier)
	return application.NewLobbies(writes, store, chessCatalog(), &fakeDirectory{}, application.NewItems(nil, dropCatalog(), discardLog()), fixedClock{at: now})
}

func TestDeniedWriteSendsNothing(t *testing.T) {
	notifier := &recordingNotifier{}

	err := signallingLobbies(newLobbyStore(), notifier).Delete(context.Background(), fridayID, lobbyID, aliceID)

	if !errors.Is(err, domain.ErrNotAllowed) {
		t.Fatalf("error %v, want ErrNotAllowed", err)
	}
	if len(notifier.groups) != 0 {
		t.Fatalf("signals %v after a denied write, want none", notifier.groups)
	}
}

func TestLobbyWriteSignalsOnceAfterCommit(t *testing.T) {
	store := newLobbyStore()
	committed := false
	notifier := &recordingNotifier{onSignal: func() { _, committed = store.lobbies[newLobby] }}

	if _, err := signallingLobbies(store, notifier).Create(context.Background(), createRequest(bobID)); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(notifier.groups, []string{fridayID}) || !committed {
		t.Fatalf("signals %v, lobby committed at the signal %v; want one Friday signal after the commit", notifier.groups, committed)
	}
}

func TestNonMemberGetsNoSignal(t *testing.T) {
	hub := &recordingHub{}

	application.NewLiveNotifier(&memberIDs{ids: []string{aliceID, bobID}}, hub, discardLog()).GroupChanged(context.Background(), fridayID)

	if _, ok := hub.received[strangerID]; ok {
		t.Fatal("a non-member got the group's signal")
	}
	if !slices.Equal(hub.received[aliceID], []string{fridayID}) || !slices.Equal(hub.received[bobID], []string{fridayID}) {
		t.Fatalf("received %v, want the Friday signal for Alice and Bob", hub.received)
	}
}

// leaveMembers answers the member query from the leave store, so a leaver is gone once the leave committed.
type leaveMembers struct{ *leaveStore }

func (m leaveMembers) GroupMemberIDs(_ context.Context, groupID string) ([]string, error) {
	var ids []string
	for _, member := range m.members[groupID] {
		if !slices.Contains(m.removed, member.UserID) {
			ids = append(ids, member.UserID)
		}
	}
	return ids, nil
}

func TestLeaverGetsNothingFromNextChange(t *testing.T) {
	store := newLeaveStore(domain.Member{UserID: aliceID, Role: domain.RoleAdmin}, domain.Member{UserID: bobID, Role: domain.RoleMember})
	hub := &recordingHub{}
	notifier := application.NewLiveNotifier(leaveMembers{store}, hub, discardLog())

	if err := application.NewMemberships(store, fixedClock{at: now}, notifier).Leave(context.Background(), fridayID, bobID); err != nil {
		t.Fatal(err)
	}
	notifier.GroupChanged(context.Background(), fridayID)

	if got := hub.received[bobID]; len(got) != 0 {
		t.Fatalf("the leaver got %v, want nothing", got)
	}
	if !slices.Equal(hub.received[aliceID], []string{fridayID, fridayID}) {
		t.Fatalf("Alice got %v, want the leave and the next change", hub.received[aliceID])
	}
}

func TestMemberQueryFailureClosesAllStreams(t *testing.T) {
	hub := &recordingHub{}

	application.NewLiveNotifier(&memberIDs{err: domain.ErrUnavailable}, hub, discardLog()).GroupChanged(context.Background(), fridayID)

	if !hub.closed || len(hub.received) != 0 {
		t.Fatalf("closed %v, received %v; want all streams closed and nothing sent", hub.closed, hub.received)
	}
}

// slowMembers waits for the query's own deadline, as a stuck database would.
type slowMembers struct{ waited time.Duration }

func (m *slowMembers) GroupMemberIDs(ctx context.Context, _ string) ([]string, error) {
	start := time.Now()
	<-ctx.Done()
	m.waited = time.Since(start)
	return nil, ctx.Err()
}

// A client that went away after its commit does not cancel the member query, and a query that times out does not
// fail the write.
func TestNotifierTimeoutDoesNotFailWrite(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		members, hub := &slowMembers{}, &recordingHub{}
		notifier := application.NewLiveNotifier(members, hub, discardLog())
		ctx, cancel := context.WithCancel(context.Background())
		cancel()

		err := signallingLobbies(newLobbyStore(), notifier).Delete(ctx, fridayID, lobbyID, bobID)

		if err != nil {
			t.Fatalf("error %v, want the committed write's nil", err)
		}
		if members.waited != 2*time.Second || !hub.closed {
			t.Fatalf("query waited %v, streams closed %v; want 2s and all streams closed", members.waited, hub.closed)
		}
	})
}
