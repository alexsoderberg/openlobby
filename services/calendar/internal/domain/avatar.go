package domain

import (
	"errors"
	"regexp"
)

// ErrAvatarNotFound means there is no picture to show: no picture, an unknown user, or no shared group. All are one
// answer, so no group information is revealed (ADR 0018 point 3).
var ErrAvatarNotFound = errors.New("avatar not found")

// avatarETag is the form of auth's tag: the hex SHA-256 of the bytes, quoted (ADR 0018 point 3).
var avatarETag = regexp.MustCompile(`^"[0-9a-f]{64}"$`)

// Avatar is a person's picture as PNG with its tag. NotModified means the asked tag is current and Data is empty.
type Avatar struct {
	Data        []byte
	ETag        string
	NotModified bool
}

// IsAvatarETag reports whether the value has the form of an avatar tag. Any other If-None-Match is not passed on
// (ADR 0018 Amendment 2026-12-01 point 6).
func IsAvatarETag(value string) bool {
	return avatarETag.MatchString(value)
}
