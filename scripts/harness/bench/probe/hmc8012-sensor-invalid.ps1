# BL566: an HMC8012 in SENSOR with 4W set on a 2-wire PT100 shows "SENSOR?" while FETC? answers a plain 0 (32 °F,
# 273.15 K). Which replies tell such an invalid reading from a real one? Asks the same queries in the meter's
# connection as found and, with -Compare, in the other connection (RTD/FRTD), then puts the connection back (checked).
# Only for a meter the owner has said is free to change (2026-12-18: the temperature meters).
#   powershell -File hmc8012-sensor-invalid.ps1 -Com COM13 [-Compare] [-Out results\<file>.txt]
param([Parameter(Mandatory)][string]$Com, [switch]$Compare, [string]$Out = '')
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$L = [ScpiLink]::Com($Com)
$lines = @()
function Q([string]$c, [int]$to = 1500) {
  $sw = [Diagnostics.Stopwatch]::StartNew(); $r = Invoke-ScpiQuery $L $c $to; $ms = $sw.ElapsedMilliseconds
  $e = Read-ScpiErrors $L
  $script:lines += "  {0,-22} {1} ({2} ms){3}" -f $c, $(if ($null -eq $r) { 'no reply' } else { $r }), $ms, $(if ($e.Count) { '   [' + ($e -join ' | ') + ']' } else { '' })
}
function Probe([string]$label) {
  $script:lines += "-- $label"
  foreach ($c in 'CONF?', 'FETC?', 'STAT:QUES?', 'STAT:QUES:COND?', 'STAT:QUES:EVEN?', 'STAT:QUES:ENAB?', 'STAT:OPER?', 'STAT:OPER:COND?', '*ESR?', '*STB?',
    'CALC:AVER:COUN?', 'CALC:AVER:AVER?', 'CALC:AVER:MIN?', 'CALC:AVER:MAX?') { Q $c }
  Q 'READ?' 6000
  Q 'MEAS:TEMP?' 6000
  # The stream for 1.5 s: does it carry the invalid readings differently?
  $L.Send('DATA:STREAM 1'); $b = $L.ReadUntilQuiet(1500, 1500, 1500); $L.Send('DATA:STREAM 0'); [void]$L.Drain(400)
  $txt = [Text.Encoding]::ASCII.GetString($b); if ($txt.Length -gt 120) { $txt = $txt.Substring(0, 120) + '…' }
  $e = Read-ScpiErrors $L
  $script:lines += "  {0,-22} {1}{2}" -f 'DATA:STREAM 1 (1.5 s)', $txt, $(if ($e.Count) { '   [' + ($e -join ' | ') + ']' } else { '' })
}
try {
  [void]$L.Drain(200)
  $lines += "idn: " + (Invoke-ScpiQuery $L '*IDN?' 1500)
  $type = Invoke-ScpiQuery $L 'TEMP:TRAN:TYPE?' 1500
  if ((Invoke-ScpiQuery $L 'CONF?' 1500) -notlike '"TEMP*') { throw "$Com is not in SENSOR (temperature): nothing asked" }
  [void](Read-ScpiErrors $L)
  Probe "as found ($type)"
  if ($Compare) {
    $other = if ($type -eq 'FRTD') { 'RTD' } else { 'FRTD' }
    $L.Send("TEMP:TRAN:TYPE $other"); [void](Invoke-ScpiQuery $L '*OPC?' 10000); Start-Sleep -Milliseconds 1500
    Probe "TEMP:TRAN:TYPE $other"
  }
} finally {
  try {
    if ($null -ne $type) {
      $L.Send("TEMP:TRAN:TYPE $type"); [void](Invoke-ScpiQuery $L '*OPC?' 10000)
      $lines += "put back: TEMP:TRAN:TYPE? " + (Invoke-ScpiQuery $L 'TEMP:TRAN:TYPE?' 1500)
    }
  } catch { $lines += "restore failed: $_" }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
$lines
if ($Out -ne '') { $lines | Set-Content -Path $Out -Encoding UTF8 }
