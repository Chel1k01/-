param(
    [string]$DataRoot = (Join-Path $env:LOCALAPPDATA 'ViktorService'),
    [ValidateRange(1024, 65535)][int]$DatabasePort = 55494,
    [ValidateRange(1024, 65535)][int]$AppPort = 8794,
    [ValidateRange(1024, 65535)][int]$StorePort = 8795,
    [switch]$WithStore,
    [switch]$CheckOnly,
    [switch]$NoBrowser,
    [switch]$CatalogFixture,
    [switch]$ShowDemoCatalog,
    [string]$ToolsRoot = (Join-Path $PSScriptRoot 'application/.devtools')
)

$ErrorActionPreference = 'Stop'
$app = Join-Path $PSScriptRoot 'application'
$tools = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ToolsRoot)
if ($CatalogFixture) {
    $DataRoot = if ($PSBoundParameters.ContainsKey('DataRoot')) { Join-Path $DataRoot 'catalog-fixture' }
        else { Join-Path $env:LOCALAPPDATA 'AutoContourDefense' }
    if (!$PSBoundParameters.ContainsKey('DatabasePort')) { $DatabasePort = 55569 }
    if (!$PSBoundParameters.ContainsKey('AppPort')) { $AppPort = 8808 }
}
$node = Join-Path $tools 'node/node.exe'
$archive = Join-Path $tools 'postgres/pg.tgz'
$runtime = Join-Path $DataRoot 'runtime'
$bin = Join-Path $runtime 'package/native/bin'
$pgCtl = Join-Path $bin 'pg_ctl.exe'
$data = Join-Path $DataRoot 'database'
$passwordFile = Join-Path $DataRoot 'password.txt'
$url = "http://127.0.0.1:${AppPort}/"
$storeUrl = "http://localhost:${StorePort}/"
$storeDir = Join-Path $PSScriptRoot 'parts-store'
$pgProc = $null
$storeProc = $null
$storeMutex = $null
$storeLocked = $false
$locked = $false

function Invoke-Checked([string]$program, [string[]]$arguments) {
    & $program @arguments
    if ($LASTEXITCODE -ne 0) { throw "Command failed: $program ($LASTEXITCODE)" }
}

function Get-LocalJson([string]$address) {
    try { Invoke-RestMethod -Uri $address -TimeoutSec 2 } catch { $null }
}

function Test-Ready {
    & $node -e "fetch(new URL('api/health',process.argv[1]),{signal:AbortSignal.timeout(1000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" $url
    return $LASTEXITCODE -eq 0
}

function Test-StoreReady {
    & $node -e "fetch(new URL('health/',process.argv[1]),{signal:AbortSignal.timeout(1000)}).then(r=>r.ok?r.json():null).then(h=>process.exit(h?.service==='autocontour-parts'&&h.crmUrl===process.argv[2]?0:1),()=>process.exit(1))" $storeUrl $url
    return $LASTEXITCODE -eq 0
}

function Test-ConnectedStore {
    & $node -e "fetch(new URL('api/parts-store',process.argv[1]),{signal:AbortSignal.timeout(2000)}).then(r=>r.ok?r.json():null).then(s=>process.exit(s?.url===process.argv[2]&&s.catalogUrl===new URL('catalog/',process.argv[2]).href?0:1),()=>process.exit(1))" $url $storeUrl
    return $LASTEXITCODE -eq 0
}

