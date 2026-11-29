window.FloraPages = window.FloraPages || {};

window.FloraPages.medicalRecords = function (state) {
    const { escapeHtml, dateLabel, field, textAreaField } = window.FloraFunctions;
    const records = state.data.medicalRecords || [];
    const recordMarkup = records.map((record) => `<article class="record-card">
        <h3>${escapeHtml(record.PatientName)}</h3>
        <p class="quiet">Visit date: ${escapeHtml(dateLabel(record.VisitDate))}</p>
        <p class="quiet">Attending doctor: ${escapeHtml(record.ProviderName)}</p>
        <p class="record-detail"><strong>Medical condition:</strong> ${escapeHtml(record.Diagnosis)}</p>
        ${record.Treatment ? `<p class="record-detail"><strong>Treatment:</strong> ${escapeHtml(record.Treatment)}</p>` : ""}
        ${record.MedicationDetails ? `<p class="record-detail"><strong>Medication:</strong> ${escapeHtml(record.MedicationDetails)}</p>` : ""}
        ${record.FollowUp ? `<p class="record-detail"><strong>Follow-up:</strong> ${escapeHtml(record.FollowUp)}</p>` : ""}
    </article>`).join("");

    const completedAppointments = state.user.Role === "Healthcare Provider"
        ? state.data.appointments.filter((appointment) =>
            Number(appointment.ProviderID) === Number(state.user.ProviderID) &&
            appointment.Status === "Completed")
        : [];
    const savedIds = new Set(records.map((record) => Number(record.AppointmentID)));
    const entryAppointments = completedAppointments.filter((appointment) => !savedIds.has(Number(appointment.AppointmentID)));
    const formMarkup = entryAppointments.map((appointment) => `<section class="medical-form"><h3>${escapeHtml(appointment.PatientName)}</h3>
        <form class="form-grid" data-action="create-medical-record">
            <input type="hidden" name="appointmentId" value="${escapeHtml(appointment.AppointmentID)}">
            ${textAreaField("diagnosis", "Medical condition / diagnosis", true, 'maxlength="4000"')}
            ${textAreaField("treatment", "What was done / treatment", true, 'maxlength="4000"')}
            ${textAreaField("medicationDetails", "Medication details", false, 'maxlength="4000"')}
            ${textAreaField("symptoms", "Symptoms", false, 'maxlength="4000"')}
            ${textAreaField("vitals", "Vitals", false, 'maxlength="2000"')}
            ${textAreaField("followUp", "Follow-up instructions", false, 'maxlength="4000"')}
            ${field("nextAppointmentDate", "Next appointment date", "date", false)}
            ${textAreaField("nextAppointmentReason", "Reason for next appointment", false, 'maxlength="4000"')}
            ${textAreaField("clinicalNotes", "Clinical notes", false, 'maxlength="10000"')}
            <div class="span-2"><button class="button primary" type="submit">Save medical record</button></div>
        </form></section>`).join("");

    return `<div class="section-heading"><h2>Medical records</h2><p>${state.user.Role === "Patient" ? "Read-only visit records added for you." : "Create and review visit records."}</p></div>
        ${formMarkup}<div class="stack">${recordMarkup || `<div class="empty">No medical records to display.</div>`}</div>`;
};
