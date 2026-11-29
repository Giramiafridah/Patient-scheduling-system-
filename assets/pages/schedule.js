window.FloraPages = window.FloraPages || {};

window.FloraPages.schedule = function (state) {
    const { escapeHtml, dateLabel, field, selectField, button } = window.FloraFunctions;
    const appointments = state.data.appointments;
    const canBook = ["Administrator", "Patient"].includes(state.user.Role) &&
        (state.user.Role !== "Patient" || state.user.PatientID);

    const appointmentCard = (appointment) => {
        const isAdmin = state.user.Role === "Administrator";
        const isPatient = state.user.Role === "Patient";
        const canManage = Boolean(appointment.canManage);
        const statusActions = canManage && !isPatient
            ? ["Scheduled", "Confirmed", "Canceled", "Completed", "No-Show"].map((status) =>
                button(status, "status", "button small", `data-id="${escapeHtml(appointment.AppointmentID)}" data-status="${escapeHtml(status)}"`)).join("")
            : "";
        const patientActions = isPatient && canManage && !["Canceled", "Completed", "No-Show"].includes(appointment.Status)
            ? button("Cancel appointment", "status", "button danger small", `data-id="${escapeHtml(appointment.AppointmentID)}" data-status="Canceled"`) : "";
        const removeAction = isAdmin
            ? button("Delete", "delete-appointment", "button danger small", `data-id="${escapeHtml(appointment.AppointmentID)}"`) : "";
        return `<article class="card"><div class="card-heading"><div><h3>${escapeHtml(appointment.PatientName)}</h3><p class="quiet">${escapeHtml(appointment.ProviderName)} · ${escapeHtml(appointment.Specialty)}</p></div><span class="status">${escapeHtml(appointment.Status)}</span></div>
            <div class="appointment-meta"><span>${escapeHtml(dateLabel(appointment.AppointmentDateTime))}</span>${appointment.ReasonForVisit ? `<span>${escapeHtml(appointment.ReasonForVisit)}</span>` : ""}</div>
            ${statusActions || patientActions || removeAction ? `<div class="button-row">${statusActions}${patientActions}${removeAction}</div>` : ""}
        </article>`;
    };

    const form = canBook ? `<section class="card form-card"><h3>${state.user.Role === "Patient" ? "Book an appointment" : "Schedule an appointment"}</h3>
        <form class="form-grid" data-action="create-appointment">
            ${state.user.Role === "Administrator" ? selectField("patientId", "Patient", state.data.patients.map((patient) => [patient.PatientID, `${patient.FirstName} ${patient.LastName}`])) : ""}
            ${selectField("providerId", "Healthcare provider", state.data.providers.map((provider) => [provider.ProviderID, `${provider.ProviderName} · ${provider.Specialty}`]))}
            ${field("dateTime", "Date and time", "datetime-local")}
            <label class="field span-2">Reason for visit<textarea name="reason" maxlength="2000" placeholder="How can we help?"></textarea></label>
            <div class="span-2"><button class="button primary" type="submit">Book appointment</button></div>
        </form></section>` : "";

    return `<div class="section-heading"><h2>Appointment schedule</h2><p>Appointments available to your account.</p></div>
        <div class="stack">${appointments.length ? appointments.map(appointmentCard).join("") : `<div class="empty">No appointments to display yet.</div>`}${form}</div>`;
};
