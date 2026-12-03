package transport

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"

	"openlobby/services/calendar/internal/domain"
	publicapi "openlobby/services/calendar/internal/transport/gen/publicapi"
)

const (
	setGroupPicturePattern = http.MethodPut + " /api/groups/{groupId}/picture"
	getGroupPicturePattern = http.MethodGet + " /api/groups/{groupId}/picture"
)

// groupPictureCacheControl makes the browser revalidate on every view, so a former member gets 404 at the next view
// (ADR 0031 point 6). Not immutable: the picture is for members only.
const groupPictureCacheControl = "private, no-cache"

// SetGroupPicture stores the uploaded picture. The read stops one byte over the limit, so memory is bounded for any
// caller and a larger body is still seen as too large. The Content-Type of the request is ignored (ADR 0031 point 3).
func (h publicHandler) SetGroupPicture(ctx context.Context, request publicapi.SetGroupPictureRequestObject) (publicapi.SetGroupPictureResponseObject, error) {
	data, err := io.ReadAll(io.LimitReader(request.Body, domain.MaxImageBytes+1))
	if err != nil {
		return publicapi.SetGroupPicture400JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeInvalidRequest)}, nil
	}
	err = h.groupPictures.Set(ctx, userIDFrom(ctx), request.GroupId, data)
	switch {
	case errors.Is(err, domain.ErrGroupNotFound):
		return publicapi.SetGroupPicture404JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeGroupNotFound)}, nil
	case errors.Is(err, domain.ErrNotAllowed):
		return publicapi.SetGroupPicture403JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeNotAllowed)}, nil
	case errors.Is(err, domain.ErrImageTooLarge):
		return publicapi.SetGroupPicture413JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeImageTooLarge)}, nil
	case errors.Is(err, domain.ErrImageType):
		return publicapi.SetGroupPicture400JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeInvalidImageType)}, nil
	case err != nil:
		return nil, err
	}
	return publicapi.SetGroupPicture204Response{}, nil
}

// RemoveGroupPicture removes the picture; no picture is also 204.
func (h publicHandler) RemoveGroupPicture(ctx context.Context, request publicapi.RemoveGroupPictureRequestObject) (publicapi.RemoveGroupPictureResponseObject, error) {
	err := h.groupPictures.Remove(ctx, userIDFrom(ctx), request.GroupId)
	switch {
	case errors.Is(err, domain.ErrGroupNotFound):
		return publicapi.RemoveGroupPicture404JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeGroupNotFound)}, nil
	case errors.Is(err, domain.ErrNotAllowed):
		return publicapi.RemoveGroupPicture403JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeNotAllowed)}, nil
	case err != nil:
		return nil, err
	}
	return publicapi.RemoveGroupPicture204Response{}, nil
}

// GetGroupPicture sends the picture at its current version to a member, or 304 when the browser has it. Every refusal
// is the same 404, which carries no caching header (ADR 0031 points 3, 6).
func (h publicHandler) GetGroupPicture(ctx context.Context, request publicapi.GetGroupPictureRequestObject) (publicapi.GetGroupPictureResponseObject, error) {
	version := ""
	if request.Params.V != nil {
		version = *request.Params.V
	}
	picture, err := h.groupPictures.Image(ctx, userIDFrom(ctx), request.GroupId, version)
	switch {
	case errors.Is(err, domain.ErrGroupPictureNotFound):
		return publicapi.GetGroupPicture404JSONResponse{Error: publicErrorBody(ctx, publicapi.ErrorBodyCodeGroupPictureNotFound)}, nil
	case err != nil:
		return nil, err
	}
	etag, cacheControl, noSniffValue := `"`+picture.Version+`"`, groupPictureCacheControl, noSniff
	if request.Params.IfNoneMatch != nil && *request.Params.IfNoneMatch == etag {
		return publicapi.GetGroupPicture304Response{Headers: publicapi.GetGroupPicture304ResponseHeaders{
			CacheControl: &cacheControl, ETag: &etag, XContentTypeOptions: &noSniffValue,
		}}, nil
	}
	return publicapi.GetGroupPicture200ImageResponse{
		Body:          bytes.NewReader(picture.Data),
		ContentType:   picture.MediaType,
		ContentLength: int64(len(picture.Data)),
		Headers: publicapi.GetGroupPicture200ResponseHeaders{
			CacheControl: &cacheControl, ETag: &etag, XContentTypeOptions: &noSniffValue,
		},
	}, nil
}
