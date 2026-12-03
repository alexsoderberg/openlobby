package application

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"openlobby/services/calendar/internal/domain"
)

// GroupPictures holds the use cases about the picture of a group (ADR 0031).
type GroupPictures struct {
	members  MembershipReader
	pictures GroupPictureRepository
	logger   *slog.Logger
}

// NewGroupPictures returns the group picture use cases with their ports.
func NewGroupPictures(members MembershipReader, pictures GroupPictureRepository, logger *slog.Logger) *GroupPictures {
	return &GroupPictures{members: members, pictures: pictures, logger: logger}
}

// Set stores the picture. Membership comes first, then the admin check before any check of the bytes, then the size and
// the type (ADR 0031 point 3).
func (g *GroupPictures) Set(ctx context.Context, actorID, groupID string, data []byte) error {
	if err := g.requireAdmin(ctx, groupID, actorID); err != nil {
		return fmt.Errorf("set group picture: %w", err)
	}
	picture, err := domain.NewGroupPicture(data)
	if err != nil {
		return fmt.Errorf("set group picture: %w", err)
	}
	if err := g.pictures.Save(ctx, groupID, picture); err != nil {
		return fmt.Errorf("set group picture: %w", err)
	}
	g.logChange(ctx, "set", actorID, groupID)
	return nil
}

// Remove deletes the picture. A group without one is no error (ADR 0031 point 3).
func (g *GroupPictures) Remove(ctx context.Context, actorID, groupID string) error {
	if err := g.requireAdmin(ctx, groupID, actorID); err != nil {
		return fmt.Errorf("remove group picture: %w", err)
	}
	if err := g.pictures.Delete(ctx, groupID); err != nil {
		return fmt.Errorf("remove group picture: %w", err)
	}
	g.logChange(ctx, "remove", actorID, groupID)
	return nil
}

// Image returns the picture at its current version to a member. A non-member gets domain.ErrGroupPictureNotFound
// before the picture is read, the same answer as for no picture, so membership is not revealed (ADR 0031 point 3).
// shortcut: no server-side picture cache, upgrade with an in-memory cache keyed by group and version if the Pi shows load.
func (g *GroupPictures) Image(ctx context.Context, viewerID, groupID, version string) (domain.GroupPicture, error) {
	_, err := requireMember(ctx, g.members, groupID, viewerID)
	if errors.Is(err, domain.ErrGroupNotFound) {
		return domain.GroupPicture{}, domain.ErrGroupPictureNotFound
	}
	if err != nil {
		return domain.GroupPicture{}, fmt.Errorf("group picture: %w", err)
	}
	picture, found, err := g.pictures.Find(ctx, groupID, version)
	if err != nil {
		return domain.GroupPicture{}, fmt.Errorf("group picture: %w", err)
	}
	if !found {
		return domain.GroupPicture{}, domain.ErrGroupPictureNotFound
	}
	return picture, nil
}

// requireAdmin gives domain.ErrGroupNotFound for a non-member, a system admin included (ADR 0011), and
// domain.ErrNotAllowed for a member who is not a group admin.
func (g *GroupPictures) requireAdmin(ctx context.Context, groupID, userID string) error {
	member, err := requireMember(ctx, g.members, groupID, userID)
	if err != nil {
		return err
	}
	if !isAdmin(member) {
		return domain.ErrNotAllowed
	}
	return nil
}

// logChange writes who changed the picture of which group. Never the bytes (ADR 0031 point 9).
func (g *GroupPictures) logChange(ctx context.Context, action, actorID, groupID string) {
	g.logger.InfoContext(ctx, "group picture changed", "action", action, "actorUserId", actorID, "groupId", groupID)
}
