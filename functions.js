// Function directory for the website, PHP API, and Android app.
// Implementations stay in their native files so each platform continues to run correctly.
const functionDirectory = {
    website: {
        "assets/app.js": [
            "navigateAuth", "restoreAuthFromUrl", "restoreTabFromUrl", "navigateTab",
            "syncWorkspaceUrl", "escapeHtml", "dateLabel", "field", "textAreaField",
            "selectField", "button", "request", "notice", "loadReport",
            "downloadReport", "tabsForRole", "renderBrand", "renderAuth",
            "renderStats", "appointmentForm", "rescheduleForm", "renderMedicalRecord",
            "providerRecordForm", "renderAppointment", "renderSchedule",
            "patientEditForm", "renderPatients", "providerEditForm",
            "renderProviders", "renderAccounts", "renderAccess", "renderReminders",
            "renderMedicalRecords", "renderReports", "renderAuditLog",
            "renderDashboard", "render", "run", "start",
        ],
        "assets/pages/schedule.js": ["FloraPages.schedule"],
        "assets/pages/patients.js": ["FloraPages.patients"],
        "assets/pages/providers.js": ["FloraPages.providers"],
        "assets/pages/accounts.js": ["FloraPages.accounts"],
        "assets/pages/access.js": ["FloraPages.access"],
        "assets/pages/reminders.js": ["FloraPages.reminders"],
        "assets/pages/medical-records.js": ["FloraPages.medicalRecords"],
        "assets/pages/reports.js": ["FloraPages.reports"],
        "assets/pages/audit.js": ["FloraPages.audit"],
    },
    phpApi: {
        "api.php": [
            "respond", "input", "requiredString", "passwordCharacterLength", "dateOfBirth", "requireMethod",
            "requireAuth", "requireRole", "verifyCsrf", "issueNativeToken",
            "appointmentDate", "passwordResetConfiguration", "sendPasswordResetEmail",
            "appointmentScope", "appointmentById", "canManageAppointment",
            "appointmentList", "clinicalText", "clinicalDate", "medicalRecordList",
            "auditEvent", "auditEventList", "reportDateRange", "adminReport",
            "dashboard", "findAppointment", "ensureProviderExists",
            "ensureNoProviderConflict",
        ],
        "db.php": ["db"],
    },
    android: {
        "mobile/App.js": [
            "apiRequest", "Field", "ChoiceField", "FormCard", "MedicalRecordForm",
            "change", "submit", "ActionButton", "formatDate", "optionsFrom",
            "localDateValue", "csvCell",
            "App", "refresh", "loadReport", "shareReport", "signIn", "register",
            "requestPasswordReset", "resetPassword", "saveServerUrl", "signOut",
            "destructive", "renderHome", "renderSchedule", "renderPatients",
            "renderProviders", "renderAccounts", "renderAccess", "renderReminders",
            "renderMedicalRecords", "renderReports", "renderAuditLog", "content",
            "ChromeBackdrop", "Brand", "SectionHeading", "EmptyState", "ErrorBox",
        ],
    },
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = functionDirectory;
}
