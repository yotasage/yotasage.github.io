<#
  HMC8042: the last open questions about getting readings faster, with every output left off (master off throughout):
  DATA:STREAM 1 as a setting, the HMC8012's rate and averaging headers, and reading a stick log while it runs
  (DATA:POIN? and DATA:DATA? on an unlimited 10 ms log, then after it stops). Backup first, restore and compare at
  the end. Leaves the log file (L<hhmmss>.CSV) on the stick.
    powershell -File hmc8042-stream.ps1 -Com COM11 -Out <dir>
#>
param([string]$Lan, [string]$Com, [string]$Out = '.')
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
function Note([string]$s) { Add-Content -Path $script:txt -Value $s -Encoding UTF8 }
function Q([string]$c, [int]$to = 2500) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); $ms = $sw.ElapsedMilliseconds; if ($null -eq $r) { $late = $L.Drain(300); Note ("  {0,-40} <- TIMEOUT {1} ms{2}" -f $c, $ms, $(if ($late) { " (late $late B)" } else { '' })); return $null }; $show = if ($r.Length -gt 160) { $r.Substring(0, 160) + "… ($($r.Length) chars)" } else { $r }; Note ("  {0,-40} <- {1} ({2} ms)" -f $c, $show, $ms); return $r }
function WO([string]$c) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $L.Send('*OPC?'); $r = $L.ReadLine(8000); Note ("  {0,-40} +*OPC? <- {1} ({2} ms)" -f $c, $r, $sw.ElapsedMilliseconds) }
function Errs { $all = @(); for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(2500); if ($null -eq $e -or $e.StartsWith('0,')) { break }; $all += $e }; Note ("  errors: " + $(if ($all.Count) { $all -join ' | ' } else { 'none' })) }

