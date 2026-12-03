package domain

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
)

// MaxImageBytes is the largest game image or group picture (512 KiB, REQ-0026, REQ-0032). The database checks mirror it
// (ADR 0026 point 6, ADR 0031 point 2).
const MaxImageBytes = 512 << 10

// ErrImageTooLarge means the image has more than MaxImageBytes.
var ErrImageTooLarge = errors.New("image too large")

// ErrImageType means the bytes are not PNG, JPEG or WebP.
var ErrImageType = errors.New("invalid image type")

// Image is checked image bytes with their type and their version, the hex SHA-256 of Data (ADR 0031 point 2).
type Image struct {
	MediaType string
	Version   string
	Data      []byte
}

// The first bytes of each allowed type. SVG is never allowed, because it can carry script.
var (
	pngSignature  = []byte("\x89PNG\r\n\x1a\n")
	jpegSignature = []byte{0xff, 0xd8, 0xff}
)

// webpHeaderLength covers "RIFF", the four length bytes and "WEBP".
const webpHeaderLength = 12

// NewImage checks the size, then the type by the bytes; the request's Content-Type is never used (ADR 0026 point 6).
// shortcut: no decode, dimensions unchecked, upgrade with a stdlib image.DecodeConfig check (PNG and JPEG) and a WebP header parse if a viewer's browser is slow or fails.
func NewImage(data []byte) (Image, error) {
	if len(data) > MaxImageBytes {
		return Image{}, ErrImageTooLarge
	}
	mediaType, ok := sniffImage(data)
	if !ok {
		return Image{}, ErrImageType
	}
	sum := sha256.Sum256(data)
	return Image{MediaType: mediaType, Version: hex.EncodeToString(sum[:]), Data: data}, nil
}

func sniffImage(data []byte) (string, bool) {
	switch {
	case bytes.HasPrefix(data, pngSignature):
		return "image/png", true
	case bytes.HasPrefix(data, jpegSignature):
		return "image/jpeg", true
	case len(data) >= webpHeaderLength && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP":
		return "image/webp", true
	}
	return "", false
}
