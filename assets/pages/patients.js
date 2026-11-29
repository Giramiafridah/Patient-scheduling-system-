window.FloraPages = window.FloraPages || {};

window.FloraPages.patients = function (state) {
    const { escapeHtml, field, selectField, button } = window.FloraFunctions;
    const isAdmin = state.user.Role === "Administrator";
    const patients = state.data.patients;
    return `<div class="section-heading"><h2>${isAdmin ? "Patients" : "My profile"}</h2><p>${isAdmin ? "Manage patient profiles and optional portal accounts." : "Your patient profile linked to this account."}</p></div>
        <div class="stack">${patients.length ? patients.map((patient) => `<article class="card">
            <div class="card-heading"><div><h3>${escapeHtml(patient.FirstName)} ${escapeHtml(patient.LastName)}</h3><p class="quiet">Born ${escapeHtml(patient.DateOfBirth)} · ${escapeHtml(patient.Gender)}</p></div>
            ${isAdmin ? `<div class="button-row">${button(state.editingPatientId === Number(patient.PatientID) ? "Close" : "Edit", "edit-patient", "button small", `data-id="${escapeHtml(patient.PatientID)}"`)}${button("Delete", "delete-patient", "button danger small", `data-id="${escapeHtml(patient.PatientID)}"`)}</div>` : ""}</div>
            <p class="subtle-text">${escapeHtml(patient.ContactInformation)}</p>
        </article>`).join("") : `<div class="empty">No patient profile is linked to this account.</div>`}
        ${isAdmin ? `<section class="card form-card"><h3>Add a patient</h3><form class="form-grid" data-action="create-patient">
            ${field("firstName", "First name", "text", true, 'maxlength="50"')}
            ${field("lastName", "Last name", "text", true, 'maxlength="50"')}
            ${field("dateOfBirth", "Date of birth", "date")}
            ${selectField("gender", "Gender", [["Female", "Female"], ["Male", "Male"], ["Other", "Other"], ["Prefer not to say", "Prefer not to say"]])}
            ${field("contactInformation", "Contact information", "text", true, 'maxlength="255"')}
            ${field("username", "Username", "text", false, 'maxlength="50"')}
            ${field("email", "Email", "email", false)}
            ${field("password", "Initial password (10+ characters)", "password", false, 'minlength="10"')}
            <div class="span-2"><button class="button primary" type="submit">Add patient</button></div>
        </form></section>` : ""}</div>`;
};
