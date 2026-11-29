<?php
declare(strict_types=1);

require dirname(__DIR__) . '/db.php';

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$username = trim($argv[1] ?? '');
$email = strtolower(trim($argv[2] ?? ''));
$password = getenv('ADMIN_INITIAL_PASSWORD') ?: '';

if ($username === '' || strlen($username) > 50 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Usage: set ADMIN_INITIAL_PASSWORD, then run php scripts/create-admin.php <username> <email>\n");
    exit(2);
}
if (strlen($password) < 10) {
    fwrite(STDERR, "ADMIN_INITIAL_PASSWORD must contain at least 10 characters.\n");
    exit(2);
}

$pdo = db();
$statement = $pdo->query("SELECT COUNT(*) FROM users WHERE Role = 'Administrator'");
if ((int)$statement->fetchColumn() > 0) {
    fwrite(STDERR, "An administrator account already exists; no account was created.\n");
    exit(1);
}

$statement = $pdo->prepare('SELECT 1 FROM users WHERE Username = ? OR Email = ? LIMIT 1');
$statement->execute([$username, $email]);
if ($statement->fetchColumn()) {
    fwrite(STDERR, "That username or email is already in use.\n");
    exit(1);
}

$statement = $pdo->prepare(
    "INSERT INTO users (Username, Email, PasswordHash, Role)
     VALUES (?, ?, ?, 'Administrator')"
);
$statement->execute([$username, $email, password_hash($password, PASSWORD_DEFAULT)]);
fwrite(STDOUT, "Administrator account created. Remove ADMIN_INITIAL_PASSWORD from the environment.\n");
