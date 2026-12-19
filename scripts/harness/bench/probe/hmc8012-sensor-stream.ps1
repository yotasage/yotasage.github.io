# BL566: what DATA:STREAM sends from an HMC8012 in SENSOR (2026-12-18: 109.03 while FETC? said 23.2 °C, i.e. the
# PT100's resistance in ohms). For each setting given (-Settings "UNIT:TEMP K", "TEMP:TRAN:RTD:TYPE PT1000", …,
# applied one after another), streams 1.5 s and prints the first values beside FETC? and CONF?. The meter's type,
# PT types and unit are read first and put back at the end (checked). Only for a meter the owner has said is free.
#   powershell -File hmc8012-sensor-stream.ps1 -Com COM13 -Settings "TEMP:TRAN:TYPE RTD","UNIT:TEMP K" [-Out <file>]
param([Parameter(Mandatory)][string]$Com, [string[]]$Settings = @(), [string]$Out = '')
$ErrorActionPreference = 'Stop'
$Settings = @($Settings | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$L = [ScpiLink]::Com($Com)
$lines = @()
function Stream([string]$label) {
  Start-Sleep -Milliseconds 1500
  $f = Invoke-ScpiQuery $L 'FETC?;CONF?;:UNIT:TEMP?' 1500
  $L.Send('DATA:STREAM 1'); $b = $L.ReadUntilQuiet(1500, 1500, 1500); $L.Send('DATA:STREAM 0'); [void]$L.Drain(400)
  $v = [Text.Encoding]::ASCII.GetString($b).Split(',') | Where-Object { $_ -match '^-?\d' }
  $e = Read-ScpiErrors $L
  $script:lines += "{0,-28} FETC?;CONF?;UNIT {1} | stream {2} values: {3}{4}" -f $label, $f, $v.Count, (($v | Select-Object -First 6) -join ','), $(if ($e.Count) { '   [' + ($e -join ' | ') + ']' } else { '' })
}
try {
  [void]$L.Drain(200); [void](Read-ScpiErrors $L)
  $lines += "idn: " + (Invoke-ScpiQuery $L '*IDN?' 1500)
  if ((Invoke-ScpiQuery $L 'CONF?' 1500) -notlike '"TEMP*') { throw "$Com is not in SENSOR (temperature): nothing changed" }
  $s0 = [ordered]@{ type = (Invoke-ScpiQuery $L 'TEMP:TRAN:TYPE?' 1500); frtd = (Invoke-ScpiQuery $L 'TEMP:TRAN:FRTD:TYPE?' 1500); rtd = (Invoke-ScpiQuery $L 'TEMP:TRAN:RTD:TYPE?' 1500); unit = (Invoke-ScpiQuery $L 'UNIT:TEMP?' 1500) }
  Stream 'as found'
  foreach ($s in $Settings) { $L.Send($s); [void](Invoke-ScpiQuery $L '*OPC?' 10000); Stream $s }
} finally {
  try {
    if ($null -ne $s0) {
      foreach ($c in "TEMP:TRAN:TYPE $($s0.type)", "TEMP:TRAN:FRTD:TYPE $($s0.frtd)", "TEMP:TRAN:RTD:TYPE $($s0.rtd)", "UNIT:TEMP $($s0.unit)") { $L.Send($c); [void](Invoke-ScpiQuery $L '*OPC?' 10000) }
      $lines += "put back: " + (Invoke-ScpiQuery $L 'TEMP:TRAN:TYPE?;:TEMP:TRAN:FRTD:TYPE?;:TEMP:TRAN:RTD:TYPE?;:UNIT:TEMP?' 1500) + " (found $($s0.Values -join ';'))"
    }
  } catch { $lines += "restore failed: $_" }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
$lines
if ($Out -ne '') { $lines | Set-Content -Path $Out -Encoding UTF8 }
