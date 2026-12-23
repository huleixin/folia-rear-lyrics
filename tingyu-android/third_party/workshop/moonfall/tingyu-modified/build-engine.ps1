param([Parameter(Mandatory=$true)][string]$Rolldown,[string]$Output=(Join-Path $PSScriptRoot "MoonfallEngine.mjs"))
$entry=Join-Path $PSScriptRoot "engine-src/moonfallEngineEntry.ts"
& $Rolldown $entry --format esm --platform browser --file $Output
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
$header='/*! Moonfall / 月落星阶 © 2026 KaFuuChino2006 (Zilux2), Folium adapter furry-maimai-fork; TingYu host adaptation 2026-12-22. SPDX-License-Identifier: AGPL-3.0-only. Corresponding source and notices supplied with distribution. */' + [char]10
$content=[IO.File]::ReadAllText($Output)
[IO.File]::WriteAllText($Output,$header+$content,[Text.UTF8Encoding]::new($false))
Get-FileHash $Output -Algorithm SHA256
