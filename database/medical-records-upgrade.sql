-- Apply once after the account-status and password-reset upgrades.
-- Clinical records are append-only and preserved while appointments/accounts exist.
CREATE TABLE IF NOT EXISTS medical_records (
    RecordID int(11) NOT NULL AUTO_INCREMENT,
    AppointmentID int(11) NOT NULL,
    PatientID int(11) NOT NULL,
    ProviderID int(11) NOT NULL,
    VisitDate datetime NOT NULL,
    Diagnosis text NOT NULL,
    Symptoms text DEFAULT NULL,
    Vitals text DEFAULT NULL,
    Treatment text DEFAULT NULL,
    FollowUp text DEFAULT NULL,
    ClinicalNotes text DEFAULT NULL,
    CreatedAt timestamp NOT NULL DEFAULT current_timestamp(),
    PRIMARY KEY (RecordID),
    KEY idx_medical_records_appointment (AppointmentID),
    KEY idx_medical_records_patient_visit (PatientID, VisitDate),
    KEY idx_medical_records_provider_visit (ProviderID, VisitDate),
    KEY idx_medical_records_created (CreatedAt),
    CONSTRAINT medical_records_ibfk_appointment FOREIGN KEY (AppointmentID) REFERENCES appointments (AppointmentID) ON DELETE RESTRICT,
    CONSTRAINT medical_records_ibfk_patient FOREIGN KEY (PatientID) REFERENCES patients (PatientID) ON DELETE RESTRICT,
    CONSTRAINT medical_records_ibfk_provider FOREIGN KEY (ProviderID) REFERENCES providers (ProviderID) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
