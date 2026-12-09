param([Parameter(Mandatory=$true)][string]$Serial,[string]$Output='D:/tingyu/private/theme-aod-device')
$ErrorActionPreference='Stop'
# Read-only evidence collector. Never changes power state, brightness, refresh rate or wake locks.
$adb='C:/Users/DELL/AppData/Local/Android/Sdk/platform-tools/adb.exe'
$emulator=& $adb -s $Serial shell getprop ro.kernel.qemu
if($Serial.StartsWith('emulator-') -or "$emulator".Trim() -eq '1'){throw 'A physical rear-display device is required; emulator results are not AOD acceptance.'}
New-Item -ItemType Directory -Force -Path $Output | Out-Null
function Capture([string]$Phase){
 $prefix=Join-Path $Output ($Phase+'-'+(Get-Date -Format 'yyyyMMdd-HHmmss'))
 (Get-Date).ToUniversalTime().ToString('o') | Set-Content -LiteralPath ($prefix+'-utc.txt')
 & $adb -s $Serial shell dumpsys display | Set-Content -LiteralPath ($prefix+'-display.txt')
 & $adb -s $Serial shell dumpsys power | Set-Content -LiteralPath ($prefix+'-power.txt')
 & $adb -s $Serial shell dumpsys SurfaceFlinger --list | Set-Content -LiteralPath ($prefix+'-surfaces.txt')
 & $adb -s $Serial shell dumpsys gfxinfo com.xiaomi.subscreencenter framestats | Set-Content -LiteralPath ($prefix+'-gfxinfo.txt')
 & $adb -s $Serial shell dumpsys webviewupdate | Set-Content -LiteralPath ($prefix+'-webview.txt')
}
Capture 'awake'
Read-Host 'Start external-camera recording of the physical rear panel; enter real AOD normally, then press Enter'
Capture 'aod-start'
Start-Sleep -Seconds 6
Capture 'aod-mid'
Read-Host 'Allow deep screen-off normally, then press Enter'
Capture 'deep-sleep'
Read-Host 'Double-tap wake normally, then press Enter'
Capture 'resumed'
Write-Output 'Export Tingyu theme diagnostics as well. Correlate camera timestamps, native lifecycle/display state and probe session. gfxinfo/callbacks do not prove physical presentation.'
