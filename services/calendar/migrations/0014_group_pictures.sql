-- +goose Up
-- The one picture of a group (ADR 0031). The size limit mirrors domain.MaxImageBytes and the version is the hex SHA-256
-- of the image. The runtime role gets DML through default privileges (infra/postgres/init). A removed group takes its
-- picture with it. The bytes are not on groups, so a group read never carries them (ADR 0031 point 1).
CREATE TABLE group_pictures (
    group_id   uuid PRIMARY KEY REFERENCES groups (id) ON DELETE CASCADE,
    media_type text NOT NULL CONSTRAINT group_pictures_media_type_check CHECK (media_type IN ('image/png', 'image/jpeg', 'image/webp')),
    version    text NOT NULL CONSTRAINT group_pictures_version_check CHECK (version ~ '^[0-9a-f]{64}$'),
    image      bytea NOT NULL CONSTRAINT group_pictures_size_check CHECK (octet_length(image) BETWEEN 1 AND 524288)
);

-- +goose Down
-- Loses only the pictures; groups and lobbies are untouched and the frontend shows the square (ADR 0031 point 1).
DROP TABLE group_pictures;
