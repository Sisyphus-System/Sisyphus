# Adds or removes the install folder in the user PATH (HKCU\Environment).
# Run by hooks.nsh. NSIS truncates strings at 1024 characters, so the PATH must
# never go through an NSIS variable.
# The folder comes from the SISYPHUS_INSTALL_DIR environment variable, which
# avoids any quoting issue. Keep this file ASCII: PowerShell 5.1 reads it as ANSI.
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('add', 'remove')]
  [string]$Action,
  # Only overridden by manual tests, to avoid touching the real PATH.
  [string]$SubKey = 'Environment'
)

# Any failure stops the script before the PATH is written.
$ErrorActionPreference = 'Stop'

function Get-NormalizedEntry([string]$Entry) {
  return $Entry.Trim().Trim('"').TrimEnd('\')
}

$directory = Get-NormalizedEntry ([string]$env:SISYPHUS_INSTALL_DIR)
if (-not $directory) { exit 1 }

$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($SubKey, $true)
if ($null -eq $key) { exit 1 }

try {
  $exists = $key.GetValueNames() -contains 'Path'
  $current = ''
  $kind = [Microsoft.Win32.RegistryValueKind]::ExpandString
  if ($exists) {
    $kind = $key.GetValueKind('Path')
    # Keep entries such as %USERPROFILE%\bin unexpanded.
    $current = [string]$key.GetValue(
      'Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  }

  $entries = @($current -split ';')
  $others = @($entries | Where-Object { (Get-NormalizedEntry $_) -ne $directory })
  $present = $others.Count -lt $entries.Count

  if ($Action -eq 'add') {
    if ($present) { exit 0 }
    $prefix = $current.TrimEnd(';')
    $updated = if ($prefix) { "$prefix;$directory" } else { $directory }
    $key.SetValue('Path', $updated, $kind)
  }
  elseif ($present) {
    $updated = $others -join ';'
    if ($updated) { $key.SetValue('Path', $updated, $kind) }
    else { $key.DeleteValue('Path', $false) }
  }
}
finally {
  $key.Close()
}

exit 0
