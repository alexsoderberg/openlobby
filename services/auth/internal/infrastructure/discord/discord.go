// Package discord implements application.IdentityProvider for Discord OAuth2 (ADR 0005) and application.AvatarSource
// for Discord's image CDN (ADR 0018). Discord types and URLs stay in this package.
package discord

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"regexp"
	"time"

	"golang.org/x/oauth2"

	"openlobby/services/auth/internal/application"
	"openlobby/services/auth/internal/domain"
)

// ProviderName is the value of users.provider for Discord users (ADR 0005).
const ProviderName = "discord"

// scope is the smallest scope that identifies the user (ADR 0005).
const scope = "identify"

// maxUserResponseBytes bounds the user object that Discord returns. A real one is far smaller (CLAUDE.md, input
// validation at the boundary).
const maxUserResponseBytes = 64 << 10

// requestTimeout bounds every call to Discord. A timeout counts as a failed login (ADR 0005).
const requestTimeout = 10 * time.Second

const (
	authorizeURL = "https://discord.com/oauth2/authorize"
	tokenURL     = "https://discord.com/api/oauth2/token"
	userURL      = "https://discord.com/api/users/@me"
	cdnURL       = "https://cdn.discordapp.com"
)

// Picture fetch settings (ADR 0018).
const (
	avatarFetchTimeout = 3 * time.Second
	// avatarSize is the edge in pixels; Discord accepts powers of two from 16 to 4096.
	avatarSize = 128
	// avatarPathFormat is the CDN path of a user avatar. A .png of an animated avatar is a still image.
	avatarPathFormat = "/avatars/%s/%s.png?size=%d"
	pngMediaType     = "image/png"
)

// Discord's IDs are snowflakes, and its image hashes are 32 lowercase hex characters, with a_ for animated ones.
// Both go into the CDN path, so they are checked before it is built (ADR 0018, Amendment 2026-12-01 item 12).
var (
	snowflake  = regexp.MustCompile(`^[0-9]+$`)
	avatarHash = regexp.MustCompile(`^(a_)?[0-9a-f]{32}$`)
)

// Config holds the Discord application settings from the environment (ADR 0005).
type Config struct {
	ClientID     string
	ClientSecret string
	RedirectURI  string
}

// Adapter is the Discord implementation of the identity provider port.
type Adapter struct {
	oauth         *oauth2.Config
	client        *http.Client
	userURL       string
	cdnURL        string
	avatarTimeout time.Duration
}

// New returns the adapter for production Discord endpoints.
func New(config Config) *Adapter {
	endpoints := endpoints{authorize: authorizeURL, token: tokenURL, user: userURL, cdn: cdnURL}
	return newWithEndpoints(config, endpoints, &http.Client{Timeout: requestTimeout})
}

type endpoints struct {
	authorize, token, user, cdn string
}

func newWithEndpoints(config Config, urls endpoints, client *http.Client) *Adapter {
	return &Adapter{
		oauth: &oauth2.Config{
			ClientID:     config.ClientID,
			ClientSecret: config.ClientSecret,
			RedirectURL:  config.RedirectURI,
			Scopes:       []string{scope},
			Endpoint:     oauth2.Endpoint{AuthURL: urls.authorize, TokenURL: urls.token},
		},
		client:        client,
		userURL:       urls.user,
		cdnURL:        urls.cdn,
		avatarTimeout: avatarFetchTimeout,
	}
}

// AuthorizationURL returns Discord's authorize URL with the PKCE challenge (S256).
func (a *Adapter) AuthorizationURL(state, codeChallenge string) string {
	return a.oauth.AuthCodeURL(state,
		oauth2.SetAuthURLParam("code_challenge", codeChallenge),
		oauth2.SetAuthURLParam("code_challenge_method", "S256"),
	)
}

// Exchange trades the code for a token and reads the user. Every failure gives application.ErrIdentityProvider
// without the provider's text, because that text can contain secrets.
func (a *Adapter) Exchange(ctx context.Context, code, codeVerifier string) (application.ExternalIdentity, error) {
	ctx = context.WithValue(ctx, oauth2.HTTPClient, a.client)
	token, err := a.oauth.Exchange(ctx, code, oauth2.VerifierOption(codeVerifier))
	if err != nil {
		return application.ExternalIdentity{}, fmt.Errorf("exchange code: %w", application.ErrIdentityProvider)
	}
	user, err := a.fetchUser(ctx, token)
	if err != nil {
		return application.ExternalIdentity{}, err
	}
	return application.ExternalIdentity{
		Provider:    ProviderName,
		SubjectID:   user.ID,
		DisplayName: user.displayName(),
		AvatarRef:   user.Avatar,
	}, nil
}

