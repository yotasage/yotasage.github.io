<#
  Measures, and with -Set sets, the date and time of HMC8012 and HMC8042 instruments over VCP from this PC's clock.
  It sets nothing on an instrument that is logging (its log's timestamps would jump). SYST:TIME goes to every
  instrument at once, just before a whole PC second (setting the time restarts the instrument's sub-second count),
  then each clock is measured again from the tick-over of SYST:TIME? (about +-4 ms). Changes nothing else.
    powershell -File set-clocks.ps1 -Ports COM9,COM10,COM11,COM12 [-Set]
#>
param([string[]]$Ports, [switch]$Set, [int]$LeadMs = 2)
$ErrorActionPreference = 'Stop'
$Ports = @($Ports | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
function Qx($L, $c, $to = 3000) { $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300) }; return $r }
function Offset($L) {
  $prev = Qx $L 'SYST:TIME?'; $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt 2.5) {
    $t0 = [DateTime]::Now; $r = Qx $L 'SYST:TIME?'; $t1 = [DateTime]::Now
    if ($r -ne $prev) { $d = (Qx $L 'SYST:DATE?').Split(','); $h, $m, $s = $r.Split(','); $inst = New-Object DateTime ([int]$d[0]), ([int]$d[1]), ([int]$d[2]), ([int]$h), ([int]$m), ([int]$s); return ($inst - $t0.AddTicks(($t1 - $t0).Ticks / 2)).TotalSeconds }
    $prev = $r
  }
  return $null
}
$inst = @()
foreach ($p in $Ports) {
  $L = [ScpiLink]::Com($p); [void]$L.Drain(200); $id = (Qx $L '*IDN?').Split(',')
  $logging = if ($id[1] -eq 'HMC8012') { Qx $L 'DATA:LOG:STAT?' } else { Qx $L 'LOG?' }
  $inst += [pscustomobject]@{ port = $p; L = $L; name = "$($id[1]) $($id[2])"; logging = $logging; before = (Offset $L) }
}
foreach ($i in $inst) { "{0} {1}: logging {2}, clock {3:+0.000;-0.000} s against the PC" -f $i.port, $i.name, $i.logging, $i.before }
if ($Set) {
  $go = @($inst | Where-Object { $_.logging -eq '0' })
  foreach ($i in $inst | Where-Object { $_.logging -ne '0' }) { "{0} {1} is logging (or did not answer): not set" -f $i.port, $i.name }
  $now = [DateTime]::Now
  foreach ($i in $go) { $i.L.Send(('SYST:DATE {0},{1},{2}' -f $now.Year, $now.Month, $now.Day)); [void](Qx $i.L '*OPC?') }
  # the next whole second at least 400 ms away, sent $LeadMs early (the VCP round trip is about 2 ms)
  $target = [DateTime]::Now.AddMilliseconds(400); $target = $target.Date.AddSeconds([math]::Ceiling($target.TimeOfDay.TotalSeconds))
  $cmd = 'SYST:TIME {0},{1},{2}' -f $target.Hour, $target.Minute, $target.Second
  while ([DateTime]::Now -lt $target.AddMilliseconds(-$LeadMs)) { }
  $sent = [DateTime]::Now; foreach ($i in $go) { $i.L.Send($cmd) }
  "sent '{0}' at PC {1:HH:mm:ss.fff}" -f $cmd, $sent
  foreach ($i in $go) { [void](Qx $i.L '*OPC?'); $e = @(); for ($k = 0; $k -lt 10; $k++) { $x = Qx $i.L 'SYST:ERR?'; if ($null -eq $x -or $x.StartsWith('0,')) { break }; $e += $x }; if ($e.Count) { "{0} errors: {1}" -f $i.port, ($e -join ' | ') } }
  Start-Sleep -Milliseconds 300
  foreach ($i in $go) { "{0} {1}: after setting {2:+0.000;-0.000} s against the PC (was {3:+0.000;-0.000} s)" -f $i.port, $i.name, (Offset $i.L), $i.before }
}
foreach ($i in $inst) { try { $i.L.Send('SYST:LOC') } catch { }; $i.L.Dispose() }
