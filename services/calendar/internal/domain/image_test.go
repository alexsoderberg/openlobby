package domain_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"testing"

	"openlobby/services/calendar/internal/domain"
)

// The rules of every image are one place for game images and group pictures (ADR 0031 point 2). The type comes from the
// first bytes only, so a JPEG named like a PNG is a JPEG.
func TestNewImageSniffsTheTypeFromTheBytes(t *testing.T) {
	for name, tc := range map[string]struct {
		data []byte
		want string
	}{
		"png":                {data: pngHeader, want: "image/png"},
		"jpeg":               {data: jpegHeader, want: "image/jpeg"},
		"webp":               {data: webpHeader, want: "image/webp"},
		"jpeg with png name": {data: append(bytes.Clone(jpegHeader), []byte("picture.png")...), want: "image/jpeg"},
	} {
		t.Run(name, func(t *testing.T) {
			image, err := domain.NewImage(tc.data)
			picture, pictureErr := domain.NewGroupPicture(tc.data)

			if err != nil || pictureErr != nil || image.MediaType != tc.want || picture.MediaType != tc.want {
				t.Fatalf("image %q %v, picture %q %v; want %s", image.MediaType, err, picture.MediaType, pictureErr, tc.want)
			}
		})
	}
}

func TestNewImageRefusesOtherBytes(t *testing.T) {
	for name, data := range map[string][]byte{
		"empty":                   nil,
		"gif":                     []byte("GIF89a\x01\x00\x01\x00"),
		"svg":                     []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`),
		"html":                    []byte("<!DOCTYPE html><html></html>"),
		"text":                    []byte("just text, named picture.png"),
		"truncated png signature": pngHeader[:7],
	} {
		t.Run(name, func(t *testing.T) {
			_, err := domain.NewImage(data)
			_, pictureErr := domain.NewGroupPicture(data)
			if !errors.Is(err, domain.ErrImageType) || !errors.Is(pictureErr, domain.ErrImageType) {
				t.Fatalf("errors %v, %v; want ErrImageType", err, pictureErr)
			}
		})
	}
}

func TestNewImageSizeLimit(t *testing.T) {
	atLimit := append(bytes.Clone(pngHeader), make([]byte, 524288-len(pngHeader))...)
	if _, err := domain.NewGroupPicture(atLimit); err != nil {
		t.Fatalf("524288 bytes: error %v; want none", err)
	}
	if _, err := domain.NewGroupPicture(append(atLimit, 0)); !errors.Is(err, domain.ErrImageTooLarge) {
		t.Fatalf("524289 bytes: error %v; want ErrImageTooLarge", err)
	}
}

func TestNewImageVersionIsTheSHA256OfTheBytes(t *testing.T) {
	picture, err := domain.NewGroupPicture(webpHeader)
	sum := sha256.Sum256(webpHeader)
	if err != nil || picture.Version != hex.EncodeToString(sum[:]) {
		t.Fatalf("version %s, error %v", picture.Version, err)
	}
}
