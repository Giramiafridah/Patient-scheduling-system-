window.FloraPages = window.FloraPages || {};

window.FloraPages.reports = function (state) {
    const { escapeHtml, field, button } = window.FloraFunctions;
    const report = state.reportData;
    return `<div class="section-heading"><h2>Weekly and monthly reports</h2><p>Appointment activity and medical records.</p></div>
        <section class="card form-card"><h3>Choose report period</h3>
            <form class="form-grid" data-action="reports">
                <label class="field">Period<select name="period"><option value="weekly" ${state.reportPeriod === "weekly" ? "selected" : ""}>Weekly</option><option value="monthly" ${state.reportPeriod === "monthly" ? "selected" : ""}>Monthly</option></select></label>
                ${field("anchor", "A date in the period", "date", true, `value="${escapeHtml(state.reportAnchor)}"`)}
                <div class="span-2"><button class="button primary" type="submit">Generate report</button></div>
            </form>
        </section>
        ${report ? `<section class="card report-card"><div class="card-heading"><div><h3>Summary</h3><p class="quiet">${escapeHtml(report.startDate)} – ${escapeHtml(report.endDate)}</p></div>${button("Download CSV", "download-report")}</div>
            <div class="report-metrics"><div><strong>${report.totalAppointments}</strong><span>Appointments</span></div><div><strong>${report.patientsTreated}</strong><span>Patients treated</span></div><div><strong>${report.recordsCreated}</strong><span>Records created</span></div></div>
        </section>` : ""}`;
};
