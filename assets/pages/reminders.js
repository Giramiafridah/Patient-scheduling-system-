window.FloraPages = window.FloraPages || {};

window.FloraPages.reminders = function (state) {
    const { escapeHtml, dateLabel, field, selectField, button } = window.FloraFunctions;
    const options = state.data.appointments.map((appointment) =>
        [appointment.AppointmentID, `#${appointment.AppointmentID} · ${appointment.PatientName} · ${appointment.ProviderName}`]);
    const canCreate = ["Administrator", "Patient"].includes(state.user.Role) && options.length;
    return `<div class="section-heading"><h2>Appointment reminders</h2><p>View recorded reminder delivery for your appointments.</p></div>
        ${canCreate ? `<section class="card form-card"><h3>Log a reminder</h3><form class="form-grid" data-action="create-reminder">
            ${selectField("appointmentId", "Appointment", options)}
            ${selectField("reminderType", "Reminder type", [["Email", "Email"], ["SMS", "SMS"], ["Phone", "Phone"]])}
            ${selectField("reminderStatus", "Delivery status", [["Scheduled", "Scheduled"], ["Sent", "Sent"], ["Delivered", "Delivered"], ["Failed", "Failed"]])}
            ${field("reminderDateTime", "Date and time", "datetime-local")}
            <div class="span-2"><button class="button primary" type="submit">Save reminder record</button></div>
        </form></section>` : ""}
        <div class="stack">${state.data.reminders.length ? state.data.reminders.map((reminder) => `<article class="card"><div class="card-heading"><div><h3>${escapeHtml(reminder.PatientName)} · ${escapeHtml(reminder.ReminderType)}</h3><p class="quiet">${escapeHtml(reminder.ProviderName)} · ${escapeHtml(dateLabel(reminder.ReminderDateTime))}</p></div><span class="status">${escapeHtml(reminder.ReminderStatus)}</span></div></article>`).join("") : `<div class="empty">No reminder records to display.</div>`}</div>
        <p class="helper">Reminder records do not send SMS, email, or phone calls.</p>`;
};
