param(
    [Parameter(Mandatory)]
    [string] $OutputDirectory,
    [switch] $ReusePlayerWeb
)

$ErrorActionPreference = 'Stop'
$demo = Split-Path -Parent $PSScriptRoot
$mobile = Split-Path -Parent $demo
$output = [IO.Path]::GetFullPath($OutputDirectory)
$playerBuild = Join-Path $demo 'build/player-web'
$staging = Join-Path $demo ('build/apk-staging/' + [guid]::NewGuid().ToString('N'))
$playerAssets = Join-Path $staging 'public'
$oldTarget = $env:FOLIA_BUILD_TARGET

Push-Location $mobile
try {
    node dev/build/buildThemeStage.mjs --desktop-widget
    if ($LASTEXITCODE) { throw 'Desktop stage build failed' }
    node node_modules/typescript/bin/tsc -p widget-demo/tsconfig.json
    if ($LASTEXITCODE) { throw 'Desktop stage typecheck failed' }
    python widget-demo/tools/package.py $output
    if ($LASTEXITCODE) { throw 'MAML packaging failed' }

    if (-not $ReusePlayerWeb) {
        $env:FOLIA_BUILD_TARGET = 'capacitor'
        node node_modules/vite/bin/vite.js build --outDir $playerBuild
        if ($LASTEXITCODE) { throw 'Player web build failed' }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $playerBuild 'index.html'))) {
        throw 'Missing demo player web assets. Build without -ReusePlayerWeb first.'
    }
    New-Item -ItemType Directory -Path $playerAssets -Force | Out-Null
    Copy-Item -Path (Join-Path $playerBuild '*') -Destination $playerAssets -Recurse
    Copy-Item -LiteralPath (Join-Path $demo 'build/android-assets/desktop-widget') -Destination $staging -Recurse
    Push-Location (Join-Path $mobile 'android')
    try {
        ./gradlew.bat -I ../widget-demo/tools/android.init.gradle :app:assembleDebug -PtingyuAllowStaleWebAssets=true "-PtingyuWidgetAssets=$staging"
        if ($LASTEXITCODE) { throw 'Independent demo APK build failed' }
        Copy-Item -LiteralPath (Join-Path $demo 'build/android-app/outputs/apk/debug/app-debug.apk') -Destination (Join-Path $output 'tingyu-desktop-4x2-demo.apk')
    } finally {
        Pop-Location
    }
} finally {
    $env:FOLIA_BUILD_TARGET = $oldTarget
    Pop-Location
}
