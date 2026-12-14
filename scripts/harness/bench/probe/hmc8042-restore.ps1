<#
  Puts an HMC8042's settings back from a backup JSON written by hmc8042-state.ps1 or hmc8042-campaign.ps1, then
  reads the state again and lists any difference. Switches the master output off first and never on.
    powershell -File hmc8042-restore.ps1 -Com COM11 -Backup <file.json>
#>
param([string]$Lan, [string]$Com, [Parameter(Mandatory)][string]$Backup)
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
# JSON objects back into ordered dictionaries, as Get-Hmc8042State returns them.
function ConvertTo-Dict($o) { $d = [ordered]@{}; foreach ($p in $o.PSObject.Properties) { $d[$p.Name] = $p.Value }; return $d }
$j = Get-Content -Raw -Path $Backup | ConvertFrom-Json
$s = [ordered]@{ idn = $j.idn; global = (ConvertTo-Dict $j.global); channels = [ordered]@{ '1' = (ConvertTo-Dict $j.channels.'1'); '2' = (ConvertTo-Dict $j.channels.'2') } }
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
try {
  [void]$L.Drain(200)
  $idn = Invoke-ScpiQuery $L '*IDN?' 3000
  if ($idn -ne $s.idn) { throw "this is $idn, the backup is of $($s.idn)" }
  $notes = Restore-Hmc8042 $L $s
  $after = Get-Hmc8042State $L
  foreach ($ch in '1', '2') {
    $want = $s.channels[$ch]['ARB:DATA?']
    if ($want -and $after.channels[$ch]['ARB:DATA?'] -ne $want) { $L.Send("INST:NSEL $ch"); $L.Send('ARB:DATA ' + $want.TrimEnd(',')); [void](Invoke-ScpiQuery $L '*OPC?' 10000) }
  }
  $L.Send("INST:NSEL $($s.global['INST:NSEL?'])")
  $after = Get-Hmc8042State $L
  $notes | ForEach-Object { $_ }
  $diff = Compare-Hmc8042 $s $after
  if ($diff.Count) { 'DIFFERENCES after restore:'; $diff | ForEach-Object { "  $_" } } else { 'restored: every setting matches the backup' }
  'errors after: ' + ($after.errorsAfter -join ' | ')
} finally { try { $L.Send('SYST:LOC') } catch { }; $L.Dispose() }
