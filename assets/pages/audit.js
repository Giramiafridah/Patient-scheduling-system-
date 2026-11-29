window.FloraPages = window.FloraPages || {};

window.FloraPages.audit = function (state) {
    const { escapeHtml, dateLabel } = window.FloraFunctions;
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
};
