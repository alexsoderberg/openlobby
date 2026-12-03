// Package application holds the use cases of the calendar service and the ports they need (ADR 0004).
package application

import (
	"context"
	"time"

	"openlobby/services/calendar/internal/domain"
)

// GroupsOfUser lists the groups where a user is a member (ADR 0006).
type GroupsOfUser interface {
	ListForUser(ctx context.Context, userID string) ([]domain.Group, error)
}

// GroupOverviewReader reads the Group overviews of the groups where a user is a member, sorted by name ignoring case,
// then ID, in one snapshot (ADR 0025). Display names are not set.
type GroupOverviewReader interface {
	Overviews(ctx context.Context, userID string, now time.Time) ([]domain.GroupOverview, error)
}

// GroupCreator stores a new group and the creator's admin membership in one transaction. The row is new, so no lock
// is needed (ADR 0004, amendment 2026-11-02).
type GroupCreator interface {
	Create(ctx context.Context, name, creatorID string, joinedAt time.Time) (domain.Group, error)
}

// MembershipReader reads one user's membership of a group.
type MembershipReader interface {
	// Membership returns the user's membership and false when the user is not a member. Not being one is no error.
	Membership(ctx context.Context, groupID, userID string) (domain.Member, bool, error)
}

// requireMember returns the caller's membership, or domain.ErrGroupNotFound for a non-member: the same answer as for
// an unknown group (ADR 0004 rule 2). It is the one place for that rule.
func requireMember(ctx context.Context, reader MembershipReader, groupID, userID string) (domain.Member, error) {
	member, isMember, err := reader.Membership(ctx, groupID, userID)
	if err != nil {
		return domain.Member{}, err
	}
	if !isMember {
		return domain.Member{}, domain.ErrGroupNotFound
	}
	return member, nil
}

// GroupReader reads a group and its members. Reads outside the group lock are allowed (ADR 0006).
type GroupReader interface {
	MembershipReader
	// Group returns domain.ErrGroupNotFound when the group does not exist.
	Group(ctx context.Context, groupID string) (domain.Group, error)
	// Members returns the members with their effective preferred game roles, read in one snapshot (ADR 0022 point 3).
	Members(ctx context.Context, groupID string) ([]domain.Member, error)
}

// GroupLocker runs a write that touches a group under the group's row lock (ADR 0006). The lock is taken first and
// held until fn returns. It returns domain.ErrGroupNotFound when the group does not exist.
type GroupLocker interface {
	WithLockedGroup(ctx context.Context, groupID string, fn func(tx GroupTx) error) error
}

// GroupTx holds the operations that run under the group lock. Each one is scoped to the group (ADR 0006 rule 12).
type GroupTx interface {
	MembershipReader
	DeleteInactiveInviteLinks(ctx context.Context, groupID string, now time.Time) error
	InsertInviteLink(ctx context.Context, link domain.InviteLink) (domain.InviteLink, error)
	// LinkByID returns false when the link is not in this group.
	LinkByID(ctx context.Context, groupID, linkID string) (domain.InviteLink, bool, error)
	AddMember(ctx context.Context, groupID, userID string, joinedAt time.Time) error
	IncrementUse(ctx context.Context, groupID, linkID string) error
	DeleteInviteLink(ctx context.Context, groupID, linkID string) error
}

// LinkLookup is an invite link with its group, as found by its token.
type LinkLookup struct {
	Link  domain.InviteLink
	Group domain.Group
}

// InviteLinkReader reads invite links without a lock. A rule that decides a write is read again under the lock (ADR 0006).
type InviteLinkReader interface {
	AllLinks(ctx context.Context, groupID string) ([]domain.InviteLink, error)
	LinksCreatedBy(ctx context.Context, groupID, userID string) ([]domain.InviteLink, error)
	// FindLinkByToken returns false when no link has the token, or its group is gone.
	FindLinkByToken(ctx context.Context, token string) (LinkLookup, bool, error)
}

