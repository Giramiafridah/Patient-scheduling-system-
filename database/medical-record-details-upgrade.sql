-- Apply once after medical-record-form-upgrade.sql to extend the visit form.
ALTER TABLE medical_records
    ADD COLUMN PatientContactAtVisit varchar(255) DEFAULT NULL AFTER PatientAgeAtVisit,
    ADD COLUMN MedicationDetails text DEFAULT NULL AFTER Treatment,
    ADD COLUMN NextAppointmentDate date DEFAULT NULL AFTER FollowUp,
    ADD COLUMN NextAppointmentReason text DEFAULT NULL AFTER NextAppointmentDate;

UPDATE medical_records m
JOIN patients p ON p.PatientID = m.PatientID
SET m.PatientContactAtVisit = COALESCE(m.PatientContactAtVisit, p.ContactInformation);
