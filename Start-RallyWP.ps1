$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $rallyCandidates = @((Get-Command node.exe -All -ErrorAction SilentlyContinue).Source)
    $rallyCandidates += @(Get-ChildItem -Path 'C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.*\dependencies\node\bin\node.exe' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName)
    $rallyNode = $null
    foreach ($rallyCandidate in ($rallyCandidates | Select-Object -Unique)) {
        $rallyVersion = & $rallyCandidate --version
        if ($rallyVersion -match '^v(\d+)\.' -and [int]$Matches[1] -ge 22) { $rallyNode = $rallyCandidate; break }
    }
    if (-not $rallyNode) { throw 'Instala Node.js 22 o superior y vuelve a ejecutar este archivo.' }
    if (-not (Test-Path -LiteralPath 'node_modules\tsx')) {
        $rallyNpmCommand = Get-Command npm.cmd -ErrorAction Stop
        $rallyNpmCli = Join-Path (Split-Path $rallyNpmCommand.Source) 'node_modules\npm\bin\npm-cli.js'
        if (-not (Test-Path -LiteralPath $rallyNpmCli)) { throw 'No se encuentra npm. Instala Node.js con npm.' }
        & $rallyNode $rallyNpmCli ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar las dependencias.' }
    }
    & $rallyNode scripts/prepare-ocr.mjs
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el OCR local.' }
    & $rallyNode node_modules/typescript/bin/tsc --noEmit
    if ($LASTEXITCODE -ne 0) { throw 'La comprobación TypeScript falló.' }
    & $rallyNode node_modules/vite/bin/vite.js build --config apps/web/vite.config.ts
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar la web.' }
    & $rallyNode scripts/finalize-offline.mjs
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la caché offline.' }
    Write-Host 'Abre la dirección que muestra el servidor. Para detenerlo: Ctrl+C.'
    & $rallyNode --import tsx apps/api/src/index.ts
} finally {
    Pop-Location
}
