const app = document.querySelector("#app");
const statuses = ["Scheduled", "Confirmed", "Canceled", "Completed", "No-Show"];
const resetParams = new URLSearchParams(location.search);
const resetTokenFromUrl = resetParams.get("reset") || "";
const validResetTokenFromUrl = /^[a-f0-9]{64}$/i.test(resetTokenFromUrl);
const authPageViews = { login: "login", register: "register", "forgot-password": "forgot", "reset-password": "reset" };
const authViewPages = { login: "login", register: "register", forgot: "forgot-password", reset: "reset-password" };
const tabSlugs = {
    "Schedule": "schedule",
    "Patients": "patients",
    "My Profile": "my-profile",
    "Providers": "providers",
    "Accounts": "accounts",
    "Access": "access",
    "Reminders": "reminders",
    "Medical Records": "medical-records",
    "Reports": "reports",
    "Audit Log": "audit-log",
};
const tabNames = Object.fromEntries(Object.entries(tabSlugs).map(([name, slug]) => [slug, name]));
const initialAuthPage = resetParams.get("page") || "";
const initialTab = tabNames[resetParams.get("tab")] || "Schedule";
const today = new Date();
const state = { csrf: "", user: null, data: null, tab: initialTab, notice: "", error: false, authView: validResetTokenFromUrl ? "reset" : authPageViews[initialAuthPage] || "login", resetToken: validResetTokenFromUrl ? resetTokenFromUrl : "", editingPatientId: 0, editingProviderId: 0, reportPeriod: "weekly", reportAnchor: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`, reportData: null };

function navigateAuth(view, replace = false) {
    state.authView = view;
    if (view !== "reset") state.resetToken = "";
    const url = new URL(location.href);
    url.searchParams.set("page", authViewPages[view]);
    url.searchParams.delete("tab");
    if (view === "reset" && state.resetToken) {
        url.searchParams.set("reset", state.resetToken);
    } else {
        url.searchParams.delete("reset");
    }
    window.history[replace ? "replaceState" : "pushState"]({}, "", `${url.pathname}${url.search}${url.hash}`);
}

function restoreAuthFromUrl() {
    const params = new URLSearchParams(location.search);
    const token = params.get("reset") || "";
    state.resetToken = /^[a-f0-9]{64}$/i.test(token) ? token : "";
    state.authView = state.resetToken ? "reset" : authPageViews[params.get("page")] || "login";
}

function restoreTabFromUrl() {
    if (!state.user) return;
    state.tab = tabNames[new URLSearchParams(location.search).get("tab")] || tabsForRole()[0];
}

function navigateTab(tab, replace = false) {
    state.tab = tab;
    const url = new URL(location.href);
    url.searchParams.delete("page");
    url.searchParams.delete("reset");
    url.searchParams.set("tab", tabSlugs[tab] || "schedule");
    window.history[replace ? "replaceState" : "pushState"]({}, "", `${url.pathname}${url.search}${url.hash}`);
    state.notice = "";
    render();
}

function syncWorkspaceUrl(replace = true) {
    if (!state.user) return;
    const allowedTabs = tabsForRole();
    if (!allowedTabs.includes(state.tab)) state.tab = allowedTabs[0];
    const url = new URL(location.href);
    url.searchParams.delete("page");
    url.searchParams.delete("reset");
    url.searchParams.set("tab", tabSlugs[state.tab] || "schedule");
    window.history[replace ? "replaceState" : "pushState"]({}, "", `${url.pathname}${url.search}${url.hash}`);
}

window.addEventListener("popstate", () => {
    if (!state.user) {
        restoreAuthFromUrl();
        render();
    } else {
        restoreTabFromUrl();
        state.notice = "";
        render();
    }
});

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
}

window.FloraFunctions = window.FloraFunctions || {};

function dateLabel(value) {
    if (!value) return "Not set";
    const date = new Date(String(value).replace(" ", "T"));
    return Number.isNaN(date.getTime()) ? escapeHtml(value) : date.toLocaleString();
}

function field(name, label, type = "text", required = true, extra = "") {
    const input = `<input name="${escapeHtml(name)}" type="${type}" ${required ? "required" : ""} ${extra}>`;
    if (type !== "password") {
        return `<label class="field">${escapeHtml(label)}${input}</label>`;
    }
    return `<label class="field">${escapeHtml(label)}<span class="password-control">${input}<button type="button" class="password-toggle" data-action="toggle-password" aria-label="Show password" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle><path class="password-eye-slash" d="m4 4 16 16"></path></svg></button></span></label>`;
}

function textAreaField(name, label, required = false, extra = "") {
    return `<label class="field">${escapeHtml(label)}<textarea name="${escapeHtml(name)}" ${required ? "required" : ""} ${extra}></textarea></label>`;
}

function selectField(name, label, options, required = true) {
    const optionMarkup = options.map((option) => {
        if (typeof option === "string") return option;
        const [value, text] = option;
        return `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`;
    }).join("");
    return `<label class="field">${escapeHtml(label)}<select name="${escapeHtml(name)}" ${required ? "required" : ""}>${optionMarkup}</select></label>`;
}

function button(text, action, className = "button subtle", extra = "") {
    return `<button type="button" class="${className}" data-action="${escapeHtml(action)}" ${extra}>${escapeHtml(text)}</button>`;
}

Object.assign(window.FloraFunctions, { escapeHtml, dateLabel, field, textAreaField, selectField, button });

async function request(action, payload, query = {}) {
    const headers = {};
    const options = { method: payload === undefined ? "GET" : "POST", credentials: "same-origin", headers };
    if (payload !== undefined) {
        headers["Content-Type"] = "application/json";
        headers["X-CSRF-Token"] = state.csrf;
        options.body = JSON.stringify(payload);
    }
    let response;
    try {
        const params = new URLSearchParams({ action, ...query });
        response = await fetch(`api.php?${params.toString()}`, options);
    } catch {
        throw new Error(`Could not reach ${new URL("api.php", location.href).href}. Open the website through XAMPP (http://localhost/patient%20system/), make sure Apache is running, and do not open index.php as a local file.`);
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
    if (result.csrf) state.csrf = result.csrf;
    if (result.dashboard) {
        state.data = result.dashboard;
        state.user = result.dashboard.user;
        state.csrf = result.dashboard.csrf || state.csrf;
    }
    return result;
}

function notice(message, error = false) {
    state.notice = message;
    state.error = error;
    render();
    if (message) {
        window.clearTimeout(notice.timer);
        notice.timer = window.setTimeout(() => {
            state.notice = "";
            render();
        }, 4500);
    }
}

async function loadReport() {
    try {
        state.notice = "";
        state.reportData = await request("reports", undefined, {
            period: state.reportPeriod,
            anchor: state.reportAnchor,
        });
        render();
    } catch (error) {
        notice(error.message || "The report could not be generated.", true);
    }
}

async function downloadReport() {
    try {
        const params = new URLSearchParams({
            action: "reports-csv",
            period: state.reportPeriod,
            anchor: state.reportAnchor,
        });
        const response = await fetch(`api.php?${params.toString()}`, { credentials: "same-origin" });
        if (!response.ok) {
            const result = await response.json();
            throw new Error(result.error || `Request failed (${response.status}).`);
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `care-report-${state.reportPeriod}-${state.reportData.startDate}.csv`;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
        notice(error.message || "The CSV report could not be downloaded.", true);
    }
}

function tabsForRole() {
    if (state.user.Role === "Administrator") return ["Schedule", "Patients", "Providers", "Accounts", "Access", "Reminders", "Reports", "Audit Log"];
    if (state.user.Role === "Healthcare Provider") return ["Schedule", "Medical Records", "Reminders"];
    return ["Schedule", "My Profile", "Medical Records", "Providers", "Reminders"];
}

function renderBrand(extraClass = "") {
    return `<div class="brand ${extraClass}"><span class="brand-logo-crop"><img src="assets/floridah-healthcare-logo.png" alt=""></span><div class="brand-copy"><strong>Floridah</strong><span>Healthcare</span><small class="brand-tagline">Your health is our priority</small></div></div>`;
}

function renderAuth() {
    const register = state.authView === "register";
    const forgot = state.authView === "forgot";
    const reset = state.authView === "reset";
    const action = register ? "register" : forgot ? "forgot-password" : reset ? "reset-password" : "login";
    let fields;
    if (register) {
        fields = `<div class="form-grid">
            ${field("firstName", "First name", "text", true, 'maxlength="50"')}
            ${field("lastName", "Last name", "text", true, 'maxlength="50"')}
            ${field("email", "Email address", "email", true, 'autocomplete="email"')}
            ${field("username", "Username", "text", true, 'maxlength="50" autocomplete="username"')}
            ${field("dateOfBirth", "Date of birth", "date")}
            ${selectField("gender", "Gender", [["Female", "Female"], ["Male", "Male"], ["Other", "Other"], ["Prefer not to say", "Prefer not to say"]])}
            ${field("contactInformation", "Phone or contact details", "text", true, 'maxlength="255"')}
            ${field("password", "Password (at least 10 characters)", "password", true, 'minlength="10" autocomplete="new-password"')}
        </div>`;
    } else if (forgot) {
        fields = field("email", "Email address", "email", true, 'autocomplete="email"');
    } else if (reset) {
        fields = `${field("email", "Email address", "email", true, 'autocomplete="email"')}
            ${field("token", "Reset token", "text", true, `value="${escapeHtml(state.resetToken)}" maxlength="64" autocomplete="one-time-code" autocapitalize="off" spellcheck="false"`)}
            ${field("newPassword", "New password (at least 10 characters)", "password", true, 'minlength="10" autocomplete="new-password"')}
            ${field("confirmPassword", "Confirm new password", "password", true, 'minlength="10" autocomplete="new-password"')}`;
    } else {
        fields = `${field("identifier", "Email address or username", "text", true, 'autocomplete="username"')}
            ${field("password", "Password", "password", true, 'autocomplete="current-password"')}`;
    }
    const title = register ? "Create your account" : forgot ? "Forgot password?" : reset ? "Choose a new password" : "Welcome back";
    const description = register ? "Create a secure account to manage your appointments."
        : forgot ? "Enter the email address on your account and we’ll send a secure reset link."
            : reset ? "Choose a new password to secure your account."
                : "Sign in to manage your care and appointments.";
    return `<main class="login-wrap">
        ${renderBrand("login-brand")}
        <div class="eyebrow">Patient portal</div>
        <div class="section-heading"><h2>${title}</h2><p>${description}</p></div>
        <form class="login-form" data-action="${action}">
            ${fields}
            <button class="button primary block" type="submit">${register ? "Create account" : forgot ? "Send reset link" : reset ? "Reset password" : "Sign in"}</button>
        </form>
        <div class="login-links">
            ${!register && !forgot && !reset ? `<button class="link-button" type="button" data-action="forgot">Forgot password?</button>` : ""}
            ${forgot ? `<button class="link-button" type="button" data-action="enter-reset">I have a reset token</button>` : ""}
            <button class="link-button" type="button" data-action="${register || forgot || reset ? "show-login" : "toggle-auth"}">${register || forgot || reset ? "Back to sign in" : "New to the patient portal? Create an account"}</button>
        </div>
    </main>`;
}

function renderStats() {
    const counts = state.data.counts;
    if (state.user.Role === "Patient") {
        return `<div class="stats">
            <div class="stat"><strong>${escapeHtml(counts.patients)}</strong><span>Total patients</span></div>
            <div class="stat"><strong>${escapeHtml(counts.activeProviders)}</strong><span>Available providers</span></div>
            <div class="stat"><strong>${escapeHtml(counts.upcoming)}</strong><span>My upcoming</span></div>
            <div class="stat"><strong>${escapeHtml(state.data.medicalRecords?.length || 0)}</strong><span>Medical records</span></div>
        </div>`;
    }
    const active = state.user.Role === "Administrator"
        ? `<div class="stat"><strong>${escapeHtml(counts.activeAccounts)}</strong><span>Active now</span></div>`
        : `<div class="stat"><strong>${escapeHtml(counts.activeProviders)}</strong><span>Available providers</span></div>`;
    return `<div class="stats">
        <div class="stat"><strong>${escapeHtml(counts.patients)}</strong><span>Patients</span></div>
        <div class="stat"><strong>${escapeHtml(counts.providers)}</strong><span>Providers</span></div>
        ${active}
        <div class="stat"><strong>${escapeHtml(counts.upcoming)}</strong><span>Upcoming</span></div>
    </div>`;
}

function appointmentForm() {
    const patientOptions = state.data.patients.map((patient) => [
        patient.PatientID,
        `${patient.FirstName} ${patient.LastName}`
    ]);
    const providerOptions = state.data.providers.map((provider) => [
        provider.ProviderID,
        `${provider.ProviderName} · ${provider.Specialty}`
    ]);
    return `<section class="card form-card">
        <h3>${state.user.Role === "Patient" ? "Book an appointment" : "Schedule an appointment"}</h3>
        <form class="form-grid" data-action="create-appointment">
            ${state.user.Role === "Administrator" ? selectField("patientId", "Patient", patientOptions) : ""}
            ${selectField("providerId", "Healthcare provider", providerOptions)}
            ${field("dateTime", "Date and time", "datetime-local")}
            <label class="field span-2">Reason for visit<textarea name="reason" maxlength="2000" placeholder="How can we help?"></textarea></label>
            <div class="span-2"><button class="button primary" type="submit">Book appointment</button></div>
        </form>
    </section>`;
}

function rescheduleForm(appointment) {
    const current = String(appointment.AppointmentDateTime).replace(" ", "T").slice(0, 16);
    const providers = state.data.providers.map((provider) => `<option value="${escapeHtml(provider.ProviderID)}" ${Number(provider.ProviderID) === Number(appointment.ProviderID) ? "selected" : ""}>${escapeHtml(`${provider.ProviderName} · ${provider.Specialty}`)}</option>`);
    return `<form class="edit-panel form-grid" data-action="reschedule-appointment">
        <input type="hidden" name="appointmentId" value="${escapeHtml(appointment.AppointmentID)}">
        ${selectField("providerId", "Provider", providers)}
        ${field("dateTime", "New date and time", "datetime-local", true, `value="${escapeHtml(current)}"`)}
        <div class="span-2"><button class="button" type="submit">Move appointment</button></div>
    </form>`;
}

function renderMedicalRecord(record) {
    const details = [
        ["Symptoms", record.Symptoms],
        ["Vitals", record.Vitals],
        ["What was done / treatment", record.Treatment],
        ["Medication details", record.MedicationDetails],
        ["Follow-up instructions", record.FollowUp],
        ["Next appointment", record.NextAppointmentDate
            ? `${record.NextAppointmentDate}${record.NextAppointmentReason ? ` - ${record.NextAppointmentReason}` : ""}`
            : null],
        ["Clinical notes", record.ClinicalNotes],
    ].filter(([, value]) => value);
    return `<article class="record-card">
        <div class="medical-form-brand"><img src="assets/floridah-healthcare-logo.png" alt=""><div><strong>Floridah Healthcare</strong><span class="medical-form-slogan">Your health is our priority</span><span class="medical-form-label">Patient medical record</span></div></div>
        <h3>${escapeHtml(record.PatientName)}</h3>
        <p class="quiet">${record.PatientAgeAtVisit !== null ? `Age at visit: ${escapeHtml(record.PatientAgeAtVisit)} years · ` : ""}Visit date: ${escapeHtml(dateLabel(record.VisitDate))}</p>
        ${record.PatientContactAtVisit ? `<p class="quiet">Patient contact: ${escapeHtml(record.PatientContactAtVisit)}</p>` : ""}
        <p class="quiet">Attending doctor: ${escapeHtml(record.ProviderName)}${record.ProviderContact ? ` · ${escapeHtml(record.ProviderContact)}` : ""}</p>
        <p class="record-detail"><strong>Medical condition:</strong> ${escapeHtml(record.Diagnosis)}</p>
        ${details.map(([label, value]) => `<p class="record-detail"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`).join("")}
    </article>`;
}

function providerRecordForm(appointment) {
    return `<section class="medical-form">
        <header class="medical-form-brand"><img src="assets/floridah-healthcare-logo.png" alt=""><div><strong>Floridah Healthcare</strong><span class="medical-form-slogan">Your health is our priority</span><span class="medical-form-label">Patient medical record</span></div></header>
        <div class="medical-form-meta">
            <div><span>Patient</span><strong>${escapeHtml(appointment.PatientName)}</strong></div>
            <div><span>Age</span><strong>${appointment.PatientAgeAtVisit === null ? "Not available" : `${escapeHtml(appointment.PatientAgeAtVisit)} years`}</strong></div>
            <div><span>Date of visit</span><strong>${escapeHtml(dateLabel(appointment.AppointmentDateTime))}</strong></div>
            <div><span>Attending doctor</span><strong>${escapeHtml(appointment.ProviderName)}</strong></div>
            <div class="span-2"><span>Doctor contact</span><strong>${escapeHtml(appointment.ProviderContactAtVisit || "Not available")}</strong></div>
        </div>
        <p class="helper">If follow-up is planned, enter both the next appointment date and reason; otherwise leave both blank.</p>
        <form class="form-grid" data-action="create-medical-record">
            <input type="hidden" name="appointmentId" value="${escapeHtml(appointment.AppointmentID)}">
            <div class="span-2">${field("patientContact", "Patient contact at visit", "text", false, `maxlength="255" value="${escapeHtml(appointment.PatientContactAtVisit || "")}" placeholder="Phone or other contact"`)}<span class="helper">Confirm or update the contact to save with this visit record.</span></div>
            ${textAreaField("diagnosis", "Medical condition / diagnosis", true, 'maxlength="4000"')}
            ${textAreaField("treatment", "What was done / treatment", true, 'maxlength="4000"')}
            ${textAreaField("medicationDetails", "Medication details (name, dose, route, frequency, duration)", false, 'maxlength="4000" placeholder="Include medication instructions, or state that none was prescribed."')}
            ${textAreaField("symptoms", "Symptoms", false, 'maxlength="4000"')}
            ${textAreaField("vitals", "Vitals", false, 'maxlength="2000"')}
            ${textAreaField("followUp", "Follow-up instructions", false, 'maxlength="4000"')}
            ${field("nextAppointmentDate", "Next appointment date (optional)", "date", false)}
            ${textAreaField("nextAppointmentReason", "Reason for next appointment", false, 'maxlength="4000" placeholder="Leave both next appointment fields blank if no follow-up is planned."')}
            ${textAreaField("clinicalNotes", "Clinical notes", false, 'maxlength="10000"')}
            <div class="span-2"><button class="button primary" type="submit">Save medical record</button></div>
        </form>
    </section>`;
}

function renderAppointment(appointment) {
    const isAdmin = state.user.Role === "Administrator";
    const isPatient = state.user.Role === "Patient";
    const canManage = Boolean(appointment.canManage);
    const statusActions = canManage && !isPatient
        ? statuses.map((status) => button(status, "status", "button small", `data-id="${escapeHtml(appointment.AppointmentID)}" data-status="${escapeHtml(status)}"`)).join("")
        : "";
    const patientActions = isPatient && canManage && !["Canceled", "Completed", "No-Show"].includes(appointment.Status)
        ? button("Cancel appointment", "status", "button danger small", `data-id="${escapeHtml(appointment.AppointmentID)}" data-status="Canceled"`)
        : "";
    const removeAction = isAdmin ? button("Delete", "delete-appointment", "button danger small", `data-id="${escapeHtml(appointment.AppointmentID)}"`) : "";
    return `<article class="card">
        <div class="card-heading"><div><h3>${escapeHtml(appointment.PatientName)}</h3><p class="quiet">${escapeHtml(appointment.ProviderName)} · ${escapeHtml(appointment.Specialty)}</p></div><span class="status">${escapeHtml(appointment.Status)}</span></div>
        <div class="appointment-meta"><span>${escapeHtml(dateLabel(appointment.AppointmentDateTime))}</span>${appointment.ReasonForVisit ? `<span>${escapeHtml(appointment.ReasonForVisit)}</span>` : ""}</div>
        ${statusActions || patientActions || removeAction ? `<div class="button-row">${statusActions}${patientActions}${removeAction}</div>` : ""}
        ${canManage && !["Canceled", "Completed", "No-Show"].includes(appointment.Status) ? `<hr class="card-divider"><h3>Reschedule</h3>${rescheduleForm(appointment)}` : ""}
    </article>`;
}

function renderSchedule() {
    const appointments = state.data.appointments;
    const canBook = ["Administrator", "Patient"].includes(state.user.Role)
        && (state.user.Role !== "Patient" || state.user.PatientID);
    return `<div class="section-heading"><h2>Appointment schedule</h2><p>Appointments available to your account.</p></div>
        <div class="stack">${appointments.length ? appointments.map(renderAppointment).join("") : `<div class="empty">No appointments to display yet.</div>`}
        ${canBook ? appointmentForm() : ""}</div>`;
}

function patientEditForm(patient) {
    return `<form class="form-grid" data-action="update-patient">
        <input type="hidden" name="patientId" value="${escapeHtml(patient.PatientID)}">
        ${field("firstName", "First name", "text", true, `value="${escapeHtml(patient.FirstName)}" maxlength="50"`)}
        ${field("lastName", "Last name", "text", true, `value="${escapeHtml(patient.LastName)}" maxlength="50"`)}
        ${field("dateOfBirth", "Date of birth", "date", true, `value="${escapeHtml(patient.DateOfBirth)}"`)}
        ${selectField("gender", "Gender", [["Female", "Female"], ["Male", "Male"], ["Other", "Other"], ["Prefer not to say", "Prefer not to say"]].map(([value, label]) => `<option value="${escapeHtml(value)}" ${patient.Gender === value ? "selected" : ""}>${escapeHtml(label)}</option>`).join(""))}
        ${field("contactInformation", "Contact information", "text", true, `value="${escapeHtml(patient.ContactInformation)}" maxlength="255"`)}
        <div class="span-2"><button class="button primary" type="submit">Save patient</button></div>
    </form>`;
}

function renderPatients() {
    const isAdmin = state.user.Role === "Administrator";
    const patients = state.data.patients;
    return `<div class="section-heading"><h2>${isAdmin ? "Patients" : "My profile"}</h2><p>${isAdmin ? "Manage patient profiles and optional portal accounts." : "Your patient profile linked to this account."}</p></div>
        <div class="stack">
        ${patients.length ? patients.map((patient) => `<article class="card">
            <div class="card-heading"><div><h3>${escapeHtml(patient.FirstName)} ${escapeHtml(patient.LastName)}</h3><p class="quiet">Born ${escapeHtml(patient.DateOfBirth)} · ${escapeHtml(patient.Gender)}</p></div>
                ${isAdmin ? `<div class="button-row">${button(state.editingPatientId === Number(patient.PatientID) ? "Close" : "Edit", "edit-patient", "button small", `data-id="${escapeHtml(patient.PatientID)}"`)}${button("Delete", "delete-patient", "button danger small", `data-id="${escapeHtml(patient.PatientID)}"`)}</div>` : ""}
            </div>
            <p class="subtle-text">${escapeHtml(patient.ContactInformation)}</p>
            ${isAdmin && state.editingPatientId === Number(patient.PatientID) ? `<hr class="card-divider">${patientEditForm(patient)}` : ""}
        </article>`).join("") : `<div class="empty">No patient profile is linked to this account.</div>`}
        ${isAdmin ? `<section class="card form-card"><h3>Add a patient</h3><form class="form-grid" data-action="create-patient">
            ${field("firstName", "First name", "text", true, 'maxlength="50"')}
            ${field("lastName", "Last name", "text", true, 'maxlength="50"')}
            ${field("dateOfBirth", "Date of birth", "date")}
            ${selectField("gender", "Gender", [["Female", "Female"], ["Male", "Male"], ["Other", "Other"], ["Prefer not to say", "Prefer not to say"]])}
            ${field("contactInformation", "Contact information", "text", true, 'maxlength="255"')}
            <div class="span-2"><p class="helper">Optionally create sign-in credentials for this patient.</p></div>
            ${field("username", "Username", "text", false, 'maxlength="50"')}
            ${field("email", "Email", "email", false)}
            ${field("password", "Initial password (10+ characters)", "password", false, 'minlength="10"')}
            <div class="span-2"><button class="button primary" type="submit">Add patient</button></div>
        </form></section>` : ""}
        </div>`;
}

function providerEditForm(provider) {
    return `<form class="form-grid" data-action="update-provider">
        <input type="hidden" name="providerId" value="${escapeHtml(provider.ProviderID)}">
        ${field("providerName", "Provider name", "text", true, `value="${escapeHtml(provider.ProviderName)}" maxlength="100"`)}
        ${field("specialty", "Specialty", "text", true, `value="${escapeHtml(provider.Specialty)}" maxlength="100"`)}
        ${field("contactInformation", "Contact information", "text", true, `value="${escapeHtml(provider.ContactInformation)}" maxlength="255"`)}
        <div class="span-2"><button class="button primary" type="submit">Save provider</button></div>
    </form>`;
}

function renderProviders() {
    if (state.user.Role !== "Administrator") {
        return `<div class="section-heading"><h2>Service providers</h2><p>Available providers and specialties for your appointment.</p></div>
            <div class="stack">${state.data.providers.length ? state.data.providers.map((provider) => `<article class="card">
                <h3>${escapeHtml(provider.ProviderName)}</h3>
                <p class="quiet">${escapeHtml(provider.Specialty)}</p>
                <p class="subtle-text">${escapeHtml(provider.ContactInformation)}</p>
            </article>`).join("") : `<div class="empty">No active providers are available right now.</div>`}</div>`;
    }
    return `<div class="section-heading"><h2>Providers</h2><p>Manage healthcare providers and, if needed, their sign-in accounts.</p></div>
        <div class="stack">
        ${state.data.providers.length ? state.data.providers.map((provider) => `<article class="card">
            <div class="card-heading"><div><h3>${escapeHtml(provider.ProviderName)}</h3><p class="quiet">${escapeHtml(provider.Specialty)} · ${escapeHtml(provider.ContactInformation)}</p><span class="status">${Number(provider.IsActive) ? "Active" : "Inactive"}</span></div>
                <div class="button-row">${button(Number(provider.IsActive) ? "Deactivate" : "Activate", "provider-status", Number(provider.IsActive) ? "button danger small" : "button subtle small", `data-id="${escapeHtml(provider.ProviderID)}" data-active="${Number(provider.IsActive) ? "0" : "1"}`)}${button(state.editingProviderId === Number(provider.ProviderID) ? "Close" : "Edit", "edit-provider", "button small", `data-id="${escapeHtml(provider.ProviderID)}"`)}${button("Delete", "delete-provider", "button danger small", `data-id="${escapeHtml(provider.ProviderID)}"`)}</div>
            </div>
            ${state.editingProviderId === Number(provider.ProviderID) ? `<hr class="card-divider">${providerEditForm(provider)}` : ""}
        </article>`).join("") : `<div class="empty">No providers have been added.</div>`}
        <section class="card form-card"><h3>Add a provider</h3><form class="form-grid" data-action="create-provider">
            ${field("providerName", "Provider name", "text", true, 'maxlength="100"')}
            ${field("specialty", "Specialty", "text", true, 'maxlength="100"')}
            ${field("contactInformation", "Contact information", "text", true, 'maxlength="255"')}
            <div class="span-2"><p class="helper">Optionally create a healthcare-provider sign-in account.</p></div>
            ${field("username", "Username", "text", false, 'maxlength="50"')}
            ${field("email", "Email", "email", false)}
            ${field("password", "Initial password (10+ characters)", "password", false, 'minlength="10"')}
            <div class="span-2"><button class="button primary" type="submit">Add provider</button></div>
        </form></section></div>`;
}

function renderAccounts() {
    const accounts = state.data.accounts || [];
    return `<div class="section-heading"><h2>Accounts</h2><p>Manage patient and provider access, and create additional administrator accounts.</p></div>
        <div class="stack">
        <section class="card form-card"><h3>Add another administrator</h3>
            <form class="form-grid" data-action="create-admin">
                ${field("username", "Username", "text", true, 'maxlength="50"')}
                ${field("email", "Email", "email", true, 'maxlength="255"')}
                ${field("password", "Initial password (10+ characters)", "password", true, 'minlength="10"')}
                ${field("confirmPassword", "Confirm initial password", "password", true, 'minlength="10"')}
                <div class="span-2"><button class="button primary" type="submit">Add administrator</button></div>
            </form>
        </section>
        ${accounts.length ? accounts.map((account) => `<article class="card">
            <div class="card-heading"><div><h3>${escapeHtml(account.DisplayName || account.Username)}</h3>
                <p class="quiet">${escapeHtml(account.Role)} · ${escapeHtml(account.Username)}${account.Email ? ` · ${escapeHtml(account.Email)}` : ""}</p>
                <span class="status">${Number(account.IsActive) ? Number(account.IsOnline) ? "Active now" : "Enabled · away" : "Deactivated"}</span>
                ${account.LastActivityAt ? `<p class="subtle-text">Last seen ${escapeHtml(dateLabel(account.LastActivityAt))}</p>` : `<p class="subtle-text">No sign-in recorded yet</p>`}
            </div>${account.Role === "Administrator" ? "" : button(Number(account.IsActive) ? "Deactivate" : "Reactivate", "account-status", Number(account.IsActive) ? "button danger" : "button primary", `data-id="${escapeHtml(account.UserID)}" data-active="${Number(account.IsActive) ? "0" : "1"}`)}</div>
        </article>`).join("") : `<div class="empty">No accounts have been created yet.</div>`}
        </div>`;
}

function renderAccess() {
    const appointments = state.data.appointments;
    const accounts = state.data.providerAccounts;
    return `<div class="section-heading"><h2>Appointment access</h2><p>Grant or revoke provider access to specific appointments. Expiry is optional.</p></div>
        <div class="stack">
        <section class="card form-card"><h3>Grant or update access</h3>
            ${accounts.length && appointments.length ? `<form class="form-grid" data-action="grant-access">
                ${selectField("userId", "Provider account", accounts.map((account) => [account.UserID, `${account.ProviderName || account.Username} · ${account.Username}`]))}
                ${selectField("appointmentId", "Appointment", appointments.map((item) => [item.AppointmentID, `#${item.AppointmentID} · ${item.PatientName} · ${item.ProviderName}`]))}
                ${selectField("accessLevel", "Access level", [["Read-Only", "Read-Only"], ["Read-Write", "Read-Write"], ["No Access", "No Access"]])}
                ${selectField("expiresIn", "Grant duration", [["0", "All time"], ["1", "1 hour"], ["6", "6 hours"], ["12", "12 hours"], ["24", "24 hours"], ["168", "1 week"], ["720", "30 days"]])}
                <div class="span-2"><button class="button primary" type="submit">Save appointment access</button></div>
            </form>` : `<div class="empty">Add a provider account and appointment before granting access.</div>`}
        </section>
        ${state.data.access.length ? state.data.access.map((access) => `<article class="card">
            <div class="card-heading"><div><h3>${escapeHtml(access.Username)} · ${escapeHtml(access.PatientName || "Appointment")}</h3>
                <p class="quiet">#${escapeHtml(access.AppointmentID)} · ${escapeHtml(access.ProviderName || "")} · ${escapeHtml(dateLabel(access.AppointmentDateTime))}</p>
                <p><span class="status">${escapeHtml(access.AccessLevel)}</span> ${access.ExpiresAt ? `<span class="subtle-text">Expires ${escapeHtml(dateLabel(access.ExpiresAt))}</span>` : `<span class="subtle-text">No expiry</span>`}</p>
            </div>${button("Revoke", "revoke-access", "button danger small", `data-id="${escapeHtml(access.AccessControlID)}"`)}</div>
        </article>`).join("") : `<div class="empty">No appointment-access rules yet.</div>`}
        </div>`;
}

function renderReminders() {
    const options = state.data.appointments.map((appointment) => [
        appointment.AppointmentID,
        `#${appointment.AppointmentID} · ${appointment.PatientName} · ${appointment.ProviderName}`
    ]);
    return `<div class="section-heading"><h2>Appointment reminders</h2><p>Record SMS, email, and phone-call reminder delivery for appointments.</p></div>
        <div class="stack">
        ${["Administrator", "Patient"].includes(state.user.Role) && options.length ? `<section class="card form-card"><h3>Log a reminder</h3><form class="form-grid" data-action="create-reminder">
            ${selectField("appointmentId", "Appointment", options)}
            ${field("reminderDateTime", "Reminder date and time", "datetime-local")}
            ${selectField("reminderType", "Reminder type", [["SMS", "SMS"], ["Email", "Email"], ["Phone Call", "Phone Call"]])}
            ${selectField("reminderStatus", "Delivery status", [["Sent", "Sent"], ["Delivered", "Delivered"], ["Failed", "Failed"]])}
            <div class="span-2"><button class="button primary" type="submit">Save reminder record</button></div>
        </form><p class="helper">This records delivery history; it does not send SMS, email, or phone calls.</p></section>` : ""}
        ${state.data.reminders.length ? state.data.reminders.map((reminder) => `<article class="card">
            <div class="card-heading"><div><h3>${escapeHtml(reminder.PatientName)} · ${escapeHtml(reminder.ReminderType)}</h3><p class="quiet">${escapeHtml(reminder.ProviderName)} · ${escapeHtml(dateLabel(reminder.ReminderDateTime))}</p></div><span class="status">${escapeHtml(reminder.ReminderStatus)}</span></div>
        </article>`).join("") : `<div class="empty">No reminder records to display.</div>`}
        </div>`;
}

function renderMedicalRecords() {
    const records = state.data.medicalRecords || [];
    const savedAppointmentIds = new Set(records.map((record) => Number(record.AppointmentID)));
    const completedAppointments = state.user.Role === "Healthcare Provider"
        ? (state.data.appointments || []).filter((appointment) =>
            Number(appointment.ProviderID) === Number(state.user.ProviderID)
            && appointment.Status === "Completed")
        : [];
    const entryAppointments = completedAppointments.filter(
        (appointment) => !savedAppointmentIds.has(Number(appointment.AppointmentID))
    );
    const entryEmptyMessage = completedAppointments.length
        ? "All completed visits already have records. Review them under Saved records."
        : "No completed visits are ready for a medical record. In Schedule, mark an attended appointment as Completed; its form will appear here.";
    return `<div class="section-heading"><h2>Medical records</h2><p>${state.user.Role === "Patient" ? "Read-only visit records entered by your healthcare provider." : "Create records for completed visits assigned to you, then review them here."}</p></div>
        ${state.user.Role === "Healthcare Provider" ? `<div class="section-heading"><h2>Enter a medical record</h2><p>The form appears here after you mark an attended appointment as Completed in Schedule.</p></div>
            <div class="stack">${entryAppointments.length
                ? entryAppointments.map(providerRecordForm).join("")
                : `<div class="empty">${escapeHtml(entryEmptyMessage)}</div>`}</div>` : ""}
        <div class="section-heading"><h2>Saved records</h2></div>
        <div class="stack">${records.length ? records.map(renderMedicalRecord).join("") : `<div class="empty">No medical records to display.</div>`}</div>`;
}

function renderReports() {
    const report = state.reportData;
    return `<div class="section-heading"><h2>Weekly and monthly reports</h2><p>Appointment activity, distinct patients treated, and medical records created.</p></div>
        <section class="card form-card"><h3>Choose report period</h3>
            <form class="form-grid" data-action="reports">
                <label class="field">Period<select name="period"><option value="weekly" ${state.reportPeriod === "weekly" ? "selected" : ""}>Weekly (Monday–Sunday)</option><option value="monthly" ${state.reportPeriod === "monthly" ? "selected" : ""}>Monthly (calendar month)</option></select></label>
                ${field("anchor", "A date in the period", "date", true, `value="${escapeHtml(state.reportAnchor)}"`)}
                <div class="span-2"><button class="button primary" type="submit">Generate report</button></div>
            </form>
        </section>
        ${report ? `<section class="card report-card">
            <div class="card-heading"><div><h3>${report.period === "weekly" ? "Weekly" : "Monthly"} summary</h3><p class="quiet">${escapeHtml(report.startDate)} – ${escapeHtml(report.endDate)}</p></div>${button("Download CSV", "download-report", "button")}</div>
            <div class="report-metrics">
                <div><strong>${report.totalAppointments}</strong><span>Appointments</span></div>
                <div><strong>${report.patientsTreated}</strong><span>Distinct patients treated</span></div>
                <div><strong>${report.recordsCreated}</strong><span>Medical records created</span></div>
            </div>
            <h4>Appointments by status</h4>
            <div class="report-status-list">${Object.entries(report.statusCounts).map(([status, count]) => `<div><span>${escapeHtml(status)}</span><strong>${count}</strong></div>`).join("")}</div>
        </section>` : ""}`;
}

function renderAuditLog() {
    const events = state.data.auditEvents || [];
    return `<div class="section-heading"><h2>Audit log</h2><p>Append-only history of account and workspace activity. Showing the latest ${events.length} events.</p></div>
        ${events.length ? `<div class="table-wrap"><table class="audit-table">
            <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th><th>IP address</th></tr></thead>
            <tbody>${events.map((event) => `<tr>
                <td>${escapeHtml(dateLabel(event.CreatedAt))}</td>
                <td>${escapeHtml(event.ActorUsername)}${event.ActorEmail ? `<br><span class="quiet">${escapeHtml(event.ActorEmail)}</span>` : ""}<br><span class="quiet">${escapeHtml(event.ActorRole)}</span></td>
                <td>${escapeHtml(event.Action.replace(/-/g, " "))}</td>
                <td>${escapeHtml(event.EntityType)}${event.EntityID ? ` #${escapeHtml(event.EntityID)}` : ""}</td>
                <td>${event.Details ? escapeHtml(event.Details) : "—"}</td>
                <td>${escapeHtml(event.IpAddress || "—")}</td>
            </tr>`).join("")}</tbody>
        </table></div>` : `<div class="empty">No activity has been recorded yet.</div>`}`;
}

function renderDashboard() {
    const tabs = tabsForRole();
    if (!tabs.includes(state.tab)) state.tab = tabs[0];
    document.title = `${state.tab} | Floridah Healthcare`;
    let content = window.FloraPages.schedule(state);
    if (state.tab === "Patients" || state.tab === "My Profile") content = window.FloraPages.patients(state);
    if (state.tab === "Providers") content = window.FloraPages.providers(state);
    if (state.tab === "Accounts") content = window.FloraPages.accounts(state);
    if (state.tab === "Access") content = window.FloraPages.access(state);
    if (state.tab === "Reminders") content = window.FloraPages.reminders(state);
    if (state.tab === "Medical Records") content = window.FloraPages.medicalRecords(state);
    if (state.tab === "Reports") content = window.FloraPages.reports(state);
    if (state.tab === "Audit Log") content = window.FloraPages.audit(state);
    const roleLabel = state.user.Role === "Healthcare Provider" ? "Healthcare provider" : state.user.Role;

    return `<main class="page"><div class="shell">
        <header class="topbar">
            ${renderBrand()}
            <div class="topbar-title"><div class="eyebrow">${escapeHtml(roleLabel)}</div><h1>Care workspace</h1></div>
            <div class="top-actions">${button("Sign out", "logout", "button")}</div>
        </header>
        ${renderStats()}
        <nav class="tabs" aria-label="Workspace sections">${tabs.map((tab) => `<button type="button" class="tab ${state.tab === tab ? "active" : ""}" data-action="tab" data-tab="${escapeHtml(tab)}">${escapeHtml(tab)}</button>`).join("")}</nav>
        ${content}
        </div><nav class="bottom-nav" aria-label="Mobile navigation"><button type="button" data-action="tab" data-tab="Schedule"><span class="home-icon" aria-hidden="true">⌂</span><span>Home</span></button></nav>
        ${state.notice ? `<div class="notice ${state.error ? "error" : ""}" role="status">${escapeHtml(state.notice)}</div>` : ""}
    </main>`;
}

function render() {
    if (!state.user || !state.data) {
        app.innerHTML = `${state.notice ? `<div class="notice ${state.error ? "error" : ""}" role="alert">${escapeHtml(state.notice)}</div>` : ""}${renderAuth()}`;
        return;
    }
    app.innerHTML = renderDashboard();
}

async function run(action, payload) {
    try {
        state.notice = "";
        const result = await request(action, payload);
        if (action === "forgot-password") {
            notice(result.message || "If an account matches that email, a password-reset link will be sent.");
            return;
        }
        if (action === "reset-password") {
            navigateAuth("login", true);
            notice(result.message || "Your password has been reset. Sign in with your new password.");
            return;
        }
        if (action === "login" || action === "register") state.notice = "";
        if (action === "login" || action === "register") {
            state.tab = "Schedule";
            syncWorkspaceUrl(true);
        }
        if (action === "logout") {
            state.user = null;
            state.data = null;
            navigateAuth("login", true);
            state.notice = "You have signed out.";
            render();
            return;
        }
        state.editingPatientId = 0;
        state.editingProviderId = 0;
        notice(action === "login" || action === "register" ? "" : "Saved successfully.");
    } catch (error) {
        notice(error.message || "The request could not be completed.", true);
    }
}

app.addEventListener("submit", async (event) => {
    const form = event.target.closest("form[data-action]");
    if (!form) return;
    event.preventDefault();
    const action = form.dataset.action;
    const data = Object.fromEntries(new FormData(form).entries());
    if (action === "reports") {
        state.reportPeriod = data.period;
        state.reportAnchor = data.anchor;
        await loadReport();
        return;
    }
    if (action === "login") {
        data.identifier = data.identifier.trim();
    }
    if (action === "reset-password") {
        if (data.newPassword !== data.confirmPassword) {
            notice("The passwords do not match.", true);
            return;
        }
        data.email = data.email.trim().toLowerCase();
        data.token = data.token.trim();
    }
    if (action === "create-admin" && data.password !== data.confirmPassword) {
        notice("The passwords do not match.", true);
        return;
    }
    await run(action, data);
});

app.addEventListener("click", async (event) => {
    const control = event.target.closest("[data-action]");
    if (!control) return;
    const { action, id, status, tab } = control.dataset;
    if (action === "download-report") {
        await downloadReport();
        return;
    }
    if (action === "toggle-password") {
        const input = control.parentElement.querySelector("input");
        const showing = input.type === "password";
        input.type = showing ? "text" : "password";
        control.setAttribute("aria-label", showing ? "Hide password" : "Show password");
        control.setAttribute("aria-pressed", String(showing));
        control.querySelector(".password-eye-slash").hidden = showing;
        input.focus();
        return;
    }
    if (action === "toggle-auth") {
        navigateAuth(state.authView === "login" ? "register" : "login");
        state.notice = "";
        render();
        return;
    }
    if (action === "forgot") {
        navigateAuth("forgot");
        state.notice = "";
        render();
        return;
    }
    if (action === "enter-reset") {
        navigateAuth("reset");
        state.notice = "";
        render();
        return;
    }
    if (action === "show-login") {
        navigateAuth("login");
        state.notice = "";
        render();
        return;
    }
    if (action === "tab") {
        navigateTab(tab);
        return;
    }
    if (action === "edit-patient") {
        state.editingPatientId = state.editingPatientId === Number(id) ? 0 : Number(id);
        render();
        return;
    }
    if (action === "edit-provider") {
        state.editingProviderId = state.editingProviderId === Number(id) ? 0 : Number(id);
        render();
        return;
    }
    if (action === "logout") {
        if (window.confirm("Sign out of Floridah Healthcare?")) await run("logout", {});
        return;
    }
    if (action === "status") {
        if (status === "Canceled" && !window.confirm("Cancel this appointment?")) return;
        await run("update-status", { appointmentId: Number(id), status });
        return;
    }
    if (action === "account-status") {
        const active = id && control.dataset.active === "1";
        const message = active
            ? "Reactivate this account? It will be able to sign in again."
            : "Deactivate this account? It will be signed out and will no longer be able to sign in.";
        if (window.confirm(message)) await run("set-account-status", { userId: Number(id), isActive: active });
        return;
    }
    if (action === "provider-status") {
        const active = control.dataset.active === "1";
        await run("set-provider-status", { providerId: Number(id), isActive: active });
        return;
    }
    const actions = {
        "delete-appointment": ["delete-appointment", "Delete this appointment? Appointments with medical records cannot be deleted.", "appointmentId"],
        "delete-patient": ["delete-patient", "Delete this patient, their portal account, and their appointments? Patients with medical records cannot be deleted.", "patientId"],
        "delete-provider": ["delete-provider", "Delete this provider, their sign-in account, and their appointments? Providers with medical records cannot be deleted.", "providerId"],
        "revoke-access": ["revoke-access", "Revoke this provider's appointment access?", "accessControlId"],
    };
    if (actions[action]) {
        const [apiAction, message, key] = actions[action];
        if (window.confirm(message)) await run(apiAction, { [key]: Number(id) });
    }
});

async function start() {
    try {
        const health = await request("health");
        state.csrf = health.csrf || state.csrf;
        if (!health.schemaReady) {
            state.notice = `The API and database are reachable, but required database updates are missing (${health.missingRequirements.join(", ")}). Import the missing updates listed in README.md; the expanded clinical form requires database/medical-record-details-upgrade.sql.`;
            state.error = true;
            render();
            return;
        }
        const token = await request("csrf");
        state.csrf = token.csrf;
        try {
            const data = await request("dashboard");
            state.data = data;
            state.user = data.user;
            state.csrf = data.csrf || state.csrf;
            restoreTabFromUrl();
            syncWorkspaceUrl(true);
        } catch (error) {
            if (!error.message.includes("sign in")) throw error;
        }
        render();
    } catch (error) {
        notice(error.message || "The website could not connect to its API.", true);
    }
}

start();
