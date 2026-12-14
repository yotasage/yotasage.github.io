<#
  Several instruments on one USB hub (VCP): query latency alone and all at once, DATA:STREAM on the HMC8012s while
  the others are polled, screenshots at once, two programs on one port, and each instrument's clock against this PC.
    powershell -File hub.ps1 -Meters COM9,COM12 -Supplies COM10,COM11 -Out <dir>
  Changes only the meters' ADC rate (FAST for the stream test, then back to what it was) and HCOP:FORM (back to
  what it was). Every instrument gets SYST:LOC at the end.
#>
param([string[]]$Meters = @(), [string[]]$Supplies = @(), [Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
$Meters = @($Meters | ForEach-Object { $_ -split ',' } | Where-Object { $_ }); $Supplies = @($Supplies | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$lib = Join-Path $PSScriptRoot 'ScpiLink.cs'
Add-Type -Path $lib
$txt = Join-Path $Out 'hub.txt'
Set-Content -Path $txt -Value "Hub test, meters $($Meters -join ','), supplies $($Supplies -join ','), started $(Get-Date -Format o)" -Encoding UTF8
function Note([string]$s) { Add-Content -Path $txt -Value $s -Encoding UTF8; $s }
$all = @($Meters + $Supplies)
$pollCmd = @{}; foreach ($m in $Meters) { $pollCmd[$m] = 'FETC?' }; foreach ($s in $Supplies) { $pollCmd[$s] = 'MEAS:VOLT?' }

# One worker per port in its own runspace, all started on the same Stopwatch tick.
$work = {
  param($port, $job, $cmd, $sec, $startAt)
  $L = [ScpiLink]::Com($port); $res = @{ port = $port; job = $job }
  try {
    [void]$L.Drain(150)
    while ([Diagnostics.Stopwatch]::GetTimestamp() -lt $startAt) { }
    $sw = [Diagnostics.Stopwatch]::StartNew()
    if ($job -eq 'poll') {
      $lat = New-Object System.Collections.Generic.List[double]; $miss = 0
      while ($sw.Elapsed.TotalSeconds -lt $sec) { $a = $sw.Elapsed.TotalMilliseconds; $L.Send($cmd); $r = $L.ReadLine(3000); if ($null -eq $r) { $miss++; [void]$L.Drain(200); continue }; $lat.Add($sw.Elapsed.TotalMilliseconds - $a) }
      $s = $lat | Sort-Object; $n = $s.Count
      $res.n = $n; $res.perSecond = [math]::Round($n / $sw.Elapsed.TotalSeconds, 1); $res.median = [math]::Round($s[[int]($n / 2)], 2); $res.p95 = [math]::Round($s[[int]($n * 0.95)], 2); $res.p99 = [math]::Round($s[[int]($n * 0.99)], 2); $res.max = [math]::Round($s[-1], 1); $res.miss = $miss
    } elseif ($job -eq 'stream') {
      $L.Send('DATA:STREAM 1'); $buf = New-Object System.Text.StringBuilder; $per = New-Object System.Collections.Generic.List[int]; $next = 1000; $last = 0
      while ($sw.Elapsed.TotalSeconds -lt $sec) { $b = $L.ReadUntilQuiet(50, 50, 200); if ($b.Length) { [void]$buf.Append([Text.Encoding]::ASCII.GetString($b)) }; if ($sw.ElapsedMilliseconds -ge $next) { $c = ($buf.ToString().Split(',')).Count; $per.Add($c - $last); $last = $c; $next += 1000 } }
      $L.Send('DATA:STREAM 0'); Start-Sleep -Milliseconds 300; $tail = $L.ReadUntilQuiet(300, 300, 3000)
      $vals = @($buf.ToString().Split(',') | Where-Object { $_ -match '^[-+]?\d' }); $bad = @($buf.ToString().Split(',') | Where-Object { $_ -and $_ -notmatch '^[-+]?\d\.\d{4}E[-+]\d\d$' })
      $res.values = $vals.Count; $res.perSecond = ($per -join ' '); $res.malformed = $bad.Count; $res.malformedSample = (($bad | Select-Object -First 3) -join ' | '); $res.tailBytes = $tail.Length
    } elseif ($job -eq 'shot') {
      $L.Send('HCOP:FORM?'); $f0 = $L.ReadLine(2000); $L.Send("HCOP:FORM $cmd"); $L.Send('*OPC?'); [void]$L.ReadLine(2000)
      while ([Diagnostics.Stopwatch]::GetTimestamp() -lt $startAt + [Diagnostics.Stopwatch]::Frequency) { }
      $sw.Restart(); $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(20000); $res.ms = $sw.ElapsedMilliseconds; $res.bytes = if ($b) { $b.Length } else { 0 }
      $L.Send("HCOP:FORM $f0")
    }
    $L.Send('SYST:ERR?'); $res.err = $L.ReadLine(2000)
  } catch { $res.exception = $_.Exception.Message } finally { try { $L.Send('SYST:LOC') } catch { }; $L.Dispose() }
  return [pscustomobject]$res
}
function Run-Together($jobs, [double]$sec) {
  $pool = [runspacefactory]::CreateRunspacePool(1, 8); $pool.Open()
  $start = [Diagnostics.Stopwatch]::GetTimestamp() + [Diagnostics.Stopwatch]::Frequency
  $hs = foreach ($j in $jobs) { $ps = [powershell]::Create(); $ps.RunspacePool = $pool; [void]$ps.AddScript($work).AddArgument($j.port).AddArgument($j.job).AddArgument($j.cmd).AddArgument($sec).AddArgument($start); @{ ps = $ps; h = $ps.BeginInvoke() } }
  $out = foreach ($h in $hs) { $h.ps.EndInvoke($h.h); $h.ps.Dispose() }
  $pool.Close(); return $out
}
function Show($r) { foreach ($x in $r) { Note ("  " + (($x.PSObject.Properties | Where-Object { $_.Name -ne 'job' } | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join ', ')) } }

Note ''; Note '== Polling each instrument alone (3 s)'
foreach ($p in $all) { Show (Run-Together @(@{ port = $p; job = 'poll'; cmd = $pollCmd[$p] }) 3) }
Note ''; Note '== Polling all at once (5 s)'
Show (Run-Together @($all | ForEach-Object { @{ port = $_; job = 'poll'; cmd = $pollCmd[$_] } }) 5)

if ($Meters.Count) {
  Note ''; Note '== Meters streaming at FAST (DATA:STREAM 1) while the supplies are polled (5 s)'
  $adc = @{}
  foreach ($m in $Meters) { $L = [ScpiLink]::Com($m); [void]$L.Drain(150); $L.Send('ADCR?'); $adc[$m] = $L.ReadLine(2000); $L.Send('ADCR FAST'); $L.Send('*OPC?'); [void]$L.ReadLine(3000); $L.Dispose() }
  Note ("  ADC rates before: " + (($Meters | ForEach-Object { "$_ $($adc[$_])" }) -join ', '))
  try {
    Show (Run-Together @($Meters | ForEach-Object { @{ port = $_; job = 'stream'; cmd = '' } }) 5)
    Show (Run-Together (@($Meters | ForEach-Object { @{ port = $_; job = 'stream'; cmd = '' } }) + @($Supplies | ForEach-Object { @{ port = $_; job = 'poll'; cmd = 'MEAS:VOLT?' } })) 5)
  } finally {
    foreach ($m in $Meters) { $L = [ScpiLink]::Com($m); [void]$L.Drain(300); $L.Send("ADCR $($adc[$m])"); $L.Send('*OPC?'); [void]$L.ReadLine(3000); $L.Send('ADCR?'); Note ("  {0} ADC rate set back: {1}" -f $m, $L.ReadLine(2000)); $L.Send('SYST:LOC'); $L.Dispose() }
  }
}

Note ''; Note '== Screenshots: each alone, then all at once'
foreach ($f in 'PNG', 'BMP') {
  foreach ($p in $all) { Show (Run-Together @(@{ port = $p; job = 'shot'; cmd = $f }) 0) }
  Show (Run-Together @($all | ForEach-Object { @{ port = $_; job = 'shot'; cmd = $f } }) 0)
}

Note ''; Note '== Two programs on one port'
$p = $all[0]; $A = [ScpiLink]::Com($p)
try { $B = [ScpiLink]::Com($p); Note "  second open of $p succeeded"; $B.Dispose() } catch { Note ("  second open of {0} refused: {1}" -f $p, $_.Exception.InnerException.Message) }
$A.Dispose()

Note ''; Note '== Clocks against this PC (tick-over of SYST:TIME?)'
foreach ($p in $all) {
  $L = [ScpiLink]::Com($p); [void]$L.Drain(150); $L.Send('*IDN?'); $id = $L.ReadLine(2000)
  $L.Send('SYST:TIME?'); $prev = $L.ReadLine(2000); $sw = [Diagnostics.Stopwatch]::StartNew(); $found = $null
  while ($sw.Elapsed.TotalSeconds -lt 2.5) {
    $t0 = [DateTime]::Now; $L.Send('SYST:TIME?'); $r = $L.ReadLine(2000); $t1 = [DateTime]::Now
    if ($r -ne $prev) { $found = @($t0, $t1, $r); break }; $prev = $r
  }
  $L.Send('SYST:DATE?'); $d = $L.ReadLine(2000); $L.Send('SYST:LOC'); $L.Dispose()
  if ($found) {
    $h, $m, $s = $found[2].Split(','); $dd = $d.Split(',')
    $inst = New-Object DateTime ([int]$dd[0]), ([int]$dd[1]), ([int]$dd[2]), ([int]$h), ([int]$m), ([int]$s)
    $pc = $found[0].AddTicks(($found[1] - $found[0]).Ticks / 2)
    $name = ($id.Split(',')[1..2]) -join ' '
    Note ("  {0} {1}: instrument {2:HH:mm:ss} ticked at PC {3:HH:mm:ss.fff} (+-{4} ms): instrument is {5:+0.000;-0.000} s against the PC" -f $p, $name, $inst, $pc, [math]::Round(($found[1] - $found[0]).TotalMilliseconds / 2), ($inst - $pc).TotalSeconds)
  } else { Note "  $p : no tick-over seen" }
}
"done: $txt"
