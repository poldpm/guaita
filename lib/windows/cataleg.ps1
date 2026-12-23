# Guaita (Windows): la llista de programes del menu d'Inici, amb l'identificador que els obre.
# Surt per la sortida estandard en JSON: [{ "Name": "...", "AppID": "..." }, ...]
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
ConvertTo-Json -Compress -InputObject @(Get-StartApps | Select-Object Name, AppID)
