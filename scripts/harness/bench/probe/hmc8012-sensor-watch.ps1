# BL566: what FETC? and the statistics count (CALC:AVER:COUN?) do on an HMC8012 on SENSOR in a given case, for the
# SENSOR? rule (a 0 °C that the count does not follow is invalid). -Set: settings applied one after another, each
# watched for -Seconds (e.g. "TEMP:TRAN:RTD:TYPE PT1000", "TRIG:MODE SING"); with none, the meter is only watched
# (for a key the owner presses meanwhile, such as HOLD). Prints one line a second: FETC?, count, TRIG:MODE?.
# The PT types, connection, unit and trigger mode found are put back at the end (checked) and a screenshot of each
# case goes to -Shots. Only for a meter the owner has said is free (2026-12-18: the temperature meters).
#   powershell -File hmc8012-sensor-watch.ps1 -Com COM14 [-Set "a,b"] [-Seconds 4] [-Shots <folder>] [-Out <file>]
param([Parameter(Mandatory)][string]$Com, [string[]]$Set = @(), [int]$Seconds = 4, [string]$Shots = '', [string]$Out = '')
$ErrorActionPreference = 'Stop'
$Set = @($Set | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
Add-Type -AssemblyName System.Drawing
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$L = [ScpiLink]::Com($Com)
$lines = @()
$restore = $null
function Shot([string]$name) {
  if ($Shots -eq '') { return }
  New-Item -ItemType Directory -Force $Shots | Out-Null
  $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(15000)
  if ($null -eq $b) { $script:lines += "  shot $name : no picture"; [void]$L.Drain(500); return }
  $bmp = Join-Path $Shots "$name.bmp"; [IO.File]::WriteAllBytes($bmp, $b)
  $img = [Drawing.Image]::FromFile($bmp)
  try { $img.Save((Join-Path $Shots "$name.png"), [Drawing.Imaging.ImageFormat]::Png) } finally { $img.Dispose() }
  Remove-Item $bmp; $script:lines += "  shot $name.png"
}
function Watch([string]$label) {
  $script:lines += "-- $label"
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt $Seconds) {
    $r = Invoke-ScpiQuery $L 'FETC?;:CALC:AVER:COUN?;:TRIG:MODE?' 1500
    $script:lines += "  {0,5:N1} s  {1}" -f $sw.Elapsed.TotalSeconds, $r
    Start-Sleep -Milliseconds 1000
  }
  $e = Read-ScpiErrors $L
  if ($e.Count) { $script:lines += "  errors: " + ($e -join ' | ') }
}
try {
  [void]$L.Drain(200); [void](Read-ScpiErrors $L)
  $lines += "idn: " + (Invoke-ScpiQuery $L '*IDN?' 1500)
  $found = Invoke-ScpiQuery $L 'CONF?;:TEMP:TRAN:TYPE?;:TEMP:TRAN:RTD:TYPE?;:UNIT:TEMP?;:TRIG:MODE?' 1500
  $lines += "found: $found"
  if ($found -notlike '"TEMP*') { throw "$Com is not on SENSOR: nothing changed" }
  $f = $found.Split(';')
  $restore = @("TEMP:TRAN:TYPE $($f[1])", "TEMP:TRAN:RTD:TYPE $($f[2])", "UNIT:TEMP $($f[3])", "TRIG:MODE $($f[4])")
  Watch 'as found'
  foreach ($c in $Set) {
    $L.Send($c); [void](Invoke-ScpiQuery $L '*OPC?' 10000)
    Watch $c
    Shot ('watch-' + ($c -replace '[^A-Za-z0-9]+', '-'))
  }
} finally {
  try {
    if ($null -ne $restore) {
      foreach ($c in $restore) { $L.Send($c); [void](Invoke-ScpiQuery $L '*OPC?' 10000) }
      $now = Invoke-ScpiQuery $L 'CONF?;:TEMP:TRAN:TYPE?;:TEMP:TRAN:RTD:TYPE?;:UNIT:TEMP?;:TRIG:MODE?' 1500
      $lines += "put back: $now" + $(if ($now -eq $found) { ' (as found)' } else { ' (DIFFERS from what was found)' })
    }
  } catch { $lines += "restore failed: $_" }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
$lines
if ($Out -ne '') { $lines | Set-Content -Path $Out -Encoding UTF8 }
