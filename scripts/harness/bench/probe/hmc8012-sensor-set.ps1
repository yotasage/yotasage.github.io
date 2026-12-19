# BL566: on an HMC8012 in SENSOR (temperature), which commands set the panel's UNIT (°C, °F, K), PT TYPE (PT100,
# PT500, PT1000) and CONNECTION (2W = RTD, 4W = FRTD), and what CONF?, FETC? and the screen say in each. Only for a
# meter the owner has said is free to change (2026-12-18: the temperature meters). The settings found are read first
# and put back at the end (checked); nothing else is changed (no CONF:..., which would reset the null). Screenshots of
# the meter's screen in °F and K go to -Shots.
#   powershell -File hmc8012-sensor-set.ps1 -Com COM13 [-Out results\<file>.txt] [-Shots <folder>]
param([Parameter(Mandatory)][string]$Com, [string]$Out = '', [string]$Shots = '')
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
Add-Type -AssemblyName System.Drawing
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$L = [ScpiLink]::Com($Com)
$lines = @()
function Q([string]$c, [int]$to = 1500) {
  $r = Invoke-ScpiQuery $L $c $to
  $e = Read-ScpiErrors $L
  $script:lines += "  {0,-26} {1}{2}" -f $c, $(if ($null -eq $r) { 'no reply' } else { $r }), $(if ($e.Count) { '   [' + ($e -join ' | ') + ']' } else { '' })
  return $r
}
function W([string]$c) {
  $L.Send($c); $o = Invoke-ScpiQuery $L '*OPC?' 10000
  $e = Read-ScpiErrors $L
  $script:lines += "> {0,-26} *OPC? {1}{2}" -f $c, $o, $(if ($e.Count) { '   [' + ($e -join ' | ') + ']' } else { '' })
}
function Shot([string]$name) {
  if ($Shots -eq '') { return }
  New-Item -ItemType Directory -Force $Shots | Out-Null
  $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(15000)
  if ($null -eq $b) { $script:lines += "  shot $name : no picture"; [void]$L.Drain(500); return }
  $bmp = Join-Path $Shots "$name.bmp"; [IO.File]::WriteAllBytes($bmp, $b)
  $img = [Drawing.Image]::FromFile($bmp)
  try { $img.Save((Join-Path $Shots "$name.png"), [Drawing.Imaging.ImageFormat]::Png) } finally { $img.Dispose() }
  Remove-Item $bmp
  $script:lines += "  shot $name.png"
}
function State() {
  [ordered]@{ type = (Invoke-ScpiQuery $L 'TEMP:TRAN:TYPE?' 1500); frtd = (Invoke-ScpiQuery $L 'TEMP:TRAN:FRTD:TYPE?' 1500)
    rtd = (Invoke-ScpiQuery $L 'TEMP:TRAN:RTD:TYPE?' 1500); unit = (Invoke-ScpiQuery $L 'UNIT:TEMP?' 1500) }
}
function Read-All([string]$label) {
  $script:lines += "-- $label"
  [void](Q 'CONF?'); [void](Q 'UNIT:TEMP?'); [void](Q 'TEMP:TRAN:TYPE?'); [void](Q 'TEMP:TRAN:RTD:TYPE?'); [void](Q 'TEMP:TRAN:FRTD:TYPE?')
  Start-Sleep -Milliseconds 800; [void](Q 'FETC?'); [void](Q 'TEMP:NULL:VAL?')
}
try {
  [void]$L.Drain(200)
  $before = Read-ScpiErrors $L
  $lines += "errors before: " + ($(if ($before.Count) { $before -join ' | ' } else { 'none' }))
  $lines += "idn: " + (Invoke-ScpiQuery $L '*IDN?' 1500)
  $log = Invoke-ScpiQuery $L 'DATA:LOG:STAT?' 1500
  $lines += "logging to its own memory: $log"
  $s0 = State
  $lines += "found: " + (($s0.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ', ')
  if ((Invoke-ScpiQuery $L 'CONF?' 1500) -notlike '"TEMP*') { throw "$Com is not in SENSOR (temperature): nothing changed" }
  Read-All 'as found'
  foreach ($u in 'F', 'K', 'C') { W "UNIT:TEMP $u"; Read-All "UNIT:TEMP $u"; if ($u -ne 'C') { Shot "sensor-unit-$u" } }
  foreach ($u in 'FAR', 'KELV', 'CEL') { W "UNIT:TEMP $u"; [void](Q 'UNIT:TEMP?') }
  $kind = $s0.type
  foreach ($t in 'PT500', 'PT1000', 'PT100') { W "TEMP:TRAN:${kind}:TYPE $t"; Read-All "TEMP:TRAN:${kind}:TYPE $t" }
  $other = if ($kind -eq 'FRTD') { 'RTD' } else { 'FRTD' }
  W "TEMP:TRAN:TYPE $other"; Read-All "TEMP:TRAN:TYPE $other"; Shot "sensor-type-$other"
  W "TEMP:TRAN:TYPE $kind"; Read-All "TEMP:TRAN:TYPE $kind (back)"
} finally {
  try {
    if ($null -ne $s0) {
      W "TEMP:TRAN:TYPE $($s0.type)"; W "TEMP:TRAN:FRTD:TYPE $($s0.frtd)"; W "TEMP:TRAN:RTD:TYPE $($s0.rtd)"; W "UNIT:TEMP $($s0.unit)"
      $s1 = State
      $same = ($s0.type -eq $s1.type) -and ($s0.frtd -eq $s1.frtd) -and ($s0.rtd -eq $s1.rtd) -and ($s0.unit -eq $s1.unit)
      $lines += "put back: " + (($s1.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ', ') + $(if ($same) { ' (as found)' } else { ' (DIFFERS from what was found)' })
      Shot 'sensor-restored'
    }
  } catch { $lines += "restore failed: $_" }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
$lines
if ($Out -ne '') { $lines | Set-Content -Path $Out -Encoding UTF8 }
