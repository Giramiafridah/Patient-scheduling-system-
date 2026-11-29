<?php
declare(strict_types=1);

require __DIR__ . '/db.php';

ini_set('session.use_strict_mode', '1');
ini_set('display_errors', '0');
ini_set('log_errors', '1');
session_set_cookie_params([
    'httponly' => true,
    'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'samesite' => 'Lax',
    'path' => '/',
]);
session_start();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$requestHeaders = function_exists('getallheaders') ? getallheaders() : [];
$authorization = $_SERVER['HTTP_AUTHORIZATION']
    ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
    ?? $requestHeaders['Authorization']
    ?? $requestHeaders['authorization']
    ?? '';
$nativeTokenHash = null;
if (preg_match('/^Bearer ([a-f0-9]{64})$/i', $authorization, $matches)) {
    $nativeTokenHash = hash('sha256', strtolower($matches[1]));
}

if (!isset($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

function respond(array $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function input(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        respond(['error' => 'Request body must be valid JSON.'], 400);
    }
    return $data;
}

function requiredString(array $data, string $key, int $maxLength = 255): string
{
    $value = trim((string)($data[$key] ?? ''));
    $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
    if ($value === '' || $length > $maxLength) {
        respond(['error' => ucfirst($key) . ' is required and must be at most ' . $maxLength . ' characters.'], 422);
    }
    return $value;
}

function passwordCharacterLength(string $password): int
{
    if (function_exists('mb_strlen')) {
        return mb_strlen($password, 'UTF-8');
    }
    $length = preg_match_all('/./us', $password);
    return $length === false ? strlen($password) : $length;
}

function dateOfBirth(string $value): string
{
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    $errors = DateTimeImmutable::getLastErrors();
    if (!$date || $date->format('Y-m-d') !== $value
        || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))
        || $date > new DateTimeImmutable('today')) {
        respond(['error' => 'Enter a valid date of birth.'], 422);
    }
    return $date->format('Y-m-d');
}

function requireMethod(string $method): void
{
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        header('Allow: ' . $method);
        respond(['error' => 'Method not allowed.'], 405);
    }
}

function requireAuth(): array
{
    global $nativeTokenHash;
    if ($nativeTokenHash !== null) {
        $statement = db()->prepare(
            'SELECT u.UserID, u.Username, u.Email, u.Role, u.PatientID, u.ProviderID, u.IsActive,
                    pr.IsActive AS ProviderActive
             FROM api_tokens t JOIN users u ON u.UserID = t.UserID
             LEFT JOIN providers pr ON pr.ProviderID = u.ProviderID
             WHERE t.TokenHash = ? AND t.ExpiresAt > NOW()'
        );
        $statement->execute([$nativeTokenHash]);
        $user = $statement->fetch();
        if (!$user || !(int)$user['IsActive']) {
            respond(['error' => 'Your mobile session expired. Please sign in again.'], 401);
        }
        if ($user['Role'] === 'Healthcare Provider' && $user['ProviderID'] !== null && !(int)$user['ProviderActive']) {
            respond(['error' => 'This provider profile is inactive. Contact the administrator for help.'], 403);
        }
        unset($user['IsActive']);
        unset($user['ProviderActive']);
        db()->prepare('UPDATE users SET LastActivityAt = NOW() WHERE UserID = ?')->execute([(int)$user['UserID']]);
        return $user;
    }
    if (empty($_SESSION['user_id'])) {
        respond(['error' => 'Please sign in to continue.'], 401);
    }
    $statement = db()->prepare(
        'SELECT u.UserID, u.Username, u.Email, u.Role, u.PatientID, u.ProviderID,
                u.PasswordHash, u.IsActive, pr.IsActive AS ProviderActive
         FROM users u LEFT JOIN providers pr ON pr.ProviderID = u.ProviderID
         WHERE u.UserID = ?'
    );
    $statement->execute([(int)$_SESSION['user_id']]);
    $user = $statement->fetch();
    if (!$user) {
        session_destroy();
        respond(['error' => 'Your account could not be found. Please sign in again.'], 401);
    }
    if (!(int)$user['IsActive']) {
        $_SESSION = [];
        session_destroy();
        respond(['error' => 'This account is inactive. Contact the administrator for help.'], 403);
    }
    if ($user['Role'] === 'Healthcare Provider' && $user['ProviderID'] !== null && !(int)$user['ProviderActive']) {
        respond(['error' => 'This provider profile is inactive. Contact the administrator for help.'], 403);
    }
    if (empty($_SESSION['password_hash'])
        || !hash_equals((string)$_SESSION['password_hash'], (string)$user['PasswordHash'])) {
        $_SESSION = [];
        session_destroy();
        respond(['error' => 'Your password changed. Please sign in again.'], 401);
    }
    unset($user['PasswordHash']);
    unset($user['IsActive']);
    unset($user['ProviderActive']);
    db()->prepare('UPDATE users SET LastActivityAt = NOW() WHERE UserID = ?')->execute([(int)$user['UserID']]);
    return $user;
}

function requireRole(array $user, array $roles): void
{
    if (!in_array($user['Role'], $roles, true)) {
        respond(['error' => 'You do not have permission to perform this action.'], 403);
    }
}

function verifyCsrf(): void
{
    global $nativeTokenHash;
    if ($nativeTokenHash !== null || ($_SERVER['HTTP_X_CLIENT_PLATFORM'] ?? '') === 'android') {
        return;
    }
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($token) || !hash_equals((string)$_SESSION['csrf'], $token)) {
        respond(['error' => 'Your session expired. Refresh the page and try again.'], 419);
    }
}

function issueNativeToken(int $userId): ?string
{
    if (($_SERVER['HTTP_X_CLIENT_PLATFORM'] ?? '') !== 'android') {
        return null;
    }
    $token = bin2hex(random_bytes(32));
    $statement = db()->prepare(
        'INSERT INTO api_tokens (UserID, TokenHash, ExpiresAt) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 90 DAY))'
    );
    $statement->execute([$userId, hash('sha256', $token)]);
    return $token;
}

function appointmentDate(string $value): string
{
    $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $value);
    $errors = DateTimeImmutable::getLastErrors();
    if (!$date || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))) {
        respond(['error' => 'Choose a valid appointment date and time.'], 422);
    }
    if ($date <= new DateTimeImmutable()) {
        respond(['error' => 'Appointments must be scheduled for a future date and time.'], 422);
    }
    return $date->format('Y-m-d H:i:s');
}

function passwordResetConfiguration(): array
{
    $baseUrl = trim((string)(getenv('APP_BASE_URL') ?: ''));
    $from = trim((string)(getenv('MAIL_FROM') ?: ''));
    $parts = parse_url($baseUrl);
    if ($baseUrl === '' || !is_array($parts) || !isset($parts['scheme'], $parts['host'])
        || !in_array(strtolower($parts['scheme']), ['http', 'https'], true)
        || isset($parts['user']) || isset($parts['pass']) || isset($parts['query']) || isset($parts['fragment'])
        || !filter_var($from, FILTER_VALIDATE_EMAIL)) {
        respond(['error' => 'Password reset email is not configured. Configure APP_BASE_URL, MAIL_FROM, and the PHP mail transport, then restart Apache.'], 503);
    }
    if (trim((string)ini_get('sendmail_path')) === '') {
        respond(['error' => 'Password reset email is not configured. Set PHP sendmail_path to XAMPP Sendmail or configure a working PHP mail transport, then restart Apache.'], 503);
    }
    if (strtolower($parts['scheme']) !== 'https'
        && !in_array(strtolower($parts['host']), ['localhost', '127.0.0.1', '::1'], true)) {
        respond(['error' => 'Password reset requires HTTPS on non-local installations.'], 503);
    }
    return [rtrim($baseUrl, '/'), $from];
}

function sendPasswordResetEmail(string $email, string $username, string $url, string $token, string $from): bool
{
    $subject = 'Reset your Floridah Healthcare password';
    $body = "Hello {$username},\n\n"
        . "We received a request to reset your Floridah Healthcare password. "
        . "Use the secure link below within 30 minutes. If you did not request this, you can ignore this email.\n\n"
        . $url . "\n\n"
        . "To reset your password in the Android app, enter this one-time code on the Reset password screen:\n"
        . $token . "\n\n"
        . "For your security, this link can only be used once.\n";
    $headers = [
        'From' => $from,
        'Content-Type' => 'text/plain; charset=UTF-8',
        'X-Auto-Response-Suppress' => 'All',
    ];
    return mail($email, $subject, $body, $headers);
}

