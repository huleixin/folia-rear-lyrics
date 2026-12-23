param(
    [Parameter(Mandatory)][ValidateSet("Provision","PublicKey","Sign")][string]$Action,
    [ValidateSet("private_beta","stable")][string]$Channel = "private_beta",
    [string]$InputPath,
    [string]$SignaturePath
)

$ErrorActionPreference = 'Stop'
$keyName = if ($Channel -eq "stable") { 'Tingyu-Stage-Pro-Data-Stable-P256-2026-v1' } else { 'Tingyu-Stage-Pro-Data-Private-Beta-P256-2026-v1' }
$provider = [System.Security.Cryptography.CngProvider]::MicrosoftSoftwareKeyStorageProvider
$none = [System.Security.Cryptography.CngKeyOpenOptions]::None
if ($Action -eq "Provision") {
    if (-not [System.Security.Cryptography.CngKey]::Exists($keyName, $provider, $none)) {
        $p = [System.Security.Cryptography.CngKeyCreationParameters]::new()
        $p.Provider = $provider
        $p.ExportPolicy = [System.Security.Cryptography.CngExportPolicies]::None
        $p.KeyUsage = [System.Security.Cryptography.CngKeyUsages]::Signing
        [System.Security.Cryptography.CngKey]::Create(
            [System.Security.Cryptography.CngAlgorithm]::ECDsaP256, $keyName, $p
        ).Dispose()
    }
}
$key = [System.Security.Cryptography.CngKey]::Open($keyName, $provider, $none)
try {
    if ($key.ExportPolicy -ne [System.Security.Cryptography.CngExportPolicies]::None) {
        throw 'Stage Pro signing key must be non-exportable.'
    }
    $signer = [System.Security.Cryptography.ECDsaCng]::new($key)
    try {
        function ConvertTo-Asn1Integer([byte[]]$raw32) {
            $start = 0
            while ($start -lt ($raw32.Length - 1) -and $raw32[$start] -eq 0) { $start++ }
            $slice = $raw32[$start..($raw32.Length - 1)]
            $body = if (($slice[0] -band 0x80) -ne 0) { [byte[]]@(0x00) + $slice } else { [byte[]]$slice }
            return [byte[]]@(0x02, [byte]$body.Length) + $body
        }
        function ConvertTo-DerSignature([byte[]]$p1363) {
            if ($p1363.Length -ne 64) { throw 'Expected 64-byte P1363 ECDSA signature.' }
            $r = ConvertTo-Asn1Integer $p1363[0..31]
            $s = ConvertTo-Asn1Integer $p1363[32..63]
            return [byte[]]@(0x30, [byte]($r.Length + $s.Length)) + $r + $s
        }
        if ($Action -eq 'Sign') {
            if (-not $InputPath -or -not $SignaturePath) { throw 'Missing signature input/output paths.' }
            $bytes = [System.IO.File]::ReadAllBytes([System.IO.Path]::GetFullPath($InputPath))
            if ($PSVersionTable.PSEdition -eq 'Core') {
                $signature = $signer.SignData($bytes, [System.Security.Cryptography.HashAlgorithmName]::SHA256,
                          [System.Security.Cryptography.DSASignatureFormat]::Rfc3279DerSequence)
            } else {
                $signer.HashAlgorithm = [System.Security.Cryptography.CngAlgorithm]::Sha256
                $signature = ConvertTo-DerSignature $signer.SignData($bytes)
            }
            [System.IO.File]::WriteAllBytes([System.IO.Path]::GetFullPath($SignaturePath), $signature)
        } else {
            if ($PSVersionTable.PSEdition -eq 'Core') {
                [Convert]::ToBase64String($signer.ExportSubjectPublicKeyInfo())
            } else {
                $blob = $key.Export([System.Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
                if ($blob.Length -ne 72 -or $blob[0] -ne 0x45 -or $blob[1] -ne 0x43 -or $blob[2] -ne 0x53 -or $blob[3] -ne 0x31) {
                    throw 'Unexpected P-256 CNG public key blob.'
                }
                [byte[]]$prefix = @(0x30,0x59,0x30,0x13,0x06,0x07,0x2a,0x86,0x48,0xce,0x3d,0x02,0x01,0x06,0x08,0x2a,0x86,0x48,0xce,0x3d,0x03,0x01,0x07,0x03,0x42,0x00,0x04)
                [Convert]::ToBase64String($prefix + $blob[8..71])
            }
        }
    } finally { $signer.Dispose() }
} finally { $key.Dispose() }

