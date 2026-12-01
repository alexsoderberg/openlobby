-- +goose Up
-- The user's picture, taken at login (ADR 0018). The limit mirrors domain.MaxAvatarBytes. The runtime
-- role gets DML through the default privileges of infra/postgres/init; no sequence is used.
CREATE TABLE user_avatars (
    user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    image   bytea NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 65536)
);

-- +goose Down
-- Drops the stored pictures. Users see initials until their next login after the table is back.
DROP TABLE user_avatars;
