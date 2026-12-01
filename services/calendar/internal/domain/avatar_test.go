package domain_test

import (
	"strings"
	"testing"

	"openlobby/services/calendar/internal/domain"
)

// Only a quoted hex SHA-256 is passed on to auth (ADR 0018 Amendment 2026-12-01 point 6).
func TestIsAvatarETag(t *testing.T) {
	hex := strings.Repeat("ab12", 16)
	tests := []struct {
		value string
		want  bool
	}{
		{value: `"` + hex + `"`, want: true},
		{value: hex},
		{value: `W/"` + hex + `"`},
		{value: `"` + strings.ToUpper(hex) + `"`},
		{value: `"` + hex[1:] + `"`},
		{value: `"` + hex + `0"`},
		{value: `"` + hex + `", "` + hex + `"`},
		{value: "*"},
		{value: ""},
	}
	for _, tc := range tests {
		if got := domain.IsAvatarETag(tc.value); got != tc.want {
			t.Errorf("IsAvatarETag(%q) = %v, want %v", tc.value, got, tc.want)
		}
	}
}
