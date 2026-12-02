package application_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"openlobby/services/calendar/internal/application"
	"openlobby/services/calendar/internal/domain"
)

const carolID = "77777777-7777-4777-8777-777777777777"

// leaveStore records what Leave wrote. Members are in join order, as the port promises.
type leaveStore struct {
	*fakeStore
	hasLobby   bool
	removed    []string
	madeAdmin  string
	deletedGrp bool
}

func (s *leaveStore) WithLockedGroup(_ context.Context, groupID string, fn func(application.MembershipTx) error) error {
	if _, ok := s.groups[groupID]; !ok {
		return domain.ErrGroupNotFound
	}
	return fn(s)
}

func (s *leaveStore) HasUpcomingLobbyBy(context.Context, string, string, time.Time) (bool, error) {
	return s.hasLobby, nil
}

func (s *leaveStore) RemoveLeaverData(_ context.Context, _, userID string, _ time.Time) error {
	s.removed = append(s.removed, userID)
	return nil
}

func (s *leaveStore) MakeAdmin(_ context.Context, _, userID string) error {
	s.madeAdmin = userID
	return nil
}

func (s *leaveStore) DeleteGroup(context.Context, string) error {
	s.deletedGrp = true
	return nil
}

func newLeaveStore(members ...domain.Member) *leaveStore {
	return &leaveStore{fakeStore: &fakeStore{
		groups:  map[string]domain.Group{fridayID: {ID: fridayID, Name: "Friday"}},
		members: map[string][]domain.Member{fridayID: members},
	}}
}

func leave(store *leaveStore, callerID string) error {
	return leaveSignalled(store, callerID, &recordingNotifier{})
}

func leaveSignalled(store *leaveStore, callerID string, notifier *recordingNotifier) error {
	return application.NewMemberships(store, fixedClock{at: now}, notifier).Leave(context.Background(), fridayID, callerID)
}

func TestLeaveRemovesTheMemberAndKeepsRolesWhenAnotherAdminRemains(t *testing.T) {
	tests := []struct {
		name    string
		members []domain.Member
		caller  string
	}{
		{name: "member leaves", members: []domain.Member{{UserID: aliceID, Role: domain.RoleAdmin}, {UserID: bobID, Role: domain.RoleMember}}, caller: bobID},
		{name: "admin leaves while another admin remains", members: []domain.Member{{UserID: aliceID, Role: domain.RoleAdmin}, {UserID: bobID, Role: domain.RoleAdmin}}, caller: aliceID},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			store := newLeaveStore(tc.members...)

			if err := leave(store, tc.caller); err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(store.removed, []string{tc.caller}) || store.madeAdmin != "" || store.deletedGrp {
				t.Fatalf("removed %v, new admin %q, group deleted %v; want only the caller removed", store.removed, store.madeAdmin, store.deletedGrp)
			}
		})
	}
}

// The members come in join order, so the one who has been in the group the longest is promoted.
func TestLeaveByTheLastAdminPromotesTheLongestMember(t *testing.T) {
	store := newLeaveStore(
		domain.Member{UserID: bobID, Role: domain.RoleMember},
		domain.Member{UserID: aliceID, Role: domain.RoleAdmin},
		domain.Member{UserID: carolID, Role: domain.RoleMember},
	)

	if err := leave(store, aliceID); err != nil {
		t.Fatal(err)
	}
	if store.madeAdmin != bobID {
		t.Fatalf("new admin %q, want %q", store.madeAdmin, bobID)
	}
}

func TestLeaveByTheLastMemberDeletesTheGroup(t *testing.T) {
	store := newLeaveStore(domain.Member{UserID: aliceID, Role: domain.RoleAdmin})

	if err := leave(store, aliceID); err != nil {
		t.Fatal(err)
	}
	if !store.deletedGrp {
		t.Fatal("group not deleted")
	}
}

// Each refused case changes nothing.
func TestLeaveRefusesWithoutChanges(t *testing.T) {
	tests := []struct {
		name     string
		caller   string
		hasLobby bool
		want     error
	}{
		{name: "non-member", caller: carolID, want: domain.ErrGroupNotFound},
		{name: "creator of an upcoming lobby", caller: aliceID, hasLobby: true, want: domain.ErrOwnUpcomingLobbiesExist},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			store := newLeaveStore(domain.Member{UserID: aliceID, Role: domain.RoleAdmin}, domain.Member{UserID: bobID, Role: domain.RoleMember})
			store.hasLobby = tc.hasLobby

			err := leave(store, tc.caller)

			if !errors.Is(err, tc.want) {
				t.Fatalf("error %v, want %v", err, tc.want)
			}
			if len(store.removed) != 0 || store.madeAdmin != "" || store.deletedGrp {
				t.Fatalf("removed %v, new admin %q, group deleted %v; want nothing", store.removed, store.madeAdmin, store.deletedGrp)
			}
		})
	}
}

