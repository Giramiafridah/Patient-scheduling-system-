-- Run once after importing patient_scheduling.sql into the patient_scheduling database.
-- Adds the account links and fields used by the shared website and Android app.
ALTER TABLE users
    ADD COLUMN Email varchar(255) DEFAULT NULL AFTER Username,
    ADD COLUMN PatientID int(11) DEFAULT NULL AFTER Role,
    ADD COLUMN ProviderID int(11) DEFAULT NULL AFTER PatientID,
    ADD UNIQUE KEY uq_users_email (Email),
    ADD KEY idx_users_patient (PatientID),
    ADD KEY idx_users_provider (ProviderID),
    ADD CONSTRAINT users_ibfk_patient FOREIGN KEY (PatientID) REFERENCES patients (PatientID) ON DELETE SET NULL,
    ADD CONSTRAINT users_ibfk_provider FOREIGN KEY (ProviderID) REFERENCES providers (ProviderID) ON DELETE SET NULL;

ALTER TABLE appointments
    MODIFY COLUMN Status enum('Scheduled','Confirmed','Canceled','Completed','No-Show') DEFAULT 'Scheduled';

ALTER TABLE accesscontrol
    ADD COLUMN ExpiresAt datetime DEFAULT NULL AFTER AccessLevel;

CREATE TABLE api_tokens (
    TokenID int(11) NOT NULL AUTO_INCREMENT,
    UserID int(11) NOT NULL,
    TokenHash char(64) NOT NULL,
    ExpiresAt datetime NOT NULL,
    CreatedAt timestamp NOT NULL DEFAULT current_timestamp(),
    PRIMARY KEY (TokenID),
    UNIQUE KEY uq_api_tokens_hash (TokenHash),
    KEY idx_api_tokens_user (UserID),
    CONSTRAINT api_tokens_ibfk_user FOREIGN KEY (UserID) REFERENCES users (UserID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
