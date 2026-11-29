import React, { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    BackHandler,
    Image,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    SafeAreaView,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";

const CURRENT_LAN_API = "http://10.20.1.229/patient%20system/api.php";
const LEGACY_DEFAULT_APIS = new Set([
    "http://10.20.1.181/patient%20system/api.php",
    "http://10.160.1.200/patient%20system/api.php",
]);
const configuredApi = (process.env.EXPO_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
const DEFAULT_API = configuredApi && !LEGACY_DEFAULT_APIS.has(configuredApi) ? configuredApi : CURRENT_LAN_API;
const STATUSES = ["Scheduled", "Confirmed", "Canceled", "Completed", "No-Show"];
const GENDERS = ["Female", "Male", "Other", "Prefer not to say"];
const ACCESS_LEVELS = ["Read-Only", "Read-Write", "No Access"];
const REMINDER_TYPES = ["SMS", "Email", "Phone Call"];
const REMINDER_STATUSES = ["Sent", "Delivered", "Failed"];

async function apiRequest(baseUrl, action, payload, csrf, token, query = {}) {
    const headers = { "X-Client-Platform": "android" };
    const options = { method: payload === undefined ? "GET" : "POST", headers, credentials: "include" };
    if (csrf) headers["X-CSRF-Token"] = csrf;
    if (token) headers.Authorization = "Bearer " + token;
    if (payload !== undefined) {
        headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(payload);
    }
    const controller = new AbortController();
    options.signal = controller.signal;
    const timeout = setTimeout(() => controller.abort(), 15000);
    let response;
    try {
        const params = new URLSearchParams({ action });
        Object.entries(query).forEach(([key, value]) => params.set(key, String(value)));
        response = await fetch(`${baseUrl}?${params.toString()}`, options);
    } catch (requestError) {
        if (requestError.name === "AbortError") {
            throw new Error(`The request to ${baseUrl} timed out. Check that Apache/MySQL are running and that the phone can reach this computer.`);
        }
        throw new Error(`Cannot reach ${baseUrl}. Put the phone and computer on the same Wi-Fi, use the computer's current Wi-Fi IPv4 address (not localhost or 10.0.2.2), keep Apache running, and allow it through the firewall.`);
    } finally {
        clearTimeout(timeout);
    }
    let body;
    try {
        body = await response.json();
    } catch {
        throw new Error(`The server at ${baseUrl} did not return JSON. Check the API URL and Apache/PHP configuration.`);
    }
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status}).`);
    return body;
}

function Field({ label, value, onChange, secure, keyboardType, multiline, placeholder, maxLength }) {
    const [passwordVisible, setPasswordVisible] = useState(false);
    return (
        <View style={styles.field}>
            <Text style={styles.label}>{label}</Text>
            <View style={[secure && styles.passwordInputWrap]}>
                <TextInput
                    value={String(value ?? "")}
                    onChangeText={onChange}
                    secureTextEntry={secure && !passwordVisible}
                    keyboardType={keyboardType || "default"}
                    autoCapitalize={keyboardType === "email-address" || label.toLowerCase().includes("username") || label.toLowerCase().includes("token") ? "none" : "sentences"}
                    multiline={multiline}
                    maxLength={maxLength}
                    placeholder={placeholder || label}
                    placeholderTextColor="#80868b"
                    style={[styles.input, multiline && styles.multiline, secure && styles.passwordInput]}
                    accessibilityLabel={label}
                />
                {secure ? (
                    <Pressable
                        onPress={() => setPasswordVisible((visible) => !visible)}
                        style={styles.passwordToggle}
                        accessibilityRole="button"
                        accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
                        hitSlop={8}
                    >
                        <View style={styles.eyeIcon}>
                            <View style={styles.eyePupil} />
                            {!passwordVisible ? <View style={styles.eyeSlash} /> : null}
                        </View>
                    </Pressable>
                ) : null}
            </View>
        </View>
    );
}

function ChoiceField({ label, options, value, onChange }) {
    return (
        <View style={styles.field}>
            <Text style={styles.label}>{label}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>
                {options.map((option) => (
                    <Pressable
                        key={String(option.value)}
                        onPress={() => onChange(option.value)}
                        style={[styles.choice, String(value) === String(option.value) && styles.choiceActive]}
                    >
                        <Text style={[styles.choiceText, String(value) === String(option.value) && styles.choiceTextActive]}>
                            {option.label}
                        </Text>
                    </Pressable>
                ))}
            </ScrollView>
        </View>
    );
}

function FormCard({ title, fields = [], choices = [], initial = {}, buttonText, onSubmit, version, disabled = false, authForm = false }) {
    const defaults = Object.fromEntries(choices.map((choice) => [choice.name, choice.options?.[0]?.value ?? ""]));
    const [values, setValues] = useState({ ...defaults, ...initial });
    const [submitting, setSubmitting] = useState(false);
    useEffect(() => setValues({ ...defaults, ...initial }), [version]);
    const change = (key, value) => setValues((current) => ({ ...current, [key]: value }));
    const submit = async () => {
        if (submitting || disabled) return;
        const missing = fields.find((field) => field.required !== false
            && !field.label.toLowerCase().startsWith("optional")
            && !String(values[field.name] ?? "").trim());
        if (missing) {
            Alert.alert("Missing information", `Enter ${missing.label.toLowerCase()}.`);
            return;
        }
        const invalidEmail = fields.find((field) => field.keyboardType === "email-address"
            && values[field.name]
            && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(values[field.name]).trim()));
        if (invalidEmail) {
            Alert.alert("Check email address", "Enter a valid email address.");
            return;
        }
        const shortPassword = fields.find((field) => field.minLength
            && String(values[field.name] ?? "").length > 0
            && Array.from(String(values[field.name])).length < field.minLength);
        if (shortPassword) {
            Alert.alert("Password too short", `Use at least ${shortPassword.minLength} characters.`);
            return;
        }
        setSubmitting(true);
        try {
            await onSubmit(values);
        } finally {
            setSubmitting(false);
        }
    };
    return (
        <View style={[styles.card, authForm && styles.authFormCard]}>
            <Text style={styles.cardTitle}>{title}</Text>
            {fields.map((field) => (
                <Field
                    key={field.name}
                    label={field.label}
                    value={values[field.name] ?? ""}
                    onChange={(value) => change(field.name, value)}
                    secure={field.secure}
                    keyboardType={field.keyboardType}
                    multiline={field.multiline}
                    placeholder={field.placeholder}
                    maxLength={field.maxLength}
                />
            ))}
            {choices.map((choice) => (
                <ChoiceField
                    key={choice.name}
                    label={choice.label}
                    options={choice.options}
                    value={values[choice.name] ?? ""}
                    onChange={(value) => change(choice.name, value)}
                />
            ))}
            <ActionButton title={disabled ? "Connect to database first" : submitting ? "Please wait..." : buttonText} onPress={submit} disabled={submitting || disabled} fullWidth={authForm} />
        </View>
    );
}

function MedicalRecordForm({ appointment, version, onSubmit }) {
    return (
        <View style={[styles.card, styles.clinicalFormCard]}>
            <View style={styles.clinicalFormBrand}>
                <Image source={require("./assets/floridah-healthcare-logo.png")} style={styles.clinicalFormLogo} resizeMode="cover" accessibilityLabel="Floridah Healthcare logo" />
                <View>
                    <Text style={styles.clinicalFormTitle}>Floridah Healthcare</Text>
                    <Text style={styles.clinicalFormSlogan}>Your health is our priority</Text>
                    <Text style={styles.muted}>Patient medical record</Text>
                </View>
            </View>
            <View style={styles.clinicalMetaGrid}>
                <View style={styles.clinicalMeta}><Text style={styles.helper}>Patient</Text><Text style={styles.bodyText}>{appointment.PatientName}</Text></View>
                <View style={styles.clinicalMeta}><Text style={styles.helper}>Age</Text><Text style={styles.bodyText}>{appointment.PatientAgeAtVisit === null ? "Not available" : `${appointment.PatientAgeAtVisit} years`}</Text></View>
                <View style={styles.clinicalMeta}><Text style={styles.helper}>Date of visit</Text><Text style={styles.bodyText}>{formatDate(appointment.AppointmentDateTime)}</Text></View>
                <View style={styles.clinicalMeta}><Text style={styles.helper}>Attending doctor</Text><Text style={styles.bodyText}>{appointment.ProviderName}</Text></View>
                <View style={[styles.clinicalMeta, styles.clinicalMetaWide]}><Text style={styles.helper}>Doctor contact</Text><Text style={styles.bodyText}>{appointment.ProviderContactAtVisit || "Not available"}</Text></View>
            </View>
            <Text style={styles.helper}>If follow-up is planned, enter both the next appointment date and reason; otherwise leave both blank.</Text>
            <FormCard
                key={`medical-record-form-${appointment.AppointmentID}-${version}`}
                title="Enter medical information"
                fields={[
                    { name: "patientContact", label: "Patient contact at visit", required: false, maxLength: 255, placeholder: "Phone or other contact" },
                    { name: "diagnosis", label: "Medical condition / diagnosis", maxLength: 4000, multiline: true },
                    { name: "treatment", label: "What was done / treatment", maxLength: 4000, multiline: true },
                    { name: "medicationDetails", label: "Medication details (name, dose, route, frequency, duration)", required: false, multiline: true, maxLength: 4000, placeholder: "Include medication instructions, or state that none was prescribed." },
                    { name: "symptoms", label: "Symptoms", required: false, multiline: true, maxLength: 4000 },
                    { name: "vitals", label: "Vitals", required: false, multiline: true, maxLength: 2000 },
                    { name: "followUp", label: "Follow-up instructions", required: false, multiline: true, maxLength: 4000 },
                    { name: "nextAppointmentDate", label: "Next appointment date (YYYY-MM-DD, optional)", required: false, keyboardType: "numbers-and-punctuation", maxLength: 10, placeholder: "YYYY-MM-DD" },
                    { name: "nextAppointmentReason", label: "Reason for next appointment", required: false, multiline: true, maxLength: 4000, placeholder: "Leave both next appointment fields blank if no follow-up is planned." },
                    { name: "clinicalNotes", label: "Clinical notes", required: false, multiline: true, maxLength: 10000 },
                ]}
                buttonText="Save medical record"
                version={version}
                initial={{ patientContact: appointment.PatientContactAtVisit || "" }}
                onSubmit={(values) => onSubmit({ ...values, appointmentId: appointment.AppointmentID })}
            />
        </View>
    );
}

function ActionButton({ title, onPress, kind = "primary", small = false, disabled = false, fullWidth = false }) {
    return (
        <Pressable onPress={onPress} disabled={disabled} style={[styles.button, styles[`button_${kind}`], small && styles.buttonSmall, disabled && styles.buttonDisabled, fullWidth && styles.buttonFullWidth]}>
            <Text style={[styles.buttonText, kind !== "primary" && styles.buttonTextSecondary, small && styles.buttonTextSmall]}>
                {title}
            </Text>
        </Pressable>
    );
}

function formatDate(value) {
    if (!value) return "Not set";
    const parsed = new Date(String(value).replace(" ", "T"));
    return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleString();
}

function optionsFrom(items, idField, labelFn) {
    return items.map((item) => ({ value: String(item[idField]), label: labelFn(item) }));
}

function localDateValue() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function csvCell(value) {
    return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

export default function App() {
    const [apiUrl, setApiUrl] = useState(DEFAULT_API);
    const [urlDraft, setUrlDraft] = useState(DEFAULT_API);
    const [csrf, setCsrf] = useState("");
    const [token, setToken] = useState("");
    const [data, setData] = useState(null);
    const [tab, setTab] = useState("Home");
    const [authView, setAuthView] = useState("login");
    const [resetEmail, setResetEmail] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [serverState, setServerState] = useState("Checking the care server...");
    const [databaseReady, setDatabaseReady] = useState(false);
    const [connectionSettingsVisible, setConnectionSettingsVisible] = useState(false);
    const [version, setVersion] = useState(0);
    const [editingPatient, setEditingPatient] = useState(0);
    const [editingProvider, setEditingProvider] = useState(0);
    const [reportPeriod, setReportPeriod] = useState("weekly");
    const [reportAnchor, setReportAnchor] = useState(localDateValue());
    const [reportData, setReportData] = useState(null);
    const user = data?.user;

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const savedUrl = await SecureStore.getItemAsync("apiUrl");
                const savedToken = await SecureStore.getItemAsync("apiToken");
                const savedBase = savedUrl?.trim().replace(/\/+$/, "");
                const isLegacyUrl = savedBase && LEGACY_DEFAULT_APIS.has(savedBase);
                const base = !savedBase || isLegacyUrl ? DEFAULT_API : savedBase;
                if (isLegacyUrl) {
                    await SecureStore.setItemAsync("apiUrl", DEFAULT_API);
                }
                if (!mounted) return;
                setApiUrl(base);
                setUrlDraft(base);
                const health = await apiRequest(base, "health");
                if (!mounted) return;
                setCsrf(health.csrf);
                setDatabaseReady(Boolean(health.schemaReady));
                setServerState(health.schemaReady
                    ? "Connected to the shared database"
                    : `Database connected; apply the required SQL updates: ${health.missingRequirements.join(", ")}`);
                if (!health.schemaReady) {
                    setError(`Database is reachable, but required migrations are missing: ${health.missingRequirements.join(", ")}`);
                    return;
                }
                if (savedToken) {
                    try {
                        const dashboard = await apiRequest(base, "dashboard", undefined, health.csrf, savedToken);
                        if (!mounted) return;
                        setToken(savedToken);
                        setData(dashboard);
                    } catch (sessionError) {
                        if (mounted) await SecureStore.deleteItemAsync("apiToken");
                        if (!sessionError.message.includes("session expired") && !sessionError.message.includes("account is inactive")) throw sessionError;
                    }
                }
            } catch (connectionError) {
                if (mounted) {
                    setDatabaseReady(false);
                    setServerState("Could not connect to the API/database");
                    setError(connectionError.message || "Could not connect to the care server.");
                }
            }
        })();
        return () => { mounted = false; };
    }, []);

    useEffect(() => {
        if (!token || !user) return undefined;
        const timer = setInterval(async () => {
            try {
                const dashboard = await apiRequest(apiUrl, "dashboard", undefined, csrf, token);
                setData(dashboard);
            } catch (refreshError) {
                if (/session expired|inactive|sign in again/i.test(refreshError.message || "")) {
                    await SecureStore.deleteItemAsync("apiToken");
                    setToken("");
                    setData(null);
                    setAuthView("login");
                    setTab("Home");
                }
                setError(refreshError.message || "Could not refresh account activity.");
            }
        }, 60000);
        return () => clearInterval(timer);
    }, [apiUrl, csrf, token, user?.UserID]);

    useEffect(() => {
        if (user || authView === "login") return undefined;
        const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
            setAuthView("login");
            setError("");
            setMessage("");
            return true;
        });
        return () => subscription.remove();
    }, [authView, user]);

    const refresh = async (action, payload) => {
        setBusy(true);
        setError("");
        try {
            const result = await apiRequest(apiUrl, action, payload, csrf, token);
            if (result.dashboard) {
                setData(result.dashboard);
                setCsrf(result.dashboard.csrf || csrf);
            }
            if (result.token) {
                await SecureStore.setItemAsync("apiToken", result.token);
                setToken(result.token);
            }
            setVersion((current) => current + 1);
        } catch (requestError) {
            setError(requestError.message || "The request could not be completed.");
        } finally {
            setBusy(false);
        }
    };

    const loadReport = async (values) => {
        const period = String(values.period || "weekly");
        const anchor = String(values.anchor || localDateValue());
        setBusy(true);
        setError("");
        try {
            const report = await apiRequest(apiUrl, "reports", undefined, csrf, token, { period, anchor });
            setReportPeriod(period);
            setReportAnchor(anchor);
            setReportData(report);
        } catch (requestError) {
            setError(requestError.message || "The report could not be generated.");
        } finally {
            setBusy(false);
        }
    };

    const shareReport = async () => {
        if (!reportData) return;
        const rows = [
            ["Metric", "Value"],
            ["Period", reportData.period],
            ["Start date", reportData.startDate],
            ["End date", reportData.endDate],
            ["Total appointments", reportData.totalAppointments],
            ["Distinct patients treated", reportData.patientsTreated],
            ["Medical records created", reportData.recordsCreated],
            [],
            ["Appointment status", "Count"],
            ...Object.entries(reportData.statusCounts || {}),
        ];
        const message = rows.map((row) => row.map(csvCell).join(",")).join("\n");
        try {
            if (!await Sharing.isAvailableAsync()) {
                throw new Error("CSV sharing is not available on this device.");
            }
            const file = new File(Paths.cache, `care-report-${reportData.period}-${reportData.startDate}-${Date.now()}.csv`);
            await file.write(message);
            await Sharing.shareAsync(file.uri, {
                dialogTitle: "Share care report",
                mimeType: "text/csv",
                UTI: "public.comma-separated-values-text",
            });
        } catch (shareError) {
            setError(shareError.message || "The report could not be shared.");
        }
    };

    const signIn = async (values) => {
        setBusy(true);
        setError("");
        setMessage("");
        try {
            const payload = {
                identifier: String(values.identifier || "").trim(),
                password: String(values.password || ""),
            };
            const result = await apiRequest(apiUrl, "login", payload, csrf);
            if (!result.token) throw new Error("The server did not create an Android sign-in token. Check that the database upgrade was applied.");
            await SecureStore.setItemAsync("apiToken", result.token);
            setToken(result.token);
            setData(result.dashboard);
            setCsrf(result.dashboard.csrf || csrf);
            setTab("Home");
        } catch (loginError) {
            setError(loginError.message || "Could not sign in.");
        } finally {
            setBusy(false);
        }
    };

    const register = async (values) => {
        setBusy(true);
        setError("");
        setMessage("");
        try {
            const result = await apiRequest(apiUrl, "register", values, csrf);
            if (!result.token) throw new Error("The server did not create an Android sign-in token. Check that the database upgrade was applied.");
            await SecureStore.setItemAsync("apiToken", result.token);
            setToken(result.token);
            setData(result.dashboard);
            setCsrf(result.dashboard.csrf || csrf);
            setTab("Home");
        } catch (registrationError) {
            setError(registrationError.message || "Could not create the account.");
        } finally {
            setBusy(false);
        }
    };

    const requestPasswordReset = async (values) => {
        setBusy(true);
        setError("");
        setMessage("");
        try {
            const email = String(values.email || "").trim();
            const result = await apiRequest(apiUrl, "forgot-password", { email }, csrf);
            setResetEmail(email);
            setAuthView("reset");
            setMessage(result.message || "If an account matches that email, a password-reset link will be sent.");
        } catch (requestError) {
            setError(requestError.message || "Could not request a password reset.");
        } finally {
            setBusy(false);
        }
    };

    const resetPassword = async (values) => {
        setBusy(true);
        setError("");
        setMessage("");
        try {
            if (values.newPassword !== values.confirmPassword) {
                throw new Error("The passwords do not match.");
            }
            const result = await apiRequest(apiUrl, "reset-password", {
                email: String(values.email || "").trim(),
                token: String(values.token || "").trim(),
                newPassword: String(values.newPassword || ""),
                confirmPassword: String(values.confirmPassword || ""),
            }, csrf);
            setAuthView("login");
            setMessage(result.message || "Your password has been reset. Sign in with your new password.");
        } catch (requestError) {
            setError(requestError.message || "Could not reset the password.");
        } finally {
            setBusy(false);
        }
    };

    const saveServerUrl = async () => {
        const cleaned = urlDraft.trim().replace(/\/+$/, "");
        if (!/^https?:\/\/.+\/api\.php$/i.test(cleaned)) {
            setError("Enter the full server URL ending in /api.php.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const result = await apiRequest(cleaned, "health");
            await SecureStore.setItemAsync("apiUrl", cleaned);
            await SecureStore.deleteItemAsync("apiToken");
            setApiUrl(cleaned);
            setCsrf(result.csrf);
            setToken("");
            setData(null);
            setDatabaseReady(Boolean(result.schemaReady));
            setServerState(result.schemaReady
                ? "Connected to the shared database"
                : `Database connected; apply the required SQL updates: ${result.missingRequirements.join(", ")}`);
            if (!result.schemaReady) {
                setError(`Database is reachable, but required migrations are missing: ${result.missingRequirements.join(", ")}`);
            }
        } catch (connectionError) {
            setDatabaseReady(false);
            setServerState("Could not connect to the API/database");
            setError(connectionError.message || "The server could not be reached.");
        } finally {
            setBusy(false);
        }
    };

    const signOut = () => Alert.alert("Sign out", "Sign out of Floridah Healthcare?", [
        { text: "Stay signed in", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: async () => {
            if (token) await refresh("logout", {});
            await SecureStore.deleteItemAsync("apiToken");
            setToken("");
            setData(null);
            setAuthView("login");
        } },
    ]);

    const destructive = (title, message, action, payload) => Alert.alert(title, message, [
        { text: "Cancel", style: "cancel" },
        { text: "Continue", style: "destructive", onPress: () => refresh(action, payload) },
    ]);

    const renderHome = () => {
        const patientName = user.Role === "Patient" && data.patients?.[0]?.FirstName
            ? data.patients[0].FirstName
            : user.Username;
        const shortcuts = [
            {
                name: "Schedule",
                icon: "▦",
                detail: `${data.counts.upcoming} upcoming ${data.counts.upcoming === 1 ? "visit" : "visits"}`,
            },
            ...(user.Role === "Administrator"
                ? [{ name: "Patients", icon: "♧", detail: `${data.counts.patients} patient profiles` }]
                : user.Role === "Patient"
                    ? [{ name: "My Profile", icon: "♙", detail: "Your personal details" }]
                    : []),
            ...(user.Role !== "Healthcare Provider" ? [{
                name: "Providers",
                icon: "✚",
                detail: `${data.counts.activeProviders ?? data.counts.providers} available providers`,
            }] : []),
            ...(user.Role === "Administrator"
                ? [
                    { name: "Accounts", icon: "♙", detail: `${data.counts.activeAccounts} active now` },
                    { name: "Access", icon: "⌑", detail: "Manage provider access" },
                    { name: "Reports", icon: "▤", detail: "Weekly and monthly activity" },
                    { name: "Audit Log", icon: "◷", detail: `${data.auditEvents?.length || 0} recent events` },
                ]
                : []),
            ...(user.Role !== "Administrator"
                ? [{ name: "Medical Records", icon: "▧", detail: `${data.medicalRecords?.length || 0} visit records` }]
                : []),
            { name: "Reminders", icon: "♧", detail: `${data.reminders?.length || 0} reminder records` },
        ];
        return (
            <>
                <View style={styles.welcomeCard}>
                    <View style={styles.welcomeTopline}>
                        <Text style={styles.welcomeEyebrow}>{user.Role === "Patient" ? "YOUR HEALTHCARE" : `${user.Role.toUpperCase()} PORTAL`}</Text>
                        <View style={styles.welcomeColorDots}>
                            <View style={[styles.welcomeDot, { backgroundColor: COLORS.red }]} />
                            <View style={[styles.welcomeDot, { backgroundColor: COLORS.yellow }]} />
                            <View style={[styles.welcomeDot, { backgroundColor: COLORS.green }]} />
                            <View style={[styles.welcomeDot, { backgroundColor: "#4285f4" }]} />
                        </View>
                    </View>
                    <Text style={styles.welcomeTitle}>Welcome, {patientName}</Text>
                    <Text style={styles.welcomeCopy}>
                        {user.Role === "Patient"
                            ? "Your health is our priority. View your care and manage appointments in one place."
                            : "Your care workspace is ready. Review appointments and manage your services."}
                    </Text>
                </View>
                <View style={styles.homeSectionHeading}>
                    <Text style={styles.homeSectionTitle}>Your care</Text>
                    <Text style={styles.homeSectionHint}>Choose a section to get started</Text>
                </View>
                <View style={styles.shortcutGrid}>
                    {shortcuts.map((shortcut) => (
                        <Pressable
                            key={shortcut.name}
                            onPress={() => setTab(shortcut.name)}
                            style={styles.shortcutCard}
                            accessibilityRole="button"
                            accessibilityLabel={`${shortcut.name}. ${shortcut.detail}`}
                        >
                            <View style={styles.shortcutTop}>
                                <View style={styles.shortcutIcon}>
                                    <Text style={styles.shortcutIconText}>{shortcut.icon}</Text>
                                </View>
                                <Text style={styles.shortcutArrow}>›</Text>
                            </View>
                            <Text style={styles.shortcutTitle}>{shortcut.name}</Text>
                            <Text style={styles.shortcutDetail}>{shortcut.detail}</Text>
                        </Pressable>
                    ))}
                </View>
                {user.Role === "Administrator" ? (
                    <View style={styles.adminSummary}>
                        <Text style={styles.homeSectionTitle}>Overview</Text>
                        <View style={styles.adminSummaryRow}>
                            <View style={styles.adminSummaryItem}><Text style={styles.adminSummaryValue}>{data.counts.patients}</Text><Text style={styles.adminSummaryLabel}>Patients</Text></View>
                            <View style={styles.adminSummaryItem}><Text style={styles.adminSummaryValue}>{data.counts.providers}</Text><Text style={styles.adminSummaryLabel}>Providers</Text></View>
                            <View style={styles.adminSummaryItem}><Text style={styles.adminSummaryValue}>{data.counts.activeAccounts}</Text><Text style={styles.adminSummaryLabel}>Active now</Text></View>
                        </View>
                    </View>
                ) : user.Role === "Patient" ? (
                    <View style={styles.adminSummary}>
                        <Text style={styles.homeSectionTitle}>Care overview</Text>
                        <View style={styles.adminSummaryRow}>
                            <View style={styles.adminSummaryItem}><Text style={styles.adminSummaryValue}>{data.counts.patients}</Text><Text style={styles.adminSummaryLabel}>Total patients</Text></View>
                            <View style={styles.adminSummaryItem}><Text style={styles.adminSummaryValue}>{data.counts.activeProviders}</Text><Text style={styles.adminSummaryLabel}>Available providers</Text></View>
                            <View style={styles.adminSummaryItem}><Text style={styles.adminSummaryValue}>{data.medicalRecords?.length || 0}</Text><Text style={styles.adminSummaryLabel}>Medical records</Text></View>
                        </View>
                    </View>
                ) : null}
            </>
        );
    };

    const renderSchedule = () => {
        const canBook = user.Role === "Administrator" || (user.Role === "Patient" && user.PatientID);
        const appointments = data.appointments || [];
        return (
            <>
                <SectionHeading title="Appointment schedule" subtitle="Appointments available to your account." />
                {appointments.length ? appointments.map((item) => (
                    <View key={item.AppointmentID} style={styles.card}>
                        <View style={styles.rowBetween}>
                            <Text style={styles.cardTitle}>{item.PatientName}</Text>
                            <Text style={styles.status}>{item.Status}</Text>
                        </View>
                        <Text style={styles.muted}>{item.ProviderName} · {item.Specialty}</Text>
                        <Text style={styles.appointmentDate}>{formatDate(item.AppointmentDateTime)}</Text>
                        {item.ReasonForVisit ? <Text style={styles.bodyText}>{item.ReasonForVisit}</Text> : null}
                        <View style={styles.actionWrap}>
                            {user.Role === "Patient" && item.canManage && !["Canceled", "Completed", "No-Show"].includes(item.Status)
                                ? <ActionButton title="Cancel" kind="danger" small onPress={() => destructive("Cancel appointment", "Cancel this appointment?", "update-status", { appointmentId: item.AppointmentID, status: "Canceled" })} />
                                : null}
                            {user.Role !== "Patient" && item.canManage
                                ? STATUSES.map((status) => <ActionButton key={status} title={status} small onPress={() => refresh("update-status", { appointmentId: item.AppointmentID, status })} />)
                                : null}
                            {user.Role === "Administrator"
                                ? <ActionButton title="Delete" kind="danger" small onPress={() => destructive("Delete appointment", "Appointments with medical records cannot be deleted.", "delete-appointment", { appointmentId: item.AppointmentID })} />
                                : null}
                        </View>
                        {item.canManage && !["Canceled", "Completed", "No-Show"].includes(item.Status) ? (
                            <View style={styles.divider}>
                                <Text style={styles.label}>Reschedule</Text>
                                <FormCard
                                    key={`move-${item.AppointmentID}-${version}`}
                                    title=""
                                    initial={{ appointmentId: item.AppointmentID, providerId: String(item.ProviderID), dateTime: String(item.AppointmentDateTime).replace(" ", "T").slice(0, 16) }}
                                    fields={[{ name: "dateTime", label: "New date and time (YYYY-MM-DDTHH:mm)" }]}
                                    choices={[{ name: "providerId", label: "Provider", options: optionsFrom(data.providers.filter((provider) => Number(provider.IsActive)), "ProviderID", (provider) => `${provider.ProviderName} · ${provider.Specialty}`) }]}
                                    buttonText="Move appointment"
                                    version={version}
                                    onSubmit={(values) => refresh("reschedule-appointment", values)}
                                />
                            </View>
                        ) : null}
                    </View>
                )) : <EmptyState text="No appointments to display yet." />}
                {canBook ? (
                    <FormCard
                        key={`book-${version}`}
                        title={user.Role === "Patient" ? "Book an appointment" : "Schedule an appointment"}
                        fields={[
                            { name: "dateTime", label: "Date and time (YYYY-MM-DDTHH:mm)" },
                            { name: "reason", label: "Reason for visit", multiline: true },
                        ]}
                        choices={[
                            ...(user.Role === "Administrator" ? [{ name: "patientId", label: "Patient", options: optionsFrom(data.patients, "PatientID", (patient) => `${patient.FirstName} ${patient.LastName}`) }] : []),
                            { name: "providerId", label: "Healthcare provider", options: optionsFrom(data.providers.filter((provider) => Number(provider.IsActive)), "ProviderID", (provider) => `${provider.ProviderName} · ${provider.Specialty}`) },
                        ]}
                        buttonText="Book appointment"
                        version={version}
                        onSubmit={(values) => refresh("create-appointment", values)}
                    />
                ) : null}
            </>
        );
    };

    const renderPatients = () => (
        <>
            <SectionHeading
                title={user.Role === "Administrator" ? "Patients" : "My profile"}
                subtitle={user.Role === "Administrator" ? "Manage patient profiles and optional portal accounts." : "Your patient profile linked to this account."}
            />
            {(data.patients || []).map((patient) => (
                <View style={styles.card} key={patient.PatientID}>
                    <View style={styles.rowBetween}>
                        <Text style={styles.cardTitle}>{patient.FirstName} {patient.LastName}</Text>
                        {user.Role === "Administrator" ? (
                            <View style={styles.actionWrap}>
                                <ActionButton title={editingPatient === Number(patient.PatientID) ? "Close" : "Edit"} small onPress={() => setEditingPatient(editingPatient === Number(patient.PatientID) ? 0 : Number(patient.PatientID))} />
                                <ActionButton title="Delete" kind="danger" small onPress={() => destructive("Delete patient", "Their portal account, appointments, and profile will be deleted. Patients with medical records cannot be deleted.", "delete-patient", { patientId: patient.PatientID })} />
                            </View>
                        ) : null}
                    </View>
                    <Text style={styles.muted}>Born {patient.DateOfBirth} · {patient.Gender}</Text>
                    <Text style={styles.muted}>{patient.ContactInformation}</Text>
                    {editingPatient === Number(patient.PatientID) ? (
                        <FormCard
                            key={`patient-edit-${patient.PatientID}-${version}`}
                            title="Edit patient"
                            initial={{ patientId: patient.PatientID, firstName: patient.FirstName, lastName: patient.LastName, dateOfBirth: patient.DateOfBirth, gender: patient.Gender, contactInformation: patient.ContactInformation }}
                            fields={[
                                { name: "firstName", label: "First name" },
                                { name: "lastName", label: "Last name" },
                                { name: "dateOfBirth", label: "Date of birth (YYYY-MM-DD)" },
                                { name: "contactInformation", label: "Contact information" },
                            ]}
                            choices={[{ name: "gender", label: "Gender", options: GENDERS.map((value) => ({ value, label: value })) }]}
                            buttonText="Save patient"
                            version={version}
                            onSubmit={(values) => refresh("update-patient", values)}
                        />
                    ) : null}
                </View>
            ))}
            {!data.patients?.length ? <EmptyState text="No patient profile is linked to this account." /> : null}
            {user.Role === "Administrator" ? <FormCard
                key={`patient-new-${version}`}
                title="Add a patient"
                fields={[
                    { name: "firstName", label: "First name" },
                    { name: "lastName", label: "Last name" },
                    { name: "dateOfBirth", label: "Date of birth (YYYY-MM-DD)" },
                    { name: "contactInformation", label: "Contact information" },
                    { name: "username", label: "Optional username" },
                    { name: "email", label: "Optional email", keyboardType: "email-address" },
                    { name: "password", label: "Optional initial password (10+ characters)", secure: true, minLength: 10 },
                ]}
                choices={[{ name: "gender", label: "Gender", options: GENDERS.map((value) => ({ value, label: value })) }]}
                buttonText="Add patient"
                version={version}
                onSubmit={(values) => refresh("create-patient", values)}
            /> : null}
        </>
    );

    const renderProviders = () => (
        <>
            <SectionHeading
                title={user.Role === "Administrator" ? "Providers" : "Available providers"}
                subtitle={user.Role === "Administrator" ? "Manage healthcare providers and their optional sign-in accounts." : "Browse active healthcare providers and specialties."}
            />
            {(data.providers || []).map((provider) => (
                <View style={styles.card} key={provider.ProviderID}>
                    <View style={styles.rowBetween}>
                        <View><Text style={styles.cardTitle}>{provider.ProviderName}</Text><Text style={styles.muted}>{provider.Specialty} · {provider.ContactInformation}</Text></View>
                        {user.Role === "Administrator" ? (
                            <View style={styles.actionWrap}>
                                <Text style={styles.status}>{Number(provider.IsActive) ? "Active" : "Inactive"}</Text>
                                <ActionButton title={Number(provider.IsActive) ? "Deactivate" : "Activate"} kind={Number(provider.IsActive) ? "danger" : "primary"} small onPress={() => refresh("set-provider-status", { providerId: provider.ProviderID, isActive: !Number(provider.IsActive) })} />
                                <ActionButton title={editingProvider === Number(provider.ProviderID) ? "Close" : "Edit"} small onPress={() => setEditingProvider(editingProvider === Number(provider.ProviderID) ? 0 : Number(provider.ProviderID))} />
                                <ActionButton title="Delete" kind="danger" small onPress={() => destructive("Delete provider", "Their sign-in account, appointments, and profile will be deleted. Providers with medical records cannot be deleted.", "delete-provider", { providerId: provider.ProviderID })} />
                            </View>
                        ) : null}
                    </View>
                    {user.Role === "Administrator" && editingProvider === Number(provider.ProviderID) ? (
                        <FormCard
                            key={`provider-edit-${provider.ProviderID}-${version}`}
                            title="Edit provider"
                            initial={{ providerId: provider.ProviderID, providerName: provider.ProviderName, specialty: provider.Specialty, contactInformation: provider.ContactInformation }}
                            fields={[{ name: "providerName", label: "Provider name" }, { name: "specialty", label: "Specialty" }, { name: "contactInformation", label: "Contact information" }]}
                            buttonText="Save provider"
                            version={version}
                            onSubmit={(values) => refresh("update-provider", values)}
                        />
                    ) : null}
                </View>
            ))}
            {!data.providers?.length ? <EmptyState text="No active providers are available right now." /> : null}
            {user.Role === "Administrator" ? <FormCard
                    key={`provider-new-${version}`}
                    title="Add a provider"
                    fields={[
                        { name: "providerName", label: "Provider name" },
                        { name: "specialty", label: "Specialty" },
                        { name: "contactInformation", label: "Contact information" },
                        { name: "username", label: "Optional username" },
                        { name: "email", label: "Optional email", keyboardType: "email-address" },
                        { name: "password", label: "Optional initial password (10+ characters)", secure: true, minLength: 10 },
                    ]}
                    buttonText="Add provider"
                    version={version}
                    onSubmit={(values) => refresh("create-provider", values)}
                /> : null}
        </>
    );

    const renderAccounts = () => (
        <>
            <SectionHeading title="Accounts" subtitle="Manage patient and provider access, and create additional administrator accounts." />
            <FormCard
                key={`create-admin-${version}`}
                title="Add another administrator"
                fields={[
                    { name: "username", label: "Username", maxLength: 50 },
                    { name: "email", label: "Email address", keyboardType: "email-address", maxLength: 255 },
                    { name: "password", label: "Initial password (10+ characters)", secure: true, minLength: 10 },
                    { name: "confirmPassword", label: "Confirm initial password", secure: true, minLength: 10 },
                ]}
                buttonText="Add administrator"
                version={version}
                onSubmit={(values) => {
                    if (values.password !== values.confirmPassword) {
                        Alert.alert("Passwords do not match", "Enter the same password in both fields.");
                        return;
                    }
                    return refresh("create-admin", values);
                }}
            />
            {(data.accounts || []).map((account) => (
                <View style={styles.card} key={account.UserID}>
                    <View style={styles.rowBetween}>
                        <View style={styles.accountDetails}>
                            <Text style={styles.cardTitle}>{account.DisplayName || account.Username}</Text>
                            <Text style={styles.muted}>{account.Role} · {account.Username}{account.Email ? ` · ${account.Email}` : ""}</Text>
                            <Text style={styles.status}>
                                {Number(account.IsActive)
                                    ? Number(account.IsOnline) ? "Active now" : "Enabled · away"
                                    : "Deactivated"}
                                {account.Role === "Healthcare Provider" && !Number(account.ProviderActive) ? " · provider inactive" : ""}
                            </Text>
                            <Text style={styles.helper}>{account.LastActivityAt ? `Last seen ${formatDate(account.LastActivityAt)}` : "No sign-in recorded yet"}</Text>
                        </View>
                        {account.Role !== "Administrator" ? (
                            <ActionButton
                                title={Number(account.IsActive) ? "Deactivate" : "Reactivate"}
                                kind={Number(account.IsActive) ? "danger" : "primary"}
                                small
                                onPress={() => refresh("set-account-status", { userId: account.UserID, isActive: !Number(account.IsActive) })}
                            />
                        ) : null}
                    </View>
                </View>
            ))}
            {!data.accounts?.length ? <EmptyState text="No accounts have been created yet." /> : null}
        </>
    );

    const renderAccess = () => {
        const accountOptions = (data.providerAccounts || []).map((item) => ({ value: String(item.UserID), label: `${item.ProviderName || item.Username} · ${item.Username}` }));
        const appointmentOptions = (data.appointments || []).map((item) => ({ value: String(item.AppointmentID), label: `#${item.AppointmentID} · ${item.PatientName} · ${item.ProviderName}` }));
        return (
            <>
                <SectionHeading title="Appointment access" subtitle="Grant or revoke provider access to specific appointments." />
                {accountOptions.length && appointmentOptions.length ? (
                    <FormCard
                        key={`access-${version}`}
                        title="Grant or update access"
                        fields={[]}
                        choices={[
                            { name: "userId", label: "Provider account", options: accountOptions },
                            { name: "appointmentId", label: "Appointment", options: appointmentOptions },
                            { name: "accessLevel", label: "Access level", options: ACCESS_LEVELS.map((value) => ({ value, label: value })) },
                            { name: "expiresIn", label: "Grant duration", options: [
                                { value: "0", label: "All time" },
                                { value: "1", label: "1 hour" },
                                { value: "6", label: "6 hours" },
                                { value: "12", label: "12 hours" },
                                { value: "24", label: "24 hours" },
                                { value: "168", label: "1 week" },
                                { value: "720", label: "30 days" },
                            ] },
                        ]}
                        buttonText="Save appointment access"
                        version={version}
                        onSubmit={(values) => refresh("grant-access", values)}
                    />
                ) : <EmptyState text="Add a provider account and appointment before granting access." />}
                {(data.access || []).map((item) => (
                    <View style={styles.card} key={item.AccessControlID}>
                        <Text style={styles.cardTitle}>{item.Username} · {item.PatientName || "Appointment"}</Text>
                        <Text style={styles.muted}>#{item.AppointmentID} · {item.ProviderName} · {formatDate(item.AppointmentDateTime)}</Text>
                        <Text style={styles.status}>{item.AccessLevel}{item.ExpiresAt ? ` · expires ${formatDate(item.ExpiresAt)}` : " · no expiry"}</Text>
                        <ActionButton title="Revoke access" kind="danger" small onPress={() => destructive("Revoke access", "Remove this appointment access rule?", "revoke-access", { accessControlId: item.AccessControlID })} />
                    </View>
                ))}
                {!data.access?.length ? <EmptyState text="No appointment-access rules yet." /> : null}
            </>
        );
    };

    const renderReminders = () => {
        const appointmentOptions = (data.appointments || []).map((item) => ({ value: String(item.AppointmentID), label: `#${item.AppointmentID} · ${item.PatientName} · ${item.ProviderName}` }));
        return (
            <>
                <SectionHeading title="Appointment reminders" subtitle="View recorded reminder delivery for your appointments." />
                {["Administrator", "Patient"].includes(user.Role) && appointmentOptions.length ? (
                    <FormCard
                        key={`reminder-${version}`}
                        title="Log a reminder"
                        fields={[{ name: "reminderDateTime", label: "Date and time (YYYY-MM-DDTHH:mm)" }]}
                        choices={[
                            { name: "appointmentId", label: "Appointment", options: appointmentOptions },
                            { name: "reminderType", label: "Reminder type", options: REMINDER_TYPES.map((value) => ({ value, label: value })) },
                            { name: "reminderStatus", label: "Delivery status", options: REMINDER_STATUSES.map((value) => ({ value, label: value })) },
                        ]}
                        buttonText="Save reminder record"
                        version={version}
                        onSubmit={(values) => refresh("create-reminder", values)}
                    />
                ) : null}
                <Text style={styles.helper}>Reminder records do not send SMS, email, or phone calls.</Text>
                {(data.reminders || []).map((item) => (
                    <View style={styles.card} key={item.ReminderID}>
                        <View style={styles.rowBetween}><Text style={styles.cardTitle}>{item.PatientName} · {item.ReminderType}</Text><Text style={styles.status}>{item.ReminderStatus}</Text></View>
                        <Text style={styles.muted}>{item.ProviderName} · {formatDate(item.ReminderDateTime)}</Text>
                    </View>
                ))}
                {!data.reminders?.length ? <EmptyState text="No reminder records to display." /> : null}
            </>
        );
    };

    const renderMedicalRecords = () => {
        const records = data.medicalRecords || [];
        const savedAppointmentIds = new Set(records.map((record) => Number(record.AppointmentID)));
        const completedAppointments = user.Role === "Healthcare Provider"
            ? (data.appointments || []).filter((item) =>
                Number(item.ProviderID) === Number(user.ProviderID)
                && item.Status === "Completed")
            : [];
        const entryAppointments = completedAppointments.filter(
            (item) => !savedAppointmentIds.has(Number(item.AppointmentID))
        );
        const entryEmptyMessage = completedAppointments.length
            ? "All completed visits already have records. Review them under Saved records."
            : "No completed visits are ready for a medical record. In Schedule, mark an attended appointment as Completed; its form will appear here.";
        return (
            <>
                <SectionHeading
                    title="Medical records"
                    subtitle={user.Role === "Patient"
                        ? "Read-only visit records entered by your healthcare provider."
                        : "Create records for completed visits assigned to you, then review them here."}
                />
                {user.Role === "Healthcare Provider" ? (
                    <>
                        <SectionHeading
                            title="Enter a medical record"
                            subtitle="The form appears here after you mark an attended appointment as Completed in Schedule."
                        />
                        {entryAppointments.map((item) => (
                            <MedicalRecordForm
                                key={`medical-record-form-${item.AppointmentID}-${version}`}
                                appointment={item}
                                version={version}
                                onSubmit={(values) => refresh("create-medical-record", values)}
                            />
                        ))}
                        {!entryAppointments.length ? (
                            <EmptyState text={entryEmptyMessage} />
                        ) : null}
                    </>
                ) : null}
                <SectionHeading title="Saved records" />
                {records.map((record) => (
                    <View style={[styles.card, styles.recordCard]} key={record.RecordID}>
                        <View style={styles.clinicalFormBrand}>
                            <Image source={require("./assets/floridah-healthcare-logo.png")} style={styles.clinicalFormLogo} resizeMode="cover" accessibilityLabel="Floridah Healthcare logo" />
                            <View>
                                <Text style={styles.clinicalFormTitle}>Floridah Healthcare</Text>
                                <Text style={styles.clinicalFormSlogan}>Your health is our priority</Text>
                                <Text style={styles.muted}>Medical visit record</Text>
                            </View>
                        </View>
                        <Text style={styles.cardTitle}>{record.PatientName}</Text>
                        {record.PatientAgeAtVisit !== null ? <Text style={styles.muted}>Age at visit: {record.PatientAgeAtVisit} years</Text> : null}
                        <Text style={styles.muted}>Date of visit: {formatDate(record.VisitDate)}</Text>
                        {record.PatientContactAtVisit ? <Text style={styles.muted}>Patient contact: {record.PatientContactAtVisit}</Text> : null}
                        <Text style={styles.muted}>Doctor: {record.ProviderName}{record.ProviderContact ? ` · ${record.ProviderContact}` : ""}</Text>
                        <Text style={styles.bodyText}><Text style={styles.recordLabel}>Medical condition: </Text>{record.Diagnosis}</Text>
                        {[
                            ["Symptoms", record.Symptoms],
                            ["Vitals", record.Vitals],
                            ["What was done / treatment", record.Treatment],
                            ["Medication details", record.MedicationDetails],
                            ["Follow-up instructions", record.FollowUp],
                            ["Next appointment", record.NextAppointmentDate
                                ? `${record.NextAppointmentDate}${record.NextAppointmentReason ? ` - ${record.NextAppointmentReason}` : ""}`
                                : null],
                            ["Clinical notes", record.ClinicalNotes],
                        ].filter(([, value]) => value).map(([label, value]) => (
                            <Text style={styles.recordDetail} key={label}><Text style={styles.recordLabel}>{label}: </Text>{value}</Text>
                        ))}
                    </View>
                ))}
                {!records.length ? <EmptyState text="No medical records to display." /> : null}
            </>
        );
    };

    const renderReports = () => (
        <>
            <SectionHeading title="Weekly and monthly reports" subtitle="Appointment activity, distinct patients treated, and medical records created." />
            <FormCard
                key={`report-${version}`}
                title="Choose report period"
                initial={{ period: reportPeriod, anchor: reportAnchor }}
                fields={[{ name: "anchor", label: "A date in the period (YYYY-MM-DD)", maxLength: 10 }]}
                choices={[{ name: "period", label: "Period", options: [
                    { value: "weekly", label: "Weekly (Monday–Sunday)" },
                    { value: "monthly", label: "Monthly (calendar month)" },
                ] }]}
                buttonText="Generate report"
                version={version}
                onSubmit={loadReport}
            />
            {reportData ? (
                <View style={styles.card}>
                    <Text style={styles.cardTitle}>{reportData.period === "weekly" ? "Weekly" : "Monthly"} summary</Text>
                    <Text style={styles.muted}>{reportData.startDate} – {reportData.endDate}</Text>
                    <View style={styles.reportMetrics}>
                        <View style={styles.reportMetric}><Text style={styles.reportValue}>{reportData.totalAppointments}</Text><Text style={styles.reportLabel}>Appointments</Text></View>
                        <View style={styles.reportMetric}><Text style={styles.reportValue}>{reportData.patientsTreated}</Text><Text style={styles.reportLabel}>Distinct patients treated</Text></View>
                        <View style={styles.reportMetric}><Text style={styles.reportValue}>{reportData.recordsCreated}</Text><Text style={styles.reportLabel}>Medical records created</Text></View>
                    </View>
                    <Text style={styles.label}>Appointments by status</Text>
                    {Object.entries(reportData.statusCounts || {}).map(([status, count]) => (
                        <View style={styles.reportStatus} key={status}><Text style={styles.bodyText}>{status}</Text><Text style={styles.recordLabel}>{count}</Text></View>
                    ))}
                    <ActionButton title="Share CSV" onPress={shareReport} />
                </View>
            ) : null}
        </>
    );

    const renderAuditLog = () => (
        <>
            <SectionHeading
                title="Audit log"
                subtitle={`Append-only history of account and workspace activity. Showing the latest ${(data.auditEvents || []).length} events.`}
            />
            {(data.auditEvents || []).map((event) => (
                <View style={styles.card} key={event.AuditEventID}>
                    <View style={styles.rowBetween}>
                        <Text style={styles.cardTitle}>{event.Action.replace(/-/g, " ")}</Text>
                        <Text style={styles.status}>{event.ActorRole}</Text>
                    </View>
                    <Text style={styles.muted}>{event.ActorUsername}{event.ActorEmail ? ` · ${event.ActorEmail}` : ""}</Text>
                    <Text style={styles.bodyText}>{formatDate(event.CreatedAt)}</Text>
                    <Text style={styles.bodyText}>{event.EntityType}{event.EntityID ? ` #${event.EntityID}` : ""}</Text>
                    {event.Details ? <Text style={styles.helper}>{event.Details}</Text> : null}
                    {event.IpAddress ? <Text style={styles.helper}>IP address: {event.IpAddress}</Text> : null}
                </View>
            ))}
            {!data.auditEvents?.length ? <EmptyState text="No activity has been recorded yet." /> : null}
        </>
    );

    const content = () => {
        if (tab === "Home") return renderHome();
        if ((tab === "Patients" && user.Role === "Administrator") || tab === "My Profile") return renderPatients();
        if (tab === "Providers") return renderProviders();
        if (tab === "Accounts" && user.Role === "Administrator") return renderAccounts();
        if (tab === "Access" && user.Role === "Administrator") return renderAccess();
        if (tab === "Reminders") return renderReminders();
        if (tab === "Medical Records" && ["Patient", "Healthcare Provider"].includes(user.Role)) return renderMedicalRecords();
        if (tab === "Reports" && user.Role === "Administrator") return renderReports();
        if (tab === "Audit Log" && user.Role === "Administrator") return renderAuditLog();
        return renderSchedule();
    };

    if (!user) {
        const isRegister = authView === "register";
        const isForgot = authView === "forgot";
        const isReset = authView === "reset";
        return (
            <SafeAreaView style={styles.safe}>
                <ChromeBackdrop />
                <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
                <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                    <ScrollView contentContainerStyle={styles.authPage} keyboardShouldPersistTaps="handled">
                        <View style={styles.authPanel}>
                            <View style={styles.chromeBand}>
                                <View style={[styles.chromeBandSegment, { backgroundColor: COLORS.red }]} />
                                <View style={[styles.chromeBandSegment, { backgroundColor: COLORS.yellow }]} />
                                <View style={[styles.chromeBandSegment, { backgroundColor: COLORS.green }]} />
                                <View style={[styles.chromeBandSegment, { backgroundColor: "#4285f4" }]} />
                            </View>
                        <View style={styles.authBrandRow}>
                            <Brand />
                            <Pressable
                                onPress={() => setConnectionSettingsVisible((visible) => !visible)}
                                style={styles.settingsButton}
                                accessibilityRole="button"
                                accessibilityLabel={connectionSettingsVisible ? "Hide connection settings" : "Connection settings"}
                            >
                                <Text style={styles.settingsIcon}>⚙</Text>
                            </Pressable>
                        </View>
                        <Text style={styles.authEyebrow}>PATIENT PORTAL</Text>
                        <Text style={styles.authWelcome}>{isRegister ? "Create your account" : isForgot ? "Forgot password?" : isReset ? "Reset your password" : "Welcome back"}</Text>
                        <Text style={styles.authSubtitle}>{isRegister ? "Create a secure account to manage your care and appointments." : isForgot ? "Enter the email address on your account and we’ll send a secure reset link." : isReset ? "Enter the email address and one-time code from your reset email, then choose a new password." : "Sign in to manage your care and appointments."}</Text>
                        {connectionSettingsVisible ? (
                            <View style={styles.serverCard}>
                                <Text style={styles.label}>Connection status</Text>
                                <Text style={[styles.connectionStatus, databaseReady ? styles.connectionReady : styles.connectionUnavailable]}>{serverState}</Text>
                                <Text style={styles.label}>Server address</Text>
                                <TextInput value={urlDraft} onChangeText={setUrlDraft} autoCapitalize="none" keyboardType="url" style={styles.input} accessibilityLabel="Server API address" />
                                <Text style={styles.helper}>Enter the full address ending in /api.php. A phone needs your computer's reachable network address.</Text>
                                <ActionButton title={busy ? "Testing connection..." : "Save and test"} onPress={saveServerUrl} disabled={busy} />
                            </View>
                        ) : null}
                        {!databaseReady && !connectionSettingsVisible ? (
                            <View style={styles.connectionPrompt}>
                                <Text style={styles.connectionPromptTitle}>Can't reach the care server</Text>
                                <Text style={styles.helper}>Connect this phone and the computer running XAMPP to the same Wi-Fi. Current server: {urlDraft}</Text>
                                <ActionButton title="Check server connection" kind="plain" onPress={() => setConnectionSettingsVisible(true)} />
                            </View>
                        ) : null}
                        {isRegister ? (
                            <FormCard
                                key={`register-${version}`}
                                title=""
                                authForm
                                fields={[
                                    { name: "firstName", label: "First name" },
                                    { name: "lastName", label: "Last name" },
                                    { name: "email", label: "Email address", keyboardType: "email-address" },
                                    { name: "username", label: "Username" },
                                    { name: "dateOfBirth", label: "Date of birth (YYYY-MM-DD)" },
                                    { name: "contactInformation", label: "Phone or contact details" },
                                    { name: "password", label: "Password (at least 10 characters)", secure: true, minLength: 10 },
                                ]}
                                choices={[{ name: "gender", label: "Gender", options: GENDERS.map((value) => ({ value, label: value })) }]}
                                buttonText="Create account"
                                version={version}
                                onSubmit={register}
                                disabled={!databaseReady}
                            />
                        ) : isForgot ? (
                            <FormCard
                                key={`forgot-${version}`}
                                title=""
                                authForm
                                fields={[{ name: "email", label: "Email address", keyboardType: "email-address" }]}
                                buttonText="Send reset link"
                                version={version}
                                onSubmit={requestPasswordReset}
                                disabled={!databaseReady}
                            />
                        ) : isReset ? (
                            <FormCard
                                key={`reset-${version}`}
                                title=""
                                authForm
                                initial={{ email: resetEmail }}
                                fields={[
                                    { name: "email", label: "Email address", keyboardType: "email-address" },
                                    { name: "token", label: "One-time code from your reset email", placeholder: "Paste the 64-character code", maxLength: 64 },
                                    { name: "newPassword", label: "New password (at least 10 characters)", secure: true, minLength: 10 },
                                    { name: "confirmPassword", label: "Confirm new password", secure: true, minLength: 10 },
                                ]}
                                buttonText="Reset password"
                                version={version}
                                onSubmit={resetPassword}
                                disabled={!databaseReady}
                            />
                        ) : (
                            <FormCard
                                key={`login-${version}`}
                                title=""
                                authForm
                                fields={[
                                    { name: "identifier", label: "Email address or username" },
                                    { name: "password", label: "Password", secure: true },
                                ]}
                                buttonText="Sign in"
                                version={version}
                                onSubmit={signIn}
                                disabled={!databaseReady}
                            />
                        )}
                        {!isRegister && !isForgot && !isReset ? (
                            <Pressable onPress={() => { setAuthView("forgot"); setError(""); setMessage(""); }}>
                                <Text style={styles.authLinkText}>Forgot password?</Text>
                            </Pressable>
                        ) : null}
                        {isForgot ? (
                            <Pressable onPress={() => { setAuthView("reset"); setError(""); setMessage(""); }}>
                                <Text style={styles.authLinkText}>I already have a reset token</Text>
                            </Pressable>
                        ) : null}
                        <Pressable onPress={() => { setAuthView(isRegister || isForgot || isReset ? "login" : "register"); setError(""); setMessage(""); }}>
                            <Text style={styles.authLinkText}>{isRegister || isForgot || isReset ? "Back to sign in" : "New to the patient portal? Create an account"}</Text>
                        </Pressable>
                        {busy ? <ActivityIndicator color={COLORS.teal} style={styles.loading} /> : null}
                        {error ? <ErrorBox text={error} /> : null}
                        {message ? <View style={styles.successBox}><Text style={styles.successText}>{message}</Text></View> : null}
                        </View>
                    </ScrollView>
                </KeyboardAvoidingView>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safe}>
            <ChromeBackdrop />
            <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
            <View style={styles.header}>
                <Brand compact />
                <Pressable onPress={signOut} style={styles.signOutButton} accessibilityRole="button" accessibilityLabel="Sign out">
                    <Text style={styles.signOutIcon}>⇥</Text>
                </Pressable>
            </View>
            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                <ScrollView key={tab} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                    {tab !== "Home" ? (
                        <Pressable onPress={() => setTab("Home")} style={styles.backHome} accessibilityRole="button">
                            <Text style={styles.backHomeArrow}>‹</Text>
                            <Text style={styles.backHomeText}>Back to home</Text>
                        </Pressable>
                    ) : null}
                    {content()}
                    {busy ? <ActivityIndicator color={COLORS.teal} style={styles.loading} /> : null}
                    {error ? <ErrorBox text={error} /> : null}
                    <Text style={styles.footer}>Floridah Healthcare · Your health is our priority</Text>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const COLORS = { ink: "#202124", muted: "#5f6368", teal: "#1a73e8", tealDark: "#174ea6", mint: "#e2edf5", white: "#fff", background: "#f3ede8", red: "#ea4335", yellow: "#fbbc04", green: "#34a853", line: "#d8d5d2", danger: "#d93025" };

function ChromeBackdrop() {
    return (
        <View pointerEvents="none" style={styles.backgroundDecor}>
            <View style={[styles.backgroundOrb, styles.backgroundOrbBlue]} />
            <View style={[styles.backgroundOrb, styles.backgroundOrbYellow]} />
            <View style={[styles.backgroundOrb, styles.backgroundOrbGreen]} />
        </View>
    );
}

function Brand({ compact = false, inverse = false }) {
    return (
        <View style={[styles.brand, compact && styles.brandCompact]}>
            <View style={styles.logoCrop}>
                <Image source={require("./assets/floridah-healthcare-logo.png")} style={styles.logoImage} resizeMode="stretch" accessibilityLabel="Floridah Healthcare logo" />
            </View>
            <View>
                <Text style={[styles.brandName, inverse && styles.brandNameInverse]}>Floridah</Text>
                <Text style={[styles.brandSub, inverse && styles.brandSubInverse]}>Healthcare</Text>
                {!compact ? <Text style={[styles.brandSlogan, inverse && styles.brandSloganInverse]}>Your health is our priority</Text> : null}
            </View>
        </View>
    );
}

function SectionHeading({ title, subtitle }) {
    return <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.sectionSubtitle}>{subtitle}</Text></View>;
}