$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$base = Join-Path $Out "stream-8042-$($L.Kind)-$serial"; $txt = "$base.txt"
Set-Content -Path $txt -Value "HMC8042 streaming checks over $($L.Kind) ($Lan$Com), $idn, started $(Get-Date -Format o)" -Encoding UTF8
$backup = Get-Hmc8042State $L; $backup | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-backup.json" -Encoding UTF8
if ($backup.global['OUTP:MAST?'] -ne '0') { Note 'master output is ON: stopping, nothing changed'; $L.Dispose(); throw 'master on' }
if ($backup.global['LOG?'] -ne '0') { Note 'the supply is logging: stopping, nothing changed'; $L.Dispose(); throw 'logging' }
try {
  Note ''; Note '== DATA:STREAM 1 as a setting (2 s)'
  $L.Send('DATA:STREAM 1'); $b = $L.ReadUntilQuiet(2000, 2000, 2500); Note ("  bytes received in 2 s: {0}{1}" -f $b.Length, $(if ($b.Length) { ': ' + [Text.Encoding]::ASCII.GetString($b, 0, [math]::Min(200, $b.Length)) } else { '' }))
  $L.Send('DATA:STREAM 0'); $b = $L.ReadUntilQuiet(500, 300, 2000); Note "  after DATA:STREAM 0: $($b.Length) bytes"; Errs
  foreach ($v in 'DATA:STREAM ON', 'DATA:STRE 1', 'MEAS:STREAM 1') { $L.Send($v); $b = $L.ReadUntilQuiet(1000, 1000, 1500); Note ("  {0}: {1} bytes in 1 s" -f $v, $b.Length); Errs }
  [void](Q '*OPC?')

  Note ''; Note '== Rate and averaging headers of the HMC8012 and SCPI (queries only)'
  foreach ($c in 'ADCR?', 'SENS:ADCR?', 'SENS:AVER?', 'SENS:AVER:COUN?', 'SENS:NPLC?', 'MEAS:AVER?', 'SENS:SWE:TIME?', 'MEAS:VOLT:DC:NPLC?', 'SYST:DISP:UPD?') { [void](Q $c 1500); Errs }

  Note ''; Note '== Reading a stick log while it runs (unlimited, 10 ms, CH1 and CH2, outputs off)'
  $name = 'L' + (Get-Date -Format 'HHmmss')
  # no stick: the log would go to internal memory, where on 2026-12-14 an unlimited 10 ms log and a DATA:DATA? for
  # a file that did not exist left the supply's USB unresponsive until a power cycle
  $list = Q 'DATA:LIST? EXT' 5000
  if ($null -eq $list -or $list -match 'No Files') { Note '  no USB stick found: the log part is skipped'; Errs; throw 'no stick' }
  foreach ($ch in 1, 2) { $L.Send("INST:NSEL $ch"); WO 'LOG:CHAN ON' }
  WO ('LOG:FNAM "{0}.CSV",EXT' -f $name); [void](Q 'LOG:FNAM?'); WO 'LOG:FORM CSV'; WO 'LOG:MODE UNL'; WO 'LOG:INT 0.01'; Errs
  $sw = [Diagnostics.Stopwatch]::StartNew(); WO 'LOG ON'
  $miss = 0
  for ($k = 0; $k -lt 6; $k++) { Start-Sleep -Milliseconds 500; $p = Q ('DATA:POIN? "{0}.CSV",EXT' -f $name) 3000; if ($null -eq $p) { $miss++ }; Note ("    at {0} ms (log running: {1})" -f $sw.ElapsedMilliseconds, (Q 'LOG?')); if ($miss -ge 2) { break } }
  if ($miss -ge 2) { Note '  DATA:POIN? does not answer while the log runs: stopping the log, no DATA:DATA? while it runs'; WO 'LOG OFF'; Errs; [void](Q 'LOG?') }
  else {
  [void](Q 'DATA:LIST? EXT' 5000); Errs
  Note ("  DATA:DATA? while running, at {0} ms:" -f $sw.ElapsedMilliseconds)
  $t = [Diagnostics.Stopwatch]::StartNew(); $L.Send(('DATA:DATA? "{0}.CSV",EXT' -f $name)); $b = $L.ReadUntilQuiet(5000, 800, 30000)
  $s = [Text.Encoding]::ASCII.GetString($b); $rows = @($s -split "`n" | Where-Object { $_ -match '^\d+\.\d+;' })
  Note ("    {0} bytes in {1} ms, {2} data rows, starts {3}; last row {4}" -f $b.Length, $t.ElapsedMilliseconds, $rows.Count, ($s.Substring(0, [math]::Min(20, $s.Length)) -replace "`n", '\n'), $(if ($rows.Count) { $rows[-1].Trim() } else { '-' }))
  Errs; [void](Q 'LOG?')
  }
  Start-Sleep -Milliseconds 1000
  Note ("  stopping at {0} ms" -f $sw.ElapsedMilliseconds); WO 'LOG OFF'; [void](Q 'LOG?'); Start-Sleep -Milliseconds 500
  [void](Q ('DATA:POIN? "{0}.CSV",EXT' -f $name) 3000)
  $t = [Diagnostics.Stopwatch]::StartNew(); $L.Send(('DATA:DATA? "{0}.CSV",EXT' -f $name)); $b = $L.ReadUntilQuiet(5000, 800, 30000)
  $s = [Text.Encoding]::ASCII.GetString($b); $rows = @($s -split "`n" | Where-Object { $_ -match '^\d+\.\d+;' })
  [IO.File]::WriteAllBytes("$base-$name.CSV", $b)
  Note ("  DATA:DATA? after stop: {0} bytes in {1} ms, {2} data rows; first {3}; last {4}; header lines: {5}" -f $b.Length, $t.ElapsedMilliseconds, $rows.Count, $(if ($rows.Count) { $rows[0].Trim() } else { '-' }), $(if ($rows.Count) { $rows[-1].Trim() } else { '-' }), ((@($s -split "`n" | Where-Object { $_ -match 'Start Time|Stop Time|Actual Count' }) | ForEach-Object { $_.Trim() }) -join ' | '))
  Errs
} finally {
  Note ''; Note '== Restore'
  try {
    [void]$L.Drain(500); $L.Send('DATA:STREAM 0'); [void]$L.Drain(300); $L.Send('LOG OFF'); $L.Send('OUTP:MAST OFF'); [void]$L.ReadLine(100)
    $notes = Restore-Hmc8042 $L $backup; foreach ($n in $notes) { Note "  $n" }
    $after = Get-Hmc8042State $L; $after | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-after.json" -Encoding UTF8
    $diff = Compare-Hmc8042 $backup $after
    if ($diff.Count) { Note '  DIFFERENCES after restore:'; foreach ($d in $diff) { Note "    $d" } } else { Note '  restored: every setting matches the backup' }
    Note ("  master now: " + (Q 'OUTP:MAST?'))
  } catch { Note ("  RESTORE EXCEPTION " + $_.Exception.Message) }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
"done: $txt"
