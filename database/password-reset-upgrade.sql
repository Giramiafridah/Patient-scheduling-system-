-- Apply once after importing patient_scheduling.sql and database/upgrade.sql.
-- Safe to re-run if this password-reset table already exists.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    ResetTokenID int(11) NOT NULL AUTO_INCREMENT,
    UserID int(11) NOT NULL,
    TokenHash char(64) NOT NULL,
    ExpiresAt datetime NOT NULL,
    CreatedAt timestamp NOT NULL DEFAULT current_timestamp(),
    PRIMARY KEY (ResetTokenID),
    UNIQUE KEY uq_password_reset_token_hash (TokenHash),
    KEY idx_password_reset_user_created (UserID, CreatedAt),
    CONSTRAINT password_reset_tokens_ibfk_user FOREIGN KEY (UserID) REFERENCES users (UserID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