function appointmentScope(array $user): array
{
    if ($user['Role'] === 'Administrator') {
        return ['', []];
    }
    if ($user['Role'] === 'Patient') {
        return ['WHERE a.PatientID = ?', [(int)$user['PatientID']]];
    }
    return [
        "WHERE (a.ProviderID = ? OR EXISTS (
            SELECT 1 FROM accesscontrol ac
            WHERE ac.AppointmentID = a.AppointmentID
              AND ac.UserID = ?
              AND ac.AccessLevel IN ('Read-Only','Read-Write')
              AND (ac.ExpiresAt IS NULL OR ac.ExpiresAt > NOW())
        ))",
        [(int)($user['ProviderID'] ?? 0), (int)$user['UserID']],
    ];
}

function appointmentById(int $appointmentId): ?array
{
    $statement = db()->prepare(
        'SELECT AppointmentID, PatientID, ProviderID, AppointmentDateTime, Status
         FROM appointments WHERE AppointmentID = ?'
    );
    $statement->execute([$appointmentId]);
    $appointment = $statement->fetch();
    return $appointment ?: null;
}

function canManageAppointment(array $user, array $appointment): bool
{
    if ($user['Role'] === 'Administrator') {
        return true;
    }
    if ($user['Role'] === 'Patient') {
        return (int)$appointment['PatientID'] === (int)$user['PatientID'];
    }
    if ((int)($user['ProviderID'] ?? 0) === (int)$appointment['ProviderID']) {
        return true;
    }
    $statement = db()->prepare(
        "SELECT 1 FROM accesscontrol
         WHERE UserID = ? AND AppointmentID = ? AND AccessLevel = 'Read-Write'
           AND (ExpiresAt IS NULL OR ExpiresAt > NOW()) LIMIT 1"
    );
    $statement->execute([(int)$user['UserID'], (int)$appointment['AppointmentID']]);
    return (bool)$statement->fetchColumn();
}

function appointmentList(array $user): array
{
    [$where, $parameters] = appointmentScope($user);
    $providerMetadata = 'NULL AS PatientAgeAtVisit, NULL AS ProviderContactAtVisit, NULL AS PatientContactAtVisit';
    if ($user['Role'] === 'Healthcare Provider') {
        $providerId = (int)($user['ProviderID'] ?? 0);
        $providerMetadata = 'CASE WHEN a.ProviderID = ? THEN TIMESTAMPDIFF(YEAR, p.DateOfBirth, a.AppointmentDateTime) ELSE NULL END AS PatientAgeAtVisit,
                             CASE WHEN a.ProviderID = ? THEN pr.ContactInformation ELSE NULL END AS ProviderContactAtVisit,
                             CASE WHEN a.ProviderID = ? THEN p.ContactInformation ELSE NULL END AS PatientContactAtVisit';
        array_unshift($parameters, $providerId, $providerId, $providerId);
    }
    $statement = db()->prepare(
        "SELECT a.AppointmentID, a.PatientID, a.ProviderID, a.AppointmentDateTime,
                a.Status, a.ReasonForVisit,
                CONCAT(p.FirstName, ' ', p.LastName) AS PatientName,
                pr.ProviderName, pr.Specialty, {$providerMetadata}
         FROM appointments a
         JOIN patients p ON p.PatientID = a.PatientID
         JOIN providers pr ON pr.ProviderID = a.ProviderID
         {$where}
         ORDER BY a.AppointmentDateTime DESC"
    );
    $statement->execute($parameters);
    $appointments = $statement->fetchAll();
    foreach ($appointments as &$appointment) {
        $appointment['canManage'] = canManageAppointment($user, $appointment);
    }
    unset($appointment);
    return $appointments;
}

function clinicalText(array $data, string $key, int $maxLength, bool $required = false): ?string
{
    $value = trim((string)($data[$key] ?? ''));
    $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
    if (($required && $value === '') || $length > $maxLength) {
        respond([
            'error' => $required
                ? ucfirst($key) . ' is required and must be at most ' . $maxLength . ' characters.'
                : ucfirst($key) . ' must be at most ' . $maxLength . ' characters.',
        ], 422);
    }
    return $value === '' ? null : $value;
}

function clinicalDate(array $data, string $key, string $notBefore): ?string
{
    $value = trim((string)($data[$key] ?? ''));
    if ($value === '') {
        return null;
    }

    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    $errors = DateTimeImmutable::getLastErrors();
    if (!$date || $date->format('Y-m-d') !== $value
        || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))) {
        respond(['error' => 'Enter a valid next appointment date.'], 422);
    }
    if ($date < new DateTimeImmutable(substr($notBefore, 0, 10))) {
        respond(['error' => 'The next appointment cannot be earlier than the visit date.'], 422);
    }
    return $date->format('Y-m-d');
}

function medicalRecordList(array $user): array
{
    if ($user['Role'] === 'Patient' && $user['PatientID'] !== null) {
        $where = 'WHERE m.PatientID = ?';
        $parameters = [(int)$user['PatientID']];
    } elseif ($user['Role'] === 'Healthcare Provider' && $user['ProviderID'] !== null) {
        $where = 'WHERE m.ProviderID = ?';
        $parameters = [(int)$user['ProviderID']];
    } else {
        return [];
    }

    $statement = db()->prepare(
        "SELECT m.RecordID, m.AppointmentID, m.PatientID, m.ProviderID, m.VisitDate,
                m.Diagnosis, m.Symptoms, m.Vitals, m.Treatment, m.MedicationDetails,
                m.FollowUp, m.NextAppointmentDate, m.NextAppointmentReason, m.PatientContactAtVisit,
                m.ClinicalNotes, m.PatientNameAtVisit, m.PatientAgeAtVisit,
                m.ProviderNameAtVisit, m.ProviderContactAtVisit, m.CreatedAt,
                COALESCE(m.PatientNameAtVisit, CONCAT(p.FirstName, ' ', p.LastName)) AS PatientName,
                COALESCE(m.ProviderNameAtVisit, pr.ProviderName) AS ProviderName,
                COALESCE(m.ProviderContactAtVisit, pr.ContactInformation) AS ProviderContact,
                pr.Specialty
         FROM medical_records m
         JOIN patients p ON p.PatientID = m.PatientID
         JOIN providers pr ON pr.ProviderID = m.ProviderID
         {$where}
         ORDER BY m.VisitDate DESC, m.RecordID DESC"
    );
    $statement->execute($parameters);
    return $statement->fetchAll();
}

function auditEvent(array $actor, string $action, string $entityType, ?string $entityId = null, array $details = []): void
{
    $detailsJson = $details === []
        ? null
        : json_encode($details, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    $ipAddress = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    $userAgent = (string)($_SERVER['HTTP_USER_AGENT'] ?? '');
    $statement = db()->prepare(
        'INSERT INTO audit_events
            (ActorUserID, ActorUsername, ActorEmail, ActorRole, Action, EntityType, EntityID, Details, IpAddress, UserAgent)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $statement->execute([
        (int)$actor['UserID'],
        (string)$actor['Username'],
        $actor['Email'] !== null ? (string)$actor['Email'] : null,
        (string)$actor['Role'],
        $action,
        $entityType,
        $entityId,
        $detailsJson,
        $ipAddress !== '' ? substr($ipAddress, 0, 45) : null,
        $userAgent !== '' ? substr($userAgent, 0, 255) : null,
    ]);
}

function auditEventList(): array
{
    $statement = db()->query(
        'SELECT AuditEventID, ActorUsername, ActorEmail, ActorRole, Action,
                EntityType, EntityID, Details, IpAddress, CreatedAt
         FROM audit_events
         ORDER BY AuditEventID DESC
         LIMIT 200'
    );
    return $statement->fetchAll();
}

function reportDateRange(string $period, string $anchor): array
{
    if (!in_array($period, ['weekly', 'monthly'], true)) {
        respond(['error' => 'Choose a weekly or monthly report period.'], 422);
    }
    $anchor = trim($anchor) ?: date('Y-m-d');
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $anchor);
    $errors = DateTimeImmutable::getLastErrors();
    if (!$date || $date->format('Y-m-d') !== $anchor
        || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))) {
        respond(['error' => 'Choose a valid report date.'], 422);
    }

    $start = $period === 'weekly'
        ? $date->modify('monday this week')
        : $date->modify('first day of this month')->setTime(0, 0);
    $end = $period === 'weekly' ? $start->modify('+1 week') : $start->modify('+1 month');
    return [$start, $end];
}

