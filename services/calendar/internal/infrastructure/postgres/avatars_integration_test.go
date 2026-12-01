//go:build integration

package postgres

import (
	"context"
	"maps"
	"testing"
)

// Alex and Other share Sunday; Nobody is in no group (seedGroups).
func TestSharesGroupIsTrueOnlyForCurrentCoMembers(t *testing.T) {
	store := migratedStore(t)
	seedGroups(t, store)
	tests := []struct {
		name          string
		userID, other string
		want          bool
	}{
		{name: "shared group", userID: alexID, other: otherID, want: true},
		{name: "shared group, other way", userID: otherID, other: alexID, want: true},
		{name: "viewer in no group", userID: nobodyID, other: alexID},
		{name: "owner in no group", userID: alexID, other: nobodyID},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := store.Groups().SharesGroup(context.Background(), tc.userID, tc.other)
			if err != nil || got != tc.want {
				t.Fatalf("shares %v, error %v; want %v", got, err, tc.want)
			}
		})
	}
	if _, err := store.db.Exec(`DELETE FROM group_members WHERE group_id = $1 AND user_id = $2`, sundayID, otherID); err != nil {
		t.Fatal(err)
	}
	if got, err := store.Groups().SharesGroup(context.Background(), alexID, otherID); err != nil || got {
		t.Fatalf("shares %v, error %v after Other left; want false", got, err)
	}
}

// A player who is no longer a member gets IsMember false, so the picture is not shown (ADR 0018 point 4).
func TestLobbyPlayersCarryWhetherTheyAreMembers(t *testing.T) {
	store := migratedStore(t)
	seedGroups(t, store)
	addMember(t, store, fridayID, otherID)
	lobby := insertLobby(t, store, newLobby(fridayID, alexID, nil, "Go"))
	addPlayer(t, store, lobby.ID, otherID, joinedAt)
	addPlayer(t, store, lobby.ID, nobodyID, joinedAt)

	_, players, err := store.Lobbies().Lobby(context.Background(), fridayID, lobby.ID, alexID, joinedAt)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, player := range players {
		got[player.UserID] = player.IsMember
	}
	if want := map[string]bool{alexID: true, otherID: true, nobodyID: false}; !maps.Equal(got, want) {
		t.Fatalf("isMember %v, want %v", got, want)
	}
}
