-- Apply once to add visit-time identity details to existing medical records.
ALTER TABLE medical_records
    ADD COLUMN PatientNameAtVisit varchar(101) DEFAULT NULL AFTER PatientID,
    ADD COLUMN PatientAgeAtVisit smallint(5) unsigned DEFAULT NULL AFTER PatientNameAtVisit,
    ADD COLUMN ProviderNameAtVisit varchar(100) DEFAULT NULL AFTER PatientAgeAtVisit,
    ADD COLUMN ProviderContactAtVisit varchar(255) DEFAULT NULL AFTER ProviderNameAtVisit;

UPDATE medical_records m
JOIN patients p ON p.PatientID = m.PatientID
JOIN providers pr ON pr.ProviderID = m.ProviderID
SET m.PatientNameAtVisit = COALESCE(m.PatientNameAtVisit, CONCAT(p.FirstName, ' ', p.LastName)),
    m.PatientAgeAtVisit = COALESCE(m.PatientAgeAtVisit, TIMESTAMPDIFF(YEAR, p.DateOfBirth, m.VisitDate)),
    m.ProviderNameAtVisit = COALESCE(m.ProviderNameAtVisit, pr.ProviderName),
    m.ProviderContactAtVisit = COALESCE(m.ProviderContactAtVisit, pr.ContactInformation);
