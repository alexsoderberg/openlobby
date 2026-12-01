package domain_test

import (
	"testing"

	"openlobby/services/auth/internal/domain"
)

func TestIsPNG(t *testing.T) {
	png := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}
	tests := []struct {
		name  string
		image []byte
		want  bool
	}{
		{name: "PNG signature", image: append(png, 0, 0, 0, 13), want: true},
		{name: "signature only", image: png, want: true},
		{name: "JPEG", image: []byte{0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 'J', 'F', 'I', 'F'}},
		{name: "empty", image: nil},
		{name: "seven bytes", image: png[:7]},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := domain.IsPNG(tc.image); got != tc.want {
				t.Fatalf("IsPNG = %v, want %v", got, tc.want)
			}
		})
	}
}
