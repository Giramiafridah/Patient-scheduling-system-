param(
    [string]$XamppRoot = 'C:\xampp',
    [string]$BaseUrl = 'http://localhost/patient%20system',
    [string]$SenderEmail = 'fridahgiramia@gmail.com'
)

$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this script from an elevated PowerShell window so it can update the XAMPP PHP configuration.'
}

if ($BaseUrl -notmatch '^https?://(localhost|127\.0\.0\.1)(:\d+)?/[^?#]+$') {
    throw 'For this local XAMPP setup, BaseUrl must use localhost or 127.0.0.1 and include the project path.'
}
try {
    $null = New-Object System.Net.Mail.MailAddress($SenderEmail)
} catch {
    throw 'SenderEmail must be a valid email address.'
}

$sendmailIni = Join-Path $XamppRoot 'sendmail\sendmail.ini'
$sendmailExe = Join-Path $XamppRoot 'sendmail\sendmail.exe'
$phpIni = Join-Path $XamppRoot 'php\php.ini'
$projectRoot = Split-Path -Parent $PSScriptRoot
$htaccess = Join-Path $projectRoot '.htaccess'
foreach ($path in @($sendmailIni, $sendmailExe, $phpIni)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "Required XAMPP mail file is missing: $path"
    }
}

$securePassword = Read-Host 'Enter the Gmail app password (not your regular Gmail password)' -AsSecureString
if ($securePassword.Length -eq 0) {
    throw 'A Gmail app password is required.'
}
$passwordPointer = [IntPtr]::Zero
try {
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $appPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer) -replace '\s', ''
} finally {
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
}
if ($appPassword.Length -eq 0) {
    throw 'A Gmail app password is required.'
}

$encoding = [Text.Encoding]::Default
function Set-ConfigEntry {
    param(
        [string]$Path,
        [string]$Name,
        [string]$Value,
        [string]$Prefix = '',
        [string]$Separator = '=',
        [string]$MatchPattern = ''
    )

    $pattern = $MatchPattern
    if (-not $pattern) {
        $pattern = '^\s*;?\s*' + [regex]::Escape($Name) + '\s*='
    }
    $replacement = $Prefix + $Name + $Separator + $Value
    $lines = New-Object 'System.Collections.Generic.List[string]'
    $found = $false
    foreach ($line in [IO.File]::ReadAllLines($Path)) {
        if ($line -match $pattern) {
            $lines.Add($replacement)
            $found = $true
        } else {
            $lines.Add($line)
        }
    }
    if (-not $found) {
        $lines.Add($replacement)
    }
    [IO.File]::WriteAllLines($Path, $lines, $encoding)
}

$sendmailBackup = $sendmailIni + '.reset-backup'
if (-not (Test-Path -LiteralPath $sendmailBackup)) {
    $backupLines = foreach ($line in [IO.File]::ReadAllLines($sendmailIni)) {
        if ($line -match '^\s*;?\s*(auth_username|auth_password)\s*=') {
            $Matches[1] + '='
        } else {
            $line
        }
    }
    [IO.File]::WriteAllLines($sendmailBackup, [string[]]$backupLines, $encoding)
}
$phpBackup = $phpIni + '.reset-backup'
if (-not (Test-Path -LiteralPath $phpBackup)) {
    Copy-Item -LiteralPath $phpIni -Destination $phpBackup
}

Set-ConfigEntry -Path $sendmailIni -Name 'smtp_server' -Value 'smtp.gmail.com'
Set-ConfigEntry -Path $sendmailIni -Name 'smtp_port' -Value '587'
Set-ConfigEntry -Path $sendmailIni -Name 'smtp_ssl' -Value 'tls'
Set-ConfigEntry -Path $sendmailIni -Name 'auth_username' -Value $SenderEmail
Set-ConfigEntry -Path $sendmailIni -Name 'auth_password' -Value $appPassword
Set-ConfigEntry -Path $sendmailIni -Name 'force_sender' -Value $SenderEmail
Set-ConfigEntry -Path $sendmailIni -Name 'hostname' -Value 'localhost'
Set-ConfigEntry -Path $phpIni -Name 'sendmail_path' -Value ('"\"' + $sendmailExe + '\" -t -i"')

if (-not (Test-Path -LiteralPath $htaccess)) {
    [IO.File]::WriteAllText($htaccess, '', $encoding)
}
Set-ConfigEntry -Path $htaccess -Name 'APP_BASE_URL' -Value ('"' + $BaseUrl.TrimEnd('/') + '"') -Prefix 'SetEnv ' -Separator ' ' -MatchPattern '^\s*SetEnv\s+APP_BASE_URL\s+'
Set-ConfigEntry -Path $htaccess -Name 'MAIL_FROM' -Value ('"' + $SenderEmail + '"') -Prefix 'SetEnv ' -Separator ' ' -MatchPattern '^\s*SetEnv\s+MAIL_FROM\s+'

$appPassword = $null
$securePassword.Dispose()
Write-Output 'Gmail reset email settings were written. Restart Apache in XAMPP before testing a reset request.'
Write-Output "The app password is stored in $sendmailIni; keep that file private and never commit or share it."