// TokenGenerator returns a new random invite token (ADR 0007). The token is a secret.
type TokenGenerator interface {
	NewToken() (string, error)
}

// GameUsage is a game of the list with the number of lobbies the group created with it (ADR 0010). The order of the
// game choice is decided in application, not by the adapter.
type GameUsage struct {
	Game       domain.Game
	LobbyCount int
}

// GameCatalog reads the game list with the lobby counts of one group (ADR 0010).
type GameCatalog interface {
	// List returns every game, sorted by name ignoring case, then ID (ADR 0010).
	List(ctx context.Context) ([]domain.Game, error)
	ListForGroup(ctx context.Context, groupID string) ([]GameUsage, error)
	// Find returns ErrGameNotFound when no game has the ID, also when the ID is not a uuid.
	Find(ctx context.Context, id string) (domain.Game, error)
}

// GameCatalogEditor changes the game list. Only the system admin use cases call it (ADR 0010). Each method returns
// ErrGameNotFound, ErrGameTaken, ErrModeTaken, ErrActivityTaken or ErrGameRoleTaken for the rules it cannot check without
// the database. A write is one transaction on the locked game row. Under the lock it applies Game.CheckIDs and
// Game.EffectiveDefaultMax to the stored game, because both need it (ADR 0017 section 6).
type GameCatalogEditor interface {
	// Create stores the game with a generated ID and returns it as stored.
	Create(ctx context.Context, game domain.Game) (domain.Game, error)
	// Replace writes the game and returns it as stored. Nil game roles or modes leave the stored ones unchanged.
	Replace(ctx context.Context, game domain.Game) (domain.Game, error)
	Delete(ctx context.Context, id string) error
}

// GameImageRepository stores the images of the games (ADR 0026 point 7). Save and Delete give ErrGameNotFound when no game
// has the ID; Delete succeeds whether or not an image was there. Save returns the game as stored, read in the same
// transaction as the write. Find gives false when there is no image of the kind at the version.
type GameImageRepository interface {
	Save(ctx context.Context, gameID string, image domain.GameImage) (domain.Game, error)
	Delete(ctx context.Context, gameID, kind string) error
	Find(ctx context.Context, gameID, kind, version string) (domain.GameImage, bool, error)
}

// GroupPictureRepository stores the one picture of each group (ADR 0031 point 1). Save replaces it, or gives
// domain.ErrGroupNotFound when no group has the ID. Delete succeeds whether or not a picture was there. Find gives false
// when there is no picture at the version.
type GroupPictureRepository interface {
	Save(ctx context.Context, groupID string, picture domain.GroupPicture) error
	Delete(ctx context.Context, groupID string) error
	Find(ctx context.Context, groupID, version string) (domain.GroupPicture, bool, error)
}

// UserProfile is what auth tells about a user: the display name and whether auth holds a picture (ADR 0018).
type UserProfile struct {
	DisplayName string
	HasAvatar   bool
}

// UserDirectory gives the profiles of users. They are read from auth and never stored (ADR 0003, 0004, 0018).
type UserDirectory interface {
	Profiles(ctx context.Context, userIDs []string) (map[string]UserProfile, error)
}

// GroupSharing tells whether two users are members of one group now (ADR 0018 point 3).
type GroupSharing interface {
	SharesGroup(ctx context.Context, userID, otherUserID string) (bool, error)
}

// PictureSource reads a user's picture from auth (ADR 0018 point 3). An empty ifNoneMatch asks for the full picture.
// Errors: domain.ErrAvatarNotFound, domain.ErrUnavailable.
type PictureSource interface {
	Fetch(ctx context.Context, userID, ifNoneMatch string) (domain.Avatar, error)
}

// Clock gives the current time. Tests inject a fixed time.
type Clock interface {
	Now() time.Time
}

