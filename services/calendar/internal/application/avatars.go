package application

import (
	"context"
	"fmt"

	"openlobby/services/calendar/internal/domain"
)

// Avatars serves people's pictures. Calendar decides who may see one, because it owns the groups (ADR 0018 point 3).
type Avatars struct {
	groups   GroupSharing
	pictures PictureSource
}

// NewAvatars returns the picture use case with its ports.
func NewAvatars(groups GroupSharing, pictures PictureSource) *Avatars {
	return &Avatars{groups: groups, pictures: pictures}
}

// Picture returns the owner's picture to the owner and to a viewer who shares a group with the owner now. Any other
// viewer gets domain.ErrAvatarNotFound before auth is asked. An ifNoneMatch that is not an avatar tag is dropped, so
// the picture is sent in full (ADR 0018 Amendment 2026-12-01 point 6).
func (a *Avatars) Picture(ctx context.Context, viewerID, ownerID, ifNoneMatch string) (domain.Avatar, error) {
	if viewerID != ownerID {
		shares, err := a.groups.SharesGroup(ctx, viewerID, ownerID)
		if err != nil {
			return domain.Avatar{}, fmt.Errorf("get picture: %w", err)
		}
		if !shares {
			return domain.Avatar{}, domain.ErrAvatarNotFound
		}
	}
	if !domain.IsAvatarETag(ifNoneMatch) {
		ifNoneMatch = ""
	}
	avatar, err := a.pictures.Fetch(ctx, ownerID, ifNoneMatch)
	if err != nil {
		return domain.Avatar{}, fmt.Errorf("get picture: %w", err)
	}
	return avatar, nil
}
