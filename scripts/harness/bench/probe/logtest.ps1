<#
  HMC8012: does SCPI load leave gaps in logging to the USB stick? Logs 400 DC V readings at FAST, interval 0, to the
  stick with no polling, with FETC? polling as fast as the link allows, and with polling plus screenshots, and once
  to internal memory; reads each file back, reports the steps between timestamps, and leaves the test files (DATA:DEL broke file access, hmc8012.md rule 0).
  Also tries log file names to find which ones DATA:LOG:FNAM accepts. Restores ADC rate, log settings and the log
  file name without CONF (which would clear the null offset). The owner allowed writing test files to the stick.
    powershell -File logtest.ps1 -Lan 169.254.16.32 -LogName A0006.CSV -Out <dir>
#>
param([string]$Lan, [string]$Com, [string]$LogName, [string]$Out = '.')
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$txt = Join-Path $Out "logtest-$($L.Kind)-$serial.txt"; Set-Content $txt "log test over $($L.Kind), $idn, $(Get-Date -Format o)" -Encoding UTF8
function Note($s) { Add-Content $txt $s -Encoding UTF8 }
function Q($c, $to = 3500) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300); Note ("  {0,-36} <- TIMEOUT {1} ms" -f $c, $sw.ElapsedMilliseconds); return $null }; Note ("  {0,-36} <- {1} ({2} ms)" -f $c, $r, [math]::Round($sw.Elapsed.TotalMilliseconds, 1)); return $r }
function W($c) { $L.Send($c); Note "  $c" }
function Errs { $all = @(); for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(3500); if ($null -eq $e -or $e.StartsWith('0,')) { break }; $all += $e; Note "  error: $e" }; return $all }
function Steps([byte[]]$raw) {
  $t = [Text.Encoding]::ASCII.GetString($raw); $ts = @()
  foreach ($l in $t -split "`n") { if ($l -match ';(\d+):(\d+):(\d+):(\d+)\s*$') { $ts += [int]$Matches[1] * 3600000 + [int]$Matches[2] * 60000 + [int]$Matches[3] * 1000 + [int]$Matches[4] } }
  if ($ts.Count -lt 2) { return "rows $($ts.Count)" }
  $d = @(); for ($i = 1; $i -lt $ts.Count; $i++) { $d += $ts[$i] - $ts[$i - 1] }; $s = $d | Sort-Object
  $hist = ($d | Group-Object | Sort-Object { [int]$_.Name } | ForEach-Object { "$($_.Name):$($_.Count)" }) -join ' '
  $cols = ($t -split "`n" | Where-Object { $_ -match '^"(DCV|ACV|DCI)' }) -join ''
  return "rows $($ts.Count), span $($ts[-1] - $ts[0]) ms, step median $($s[[int]($s.Count / 2)]) ms, max $($s[-1]) ms, steps over 2x median $(@($d | Where-Object { $_ -gt 2 * $s[[int]($s.Count / 2)] }).Count); steps(ms):count $hist; columns $cols"
}
# One log: name, place, load ('none' | 'poll' | 'poll+shots'); returns when done and reports the file.
function LogRun([string]$name, [string]$place, [string]$load) {
  W "DATA:LOG:FNAM `"$name`",$place"; [void](Q '*OPC?' 8000); $e = Errs
  if ($e.Count) { Note "  $name : file name refused, skipped"; return }
  [void](Q 'DATA:LOG:FNAM?')
  $sw = [Diagnostics.Stopwatch]::StartNew(); W 'DATA:LOG:STAT ON'
  $polls = 0; $shots = 0; $st = '1'; $last = 0
  while ($st -ne '0' -and $sw.Elapsed.TotalSeconds -lt 90) {
    if ($load -eq 'none') { Start-Sleep -Milliseconds 400; $L.Send('DATA:LOG:STAT?'); $st = $L.ReadLine(3500); continue }
    $L.Send('FETC?'); [void]$L.ReadLine(3500); $polls++
    if ($load -eq 'poll+shots' -and $sw.ElapsedMilliseconds - $last -gt 1500) { $L.Send('HCOP:DATA?'); [void]$L.ReadBlock(15000); $shots++; $last = $sw.ElapsedMilliseconds }
    if ($polls % 20 -eq 0) { $L.Send('DATA:LOG:STAT?'); $st = $L.ReadLine(3500) }
  }
  Note ("  $name,$place load=$load : done after {0} s, {1} FETC? polls, {2} screenshots" -f [math]::Round($sw.Elapsed.TotalSeconds, 2), $polls, $shots)
  [void](Q "DATA:POIN? `"$name`",$place")
  $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send("DATA:DATA? `"$name`",$place"); $raw = $L.ReadUntilQuiet(8000, 2000, 120000)
  [IO.File]::WriteAllBytes((Join-Path $Out "logtest-$($L.Kind)-$serial-$name.raw"), $raw)
  Note ("  read back {0} B in {1} ms; {2}" -f $raw.Length, $sw.ElapsedMilliseconds, (Steps $raw))
  # no DATA:DEL: it leaves the meter's file access broken (-257), docs/bench/hmc8012.md rule 0; the test file is left
  [void](Errs)
}
[void]$L.Drain(300); [void](Errs)
foreach ($c in 'CONF?', 'ADCR?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'DATA:LOG:FNAM?', 'DATA:LIST? EXT') { [void](Q $c 6000) }
try {
  Note "`n== Which names DATA:LOG:FNAM accepts (internal memory; setting a name writes nothing)"
  foreach ($n in 'BT5.CSV', 'BT10.CSV', 'BF1.CSV', 'BFX.CSV', 'AB.CSV', 'ABC.CSV', 'ABCD.CSV', 'ABCDE.CSV', 'X1.CSV', 'TEST.CSV', 'LOG.CSV', 'BT5.TXT', 'bt5.csv', 'BT_5.CSV') {
    W "DATA:LOG:FNAM `"$n`",INT"; [void](Q '*OPC?' 8000); $e = Errs; $got = Q 'DATA:LOG:FNAM?'
    Note ("  name {0,-10} -> {1}" -f $n, $(if ($e.Count) { 'refused: ' + ($e -join ' | ') } else { "accepted, FNAM? $got" }))
  }

  Note "`n== Logging, 400 readings, FAST, interval 0, DC V"
  W 'ADCR FAST'; W 'TRIG:MODE AUTO'; W 'DATA:LOG:FORM CSV'; W 'DATA:LOG:MODE COUN'; W 'DATA:LOG:COUN 400'; W 'DATA:LOG:INT 0'; [void](Q '*OPC?' 5000); [void](Errs)
  LogRun 'BT5.CSV' 'EXT' 'none'
  LogRun 'BT6.CSV' 'EXT' 'poll'
  LogRun 'BT7.CSV' 'EXT' 'poll+shots'
  LogRun 'BT8.CSV' 'INT' 'none'
  LogRun 'BT9.CSV' 'INT' 'poll+shots'
  Note "`n== Logging at SLOW to the stick with polling (60 readings)"
  W 'ADCR SLOW'; W 'DATA:LOG:COUN 60'; [void](Q '*OPC?' 5000)
  LogRun 'BT5.CSV' 'EXT' 'poll'
}
finally {
  Note "`n== Restore (no CONF, so the null offset stays)"
  [void]$L.Drain(800)
  W 'DATA:LOG:STAT OFF'; W 'ADCR SLOW'; W 'TRIG:MODE AUTO'; W 'DATA:LOG:FORM CSV'; W 'DATA:LOG:MODE UNL'; W 'DATA:LOG:COUN 1'; W 'DATA:LOG:INT 0'
  if ($LogName) { W "DATA:LOG:FNAM `"$LogName`",EXT" }
  [void](Q '*OPC?' 8000)
  foreach ($c in 'CONF?', 'ADCR?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'DATA:LOG:FNAM?', 'DATA:LOG:MODE?', 'DATA:LOG:INT?', 'DATA:LOG:STAT?', 'DATA:LIST? EXT', 'DATA:LIST? INT') { [void](Q $c 6000) }
  [void](Errs); W 'SYST:LOC'; Start-Sleep -Milliseconds 200; $L.Dispose(); Note "finished $(Get-Date -Format o)"
}