// discordUser is the part of Discord's user object that the service uses.
type discordUser struct {
	ID         string `json:"id"`
	Username   string `json:"username"`
	GlobalName string `json:"global_name"`
	Avatar     string `json:"avatar"`
}

// displayName is the global name when Discord has one, otherwise the username (ADR 0005).
func (u discordUser) displayName() string {
	if u.GlobalName != "" {
		return u.GlobalName
	}
	return u.Username
}

func (a *Adapter) fetchUser(ctx context.Context, token *oauth2.Token) (user discordUser, err error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, a.userURL, nil)
	if err != nil {
		return discordUser{}, fmt.Errorf("build user request: %w", err)
	}
	token.SetAuthHeader(request)
	response, err := a.client.Do(request)
	if err != nil {
		return discordUser{}, fmt.Errorf("fetch user: %w", application.ErrIdentityProvider)
	}
	defer func() { err = errors.Join(err, response.Body.Close()) }()
	if response.StatusCode != http.StatusOK {
		return discordUser{}, fmt.Errorf("fetch user status %d: %w", response.StatusCode, application.ErrIdentityProvider)
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, maxUserResponseBytes)).Decode(&user); err != nil {
		return discordUser{}, fmt.Errorf("decode user: %w", application.ErrIdentityProvider)
	}
	if user.ID == "" {
		return discordUser{}, fmt.Errorf("user response has no id: %w", application.ErrIdentityProvider)
	}
	return user, nil
}

// Errors of the picture fetch. They never hold the URL, the hash or the response, so they can be logged (ADR 0018).
var (
	errAvatarRef     = errors.New("avatar reference has an invalid form")
	errAvatarRequest = errors.New("avatar request failed")
	errAvatarTimeout = errors.New("avatar request timed out")
	errAvatarType    = errors.New("avatar is not image/png")
	errAvatarSize    = errors.New("avatar is too large")
	errAvatarBytes   = errors.New("avatar bytes are not a PNG")
)

// Fetch reads the user's avatar from the CDN as PNG at 128 px (ADR 0018). The application checks the signature again,
// because the port does not promise it.
func (a *Adapter) Fetch(ctx context.Context, identity application.ExternalIdentity) (image []byte, err error) {
	if !snowflake.MatchString(identity.SubjectID) || !avatarHash.MatchString(identity.AvatarRef) {
		return nil, errAvatarRef
	}
	ctx, cancel := context.WithTimeout(ctx, a.avatarTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet,
		a.cdnURL+fmt.Sprintf(avatarPathFormat, identity.SubjectID, identity.AvatarRef, avatarSize), nil)
	if err != nil {
		return nil, errAvatarRequest
	}
	response, err := a.client.Do(request)
	if err != nil {
		return nil, requestError(err)
	}
	defer func() { err = errors.Join(err, response.Body.Close()) }()
	return readPicture(response)
}

// readPicture accepts only a 200 answer with a PNG type, PNG bytes and at most domain.MaxAvatarBytes.
func readPicture(response *http.Response) ([]byte, error) {
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("avatar status %d: %w", response.StatusCode, errAvatarRequest)
	}
	if mediaType, _, err := mime.ParseMediaType(response.Header.Get("Content-Type")); err != nil || mediaType != pngMediaType {
		return nil, errAvatarType
	}
	image, err := io.ReadAll(io.LimitReader(response.Body, domain.MaxAvatarBytes+1))
	switch {
	case err != nil:
		return nil, requestError(err)
	case len(image) > domain.MaxAvatarBytes:
		return nil, errAvatarSize
	case !domain.IsPNG(image):
		return nil, errAvatarBytes
	}
	return image, nil
}

// requestError drops the cause, because net/http errors carry the URL.
func requestError(err error) error {
	if errors.Is(err, context.DeadlineExceeded) {
		return errAvatarTimeout
	}
	return errAvatarRequest
}
