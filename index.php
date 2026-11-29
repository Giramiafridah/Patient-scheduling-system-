<?php
declare(strict_types=1);
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#f5f8ff">
    <meta name="description" content="Floridah Healthcare — Your health is our priority. Patient portal and appointment scheduling.">
    <meta name="referrer" content="no-referrer">
    <link rel="icon" href="assets/floridah-healthcare-logo.png" type="image/png">
    <link rel="stylesheet" href="assets/app.css?v=<?= filemtime(__DIR__ . '/assets/app.css') ?>">
    <title>Floridah Healthcare</title>
</head>
<body>
    <div id="app" aria-live="polite">
        <main class="loading-screen"><span class="spinner" aria-hidden="true"></span><p>Loading your secure workspace...</p></main>
    </div>
    <script src="assets/pages/access.js?v=<?= filemtime(__DIR__ . '/assets/pages/access.js') ?>" defer></script>
    <script src="assets/pages/accounts.js?v=<?= filemtime(__DIR__ . '/assets/pages/accounts.js') ?>" defer></script>
    <script src="assets/pages/reports.js?v=<?= filemtime(__DIR__ . '/assets/pages/reports.js') ?>" defer></script>
    <script src="assets/pages/audit.js?v=<?= filemtime(__DIR__ . '/assets/pages/audit.js') ?>" defer></script>
    <script src="assets/pages/schedule.js?v=<?= filemtime(__DIR__ . '/assets/pages/schedule.js') ?>" defer></script>
    <script src="assets/pages/patients.js?v=<?= filemtime(__DIR__ . '/assets/pages/patients.js') ?>" defer></script>
    <script src="assets/pages/providers.js?v=<?= filemtime(__DIR__ . '/assets/pages/providers.js') ?>" defer></script>
    <script src="assets/pages/reminders.js?v=<?= filemtime(__DIR__ . '/assets/pages/reminders.js') ?>" defer></script>
    <script src="assets/pages/medical-records.js?v=<?= filemtime(__DIR__ . '/assets/pages/medical-records.js') ?>" defer></script>
    <script src="assets/app.js?v=<?= filemtime(__DIR__ . '/assets/app.js') ?>" defer></script>
</body>
</html>