function Start-LocalStore([string]$password) {
    if (Test-StoreReady) { return }
    try { $script:storeLocked = $storeMutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $script:storeLocked = $true }
    if (!$storeLocked) {
        for ($i = 0; $i -lt 20; $i++) {
            if (Test-StoreReady) { return }
            Start-Sleep -Milliseconds 500
        }
        throw 'The parts store is still starting in another window.'
    }
    if (Test-StoreReady) { return }

    $storeSecretFile = Join-Path $DataRoot 'parts-secret.txt'
    if (!(Test-Path -LiteralPath $storeSecretFile)) {
        [IO.File]::WriteAllText($storeSecretFile, ([Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')))
    }
    $env:PARTS_SECRET_KEY = [IO.File]::ReadAllText($storeSecretFile).Trim()
    $env:PARTS_ALLOWED_HOSTS = '127.0.0.1,localhost'
    $env:PARTS_DB_HOST = '127.0.0.1'
    $env:PARTS_DB_PORT = "$DatabasePort"
    $env:PARTS_DB_USER = 'viktor'
    $env:PARTS_DB_PASSWORD = $password
    $env:PARTS_DB_NAME = 'autocontour_parts'
    $env:PARTS_BIND_HOST = '127.0.0.1'
    $env:PARTS_PORT = "$StorePort"
    $env:PARTS_DEMO_CATALOG = 'true'
    $env:CRM_SERVICE_URL = $url
    Push-Location $storeDir
    try {
        Invoke-Checked $storePython @('ensure_local_db.py')
        Invoke-Checked $storePython @('manage.py', 'migrate', '--noinput')
        Invoke-Checked $storePython @('manage.py', 'seed_catalog')
        Invoke-Checked $storePython @('manage.py', 'collectstatic', '--noinput')
        $storeLog = Join-Path $DataRoot 'parts-stderr.log'
        $storeOutput = Join-Path $DataRoot 'parts-stdout.log'
        $script:storeProc = Start-Process -FilePath $storePython -ArgumentList @('serve.py') -WorkingDirectory $storeDir `
            -RedirectStandardError $storeLog -RedirectStandardOutput $storeOutput -WindowStyle Hidden -PassThru
        for ($i = 0; $i -lt 40; $i++) {
            if ($storeProc.HasExited) { break }
            if (Test-StoreReady) {
                Write-Host "Parts store: $storeUrl"
                return
            }
            Start-Sleep -Milliseconds 200
        }
        throw "Parts store failed to start. See $storeLog"
    } finally {
        Pop-Location
    }
}

if (!(Test-Path -LiteralPath $node)) { throw 'Bundled Node.js runtime is missing.' }
if ($WithStore) {
    if (@($DatabasePort, $AppPort, $StorePort | Sort-Object -Unique).Count -ne 3) { throw 'Database, CRM and parts store ports must be different.' }
    $storePython = if ($env:PARTS_LOCAL_PYTHON) { $env:PARTS_LOCAL_PYTHON } else { Join-Path $storeDir '.venv/Scripts/python.exe' }
    if (!(Test-Path -LiteralPath $storePython -PathType Leaf)) { throw 'Prepare parts-store/.venv as described in README.md.' }
    $storePython = (Resolve-Path -LiteralPath $storePython).Path
    $storeMutex = [Threading.Mutex]::new($false, "Local\AutoContourParts-$StorePort")
}
$lockName = if ($AppPort -eq 8794) { 'Local\ViktorServiceLocal' } else { "Local\ViktorServiceLocal-${AppPort}" }
$mutex = [Threading.Mutex]::new($false, $lockName)
try {
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) {
        if (!(Test-Ready)) { throw 'Viktor-Service is already starting in another window.' }
        if ($WithStore) {
            if (!(Test-ConnectedStore)) {
                $parts = Get-LocalJson "${url}api/parts-store"
                if ($parts.localAttachUrl -ne $storeUrl) { throw 'Restart the CRM once to enable attaching the local parts store.' }
                if (!(Test-Path -LiteralPath $passwordFile) -or !(Test-Path -LiteralPath $pgCtl)) { throw 'The local CRM database was not found.' }
                & $pgCtl status -D $data | Out-Null
                if ($LASTEXITCODE -ne 0) { throw 'The local CRM database is not running.' }
                Start-LocalStore ([IO.File]::ReadAllText($passwordFile).Trim())
                if (!(Test-ConnectedStore)) { throw 'The running CRM did not connect to the local parts store.' }
            }
            if (!$CheckOnly -and !$NoBrowser) { Start-Process "${url}avtozapchasti/" }
            if ($storeProc -and !$CheckOnly) {
                Write-Host 'Parts store attached to the running CRM (Ctrl+C to stop the store).'
                $misses = 0
                while (!$storeProc.HasExited -and $misses -lt 3) {
                    if (Test-Ready) { $misses = 0 } else { $misses++ }
                    if ($misses -lt 3) { Start-Sleep -Seconds 2 }
                }
            }
        } elseif (!$CheckOnly -and !$NoBrowser) {
            Start-Process $url
        }
        return
    }
    [void][IO.Directory]::CreateDirectory($runtime)
    if (!(Test-Path -LiteralPath (Join-Path $bin 'postgres.exe'))) {
        Write-Host 'Preparing PostgreSQL...'
        Invoke-Checked 'tar.exe' @('-xf', $archive, '-C', $runtime)
    }

    if (!(Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) {
        [void][IO.Directory]::CreateDirectory($data)
        $password = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
        [IO.File]::WriteAllText($passwordFile, $password)
        Invoke-Checked (Join-Path $bin 'initdb.exe') @('-D', $data, '-U', 'viktor', '--auth=scram-sha-256', '--no-locale', '--encoding=UTF8', "--pwfile=$passwordFile")
    }
    $password = [IO.File]::ReadAllText($passwordFile).Trim()
    $databaseName = if ($CatalogFixture) { 'autocontour_catalog_defense' } else { 'postgres' }
    $env:DATABASE_URL = "postgresql://viktor:${password}@127.0.0.1:${DatabasePort}/$databaseName"
    $env:PORT = "$AppPort"
    $env:HOST = '127.0.0.1'
    $env:SECURE_COOKIES = 'false'
    $env:PARTS_LOCAL_STORE_URL = $storeUrl
    if (!$env:STAFF_TOTP_KEY) {
        $keyFile = Join-Path $DataRoot 'staff-totp-key.txt'
        if (!(Test-Path -LiteralPath $keyFile)) {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            [IO.File]::WriteAllText($keyFile, [BitConverter]::ToString($bytes).Replace('-', ''))
        }
        $env:STAFF_TOTP_KEY = [IO.File]::ReadAllText($keyFile).Trim()
    }
    $demoConfig = Join-Path $PSScriptRoot '.demo-local.json'
    if (Test-Path -LiteralPath $demoConfig) {
        $demo = Get-Content -LiteralPath $demoConfig -Raw | ConvertFrom-Json
        $env:DEMO_ACCOUNT_PASSWORD = [string]$demo.password
        $env:DEMO_ADMIN_TOTP_SECRET = [string]$demo.totpSecret
        $env:DEMO_ACCOUNTS = 'true'
    }
    if ($CatalogFixture) {
        $fixtureLogin = Join-Path $DataRoot 'demo-login.json'
        if (!(Test-Path -LiteralPath $fixtureLogin)) {
            $credentials = [ordered]@{
                adminEmail = 'admin@defense.local.test'
                adminPassword = [Guid]::NewGuid().ToString('N')
                demoPassword = [Guid]::NewGuid().ToString('N')
            }
            [IO.File]::WriteAllText($fixtureLogin, ($credentials | ConvertTo-Json))
        }
        $credentials = Get-Content -LiteralPath $fixtureLogin -Raw | ConvertFrom-Json
        $env:ADMIN_EMAIL = $credentials.adminEmail
        $env:ADMIN_PASSWORD = $credentials.adminPassword
        $env:ADMIN_TOTP_REQUIRED = 'false'
        $env:DEMO_ACCOUNTS = 'true'
        $env:DEMO_ACCOUNT_PASSWORD = $credentials.demoPassword
        $env:SHOP_DEMO_CATALOG = if ($ShowDemoCatalog) { 'true' } else { 'false' }
        $env:PUBLIC_SITE_URL = $url.TrimEnd('/')
    }
    $env:TEMP = Join-Path $tools 'temp'
    $env:TMP = $env:TEMP
    $env:XDG_CACHE_HOME = Join-Path $tools 'cache'
    $env:npm_config_cache = $env:XDG_CACHE_HOME
    $env:Path = (Split-Path -Parent $node) + ';' + $env:Path
    [void][IO.Directory]::CreateDirectory($env:TEMP)

    & $pgCtl status -D $data | Out-Null
    if ($LASTEXITCODE -ne 0) {
        $pgLog = Join-Path $DataRoot 'postgres.log'
        $pgArgs = @('-D', ('"' + $data + '"'), '-h', '127.0.0.1', '-p', "$DatabasePort")
        $pgProc = Start-Process -FilePath (Join-Path $bin 'postgres.exe') -ArgumentList $pgArgs -RedirectStandardError $pgLog -WindowStyle Hidden -PassThru
        for ($i = 0; $i -lt 50; $i++) {
            if ($pgProc.HasExited) { throw "PostgreSQL failed to start. See $pgLog" }
            if (Select-String -LiteralPath $pgLog -Pattern 'ready to accept connections' -Quiet) { break }
            Start-Sleep -Milliseconds 200
        }
    }

    Push-Location $app
    try {
        $serverBuild = Get-Item -LiteralPath 'dist/server/server/main.js' -ErrorAction SilentlyContinue
        $clientBuild = Get-Item -LiteralPath 'dist/client/index.html' -ErrorAction SilentlyContinue
        $sources = @(
            Get-ChildItem -LiteralPath server,client,shared,prisma,public -File -Recurse
            Get-Item -LiteralPath package.json,package-lock.json,index.html,vite.config.mjs,tsconfig.server.json,tsconfig.client.json,../base.css,../home.css
        )
        $lastChange = ($sources | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1).LastWriteTimeUtc
        if (!$serverBuild -or !$clientBuild -or $serverBuild.LastWriteTimeUtc -lt $lastChange -or $clientBuild.LastWriteTimeUtc -lt $lastChange) {
            Invoke-Checked $node @((Join-Path $tools 'package/bin/npm-cli.js'), 'run', 'build')
        }
        if ($CatalogFixture) {
            $prepareDatabase = @'
const { PrismaClient } = require('@prisma/client');
const url = new URL(process.env.DATABASE_URL);
url.pathname = '/postgres';
const db = new PrismaClient({ datasourceUrl: url.href });
async function prepare() {
    const [result] = await db.$queryRaw`SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'autocontour_catalog_defense') AS present`;
    if (!result.present) await db.$executeRaw`CREATE DATABASE autocontour_catalog_defense`;
}
prepare().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.$disconnect());
'@
            Invoke-Checked $node @('-e', $prepareDatabase)
        }
        Invoke-Checked $node @('node_modules/prisma/build/index.js', 'migrate', 'deploy')
        if ($CatalogFixture) {
            $env:CATALOG_FIXTURE_DATABASE_URL = $env:DATABASE_URL
            Invoke-Checked $node @('scripts/seed-catalog-scale.mjs')
            Write-Host "Demo account details: $fixtureLogin"
        }
        if ($WithStore) {
            Start-LocalStore $password
            $env:PARTS_STORE_URL = $storeUrl
            $env:PARTS_STORE_CATALOG_URL = "${storeUrl}catalog/"
        }
        $launchArgs = @('local-launch.cjs')
        if ($WithStore) { $launchArgs += '--with-store' }
        if ($CheckOnly) { $launchArgs += '--check' }
        if ($NoBrowser) { $launchArgs += '--no-browser' }
        Invoke-Checked $node $launchArgs
    } finally {
        Pop-Location
    }
} finally {
    if ($storeProc -and !$storeProc.HasExited) {
        & taskkill.exe /PID $storeProc.Id /T /F 2>$null | Out-Null
    }
    if ($pgProc -and !$pgProc.HasExited) { & $pgCtl stop -D $data -m fast -w }
    if ($storeLocked) { $storeMutex.ReleaseMutex() }
    if ($storeMutex) { $storeMutex.Dispose() }
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