func TestLeaveOfAnUnknownGroupIsGroupNotFound(t *testing.T) {
	store := newLeaveStore()

	err := application.NewMemberships(store, fixedClock{at: now}, &recordingNotifier{}).Leave(context.Background(), missingID, aliceID)

	if !errors.Is(err, domain.ErrGroupNotFound) {
		t.Fatalf("error %v, want ErrGroupNotFound", err)
	}
}

func makeAdmin(store *leaveStore, callerID, targetID string) error {
	return application.NewMemberships(store, fixedClock{at: now}, &recordingNotifier{}).MakeAdmin(context.Background(), fridayID, callerID, targetID)
}

func TestMakeAdminPromotesAMemberAndLeavesAnAdminAlone(t *testing.T) {
	tests := []struct {
		name   string
		target string
		want   string
	}{
		{name: "member", target: bobID, want: bobID},
		{name: "already admin", target: aliceID},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			store := newLeaveStore(domain.Member{UserID: aliceID, Role: domain.RoleAdmin}, domain.Member{UserID: bobID, Role: domain.RoleMember})

			if err := makeAdmin(store, aliceID, tc.target); err != nil {
				t.Fatal(err)
			}
			if store.madeAdmin != tc.want {
				t.Fatalf("new admin %q, want %q", store.madeAdmin, tc.want)
			}
		})
	}
}

func TestMakeAdminRefusesWithoutChanges(t *testing.T) {
	tests := []struct {
		name           string
		caller, target string
		want           error
	}{
		{name: "caller is not an admin", caller: bobID, target: bobID, want: domain.ErrNotAllowed},
		{name: "caller is not a member", caller: carolID, target: bobID, want: domain.ErrGroupNotFound},
		{name: "target is not a member", caller: aliceID, target: carolID, want: domain.ErrMemberNotFound},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			store := newLeaveStore(domain.Member{UserID: aliceID, Role: domain.RoleAdmin}, domain.Member{UserID: bobID, Role: domain.RoleMember})

			err := makeAdmin(store, tc.caller, tc.target)

			if !errors.Is(err, tc.want) || store.madeAdmin != "" {
				t.Fatalf("error %v, new admin %q; want %v and no change", err, store.madeAdmin, tc.want)
			}
		})
	}
}

// The leaver's player rows leave the group's lobbies, so a committed leave signals the group once; a refused one does
// not (ADR 0019 Amendment 2026-12-01, point 2).
func TestLeaveSignalsOnlyOnSuccess(t *testing.T) {
	tests := []struct {
		name     string
		caller   string
		hasLobby bool
		want     []string
	}{
		{name: "member leaves", caller: bobID, want: []string{fridayID}},
		{name: "non-member", caller: strangerID},
		{name: "creator of upcoming lobbies", caller: bobID, hasLobby: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			store := newLeaveStore(domain.Member{UserID: aliceID, Role: domain.RoleAdmin}, domain.Member{UserID: bobID, Role: domain.RoleMember})
			store.hasLobby = tc.hasLobby
			notifier := &recordingNotifier{}

			err := leaveSignalled(store, tc.caller, notifier)

			if (err == nil) != (tc.want != nil) || !slices.Equal(notifier.groups, tc.want) {
				t.Fatalf("error %v, signals %v; want signals %v", err, notifier.groups, tc.want)
			}
		})
	}
}

func TestMakeAdminSendsNothing(t *testing.T) {
	store := newLeaveStore(domain.Member{UserID: aliceID, Role: domain.RoleAdmin}, domain.Member{UserID: bobID, Role: domain.RoleMember})
	notifier := &recordingNotifier{}

	if err := application.NewMemberships(store, fixedClock{at: now}, notifier).MakeAdmin(context.Background(), fridayID, aliceID, bobID); err != nil {
		t.Fatal(err)
	}
	if len(notifier.groups) != 0 {
		t.Fatalf("signals %v after making an admin, want none", notifier.groups)
	}
}
