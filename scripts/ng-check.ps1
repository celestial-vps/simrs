$ErrorActionPreference = 'Continue'
Set-Location (Split-Path -Parent $PSScriptRoot)
$out = Join-Path $env:TEMP 'ng-check.txt'
"start $(Get-Date)" | Out-File $out
npx ng build *>> $out
"build exit=$LASTEXITCODE" | Out-File $out -Append
"done $(Get-Date)" | Out-File $out -Append
