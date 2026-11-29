##GIRAMIA FRIDAH 24/U/2374/GIW/PS
# Floridah Healthcare

**Your health is our priority.**

The website and the native Android app use the same PHP API and the same MariaDB/MySQL database. The website is served by XAMPP; the Android project is in `mobile/`.
The supplied logo artwork is used on both platforms and as the Android launcher icon. The original image file is kept unchanged. In the website and app header, the logo's symbol is shown with the updated app name and slogan as separate text.

## Database setup

1. Create a database named `patient_scheduling` in phpMyAdmin.
2. Import the supplied `patient_scheduling.sql` into that database.
3. Import [`database/upgrade.sql`](database/upgrade.sql) once. It adds patient/provider account links, email sign-in, appointment access expiry, and the `No-Show` status, and creates Android API tokens. Do not run this one-time upgrade more than once.
4. Import [`database/password-reset-upgrade.sql`](database/password-reset-upgrade.sql) to add password-reset tokens. This separate migration is safe to rerun if that table already exists.
5. Import [`database/account-status-upgrade.sql`](database/account-status-upgrade.sql) once. It adds patient/provider activation state and last-activity tracking for the administrator dashboard. Do not run this one-time upgrade more than once.
6. Import [`database/medical-records-upgrade.sql`](database/medical-records-upgrade.sql) to add append-only provider visit records. It is safe to rerun.
7. Import [`database/medical-record-form-upgrade.sql`](database/medical-record-form-upgrade.sql) once to add patient/doctor details captured at the visit and backfill existing records. Do not run this one-time upgrade more than once.
8. Import [`database/medical-record-details-upgrade.sql`](database/medical-record-details-upgrade.sql) once to add visit-time patient contact, medication details, and next-appointment fields. Do not run this one-time upgrade more than once.
9. Import [`database/audit-log-upgrade.sql`](database/audit-log-upgrade.sql) to add the append-only application audit trail. It is safe to rerun.
10. Copy this project into `C:\xampp\htdocs\patient system`. The default database connection is `127.0.0.1`, port `3306`, database `patient_scheduling`, user `root`, and an empty password. For other settings, define `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASS` in the PHP/Apache environment.
11. In a terminal with PHP on `PATH`, set an initial administrator password of at least 10 characters and create the administrator:

   ```powershell
   $secure = Read-Host "Initial administrator password" -AsSecureString
   $env:ADMIN_INITIAL_PASSWORD = (New-Object System.Net.NetworkCredential("", $secure)).Password
   php scripts\create-admin.php admin admin@example.com
   Remove-Item Env:ADMIN_INITIAL_PASSWORD
   Remove-Variable secure
   ```

11. Start Apache and MySQL in XAMPP and open `http://localhost/patient%20system/`.

New patient accounts are available from the sign-in screen. Administrators can create patient/provider profiles and optionally create their sign-in accounts.

## Password reset email

The website's sign-in, registration, forgot-password, and reset-password views have separate URLs (for example `?page=forgot-password`); the Android app displays these as separate screens. Reset emails contain a secure website link and a one-time code: the website link opens the reset page with the code prefilled, while Android users paste the code into the app. Both platforms also require the account email, a new password of at least 10 characters, and its confirmation. Codes are single-use, expire after 30 minutes, and are checked against the supplied email address.

### Local XAMPP with Gmail

This project includes [`scripts/configure-gmail-reset.ps1`](scripts/configure-gmail-reset.ps1) to connect XAMPP's bundled Sendmail relay to Gmail. First enable 2-Step Verification for the sender account and create a Google App Password. Then open PowerShell as Administrator and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\xampp\htdocs\patient system\scripts\configure-gmail-reset.ps1"
```

The script asks for the App Password using a hidden prompt, configures the local website URL and sender address, and makes a PHP/sendmail backup before changing settings. Restart Apache in XAMPP afterward. Sendmail stores its SMTP password in `C:\xampp\sendmail\sendmail.ini` as plain text; keep that file private and never commit or share it. The web app's public reset page also requires mail delivery to be configured and verified.

### Other deployments

Configure these environment variables for the Apache/PHP process:

- `APP_BASE_URL`: the public base URL of the website, with no trailing slash or query, for example `https://clinic.example` (local development can use `http://localhost/patient%20system`).
- `MAIL_FROM`: a valid sender address, for example `care@clinic.example`.