// LobbyRepository runs lobby writes under the group's row lock (ADR 0006). The lock is taken first and held until fn
// returns. It returns domain.ErrGroupNotFound when the group does not exist.
type LobbyRepository interface {
	WithLockedGroup(ctx context.Context, groupID string, fn func(tx LobbyTx) error) error
}

// LobbyReader reads lobbies without the group lock. "Upcoming" means ends_at > now (ADR 0004 rule 8).
type LobbyReader interface {
	MembershipReader
	// Upcoming returns the group's upcoming lobbies with their player counts, role slots and whether the caller is a
	// player, sorted by start time, then ID. The role slots of all lobbies are read in one query.
	Upcoming(ctx context.Context, groupID, callerID string, now time.Time) ([]domain.Lobby, error)
	// Lobby returns the upcoming lobby of this group with its players, or domain.ErrLobbyNotFound. The players have their
	// game roles, no display names, and are sorted by join time, then user ID. Each player has the effective preferred
	// game roles of the lobby's game when still a member of the group (ADR 0022 point 6), and then also the goals of the
	// lobby's game on the drop list of its Named activity, with item IDs only, ordered by item ID (ADR 0029 section 5).
	// All are read in one snapshot.
	Lobby(ctx context.Context, groupID, lobbyID, callerID string, now time.Time) (domain.Lobby, []domain.Player, error)
}

// LobbyTx holds the operations that run under the group lock. Each one is scoped to the group (ADR 0006 rule 12).
type LobbyTx interface {
	MembershipReader
	// InsertLobby stores the lobby with its mode, activity and role slots, and its creator as the first player in
	// Lobby.CreatorRoleID, and returns the lobby with its ID.
	InsertLobby(ctx context.Context, lobby domain.Lobby) (domain.Lobby, error)
	// CreatorOf returns the lobby creator's user ID, and false when the lobby is not in this group.
	CreatorOf(ctx context.Context, groupID, lobbyID string) (string, bool, error)
	// JoinState returns the lobby's end, capacity, player count, role slots with their player counts, and whether the
	// user is a player and in which game role, and false when the lobby is not in this group.
	JoinState(ctx context.Context, groupID, lobbyID, userID string) (domain.JoinState, bool, error)
	// SavePlayer adds the user to the lobby in the game role (nil is flex), or moves a player to it. A player keeps the
	// join time.
	SavePlayer(ctx context.Context, lobbyID, userID string, gameRoleID *string, joinedAt time.Time) error
	// RemovePlayer removes the user from the lobby. A user who is not a player is no error.
	RemovePlayer(ctx context.Context, lobbyID, userID string) error
	// DeleteLobby removes the lobby of this group with its players.
	DeleteLobby(ctx context.Context, groupID, lobbyID string) error
	// LobbyFacts returns the lobby's end, game, whether it has a game or custom name, mode, player count and whether the user is a player, and false when the
	// lobby is not in this group.
	LobbyFacts(ctx context.Context, groupID, lobbyID, userID string) (domain.LobbyFacts, bool, error)
	// GameOfList returns the game of the game list with its ID and name only, and false when no game has the ID.
	GameOfList(ctx context.Context, gameID string) (domain.Game, bool, error)
	// SetLobbyGame sets the lobby's game ID and the copy of its name.
	SetLobbyGame(ctx context.Context, lobbyID string, game domain.Game) error
	// ModeOfGame returns the mode with its game roles, and false when the game has no mode with the ID.
	ModeOfGame(ctx context.Context, gameID, modeID string) (domain.GameMode, bool, error)
	// ActivityOfMode returns the activity, and false when the mode has no activity with the ID.
	ActivityOfMode(ctx context.Context, modeID, activityID string) (domain.Activity, bool, error)
	// SetLobbyMode writes the mode change: the mode, its name and limit, no activity, and the mode's roles as the lobby's
	// role slots. The players' game roles are cleared by the database when the old slots are removed.
	SetLobbyMode(ctx context.Context, lobbyID string, change domain.ModeChange) error
	// ReadLobby returns the lobby of this group with its role slots and whether the user is a player, also when it has
	// ended. It is read after a write, in the same transaction.
	ReadLobby(ctx context.Context, groupID, lobbyID, userID string) (domain.Lobby, error)
	// SetLobbyActivity sets the lobby's activity, or clears it when activity is nil.
	SetLobbyActivity(ctx context.Context, lobbyID string, activity *domain.Activity) error
}

