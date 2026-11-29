-- Apply once after database/upgrade.sql.
-- Adds account activation controls and a last-seen timestamp for admin presence.
ALTER TABLE users
    ADD COLUMN IsActive tinyint(1) NOT NULL DEFAULT 1 AFTER ProviderID,
    ADD COLUMN LastActivityAt datetime DEFAULT NULL AFTER IsActive,
    ADD KEY idx_users_role_active (Role, IsActive),
    ADD KEY idx_users_last_activity (LastActivityAt);

ALTER TABLE providers
    ADD COLUMN IsActive tinyint(1) NOT NULL DEFAULT 1 AFTER ContactInformation;