function EmptyState({ text }) {
    return <View style={styles.empty}><Text style={styles.muted}>{text}</Text></View>;
}

function ErrorBox({ text }) {
    return <View style={styles.errorBox}><Text style={styles.errorText}>{text}</Text></View>;
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: COLORS.background },
    flex: { flex: 1 },
    authPage: { flexGrow: 1, padding: 18, paddingBottom: 48 },
    authPanel: { width: "100%", maxWidth: 560, alignSelf: "center", padding: 20, borderWidth: 1, borderColor: COLORS.line, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.96)", shadowColor: COLORS.ink, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 20, elevation: 3 },
    chromeBand: { flexDirection: "row", height: 5, borderRadius: 5, overflow: "hidden", marginBottom: 18 },
    chromeBandSegment: { flex: 1 },
    backgroundDecor: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" },
    backgroundOrb: { position: "absolute", borderRadius: 999 },
    backgroundOrbBlue: { width: 220, height: 220, right: -100, top: 100, backgroundColor: "rgba(66,133,244,0.17)" },
    backgroundOrbYellow: { width: 170, height: 170, left: -90, top: 370, backgroundColor: "rgba(235,155,116,0.16)" },
    backgroundOrbGreen: { width: 190, height: 190, right: -95, top: 590, backgroundColor: "rgba(26,115,232,0.10)" },
    authBrandRow: { alignItems: "center", justifyContent: "center", position: "relative" },
    brand: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginBottom: 30, marginTop: 16 },
    brandCompact: { justifyContent: "flex-start", margin: 0 },
    settingsButton: { position: "absolute", right: 0, top: 17, width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line },
    settingsIcon: { color: COLORS.teal, fontSize: 22, fontWeight: "700" },
    logoCrop: { width: 62, height: 46, overflow: "hidden", backgroundColor: COLORS.white },
    logoImage: { position: "absolute", top: 0, left: 0, width: 62, height: 62 },
    brandName: { color: COLORS.ink, fontSize: 20, fontWeight: "800" },
    brandNameInverse: { color: COLORS.white },
    brandSub: { color: COLORS.teal, fontSize: 15, fontWeight: "700" },
    brandSubInverse: { color: "#fff" },
    brandSlogan: { color: COLORS.muted, fontSize: 12, marginTop: 5 },
    brandSloganInverse: { color: COLORS.muted },
    eyebrow: { color: COLORS.teal, fontSize: 12, fontWeight: "800", letterSpacing: 2 },
    authEyebrow: { color: COLORS.teal, fontSize: 12, fontWeight: "800", letterSpacing: 2 },
    welcome: { color: COLORS.ink, fontSize: 38, fontWeight: "800", marginTop: 16 },
    authWelcome: { color: COLORS.ink, fontSize: 38, fontWeight: "800", marginTop: 16 },
    subtitle: { color: COLORS.muted, fontSize: 17, lineHeight: 26, marginTop: 8, marginBottom: 22 },
    authSubtitle: { color: COLORS.muted, fontSize: 17, lineHeight: 26, marginTop: 8, marginBottom: 22 },
    field: { marginTop: 14 },
    label: { color: COLORS.ink, fontSize: 14, fontWeight: "700", marginBottom: 7 },
    input: { minHeight: 48, borderColor: COLORS.line, borderWidth: 1, borderRadius: 12, backgroundColor: COLORS.white, color: COLORS.ink, paddingHorizontal: 13, paddingVertical: 11 },
    passwordInputWrap: { position: "relative", justifyContent: "center" },
    passwordInput: { paddingRight: 56 },
    passwordToggle: { position: "absolute", right: 0, top: 0, bottom: 0, width: 50, alignItems: "center", justifyContent: "center" },
    eyeIcon: { width: 22, height: 15, borderWidth: 1.8, borderColor: COLORS.muted, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    eyePupil: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.muted },
    eyeSlash: { position: "absolute", width: 26, height: 2, borderRadius: 1, backgroundColor: COLORS.muted, transform: [{ rotate: "-38deg" }] },
    multiline: { minHeight: 86, textAlignVertical: "top" },
    choices: { gap: 8, paddingRight: 8 },
    choice: { borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, backgroundColor: COLORS.white, paddingVertical: 10, paddingHorizontal: 13 },
    choiceActive: { backgroundColor: COLORS.mint, borderColor: COLORS.teal },
    choiceText: { color: COLORS.muted, fontWeight: "700", fontSize: 13 },
    choiceTextActive: { color: COLORS.tealDark },
    button: { minHeight: 42, paddingHorizontal: 14, paddingVertical: 11, backgroundColor: COLORS.teal, borderRadius: 11, alignItems: "center", justifyContent: "center", marginTop: 16, alignSelf: "flex-start" },
    buttonFullWidth: { alignSelf: "stretch" },
    button_primary: { backgroundColor: COLORS.teal },
    button_danger: { backgroundColor: "#fff0f1", borderWidth: 1, borderColor: "#efcdd2" },
    button_plain: { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line },
    buttonSmall: { minHeight: 34, paddingHorizontal: 10, paddingVertical: 7, marginTop: 7 },
    buttonText: { color: COLORS.white, fontWeight: "800", fontSize: 14 },
    buttonTextSecondary: { color: COLORS.tealDark },
    buttonTextSmall: { fontSize: 12 },
    card: { backgroundColor: COLORS.white, borderColor: COLORS.line, borderWidth: 1, borderRadius: 17, padding: 17, marginBottom: 14 },
    recordCard: { backgroundColor: "#f8fbff" },
    clinicalFormCard: { backgroundColor: "#f8fbff", marginTop: 12 },
    clinicalFormBrand: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
    clinicalFormLogo: { width: 52, height: 52, borderRadius: 13 },
    clinicalFormTitle: { color: COLORS.tealDark, fontWeight: "800", fontSize: 18 },
    clinicalFormSlogan: { color: COLORS.teal, fontWeight: "700", fontSize: 12, marginTop: 4 },
    clinicalMetaGrid: { gap: 8, marginBottom: 14 },
    clinicalMeta: { backgroundColor: COLORS.white, borderRadius: 12, padding: 11 },
    clinicalMetaWide: { width: "100%" },
    authFormCard: { backgroundColor: "transparent", borderWidth: 0, borderRadius: 0, padding: 0, marginBottom: 0 },
    cardTitle: { color: COLORS.ink, fontWeight: "800", fontSize: 18, flexShrink: 1 },
    rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    muted: { color: COLORS.muted, fontSize: 14, lineHeight: 21, marginTop: 4 },
    bodyText: { color: COLORS.ink, fontSize: 15, marginTop: 9, lineHeight: 22 },
    recordDetail: { color: COLORS.ink, fontSize: 14, lineHeight: 21, marginTop: 9 },
    recordLabel: { color: COLORS.tealDark, fontWeight: "800" },
    reportMetrics: { gap: 8, marginVertical: 14 },
    reportMetric: { backgroundColor: COLORS.mint, borderRadius: 13, padding: 13 },
    reportValue: { color: COLORS.tealDark, fontSize: 23, fontWeight: "800" },
    reportLabel: { color: COLORS.muted, fontSize: 13, marginTop: 4 },
    reportStatus: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: COLORS.line },
    appointmentDate: { color: COLORS.ink, fontSize: 15, marginTop: 12, fontWeight: "600" },
    status: { overflow: "hidden", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, color: COLORS.tealDark, backgroundColor: COLORS.mint, fontSize: 12, fontWeight: "800", marginTop: 8, alignSelf: "flex-start" },
    actionWrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 9 },
    divider: { borderTopWidth: 1, borderTopColor: COLORS.line, marginTop: 14, paddingTop: 12 },
    helper: { color: COLORS.muted, fontSize: 12, lineHeight: 18, marginTop: 10 },
    linkText: { color: COLORS.teal, textAlign: "center", fontSize: 15, fontWeight: "800", padding: 16 },
    authLinkText: { color: COLORS.teal, textAlign: "center", fontSize: 15, fontWeight: "800", padding: 16 },
    serverCard: { backgroundColor: COLORS.white, borderColor: COLORS.line, borderWidth: 1, borderRadius: 16, padding: 16, marginTop: 12 },
    connectionPrompt: { backgroundColor: COLORS.mint, borderColor: "#d2e3fc", borderWidth: 1, borderRadius: 15, padding: 14, marginBottom: 14 },
    connectionPromptTitle: { color: COLORS.tealDark, fontSize: 15, fontWeight: "800" },
    connectionStatus: { fontSize: 13, lineHeight: 19, fontWeight: "700", marginBottom: 14 },
    connectionReady: { color: COLORS.teal },
    connectionUnavailable: { color: COLORS.danger },
    accountDetails: { flex: 1 },
    buttonDisabled: { opacity: 0.55 },
    loading: { marginVertical: 14 },
    errorBox: { backgroundColor: COLORS.danger, padding: 13, borderRadius: 12, marginVertical: 10 },
    errorText: { color: COLORS.white, lineHeight: 20, fontWeight: "600" },
    successBox: { backgroundColor: COLORS.mint, padding: 13, borderRadius: 12, marginVertical: 10 },
    successText: { color: COLORS.tealDark, lineHeight: 20, fontWeight: "600" },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingVertical: 14 },
    signOutButton: { width: 42, height: 42, borderRadius: 14, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line, alignItems: "center", justifyContent: "center" },
    signOutIcon: { color: COLORS.teal, fontSize: 23, fontWeight: "800" },
    welcomeCard: { marginHorizontal: 0, marginBottom: 20, padding: 20, borderRadius: 22, backgroundColor: COLORS.teal, overflow: "hidden" },
    welcomeTopline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    welcomeEyebrow: { color: "#e8f0fe", fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
    welcomeColorDots: { flexDirection: "row", gap: 5 },
    welcomeDot: { width: 9, height: 9, borderRadius: 5 },
    welcomeTitle: { color: COLORS.white, fontSize: 25, lineHeight: 32, fontWeight: "800", marginTop: 14 },
    welcomeCopy: { color: "#e8f0fe", fontSize: 14, lineHeight: 21, marginTop: 7 },
    content: { paddingHorizontal: 16, paddingBottom: 38, flexGrow: 1 },
    homeSectionHeading: { marginBottom: 12 },
    homeSectionTitle: { color: COLORS.ink, fontSize: 20, fontWeight: "800" },
    homeSectionHint: { color: COLORS.muted, fontSize: 13, marginTop: 3 },
    shortcutGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
    shortcutCard: { width: "48.5%", minHeight: 132, padding: 14, borderRadius: 17, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.white },
    shortcutTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    shortcutIcon: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.mint },
    shortcutIconText: { color: COLORS.teal, fontSize: 22, fontWeight: "800" },
    shortcutArrow: { color: COLORS.teal, fontSize: 27, lineHeight: 30, fontWeight: "500" },
    shortcutTitle: { color: COLORS.ink, fontSize: 15, fontWeight: "800", marginTop: 12 },
    shortcutDetail: { color: COLORS.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
    adminSummary: { marginTop: 24, padding: 16, borderRadius: 17, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line },
    adminSummaryRow: { flexDirection: "row", marginTop: 14 },
    adminSummaryItem: { flex: 1 },
    adminSummaryValue: { color: COLORS.teal, fontSize: 23, fontWeight: "800" },
    adminSummaryLabel: { color: COLORS.muted, fontSize: 11, marginTop: 2 },
    backHome: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", marginTop: 4, marginBottom: 14, paddingVertical: 8, paddingRight: 12 },
    backHomeArrow: { color: COLORS.teal, fontSize: 27, lineHeight: 30, marginRight: 5 },
    backHomeText: { color: COLORS.teal, fontSize: 14, fontWeight: "800" },
    sectionHeading: { marginTop: 8, marginBottom: 14 },
    sectionTitle: { color: COLORS.ink, fontSize: 25, fontWeight: "800", marginBottom: 5 },
    sectionSubtitle: { color: COLORS.muted, fontSize: 14, lineHeight: 21, marginTop: 4 },
    empty: { borderWidth: 1, borderColor: COLORS.line, borderStyle: "dashed", borderRadius: 14, padding: 20, marginBottom: 14, alignItems: "center", backgroundColor: COLORS.white },
    footer: { color: COLORS.muted, textAlign: "center", fontSize: 12, marginTop: 12 },
});
