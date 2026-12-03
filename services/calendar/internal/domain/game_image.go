package domain

import (
	"errors"
	"slices"
)

// ErrGameImageNotFound means the kind is unknown, or the game has no image of the kind at the asked version (ADR 0026 points 3, 4).
var ErrGameImageNotFound = errors.New("game image not found")

// gameImageKinds are the kinds the API accepts, the same as the database check (ADR 0026).
var gameImageKinds = []string{"logo"}

// CheckGameImageKind gives ErrGameImageNotFound for a kind that is not a game image kind (ADR 0026 point 3).
func CheckGameImageKind(kind string) error {
	if !slices.Contains(gameImageKinds, kind) {
		return ErrGameImageNotFound
	}
	return nil
}

// GameImage is the logo of a game (ADR 0026). Version is the hex SHA-256 of Data.
type GameImage struct {
	Kind      string
	MediaType string
	Version   string
	Data      []byte
}

// NewGameImage checks the kind, then the rules of every image (NewImage).
func NewGameImage(kind string, data []byte) (GameImage, error) {
	if err := CheckGameImageKind(kind); err != nil {
		return GameImage{}, err
	}
	image, err := NewImage(data)
	if err != nil {
		return GameImage{}, err
	}
	return GameImage{Kind: kind, MediaType: image.MediaType, Version: image.Version, Data: image.Data}, nil
}
