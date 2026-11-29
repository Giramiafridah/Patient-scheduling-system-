window.FloraPages = window.FloraPages || {};

window.FloraPages.accounts = function (state) {
    const { escapeHtml, dateLabel, field, button } = window.FloraFunctions;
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
};