function adminReport(string $period, string $anchor): array
{
    [$start, $end] = reportDateRange($period, $anchor);
    $startValue = $start->format('Y-m-d H:i:s');
    $endValue = $end->format('Y-m-d H:i:s');
    $statuses = ['Scheduled', 'Confirmed', 'Canceled', 'Completed', 'No-Show'];
    $statusCounts = array_fill_keys($statuses, 0);

    $statement = db()->prepare(
        'SELECT Status, COUNT(*) AS Total
         FROM appointments
         WHERE AppointmentDateTime >= ? AND AppointmentDateTime < ?
         GROUP BY Status'
    );
    $statement->execute([$startValue, $endValue]);
    foreach ($statement->fetchAll() as $row) {
        if (array_key_exists($row['Status'], $statusCounts)) {
            $statusCounts[$row['Status']] = (int)$row['Total'];
        }
    }

    $statement = db()->prepare(
        "SELECT COUNT(DISTINCT PatientID)
         FROM appointments
         WHERE Status = 'Completed' AND AppointmentDateTime >= ? AND AppointmentDateTime < ?"
    );
    $statement->execute([$startValue, $endValue]);
    $patientsTreated = (int)$statement->fetchColumn();

    $statement = db()->prepare(
        'SELECT COUNT(*) FROM medical_records WHERE CreatedAt >= ? AND CreatedAt < ?'
    );
    $statement->execute([$startValue, $endValue]);
    $recordsCreated = (int)$statement->fetchColumn();

    return [
        'period' => $period,
        'startDate' => $start->format('Y-m-d'),
        'endDate' => $end->modify('-1 day')->format('Y-m-d'),
        'statusCounts' => $statusCounts,
        'totalAppointments' => array_sum($statusCounts),
        'patientsTreated' => $patientsTreated,
        'recordsCreated' => $recordsCreated,
    ];
}

function dashboard(array $user): array
{
    $pdo = db();
    $appointments = appointmentList($user);
    $providerFilter = $user['Role'] === 'Administrator' ? '' : 'WHERE IsActive = 1';
    $providers = $pdo->query(
        "SELECT ProviderID, ProviderName, Specialty, ContactInformation, IsActive
         FROM providers {$providerFilter} ORDER BY ProviderName"
    )->fetchAll();

    $patients = [];
    if ($user['Role'] === 'Administrator') {
        $patients = $pdo->query(
            'SELECT PatientID, FirstName, LastName, DateOfBirth, Gender, ContactInformation
             FROM patients ORDER BY LastName, FirstName'
        )->fetchAll();
    } elseif ($user['Role'] === 'Patient' && $user['PatientID'] !== null) {
        $statement = $pdo->prepare(
            'SELECT PatientID, FirstName, LastName, DateOfBirth, Gender, ContactInformation
             FROM patients WHERE PatientID = ?'
        );
        $statement->execute([(int)$user['PatientID']]);
        $patients = $statement->fetchAll();
    }

    $providerAccounts = [];
    $accounts = [];
    $access = [];
    $reminders = [];
    if ($user['Role'] === 'Administrator') {
        $accounts = $pdo->query(
            "SELECT u.UserID, u.Username, u.Email, u.Role, u.PatientID, u.ProviderID,
                    u.IsActive, u.LastActivityAt,
                    CASE
                        WHEN u.Role = 'Patient' THEN CONCAT(p.FirstName, ' ', p.LastName)
                        WHEN u.Role = 'Healthcare Provider' THEN pr.ProviderName
                        ELSE u.Username
                    END AS DisplayName,
                    pr.IsActive AS ProviderActive,
                    CASE
                        WHEN u.IsActive = 1 AND u.LastActivityAt >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
                        THEN 1 ELSE 0
                    END AS IsOnline
             FROM users u
             LEFT JOIN patients p ON p.PatientID = u.PatientID
             LEFT JOIN providers pr ON pr.ProviderID = u.ProviderID
             WHERE u.Role IN ('Administrator', 'Patient', 'Healthcare Provider')
             ORDER BY u.Role, DisplayName"
        )->fetchAll();
        $providerAccounts = $pdo->query(
            "SELECT u.UserID, u.Username, p.ProviderName
             FROM users u LEFT JOIN providers p ON p.ProviderID = u.ProviderID
             WHERE u.Role = 'Healthcare Provider' AND u.IsActive = 1 AND p.IsActive = 1
             ORDER BY u.Username"
        )->fetchAll();
        $access = $pdo->query(
            'SELECT ac.AccessControlID, ac.UserID, ac.AppointmentID, ac.AccessLevel, ac.ExpiresAt,
                    u.Username, CONCAT(p.FirstName, " ", p.LastName) AS PatientName,
                    pr.ProviderName, a.AppointmentDateTime
             FROM accesscontrol ac
             JOIN users u ON u.UserID = ac.UserID
             LEFT JOIN appointments a ON a.AppointmentID = ac.AppointmentID
             LEFT JOIN patients p ON p.PatientID = a.PatientID
             LEFT JOIN providers pr ON pr.ProviderID = a.ProviderID
             ORDER BY ac.CreatedAt DESC'
        )->fetchAll();
    }

    if ($user['Role'] === 'Administrator') {
        $reminders = $pdo->query(
            'SELECT r.ReminderID, r.AppointmentID, r.ReminderDateTime, r.ReminderType, r.ReminderStatus,
                    CONCAT(p.FirstName, " ", p.LastName) AS PatientName, pr.ProviderName
             FROM appointmentreminders r
             JOIN appointments a ON a.AppointmentID = r.AppointmentID
             JOIN patients p ON p.PatientID = a.PatientID
             JOIN providers pr ON pr.ProviderID = a.ProviderID
             ORDER BY r.ReminderDateTime DESC'
        )->fetchAll();
    } else {
        $visibleIds = array_column($appointments, 'AppointmentID');
        if ($visibleIds) {
            $placeholders = implode(',', array_fill(0, count($visibleIds), '?'));
            $statement = $pdo->prepare(
                "SELECT r.ReminderID, r.AppointmentID, r.ReminderDateTime, r.ReminderType, r.ReminderStatus,
                        CONCAT(p.FirstName, ' ', p.LastName) AS PatientName, pr.ProviderName
                 FROM appointmentreminders r
                 JOIN appointments a ON a.AppointmentID = r.AppointmentID
                 JOIN patients p ON p.PatientID = a.PatientID
                 JOIN providers pr ON pr.ProviderID = a.ProviderID
                 WHERE r.AppointmentID IN ({$placeholders})
                 ORDER BY r.ReminderDateTime DESC"
            );
            $statement->execute($visibleIds);
            $reminders = $statement->fetchAll();
        }
    }

    $activeProviderCount = (int)$pdo->query(
        'SELECT COUNT(*) FROM providers WHERE IsActive = 1'
    )->fetchColumn();
    $counts = [
        'patients' => (int)$pdo->query('SELECT COUNT(*) FROM patients')->fetchColumn(),
        'providers' => (int)$pdo->query('SELECT COUNT(*) FROM providers')->fetchColumn(),
        'activeProviders' => $activeProviderCount,
        'activePatients' => $user['Role'] === 'Administrator'
            ? (int)$pdo->query(
                "SELECT COUNT(DISTINCT p.PatientID)
                 FROM patients p JOIN users u ON u.PatientID = p.PatientID
                 WHERE u.Role = 'Patient' AND u.IsActive = 1"
            )->fetchColumn()
            : null,
        'activeAccounts' => $user['Role'] === 'Administrator'
            ? count(array_filter($accounts, static fn(array $account): bool => (int)$account['IsOnline'] === 1))
            : null,
        'upcoming' => count(array_filter(
            $appointments,
            static fn(array $appointment): bool =>
                $appointment['AppointmentDateTime'] >= date('Y-m-d H:i:s')
                && !in_array($appointment['Status'], ['Canceled', 'Completed', 'No-Show'], true)
        )),
    ];

    return [
        'user' => $user,
        'counts' => $counts,
        'appointments' => $appointments,
        'patients' => $patients,
        'providers' => $providers,
        'providerAccounts' => $providerAccounts,
        'accounts' => $accounts,
        'access' => $access,
        'reminders' => $reminders,
        'medicalRecords' => medicalRecordList($user),
        'auditEvents' => $user['Role'] === 'Administrator' ? auditEventList() : [],
        'csrf' => $_SESSION['csrf'],
    ];
}