// MembershipLocker runs a membership change under the group's row lock (ADR 0006). It returns domain.ErrGroupNotFound
// when the group does not exist.
type MembershipLocker interface {
	WithLockedGroup(ctx context.Context, groupID string, fn func(tx MembershipTx) error) error
}

// MembershipTx holds the operations of changing a group's membership: leaving and promoting. Each one is scoped to
// the group (ADR 0006 rule 12).
type MembershipTx interface {
	MembershipReader
	// Members returns the members sorted by join time, then user ID.
	Members(ctx context.Context, groupID string) ([]domain.Member, error)
	// HasUpcomingLobbyBy tells whether the user created a lobby of the group that ends after now.
	HasUpcomingLobbyBy(ctx context.Context, groupID, userID string, now time.Time) (bool, error)
	// RemoveLeaverData removes the user's membership, their player rows on the group's upcoming lobbies, and the
	// invite links they created in the group. Ended lobbies keep their players.
	RemoveLeaverData(ctx context.Context, groupID, userID string, now time.Time) error
	// MakeAdmin sets the member's role to admin. It is idempotent.
	MakeAdmin(ctx context.Context, groupID, userID string) error
	// DeleteGroup removes the group with its members, lobbies, players and invite links.
	DeleteGroup(ctx context.Context, groupID string) error
}

// PreferredGameRoleRepository stores the game roles each person usually plays, one choice for all groups (ADR 0022).
type PreferredGameRoleRepository interface {
	// ChosenGameRoleIDs returns the user's stored game role IDs, hidden choices included, in no order.
	ChosenGameRoleIDs(ctx context.Context, userID string) ([]string, error)
	// Replace stores exactly the given game roles as the user's choices, in one transaction with the lock order of ADR
	// 0022 point 5. It returns domain.ErrInvalidGameRole and changes nothing when an ID is not a uuid or not an effective
	// game role of an existing game.
	Replace(ctx context.Context, userID string, gameRoleIDs []string) error
}

// ItemCatalog gives the English name and the icon of an item (ADR 0029 section 4). Errors: ErrItemNotFound,
// ErrCatalogUnavailable.
type ItemCatalog interface {
	Item(ctx context.Context, itemID domain.ItemID) (domain.CatalogItem, error)
	ItemIcon(ctx context.Context, itemID domain.ItemID) (domain.ItemIcon, error)
}

// DropListRepository stores the drop lists of the Named activities: item IDs and our own links only (ADR 0029 C1).
// Each method gives ErrGameNotFound when no game has the ID, and domain.ErrInvalidActivity when the activity is not one
// of the game.
type DropListRepository interface {
	// Drops returns every drop-list entry of the game's activities: activities in the game's order, each one's items in
	// the order they were added. The activity ID is only checked, and an empty one is not; domain.GameItemsOf filters.
	Drops(ctx context.Context, gameID, activityID string) ([]domain.Drop, error)
	// AddDrop puts the item at the end of the activity's drop list, or gives ErrDropItemTaken and changes nothing.
	AddDrop(ctx context.Context, gameID, activityID string, itemID domain.ItemID) error
	// RemoveDrop takes the item off the activity's drop list. An item that is not on it is no error.
	RemoveDrop(ctx context.Context, gameID, activityID string, itemID domain.ItemID) error
	// IsReferenced tells whether the item is on a drop list or in a goal (ADR 0029 section 8).
	IsReferenced(ctx context.Context, itemID domain.ItemID) (bool, error)
}
