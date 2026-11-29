window.FloraPages = window.FloraPages || {};

window.FloraPages.access = function (state) {
    const { escapeHtml, dateLabel, button, selectField } = window.FloraFunctions;
    const appointments = state.data.appointments;
    const accounts = state.data.providerAccounts;

    return `<div class="section-heading"><h2>Appointment access</h2><p>Grant or revoke provider access to specific appointments.</p></div>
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
};
