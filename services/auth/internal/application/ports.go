// Package application holds the use cases of the auth service and the ports they need (ADR 0003, 0005).
package application

import (
	"context"
	"errors"
	"time"

	"openlobby/services/auth/internal/domain"
)

// Errors that the transport translates into status codes and redirects (ADR 0001, ADR 0005).
var (
	// ErrUnauthenticated means that there is no valid session or user.
	ErrUnauthenticated = errors.New("unauthenticated")
	// ErrLoginDenied means that the user refused at the provider.
	ErrLoginDenied = errors.New("login denied")
	// ErrLoginFailed means that the login did not succeed for any other reason.
	ErrLoginFailed = errors.New("login failed")
	// ErrIdentityProvider means that the identity provider rejected the code or did not answer usably.
	ErrIdentityProvider = errors.New("identity provider failed")
)

// IdentityProvider is the port to the external login provider (ADR 0005). Adapters hold the vendor details.
type IdentityProvider interface {
	AuthorizationURL(state, codeChallenge string) string
	Exchange(ctx context.Context, code, codeVerifier string) (ExternalIdentity, error)
}

// ExternalIdentity is what the provider tells us about the user. No vendor type crosses this port.
type ExternalIdentity struct {
	Provider    string
	SubjectID   string
	DisplayName string
	// AvatarRef is the provider's reference to the user's picture, empty when the user has none (ADR 0018).
	AvatarRef string
}

// AvatarSource fetches the picture of an identity from its provider (ADR 0018). The application checks the bytes and
// their size again, because the port does not promise them.
type AvatarSource interface {
	Fetch(ctx context.Context, identity ExternalIdentity) ([]byte, error)
}

// AvatarRepository stores at most one picture per user (ADR 0018).
type AvatarRepository interface {
	// Save stores the picture of the user, replacing any earlier one.
	Save(ctx context.Context, userID string, image []byte) error
	// Delete removes the picture of the user. Deleting a missing picture is not an error.
	Delete(ctx context.Context, userID string) error
	// Exists reports whether the user has a picture, without reading it.
	Exists(ctx context.Context, userID string) (bool, error)
	// Find returns the picture of the user, or domain.ErrNotFound.
	Find(ctx context.Context, userID string) ([]byte, error)
}

// UserProfile is a user with the facts that the user lookup returns (ADR 0003, ADR 0018).
type UserProfile struct {
	domain.User
	HasAvatar bool
}

// UserRepository stores member accounts.
type UserRepository interface {
	// Upsert creates the user of the identity, or updates its display name (ADR 0005, step 6).
	Upsert(ctx context.Context, identity ExternalIdentity) (domain.User, error)
	FindByID(ctx context.Context, userID string) (domain.User, error)
	FindByIDs(ctx context.Context, userIDs []string) ([]UserProfile, error)
}

// SessionRepository stores sessions by the hash of their token.
type SessionRepository interface {
	Insert(ctx context.Context, tokenHash []byte, userID string, expiresAt time.Time) error
	Find(ctx context.Context, tokenHash []byte) (domain.Session, error)
	Delete(ctx context.Context, tokenHash []byte) error
	DeleteExpired(ctx context.Context, now time.Time) error
}

// LoginAttempt is a login that is waiting for the provider's callback.
type LoginAttempt struct {
	CodeVerifier string
	ReturnTo     string
}

// LoginAttemptRepository stores login attempts by the hash of their state.
type LoginAttemptRepository interface {
	Insert(ctx context.Context, stateHash []byte, codeVerifier, returnTo string, expiresAt time.Time) error
	// Consume deletes and returns the attempt in one step. It gives domain.ErrNotFound when the attempt is unknown,
	// expired or already used (ADR 0005, step 4).
	Consume(ctx context.Context, stateHash []byte, now time.Time) (LoginAttempt, error)
	DeleteExpired(ctx context.Context, now time.Time) error
}

// Transactor runs the function in one database transaction. The adapter decides how (ADR 0005, step 6).
type Transactor interface {
	InTx(ctx context.Context, fn func(ctx context.Context) error) error
}

// Clock gives the current time. Tests control it.
type Clock interface {
	Now() time.Time
}

// TokenGenerator returns a random, URL-safe secret of 32 bytes (state, PKCE verifier, session token).
type TokenGenerator interface {
	NewToken() (string, error)
}