function findAppointment(int $id): array
{
    $appointment = appointmentById($id);
    if (!$appointment) {
        respond(['error' => 'Appointment not found.'], 404);
    }
    return $appointment;
}

function ensureProviderExists(int $providerId): void
{
    $statement = db()->prepare('SELECT 1 FROM providers WHERE ProviderID = ? AND IsActive = 1');
    $statement->execute([$providerId]);
    if (!$statement->fetchColumn()) {
        respond(['error' => 'Choose an active healthcare provider.'], 422);
    }
}

function ensureNoProviderConflict(int $providerId, string $dateTime, ?int $exceptId = null): void
{
    $sql = "SELECT 1 FROM appointments
            WHERE ProviderID = ? AND AppointmentDateTime = ? AND Status <> 'Canceled'";
    $params = [$providerId, $dateTime];
    if ($exceptId !== null) {
        $sql .= ' AND AppointmentID <> ?';
        $params[] = $exceptId;
    }
    $sql .= ' LIMIT 1';
    $statement = db()->prepare($sql);
    $statement->execute($params);
    if ($statement->fetchColumn()) {
        respond(['error' => 'This provider already has an appointment at that time. Choose another time.'], 409);
    }
}

try {
    $action = (string)($_GET['action'] ?? '');

    if ($action === 'csrf') {
        requireMethod('GET');
        respond(['csrf' => $_SESSION['csrf']]);
    }

    if ($action === 'health') {
        requireMethod('GET');
        $pdo = db();
        $requiredColumns = [
            'users.Email',
            'users.PatientID',
            'users.ProviderID',
            'users.IsActive',
            'users.LastActivityAt',
            'providers.IsActive',
            'accesscontrol.ExpiresAt',
            'api_tokens.TokenID',
            'password_reset_tokens.ResetTokenID',
            'password_reset_tokens.UserID',
            'password_reset_tokens.TokenHash',
            'password_reset_tokens.ExpiresAt',
            'password_reset_tokens.CreatedAt',
            'medical_records.RecordID',
            'medical_records.PatientNameAtVisit',
            'medical_records.PatientAgeAtVisit',
            'medical_records.ProviderNameAtVisit',
            'medical_records.ProviderContactAtVisit',
            'medical_records.PatientContactAtVisit',
            'medical_records.MedicationDetails',
            'medical_records.NextAppointmentDate',
            'medical_records.NextAppointmentReason',
            'audit_events.AuditEventID',
        ];
        $columnRows = $pdo->query(
            "SELECT TABLE_NAME, COLUMN_NAME
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME IN ('users','providers','accesscontrol','api_tokens','password_reset_tokens','medical_records','audit_events')"
        )->fetchAll();
        $available = [];
        foreach ($columnRows as $row) {
            $available[$row['TABLE_NAME'] . '.' . $row['COLUMN_NAME']] = true;
        }
        $missingRequirements = array_values(array_filter(
            $requiredColumns,
            static fn(string $column): bool => !isset($available[$column])
        ));
        respond([
            'api' => 'connected',
            'database' => 'connected',
            'schemaReady' => $missingRequirements === [],
            'missingRequirements' => $missingRequirements,
            'csrf' => $_SESSION['csrf'],
        ]);
    }

    if ($action === 'login' || $action === 'register') {
        requireMethod('POST');
        verifyCsrf();
        $data = input();
        $pdo = db();

        if ($action === 'login') {
            $identifier = requiredString($data, 'identifier', 255);
            $password = (string)($data['password'] ?? '');
            $statement = $pdo->prepare(
                'SELECT UserID, PasswordHash, IsActive
                 FROM users WHERE (Username = ? OR Email = ?) AND IsActive = 1 LIMIT 1'
            );
            $statement->execute([$identifier, $identifier]);
            $account = $statement->fetch();
            if (!$account || !password_verify($password, $account['PasswordHash'])) {
                respond(['error' => 'The email/username or password is incorrect.'], 401);
            }
            session_regenerate_id(true);
            $_SESSION['user_id'] = (int)$account['UserID'];
            $_SESSION['password_hash'] = (string)$account['PasswordHash'];
            $_SESSION['csrf'] = bin2hex(random_bytes(32));
            $nativeToken = issueNativeToken((int)$account['UserID']);
            $user = requireAuth();
            auditEvent($user, 'login', 'account', (string)$user['UserID']);
            respond(['dashboard' => dashboard($user), 'token' => $nativeToken]);
        }

        $username = requiredString($data, 'username', 50);
        $email = strtolower(requiredString($data, 'email', 255));
        $password = (string)($data['password'] ?? '');
        $firstName = requiredString($data, 'firstName', 50);
        $lastName = requiredString($data, 'lastName', 50);
        $dob = dateOfBirth((string)($data['dateOfBirth'] ?? ''));
        $gender = (string)($data['gender'] ?? '');
        $contact = requiredString($data, 'contactInformation', 255);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            respond(['error' => 'Enter a valid email address.'], 422);
        }
        if (strlen($password) < 10) {
            respond(['error' => 'Choose a password with at least 10 characters.'], 422);
        }
        if (!in_array($gender, ['Male', 'Female', 'Other', 'Prefer not to say'], true)) {
            respond(['error' => 'Choose a valid gender option.'], 422);
        }
        $statement = $pdo->prepare(
            'SELECT 1 FROM users WHERE Username = ? OR Email = ? LIMIT 1'
        );
        $statement->execute([$username, $email]);
        if ($statement->fetchColumn()) {
            respond(['error' => 'That username or email is already in use.'], 409);
        }

        $pdo->beginTransaction();
        try {
            $statement = $pdo->prepare(
                'INSERT INTO patients (FirstName, LastName, DateOfBirth, Gender, ContactInformation)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $statement->execute([$firstName, $lastName, $dob, $gender, $contact]);
            $patientId = (int)$pdo->lastInsertId();
            $statement = $pdo->prepare(
                "INSERT INTO users (Username, Email, PasswordHash, Role, PatientID)
                 VALUES (?, ?, ?, 'Patient', ?)"
            );
            $passwordHash = password_hash($password, PASSWORD_DEFAULT);
            $statement->execute([$username, $email, $passwordHash, $patientId]);
            $userId = (int)$pdo->lastInsertId();
            $pdo->commit();
        } catch (Throwable $error) {
            $pdo->rollBack();
            throw $error;
        }
        session_regenerate_id(true);
        $_SESSION['user_id'] = $userId;
        $_SESSION['password_hash'] = $passwordHash;
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
        $nativeToken = issueNativeToken($userId);
        $user = requireAuth();
        auditEvent($user, 'self-registration', 'patient', (string)$patientId, ['accountUserId' => $userId]);
        respond(['dashboard' => dashboard($user), 'token' => $nativeToken], 201);
    }

    if ($action === 'forgot-password' || $action === 'reset-password') {
        requireMethod('POST');
        verifyCsrf();
        $data = input();
        $pdo = db();

        if ($action === 'forgot-password') {
            $email = strtolower(trim((string)($data['email'] ?? '')));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                respond(['ok' => true, 'message' => 'If an account matches that email, a password-reset link will be sent.']);
            }
            [$baseUrl, $from] = passwordResetConfiguration();
            $statement = $pdo->prepare(
                'SELECT UserID, Username, Email FROM users WHERE LOWER(Email) = ? LIMIT 1'
            );
            $statement->execute([$email]);
            $account = $statement->fetch();
            if (!$account) {
                respond(['ok' => true, 'message' => 'If an account matches that email, a password-reset link will be sent.']);
            }

            $statement = $pdo->prepare(
                'SELECT 1 FROM password_reset_tokens
                 WHERE UserID = ? AND CreatedAt > DATE_SUB(NOW(), INTERVAL 60 SECOND) LIMIT 1'
            );
            $statement->execute([(int)$account['UserID']]);
            if ($statement->fetchColumn()) {
                respond(['ok' => true, 'message' => 'If an account matches that email, a password-reset link will be sent.']);
            }

            $resetToken = bin2hex(random_bytes(32));
            $pdo->beginTransaction();
            $statement = $pdo->prepare('DELETE FROM password_reset_tokens WHERE UserID = ?');
            $statement->execute([(int)$account['UserID']]);
            $statement = $pdo->prepare(
                'INSERT INTO password_reset_tokens (UserID, TokenHash, ExpiresAt)
                 VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))'
            );
            $statement->execute([(int)$account['UserID'], hash('sha256', $resetToken)]);
            $pdo->commit();

            $resetUrl = $baseUrl . '/?reset=' . rawurlencode($resetToken);
            if (!sendPasswordResetEmail((string)$account['Email'], (string)$account['Username'], $resetUrl, $resetToken, $from)) {
                $statement = $pdo->prepare(
                    'DELETE FROM password_reset_tokens WHERE UserID = ? AND TokenHash = ?'
                );
                $statement->execute([(int)$account['UserID'], hash('sha256', $resetToken)]);
                error_log('Floridah Healthcare could not send a password-reset email. Check the PHP mail transport configuration.');
            }
            respond(['ok' => true, 'message' => 'If an account matches that email, a password-reset link will be sent.']);
        }

        $email = strtolower(requiredString($data, 'email', 255));
        $resetToken = strtolower(trim((string)($data['token'] ?? '')));
        $newPassword = (string)($data['newPassword'] ?? '');
        $confirmPassword = (string)($data['confirmPassword'] ?? '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            respond(['error' => 'Enter a valid email address.'], 422);
        }
        if (!preg_match('/^[a-f0-9]{64}$/', $resetToken)) {
            respond(['error' => 'This password-reset link is invalid or expired. Request a new one.'], 422);
        }
        if (passwordCharacterLength($newPassword) < 10) {
            respond(['error' => 'Choose a password with at least 10 characters.'], 422);
        }
        if ($newPassword !== $confirmPassword) {
            respond(['error' => 'The passwords do not match.'], 422);
        }

        $pdo->beginTransaction();
        $statement = $pdo->prepare(
            'SELECT users.UserID, users.Username, users.Email, users.Role
             FROM password_reset_tokens tokens
             JOIN users ON users.UserID = tokens.UserID
             WHERE tokens.TokenHash = ? AND LOWER(users.Email) = ? AND tokens.ExpiresAt > NOW()
             FOR UPDATE'
        );
        $statement->execute([hash('sha256', $resetToken), $email]);
        $target = $statement->fetch();
        if (!$target) {
            $pdo->rollBack();
            respond(['error' => 'This password-reset link is invalid or expired. Request a new one.'], 422);
        }
        $userId = (int)$target['UserID'];
        $statement = $pdo->prepare('UPDATE users SET PasswordHash = ? WHERE UserID = ?');
        $statement->execute([password_hash($newPassword, PASSWORD_DEFAULT), $userId]);
        $statement = $pdo->prepare('DELETE FROM password_reset_tokens WHERE UserID = ?');
        $statement->execute([$userId]);
        $statement = $pdo->prepare('DELETE FROM api_tokens WHERE UserID = ?');
        $statement->execute([$userId]);
        auditEvent($target, 'password-reset', 'account', (string)$userId);
        $pdo->commit();
        $_SESSION = [];
        session_destroy();
        respond(['ok' => true, 'message' => 'Your password has been reset. Sign in with your new password.']);
    }

    if ($action === 'logout') {
        requireMethod('POST');
        verifyCsrf();
        $user = requireAuth();
        auditEvent($user, 'logout', 'account', (string)$user['UserID']);
        global $nativeTokenHash;
        if ($nativeTokenHash !== null) {
            $statement = db()->prepare('DELETE FROM api_tokens WHERE TokenHash = ?');
            $statement->execute([$nativeTokenHash]);
        }
        $_SESSION = [];
        session_destroy();
        respond(['ok' => true]);
    }

    $user = requireAuth();
    if ($action === 'dashboard') {
        requireMethod('GET');
        respond(dashboard($user));
    }
    if ($action === 'reports') {
        requireMethod('GET');
        requireRole($user, ['Administrator']);
        respond(adminReport((string)($_GET['period'] ?? ''), (string)($_GET['anchor'] ?? '')));
    }
    if ($action === 'reports-csv') {
        requireMethod('GET');
        requireRole($user, ['Administrator']);
        $report = adminReport((string)($_GET['period'] ?? ''), (string)($_GET['anchor'] ?? ''));
        $output = fopen('php://temp', 'r+');
        fputcsv($output, ['Metric', 'Value']);
        fputcsv($output, ['Period', $report['period']]);
        fputcsv($output, ['Start date', $report['startDate']]);
        fputcsv($output, ['End date', $report['endDate']]);
        fputcsv($output, ['Total appointments', $report['totalAppointments']]);
        fputcsv($output, ['Distinct patients treated', $report['patientsTreated']]);
        fputcsv($output, ['Medical records created', $report['recordsCreated']]);
        fputcsv($output, []);
        fputcsv($output, ['Appointment status', 'Count']);
        foreach ($report['statusCounts'] as $status => $count) {
            fputcsv($output, [$status, $count]);
        }
        rewind($output);
        $csv = stream_get_contents($output);
        fclose($output);
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="care-report-' . $report['period'] . '-' . $report['startDate'] . '.csv"');
        echo $csv;
        exit;
    }
    requireMethod('POST');
    verifyCsrf();
    $data = input();
    $pdo = db();

    switch ($action) {
        case 'create-appointment':
            requireRole($user, ['Patient', 'Administrator']);
            $patientId = $user['Role'] === 'Patient'
                ? (int)$user['PatientID']
                : (int)($data['patientId'] ?? 0);
            $providerId = (int)($data['providerId'] ?? 0);
            $dateTime = appointmentDate((string)($data['dateTime'] ?? ''));
            $reason = trim((string)($data['reason'] ?? ''));
            $reasonLength = function_exists('mb_strlen') ? mb_strlen($reason, 'UTF-8') : strlen($reason);
            if ($reasonLength > 2000) {
                respond(['error' => 'The reason for visit must be at most 2,000 characters.'], 422);
            }
            $statement = $pdo->prepare('SELECT 1 FROM patients WHERE PatientID = ?');
            $statement->execute([$patientId]);
            if (!$statement->fetchColumn()) {
                respond(['error' => 'Choose a valid patient.'], 422);
            }
            ensureProviderExists($providerId);
            ensureNoProviderConflict($providerId, $dateTime);
            $statement = $pdo->prepare(
                "INSERT INTO appointments (PatientID, ProviderID, AppointmentDateTime, Status, ReasonForVisit)
                 VALUES (?, ?, ?, 'Scheduled', ?)"
            );
            $statement->execute([$patientId, $providerId, $dateTime, $reason ?: null]);
            auditEvent($user, 'appointment-created', 'appointment', (string)$pdo->lastInsertId());
            respond(['dashboard' => dashboard($user)], 201);

        case 'update-status':
            $appointment = findAppointment((int)($data['appointmentId'] ?? 0));
            $status = (string)($data['status'] ?? '');
            $statement = $pdo->prepare('SELECT 1 FROM medical_records WHERE AppointmentID = ? LIMIT 1');
            $statement->execute([(int)$appointment['AppointmentID']]);
            if ($statement->fetchColumn() && $status !== 'Completed') {
                respond(['error' => 'An appointment with a medical record must remain completed.'], 409);
            }
            if ($user['Role'] === 'Patient') {
                if (!canManageAppointment($user, $appointment) || $status !== 'Canceled') {
                    respond(['error' => 'Patients may only cancel their own appointments.'], 403);
                }
            } else {
                requireRole($user, ['Healthcare Provider', 'Administrator']);
                if (!canManageAppointment($user, $appointment)) {
                    respond(['error' => 'You do not have write access to this appointment.'], 403);
                }
                if (!in_array($status, ['Scheduled', 'Confirmed', 'Canceled', 'Completed', 'No-Show'], true)) {
                    respond(['error' => 'Choose a valid appointment status.'], 422);
                }
            }
            $statement = $pdo->prepare('UPDATE appointments SET Status = ? WHERE AppointmentID = ?');
            $statement->execute([$status, (int)$appointment['AppointmentID']]);
            auditEvent($user, 'appointment-status-changed', 'appointment', (string)$appointment['AppointmentID'], ['status' => $status]);
            respond(['dashboard' => dashboard($user)]);

        case 'create-medical-record':
            requireRole($user, ['Healthcare Provider']);
            $appointment = findAppointment((int)($data['appointmentId'] ?? 0));
            if ((int)$appointment['ProviderID'] !== (int)$user['ProviderID']) {
                respond(['error' => 'Only the provider assigned to this appointment can add its medical record.'], 403);
            }
            if ($appointment['Status'] !== 'Completed') {
                respond(['error' => 'Mark the appointment completed before adding a medical record.'], 409);
            }
            $diagnosis = clinicalText($data, 'diagnosis', 4000, true);
            $symptoms = clinicalText($data, 'symptoms', 4000);
            $vitals = clinicalText($data, 'vitals', 2000);
            $treatment = clinicalText($data, 'treatment', 4000, true);
            $medicationDetails = clinicalText($data, 'medicationDetails', 4000);
            $followUp = clinicalText($data, 'followUp', 4000);
            $nextAppointmentDate = clinicalDate($data, 'nextAppointmentDate', (string)$appointment['AppointmentDateTime']);
            $nextAppointmentReason = clinicalText($data, 'nextAppointmentReason', 4000);
            if (($nextAppointmentDate === null) !== ($nextAppointmentReason === null)) {
                respond(['error' => 'Enter both the next appointment date and reason, or leave both blank.'], 422);
            }
            $clinicalNotes = clinicalText($data, 'clinicalNotes', 10000);
            $hasPatientContact = array_key_exists('patientContact', $data);
            $patientContact = $hasPatientContact
                ? clinicalText($data, 'patientContact', 255)
                : null;
            $statement = $pdo->prepare(
                "SELECT CONCAT(p.FirstName, ' ', p.LastName) AS PatientName,
                        TIMESTAMPDIFF(YEAR, p.DateOfBirth, a.AppointmentDateTime) AS PatientAge,
                        p.ContactInformation AS PatientContact,
                        pr.ProviderName, pr.ContactInformation AS ProviderContact
                 FROM appointments a
                 JOIN patients p ON p.PatientID = a.PatientID
                 JOIN providers pr ON pr.ProviderID = a.ProviderID
                 WHERE a.AppointmentID = ? AND a.ProviderID = ?"
            );
            $statement->execute([(int)$appointment['AppointmentID'], (int)$user['ProviderID']]);
            $visitIdentity = $statement->fetch();
            if (!$visitIdentity) {
                respond(['error' => 'The patient and assigned provider details could not be loaded.'], 409);
            }
            $patientContactAtVisit = $hasPatientContact ? $patientContact : $visitIdentity['PatientContact'];
            $statement = $pdo->prepare(
                'INSERT INTO medical_records
                    (AppointmentID, PatientID, ProviderID, VisitDate, PatientNameAtVisit, PatientAgeAtVisit,
                     PatientContactAtVisit, ProviderNameAtVisit, ProviderContactAtVisit, Diagnosis, Symptoms, Vitals,
                     Treatment, MedicationDetails, FollowUp, NextAppointmentDate, NextAppointmentReason, ClinicalNotes)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $statement->execute([
                (int)$appointment['AppointmentID'],
                (int)$appointment['PatientID'],
                (int)$appointment['ProviderID'],
                $appointment['AppointmentDateTime'],
                $visitIdentity['PatientName'],
                (int)$visitIdentity['PatientAge'],
                $patientContactAtVisit,
                $visitIdentity['ProviderName'],
                $visitIdentity['ProviderContact'],
                $diagnosis,
                $symptoms,
                $vitals,
                $treatment,
                $medicationDetails,
                $followUp,
                $nextAppointmentDate,
                $nextAppointmentReason,
                $clinicalNotes,
            ]);
            auditEvent($user, 'medical-record-created', 'medical-record', (string)$pdo->lastInsertId(), [
                'appointmentId' => (int)$appointment['AppointmentID'],
            ]);
            respond(['dashboard' => dashboard($user)], 201);

        case 'set-account-status':
            requireRole($user, ['Administrator']);
            $targetUserId = (int)($data['userId'] ?? 0);
            $isActive = filter_var($data['isActive'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($targetUserId <= 0 || $isActive === null) {
                respond(['error' => 'Choose an account and a valid active status.'], 422);
            }
            $statement = $pdo->prepare(
                "SELECT UserID, Role, ProviderID FROM users
                 WHERE UserID = ? AND Role IN ('Patient', 'Healthcare Provider')"
            );
            $statement->execute([$targetUserId]);
            $target = $statement->fetch();
            if (!$target) {
                respond(['error' => 'Patient/provider account not found.'], 404);
            }
            $statement = $pdo->prepare('UPDATE users SET IsActive = ? WHERE UserID = ?');
            $statement->execute([$isActive ? 1 : 0, $targetUserId]);
            if ($target['Role'] === 'Healthcare Provider' && $target['ProviderID'] !== null) {
                $statement = $pdo->prepare('UPDATE providers SET IsActive = ? WHERE ProviderID = ?');
                $statement->execute([$isActive ? 1 : 0, (int)$target['ProviderID']]);
            }
            if (!$isActive) {
                $statement = $pdo->prepare('DELETE FROM api_tokens WHERE UserID = ?');
                $statement->execute([$targetUserId]);
            }
            auditEvent($user, $isActive ? 'account-reactivated' : 'account-deactivated', 'account', (string)$targetUserId);
            respond(['dashboard' => dashboard($user)]);

        case 'create-admin':
            requireRole($user, ['Administrator']);
            $username = requiredString($data, 'username', 50);
            $email = strtolower(requiredString($data, 'email', 255));
            $password = (string)($data['password'] ?? '');
            $confirmPassword = (string)($data['confirmPassword'] ?? '');
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                respond(['error' => 'Enter a valid email address.'], 422);
            }
            if (strlen($password) < 10) {
                respond(['error' => 'Choose a password with at least 10 characters.'], 422);
            }
            if ($password !== $confirmPassword) {
                respond(['error' => 'The passwords do not match.'], 422);
            }
            $statement = $pdo->prepare('SELECT 1 FROM users WHERE Username = ? OR Email = ? LIMIT 1');
            $statement->execute([$username, $email]);
            if ($statement->fetchColumn()) {
                respond(['error' => 'That username or email is already in use.'], 409);
            }
            $pdo->beginTransaction();
            try {
                $statement = $pdo->prepare(
                    "INSERT INTO users (Username, Email, PasswordHash, Role)
                     VALUES (?, ?, ?, 'Administrator')"
                );
                $statement->execute([$username, $email, password_hash($password, PASSWORD_DEFAULT)]);
                $newUserId = (int)$pdo->lastInsertId();
                auditEvent($user, 'administrator-created', 'account', (string)$newUserId);
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            respond(['dashboard' => dashboard($user)], 201);

        case 'set-provider-status':
            requireRole($user, ['Administrator']);
            $providerId = (int)($data['providerId'] ?? 0);
            $isActive = filter_var($data['isActive'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($providerId <= 0 || $isActive === null) {
                respond(['error' => 'Choose a provider and a valid active status.'], 422);
            }
            $statement = $pdo->prepare('UPDATE providers SET IsActive = ? WHERE ProviderID = ?');
            $statement->execute([$isActive ? 1 : 0, $providerId]);
            if ($statement->rowCount() === 0) {
                $statement = $pdo->prepare('SELECT 1 FROM providers WHERE ProviderID = ?');
                $statement->execute([$providerId]);
                if (!$statement->fetchColumn()) {
                    respond(['error' => 'Provider not found.'], 404);
                }
            }
            if (!$isActive) {
                $statement = $pdo->prepare(
                    "DELETE t FROM api_tokens t JOIN users u ON u.UserID = t.UserID
                     WHERE u.ProviderID = ?"
                );
                $statement->execute([$providerId]);
            }
            auditEvent($user, $isActive ? 'provider-activated' : 'provider-deactivated', 'provider', (string)$providerId);
            respond(['dashboard' => dashboard($user)]);

        case 'reschedule-appointment':
            requireRole($user, ['Patient', 'Healthcare Provider', 'Administrator']);
            $appointment = findAppointment((int)($data['appointmentId'] ?? 0));
            if (!canManageAppointment($user, $appointment)) {
                respond(['error' => 'You do not have write access to this appointment.'], 403);
            }
            $statement = $pdo->prepare('SELECT 1 FROM medical_records WHERE AppointmentID = ? LIMIT 1');
            $statement->execute([(int)$appointment['AppointmentID']]);
            if ($statement->fetchColumn()) {
                respond(['error' => 'An appointment with a medical record cannot be rescheduled.'], 409);
            }
            $providerId = (int)($data['providerId'] ?? $appointment['ProviderID']);
            $dateTime = appointmentDate((string)($data['dateTime'] ?? ''));
            ensureProviderExists($providerId);
            ensureNoProviderConflict($providerId, $dateTime, (int)$appointment['AppointmentID']);
            $statement = $pdo->prepare(
                'UPDATE appointments SET ProviderID = ?, AppointmentDateTime = ? WHERE AppointmentID = ?'
            );
            $statement->execute([$providerId, $dateTime, (int)$appointment['AppointmentID']]);
            auditEvent($user, 'appointment-rescheduled', 'appointment', (string)$appointment['AppointmentID'], [
                'providerId' => $providerId,
            ]);
            respond(['dashboard' => dashboard($user)]);

        case 'delete-appointment':
            requireRole($user, ['Administrator']);
            $appointment = findAppointment((int)($data['appointmentId'] ?? 0));
            $statement = $pdo->prepare('SELECT 1 FROM medical_records WHERE AppointmentID = ? LIMIT 1');
            $statement->execute([(int)$appointment['AppointmentID']]);
            if ($statement->fetchColumn()) {
                respond(['error' => 'This appointment has a medical record and cannot be deleted.'], 409);
            }
            $pdo->beginTransaction();
            $statement = $pdo->prepare('DELETE FROM accesscontrol WHERE AppointmentID = ?');
            $statement->execute([(int)$data['appointmentId']]);
            $statement = $pdo->prepare('DELETE FROM appointments WHERE AppointmentID = ?');
            $statement->execute([(int)$data['appointmentId']]);
            auditEvent($user, 'appointment-deleted', 'appointment', (string)$appointment['AppointmentID']);
            $pdo->commit();
            respond(['dashboard' => dashboard($user)]);

        case 'create-patient':
            requireRole($user, ['Administrator']);
            $firstName = requiredString($data, 'firstName', 50);
            $lastName = requiredString($data, 'lastName', 50);
            $dob = dateOfBirth((string)($data['dateOfBirth'] ?? ''));
            $gender = (string)($data['gender'] ?? '');
            $contact = requiredString($data, 'contactInformation', 255);
            if (!in_array($gender, ['Male', 'Female', 'Other', 'Prefer not to say'], true)) {
                respond(['error' => 'Choose a valid gender.'], 422);
            }
            $portalUserId = null;
            $pdo->beginTransaction();
            try {
                $statement = $pdo->prepare(
                    'INSERT INTO patients (FirstName, LastName, DateOfBirth, Gender, ContactInformation)
                     VALUES (?, ?, ?, ?, ?)'
                );
                $statement->execute([$firstName, $lastName, $dob, $gender, $contact]);
                $patientId = (int)$pdo->lastInsertId();
                if (!empty($data['username']) || !empty($data['email']) || !empty($data['password'])) {
                    $username = requiredString($data, 'username', 50);
                    $email = strtolower(requiredString($data, 'email', 255));
                    $password = (string)($data['password'] ?? '');
                    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 10) {
                        respond(['error' => 'For a patient account, provide a valid email and a password of at least 10 characters.'], 422);
                    }
                    $statement = $pdo->prepare('SELECT 1 FROM users WHERE Username = ? OR Email = ? LIMIT 1');
                    $statement->execute([$username, $email]);
                    if ($statement->fetchColumn()) {
                        respond(['error' => 'That username or email is already in use.'], 409);
                    }
                    $statement = $pdo->prepare(
                        "INSERT INTO users (Username, Email, PasswordHash, Role, PatientID)
                         VALUES (?, ?, ?, 'Patient', ?)"
                    );
                    $statement->execute([$username, $email, password_hash($password, PASSWORD_DEFAULT), $patientId]);
                    $portalUserId = (int)$pdo->lastInsertId();
                }
                auditEvent($user, 'patient-created', 'patient', (string)$patientId, [
                    'portalAccountCreated' => $portalUserId !== null,
                    'accountUserId' => $portalUserId,
                ]);
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            respond(['dashboard' => dashboard($user)], 201);

        case 'update-patient':
            requireRole($user, ['Administrator']);
            $patientId = (int)($data['patientId'] ?? 0);
            $firstName = requiredString($data, 'firstName', 50);
            $lastName = requiredString($data, 'lastName', 50);
            $dob = dateOfBirth((string)($data['dateOfBirth'] ?? ''));
            $gender = (string)($data['gender'] ?? '');
            $contact = requiredString($data, 'contactInformation', 255);
            if (!in_array($gender, ['Male', 'Female', 'Other', 'Prefer not to say'], true)) {
                respond(['error' => 'Choose a valid gender.'], 422);
            }
            $statement = $pdo->prepare('SELECT 1 FROM patients WHERE PatientID = ?');
            $statement->execute([$patientId]);
            if (!$statement->fetchColumn()) {
                respond(['error' => 'Patient not found.'], 404);
            }
            $statement = $pdo->prepare(
                'UPDATE patients SET FirstName = ?, LastName = ?, DateOfBirth = ?, Gender = ?,
                 ContactInformation = ? WHERE PatientID = ?'
            );
            $statement->execute([$firstName, $lastName, $dob, $gender, $contact, $patientId]);
            auditEvent($user, 'patient-updated', 'patient', (string)$patientId);
            respond(['dashboard' => dashboard($user)]);

        case 'delete-patient':
            requireRole($user, ['Administrator']);
            $patientId = (int)($data['patientId'] ?? 0);
            $statement = $pdo->prepare('SELECT 1 FROM patients WHERE PatientID = ?');
            $statement->execute([$patientId]);
            if (!$statement->fetchColumn()) {
                respond(['error' => 'Patient not found.'], 404);
            }
            $statement = $pdo->prepare('SELECT 1 FROM medical_records WHERE PatientID = ? LIMIT 1');
            $statement->execute([$patientId]);
            if ($statement->fetchColumn()) {
                respond(['error' => 'This patient has medical records and cannot be deleted.'], 409);
            }
            $pdo->beginTransaction();
            $statement = $pdo->prepare(
                'DELETE ac FROM accesscontrol ac
                 JOIN appointments a ON a.AppointmentID = ac.AppointmentID
                 WHERE a.PatientID = ?'
            );
            $statement->execute([$patientId]);
            $statement = $pdo->prepare('DELETE FROM users WHERE PatientID = ?');
            $statement->execute([$patientId]);
            $statement = $pdo->prepare('DELETE FROM patients WHERE PatientID = ?');
            $statement->execute([$patientId]);
            auditEvent($user, 'patient-deleted', 'patient', (string)$patientId);
            $pdo->commit();
            respond(['dashboard' => dashboard($user)]);

        case 'create-provider':
            requireRole($user, ['Administrator']);
            $name = requiredString($data, 'providerName', 100);
            $specialty = requiredString($data, 'specialty', 100);
            $contact = requiredString($data, 'contactInformation', 255);
            $providerUserId = null;
            $pdo->beginTransaction();
            try {
                $statement = $pdo->prepare(
                    'INSERT INTO providers (ProviderName, Specialty, ContactInformation) VALUES (?, ?, ?)'
                );
                $statement->execute([$name, $specialty, $contact]);
                $providerId = (int)$pdo->lastInsertId();
                if (!empty($data['username']) || !empty($data['email']) || !empty($data['password'])) {
                    $username = requiredString($data, 'username', 50);
                    $email = strtolower(requiredString($data, 'email', 255));
                    $password = (string)($data['password'] ?? '');
                    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 10) {
                        respond(['error' => 'For a provider account, provide a valid email and a password of at least 10 characters.'], 422);
                    }
                    $statement = $pdo->prepare('SELECT 1 FROM users WHERE Username = ? OR Email = ? LIMIT 1');
                    $statement->execute([$username, $email]);
                    if ($statement->fetchColumn()) {
                        respond(['error' => 'That username or email is already in use.'], 409);
                    }
                    $statement = $pdo->prepare(
                        "INSERT INTO users (Username, Email, PasswordHash, Role, ProviderID)
                         VALUES (?, ?, ?, 'Healthcare Provider', ?)"
                    );
                    $statement->execute([$username, $email, password_hash($password, PASSWORD_DEFAULT), $providerId]);
                    $providerUserId = (int)$pdo->lastInsertId();
                }
                auditEvent($user, 'provider-created', 'provider', (string)$providerId, [
                    'signInAccountCreated' => $providerUserId !== null,
                    'accountUserId' => $providerUserId,
                ]);
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $error;
            }
            respond(['dashboard' => dashboard($user)], 201);

        case 'update-provider':
            requireRole($user, ['Administrator']);
            $providerId = (int)($data['providerId'] ?? 0);
            $name = requiredString($data, 'providerName', 100);
            $specialty = requiredString($data, 'specialty', 100);
            $contact = requiredString($data, 'contactInformation', 255);
            $statement = $pdo->prepare('SELECT 1 FROM providers WHERE ProviderID = ?');
            $statement->execute([$providerId]);
            if (!$statement->fetchColumn()) {
                respond(['error' => 'Provider not found.'], 404);
            }
            $statement = $pdo->prepare(
                'UPDATE providers SET ProviderName = ?, Specialty = ?, ContactInformation = ?
                 WHERE ProviderID = ?'
            );
            $statement->execute([$name, $specialty, $contact, $providerId]);
            auditEvent($user, 'provider-updated', 'provider', (string)$providerId);
            respond(['dashboard' => dashboard($user)]);

        case 'delete-provider':
            requireRole($user, ['Administrator']);
            $providerId = (int)($data['providerId'] ?? 0);
            $statement = $pdo->prepare('SELECT 1 FROM providers WHERE ProviderID = ?');
            $statement->execute([$providerId]);
            if (!$statement->fetchColumn()) {
                respond(['error' => 'Provider not found.'], 404);
            }
            $statement = $pdo->prepare('SELECT 1 FROM medical_records WHERE ProviderID = ? LIMIT 1');
            $statement->execute([$providerId]);
            if ($statement->fetchColumn()) {
                respond(['error' => 'This provider has medical records and cannot be deleted.'], 409);
            }
            $pdo->beginTransaction();
            $statement = $pdo->prepare(
                'DELETE ac FROM accesscontrol ac
                 JOIN appointments a ON a.AppointmentID = ac.AppointmentID
                 WHERE a.ProviderID = ?'
            );
            $statement->execute([$providerId]);
            $statement = $pdo->prepare('DELETE FROM users WHERE ProviderID = ?');
            $statement->execute([$providerId]);
            $statement = $pdo->prepare('DELETE FROM providers WHERE ProviderID = ?');
            $statement->execute([$providerId]);
            auditEvent($user, 'provider-deleted', 'provider', (string)$providerId);
            $pdo->commit();
            respond(['dashboard' => dashboard($user)]);

        case 'grant-access':
            requireRole($user, ['Administrator']);
            $providerUserId = (int)($data['userId'] ?? 0);
            $appointmentId = (int)($data['appointmentId'] ?? 0);
            $level = (string)($data['accessLevel'] ?? '');
            if (!in_array($level, ['Read-Only', 'Read-Write', 'No Access'], true)) {
                respond(['error' => 'Choose a valid access level.'], 422);
            }
            $statement = $pdo->prepare("SELECT 1 FROM users WHERE UserID = ? AND Role = 'Healthcare Provider'");
            $statement->execute([$providerUserId]);
            if (!$statement->fetchColumn()) {
                respond(['error' => 'Choose a valid provider account.'], 422);
            }
            findAppointment($appointmentId);
            $expiry = null;
            if (!empty($data['expiresIn'])) {
                $hours = (int)$data['expiresIn'];
                if (!in_array($hours, [1, 6, 12, 24, 168, 720], true)) {
                    respond(['error' => 'Choose a valid access duration.'], 422);
                }
                $expiryDate = (new DateTimeImmutable())->modify("+{$hours} hours");
                $expiry = $expiryDate->format('Y-m-d H:i:s');
            } elseif (!empty($data['expiresAt'])) {
                $expiryDate = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', (string)$data['expiresAt']);
                if (!$expiryDate || $expiryDate <= new DateTimeImmutable()) {
                    respond(['error' => 'Access expiry must be a future date and time.'], 422);
                }
                $expiry = $expiryDate->format('Y-m-d H:i:s');
            }
            $statement = $pdo->prepare(
                'SELECT AccessControlID FROM accesscontrol WHERE UserID = ? AND AppointmentID = ? LIMIT 1'
            );
            $statement->execute([$providerUserId, $appointmentId]);
            $accessId = $statement->fetchColumn();
            if ($accessId) {
                $statement = $pdo->prepare(
                    'UPDATE accesscontrol SET AccessLevel = ?, ExpiresAt = ? WHERE AccessControlID = ?'
                );
                $statement->execute([$level, $expiry, (int)$accessId]);
                $auditAction = 'appointment-access-updated';
            } else {
                $statement = $pdo->prepare(
                    'INSERT INTO accesscontrol (UserID, AppointmentID, AccessLevel, ExpiresAt)
                     VALUES (?, ?, ?, ?)'
                );
                $statement->execute([$providerUserId, $appointmentId, $level, $expiry]);
                $accessId = (int)$pdo->lastInsertId();
                $auditAction = 'appointment-access-granted';
            }
            auditEvent($user, $auditAction, 'appointment-access', (string)$accessId, [
                'providerUserId' => $providerUserId,
                'appointmentId' => $appointmentId,
                'accessLevel' => $level,
            ]);
            respond(['dashboard' => dashboard($user)]);

        case 'revoke-access':
            requireRole($user, ['Administrator']);
            $accessId = (int)($data['accessControlId'] ?? 0);
            $statement = $pdo->prepare('SELECT UserID, AppointmentID FROM accesscontrol WHERE AccessControlID = ?');
            $statement->execute([$accessId]);
            $access = $statement->fetch();
            if (!$access) {
                respond(['error' => 'Appointment access rule not found.'], 404);
            }
            $statement = $pdo->prepare('DELETE FROM accesscontrol WHERE AccessControlID = ?');
            $statement->execute([$accessId]);
            auditEvent($user, 'appointment-access-revoked', 'appointment-access', (string)$accessId, [
                'providerUserId' => (int)$access['UserID'],
                'appointmentId' => (int)$access['AppointmentID'],
            ]);
            respond(['dashboard' => dashboard($user)]);

        case 'create-reminder':
            requireRole($user, ['Administrator', 'Patient']);
            $appointmentId = (int)($data['appointmentId'] ?? 0);
            $appointment = findAppointment($appointmentId);
            if ($user['Role'] === 'Patient' && !canManageAppointment($user, $appointment)) {
                respond(['error' => 'You can only manage reminders for your own appointments.'], 403);
            }
            $type = (string)($data['reminderType'] ?? '');
            $status = (string)($data['reminderStatus'] ?? '');
            if (!in_array($type, ['SMS', 'Email', 'Phone Call'], true)
                || !in_array($status, ['Sent', 'Delivered', 'Failed'], true)) {
                respond(['error' => 'Choose a valid reminder type and delivery status.'], 422);
            }
            $reminderTime = appointmentDate((string)($data['reminderDateTime'] ?? ''));
            $statement = $pdo->prepare(
                'INSERT INTO appointmentreminders
                 (AppointmentID, ReminderDateTime, ReminderType, ReminderStatus) VALUES (?, ?, ?, ?)'
            );
            $statement->execute([$appointmentId, $reminderTime, $type, $status]);
            auditEvent($user, 'reminder-recorded', 'reminder', (string)$pdo->lastInsertId(), [
                'appointmentId' => $appointmentId,
                'reminderType' => $type,
                'deliveryStatus' => $status,
            ]);
            respond(['dashboard' => dashboard($user)], 201);

        default:
            respond(['error' => 'Unknown API action.'], 404);
    }
} catch (PDOException $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('Floridah Healthcare database error: ' . $error->getMessage());
    respond(['error' => 'A database operation failed. Check the server configuration and database schema.'], 500);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('Floridah Healthcare API error: ' . $error->getMessage());
    respond(['error' => 'The request could not be completed. Check the server log for details.'], 500);
}
