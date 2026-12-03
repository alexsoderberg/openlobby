package domain

import "errors"

// ErrGroupPictureNotFound means the caller is not a member, the group is unknown or has no picture, or the asked version
// is not the current one. It is one answer, so membership is not revealed (ADR 0031 point 3).
var ErrGroupPictureNotFound = errors.New("group picture not found")

// GroupPicture is the one picture of a group (ADR 0031). It has the rules of every image and no kind.
type GroupPicture Image

// NewGroupPicture checks the bytes with the rules of every image (NewImage).
func NewGroupPicture(data []byte) (GroupPicture, error) {
	image, err := NewImage(data)
	return GroupPicture(image), err
}