Configure PHP's `mail()` transport or your hosting provider's SMTP relay to send mail from that address. Reset requests are intentionally given the same response whether or not an account exists. Use HTTPS for deployed reset links.

## Native Android app

The Expo project in `mobile/` builds a separate native Android app. Copy `mobile/.env.example` to `mobile/.env` and set `EXPO_PUBLIC_API_URL` to the absolute URL of this installation's `api.php`. This computer's current Wi-Fi address is `10.20.1.229`; it can change, so use the Windows Wi-Fi IPv4 address shown by `ipconfig` if it does. After changing `.env`, restart Metro with `npx expo start -c` and rebuild/reinstall the app. For an Android emulator with XAMPP on the same computer, use `http://10.0.2.2/patient%20system/api.php`. A physical phone must be on the same Wi-Fi as the computer and use its current Wi-Fi IPv4 address; cellular data alone cannot reach a private LAN address. `localhost` and `10.0.2.2` do not point to the computer from a physical phone. Apache must be running and allowed through Windows Firewall, and the login screen's **Save and test server** checks the API, database, and required migrations. Use HTTPS for deployments outside local development.

From `mobile/`, install dependencies and run the Android app:

```powershell
cd "C:\xampp\htdocs\patient system\mobile"
npm install
npx expo start
```

The Android project targets Expo SDK 58. If Metro was already running before installing/updating dependencies, stop it with `Ctrl+C` and start it again from the `mobile` folder so Expo Go receives the updated SDK 58 bundle.
If the app is already installed or Metro is serving an older bundle, stop Metro and restart it from `mobile/` with `npx expo start -c`, then scan the new QR code. This only refreshes the app bundle; it does not make XAMPP reachable from a phone unless the LAN/firewall setup above is correct.

For an Android emulator with Android Studio installed, run `npx expo run:android`. To build an installable APK, install/configure the Expo EAS CLI and run `eas build --platform android --profile preview` from `mobile/`; the `preview` profile produces an APK. The app stores its 90-day bearer token with Android secure storage; it does not depend on browser cookies. Use the same API URL and server/database for Android and the website.

The Android project enables cleartext HTTP for local XAMPP development. For any production deployment, serve the API over HTTPS and disable `usesCleartextTraffic` in `mobile/app.json`.

## Included workflows

- Patient sign-up/sign-in, self-service password reset, appointment booking, cancellation, rescheduling, and reminder history.
- Provider sign-in, assigned/authorized appointment schedule, and status updates.
- Administrator appointment, patient, provider, appointment-access, and reminder management, including patient/provider account activation, provider activation, and recent account activity.
- Time-limited provider access, role-checked API operations, prepared SQL statements, password hashing, session/CSRF protection for the website, and expiring bearer tokens for Android.

Appointment reminders in this release record delivery type, time, and status in the supplied database; sending SMS/email/phone calls requires a separately configured delivery provider.

Healthcare providers can add append-only, hospital-branded visit records from the Medical Records tab for their own completed appointments. If a visit is not marked Completed yet, update its status from Schedule and its form will appear on the Medical Records tab. Each record includes the hospital logo and slogan, patient name, age and contact at visit, visit date, medical condition, treatment, medication details, follow-up, and (when planned) the next appointment date and reason, plus the attending provider/contact. Only the patient who owns a record and its attending provider can retrieve it; patients have no create, edit, or delete API access. The administrator Reports tab provides calendar-week or calendar-month appointment status totals, distinct patients treated, medical records created, and CSV export; report endpoints are administrator-only.

Administrators can add other administrators from Accounts; patient and healthcare-provider profiles and optional sign-in accounts are managed from their respective tabs. The Audit Log tab shows the latest 200 successful sign-ins, password resets, and workspace changes, including actor, action, target, time, and source IP. Audit rows have no application update/delete action; preserve the database and its backups to retain this history.

Set PHP's `date.timezone` in `php.ini` to the clinic's local timezone so appointment validation and display are consistent.
