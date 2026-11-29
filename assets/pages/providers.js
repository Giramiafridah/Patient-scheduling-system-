window.FloraPages = window.FloraPages || {};

window.FloraPages.providers = function (state) {
    const { escapeHtml, field, button } = window.FloraFunctions;
    if (state.user.Role !== "Administrator") {
        return `<div class="section-heading"><h2>Available providers</h2><p>Active providers and specialties available to you.</p></div>
            <div class="stack">${state.data.providers.length ? state.data.providers.map((provider) => `<article class="card"><h3>${escapeHtml(provider.ProviderName)}</h3><p class="quiet">${escapeHtml(provider.Specialty)}</p><p class="subtle-text">${escapeHtml(provider.ContactInformation)}</p></article>`).join("") : `<div class="empty">No active providers are available right now.</div>`}</div>`;
    }
    return `<div class="section-heading"><h2>Providers</h2><p>Manage healthcare providers and optional sign-in accounts.</p></div>
        <div class="stack">${state.data.providers.map((provider) => `<article class="card"><div class="card-heading"><div><h3>${escapeHtml(provider.ProviderName)}</h3><p class="quiet">${escapeHtml(provider.Specialty)} · ${escapeHtml(provider.ContactInformation)}</p><span class="status">${Number(provider.IsActive) ? "Active" : "Inactive"}</span></div>
            <div class="button-row">${button(Number(provider.IsActive) ? "Deactivate" : "Activate", "provider-status", Number(provider.IsActive) ? "button danger small" : "button small", `data-id="${escapeHtml(provider.ProviderID)}" data-active="${Number(provider.IsActive) ? "0" : "1"}"`)}${button("Delete", "delete-provider", "button danger small", `data-id="${escapeHtml(provider.ProviderID)}"`)}</div></div></article>`).join("")}
        <section class="card form-card"><h3>Add a provider</h3><form class="form-grid" data-action="create-provider">
            ${field("providerName", "Provider name", "text", true, 'maxlength="100"')}
            ${field("specialty", "Specialty", "text", true, 'maxlength="100"')}
            ${field("contactInformation", "Contact information", "text", true, 'maxlength="255"')}
            ${field("username", "Username", "text", false, 'maxlength="50"')}
            ${field("email", "Email", "email", false)}
            ${field("password", "Initial password (10+ characters)", "password", false, 'minlength="10"')}
            <div class="span-2"><button class="button primary" type="submit">Add provider</button></div>
        </form></section></div>`;
};
