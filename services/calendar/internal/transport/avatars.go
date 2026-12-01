package transport

import (
	"bytes"
	"context"
	"errors"

	"openlobby/services/calendar/internal/domain"
	publicapi "openlobby/services/calendar/internal/transport/gen/publicapi"
)

// avatarCacheControl makes the browser revalidate on every view, so a former member gets 404 at the next view and a
// new picture shows at once (ADR 0018 point 3, Amendment 2026-12-01 point 7).
const avatarCacheControl = "private, no-cache"

// GetUserAvatar sends a person's picture to the person and to people who share a group with them. Every refusal is the
// same 404 (ADR 0018 point 3).
func (h publicHandler) GetUserAvatar(ctx context.Context, request publicapi.GetUserAvatarRequestObject) (publicapi.GetUserAvatarResponseObject, error) {
	ifNoneMatch := ""
	if request.Params.IfNoneMatch != nil {
		ifNoneMatch = *request.Params.IfNoneMatch
	}
	avatar, err := h.avatars.Picture(ctx, userIDFrom(ctx), request.UserId, ifNoneMatch)
	switch {
	case errors.Is(err, domain.ErrAvatarNotFound):
		return publicapi.GetUserAvatar404JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeAvatarNotFound)}, nil
	case err != nil:
		return nil, err
	}
	cacheControl, noSniffValue := avatarCacheControl, noSniff
	if avatar.NotModified {
		return publicapi.GetUserAvatar304Response{Headers: publicapi.GetUserAvatar304ResponseHeaders{
			CacheControl: &cacheControl, ETag: &avatar.ETag, XContentTypeOptions: &noSniffValue,
		}}, nil
	}
	return publicapi.GetUserAvatar200ImagepngResponse{
		Body:          bytes.NewReader(avatar.Data),
		ContentLength: int64(len(avatar.Data)),
		Headers: publicapi.GetUserAvatar200ResponseHeaders{
			CacheControl: &cacheControl, ETag: &avatar.ETag, XContentTypeOptions: &noSniffValue,
		},
	}, nil
}
