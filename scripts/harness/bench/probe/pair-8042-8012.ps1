<#
  An HMC8042 channel driving a resistor through an HMC8012's current input: the supply's current readback against the
  meter, output steps, EasyRamp and an EasyArb staircase timed from the meter's DATA:STREAM, and the supply's own
  10 ms log lined up with the meter's stream by the supply's clock offset.
    powershell -File pair-8042-8012.ps1 -Supply COM11 -Meter COM12 -Out <dir> [-MaxV 8] [-Channel 1]
  Keep -MaxV within the resistor's rating and the meter's 20 mA range. Both instruments' settings are read first and
  put back at the end (supply: master off, then every setting; meter: DC V, range, ADC rate, null; no file commands),
  then compared. The supply's log (-LogName, default P<hhmmss>.CSV: a log to an existing name does not replace it)
  is left on its stick.
#>
param([Parameter(Mandatory)][string]$Supply, [Parameter(Mandatory)][string]$Meter, [string]$Out = '.', [double]$MaxV = 8, [int]$Channel = 1, [string]$MeterRange = '', [string]$LogName = '')
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$inv = [Globalization.CultureInfo]::InvariantCulture
$P = [ScpiLink]::Com($Supply); $M = [ScpiLink]::Com($Meter)
$txt = Join-Path $Out 'pair.txt'
Set-Content -Path $txt -Value "HMC8042 on $Supply CH$Channel through a resistor into the HMC8012 on $Meter (current input), started $(Get-Date -Format o)" -Encoding UTF8
function Note([string]$s) { Add-Content -Path $txt -Value $s -Encoding UTF8; $s }
function Qx($L, [string]$c, [int]$to = 3000) { $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300) }; return $r }
function Wx($L, [string]$c) { $L.Send($c); [void](Qx $L '*OPC?' 10000) }
function Errx($L, $name) { $a = @(); for ($i = 0; $i -lt 20; $i++) { $e = Qx $L 'SYST:ERR?'; if ($null -eq $e -or $e.StartsWith('0,')) { break }; $a += $e }; if ($a.Count) { [void](Note "  $name errors: $($a -join ' | ')") } }
function Num([string]$s) { return [double]::Parse($s.Trim(), $inv) }
function Mean($x) { return ($x | Measure-Object -Average).Average }
function Sd($x) { $m = Mean $x; if ($x.Count -lt 2) { return 0 }; return [math]::Sqrt((($x | ForEach-Object { ($_ - $m) * ($_ - $m) }) | Measure-Object -Sum).Sum / ($x.Count - 1)) }
# Reads the meter's stream for $sec s, running $actions (a list of @(ms, scriptblock)) on the way; returns values and
# a time for each on the PC's clock (ms from the start, from each chunk's arrival back-dated by the stream rate).
function Capture([double]$sec, $actions) {
  if ($actions.Count -gt 0 -and $actions[0] -isnot [array]) { $actions = @(, $actions) }
  $sw = [Diagnostics.Stopwatch]::StartNew(); $t0 = [DateTime]::Now
  $M.Send('DATA:STREAM 1'); $buf = New-Object System.Text.StringBuilder; $chunks = New-Object System.Collections.Generic.List[object]; $done = @{}; $marks = @{}
  while ($sw.Elapsed.TotalSeconds -lt $sec) {
    foreach ($a in $actions) { if (-not $done[$a[0]] -and $sw.ElapsedMilliseconds -ge $a[0]) { $done[$a[0]] = $true; $marks[$a[0]] = $sw.Elapsed.TotalMilliseconds; & $a[1]; $marks["$($a[0])end"] = $sw.Elapsed.TotalMilliseconds } }
    $b = $M.ReadUntilQuiet(5, 5, 20); if ($b.Length) { [void]$buf.Append([Text.Encoding]::ASCII.GetString($b)); $chunks.Add(@($sw.Elapsed.TotalMilliseconds, $buf.Length)) }
  }
  $M.Send('DATA:STREAM 0'); Start-Sleep -Milliseconds 300; [void]$M.ReadUntilQuiet(300, 300, 3000)
  $s = $buf.ToString(); $vals = New-Object System.Collections.Generic.List[double]; $ends = New-Object System.Collections.Generic.List[int]
  $pos = 0; foreach ($tok in $s.Split(',')) { $pos += $tok.Length + 1; if ($tok -match '^[-+]?\d\.\d{4}E[-+]\d\d$') { $vals.Add((Num $tok)); $ends.Add($pos - 1) } }
  $rate = if ($chunks.Count -gt 2) { $vals.Count / (($chunks[$chunks.Count - 1][0] - $chunks[0][0]) / 1000) } else { 200 }
  $times = New-Object System.Collections.Generic.List[double]; $ci = 0
  for ($i = 0; $i -lt $vals.Count; $i++) {
    while ($ci -lt $chunks.Count - 1 -and $chunks[$ci][1] -lt $ends[$i]) { $ci++ }
    # values after this one in the same chunk arrived later than it by their count over the rate
    $after = 0; for ($j = $i + 1; $j -lt $vals.Count -and $ends[$j] -le $chunks[$ci][1]; $j++) { $after++ }
    $times.Add($chunks[$ci][0] - 1000 * $after / $rate)
  }
  return @{ v = $vals; t = $times; rate = $rate; marks = $marks; t0 = $t0 }
}
# The first time after $fromMs that the current crosses $level (rising or falling).
function Cross($cap, [double]$level, [double]$fromMs, [bool]$rising) {
  for ($i = 1; $i -lt $cap.v.Count; $i++) { if ($cap.t[$i] -lt $fromMs) { continue }; if ($rising -and $cap.v[$i] -ge $level -and $cap.v[$i - 1] -lt $level) { return $cap.t[$i] }; if (-not $rising -and $cap.v[$i] -le $level -and $cap.v[$i - 1] -gt $level) { return $cap.t[$i] } }
  return $null
}

# ---- backups
[void]$P.Drain(200); [void]$M.Drain(200)
$pBackup = Get-Hmc8042State $P; $pBackup | ConvertTo-Json -Depth 6 | Set-Content -Path (Join-Path $Out 'pair-supply-backup.json') -Encoding UTF8
if ($pBackup.global['OUTP:MAST?'] -ne '0') { $P.Dispose(); $M.Dispose(); throw 'supply master is on' }
$mKeys = @('CONF?', 'ADCR?', 'TRIG:MODE?', 'TRIG:COUN?', 'TRIG:INT?', 'TRIG:LEV?', 'TRIG:LEV:MODE?', 'CALC:FUNC?', 'CALC:STAT?', 'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?',
  'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'VOLT:DC:ZERO:AUTO?', 'SYST:BEEP:STAT?', 'HCOP:FORM?', 'DATA:LOG:FNAM?', 'DATA:LOG:FORM?', 'DATA:LOG:MODE?', 'DATA:LOG:COUN?',
  'DATA:LOG:TIME?', 'DATA:LOG:INT?', 'DATA:LOG:STAT?', '*ESE?', '*SRE?')
Errx $M 'meter (before)'
$mSnap = [ordered]@{}; foreach ($k in $mKeys) { $mSnap[$k] = Qx $M $k 1500 }
if ($mSnap['DATA:LOG:STAT?'] -ne '0') { $P.Dispose(); $M.Dispose(); throw 'meter is logging' }
[void](Note ("  supply {0}; meter {1}" -f $pBackup.idn, (Qx $M '*IDN?')))
$Chan = $Channel
try {
  # ---- setup: only this channel, plain CV, 20 mA limit
  Wx $P 'OUTP:MAST OFF'; Wx $P 'SEQ OFF'
  foreach ($ch in 1, 2) { $P.Send("INST:NSEL $ch"); foreach ($c in 'OUTP:CHAN OFF', 'VOLT:RAMP OFF', 'SEQ:CHAN OFF', 'ARB OFF', 'FUSE OFF', 'VOLT:PROT OFF', 'POW:PROT OFF', 'LOG:CHAN OFF', 'VOLT:AINP OFF') { Wx $P $c } }
  $P.Send("INST:NSEL $Chan"); Wx $P 'APPL 5,0.02'; Wx $P 'OUTP:CHAN ON'
  Wx $M 'ADCR SLOW'
  Wx $P 'OUTP:MAST ON'; Start-Sleep -Milliseconds 1500
  [void](Note ("  supply live at 5 V, meter still in DC V: supply U;I {0}" -f (Qx $P 'MEAS:VOLT?;:MEAS:CURR?')))
  $ranges = if ($MeterRange) { @($MeterRange) } else { @('', '10') }
  $found = $false
  foreach ($rg in $ranges) {
    Wx $M ("CONF:CURR:DC {0}" -f $rg).Trim(); Start-Sleep -Milliseconds 2000
    $iM = Num (Qx $M 'FETC?'); $iP = Qx $P 'MEAS:VOLT?;:MEAS:CURR?'; $ipv = Num ($iP.Split(';')[1])
    [void](Note ("  check: supply at 5 V reads U;I {0}; meter on range '{1}' reads {2} A (CONF? {3})" -f $iP, $(if ($rg) { $rg } else { 'auto' }), $iM, (Qx $M 'CONF?')))
    if ($ipv -lt 0.001) { throw 'the supply sees no current: the circuit is open' }
    if ([math]::Abs($iM - $ipv) -lt 0.3 * $ipv) { $found = $true; break }
  }
  if (-not $found) { throw "the meter on $Meter does not see the supply's current on any range tried" }

  [void](Note ''); [void](Note '== Current: supply readback against the meter (SLOW, 3 s per step after 1.5 s)')
  $mIat = @{}
  foreach ($v in @(0, 0.5, 1, 2, 3, 5, $MaxV) | Where-Object { $_ -le $MaxV } | Sort-Object -Unique) {
    Wx $P ("VOLT {0}" -f $v.ToString($inv)); Start-Sleep -Milliseconds 1500
    $pu = @(); $pi = @(); $mi = @(); $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt 3) { $r = (Qx $P 'MEAS:VOLT?;:MEAS:CURR?').Split(';'); $pu += Num $r[0]; $pi += Num $r[1]; $mi += Num (Qx $M 'FETC?') }
    $mu = Mean $mi; $rr = if ($mu -ne 0) { (Mean $pu) / $mu } else { 0 }; $mIat["$v"] = $mu
    [void](Note ("  set {0,4} V: supply U {1:F4} V, supply I {2:F4} mA (sd {3:F4}); meter I {4:F5} mA (sd {5:G3} uA); supply - meter {6:+0.0000;-0.0000} mA; U/I(meter) {7:F2} Ohm; meter range {8}" -f $v, (Mean $pu), (1000 * (Mean $pi)), (1000 * (Sd $pi)), (1000 * $mu), (1e6 * (Sd $mi)), (1000 * ((Mean $pi) - $mu)), $rr, (Qx $M 'CURR:DC:RANG?')))
  }

  [void](Note ''); [void](Note '== Meter at FAST, streaming: rate, then output steps timed')
  # the meter's current for a supply voltage, from the steps above (offset and slope)
  $off = $mIat['0']; $kpv = ($mIat['5'] - $off) / 5; function IAt([double]$u) { return $off + $kpv * $u }
  [void](Note ("  meter current = {0:F5} mA + {1:F5} mA/V x U (from the steps above)" -f (1000 * $off), (1000 * $kpv)))
  Wx $M 'ADCR FAST'; Wx $M 'CURR:DC:RANG MIN'; [void](Note ("  meter range set with CURR:DC:RANG MIN: {0} A, auto {1}" -f (Qx $M 'CURR:DC:RANG?'), (Qx $M 'CURR:DC:RANG:AUTO?'))); Errx $M 'meter'
  $lo = 2; $hi = $MaxV; $mid = IAt (0.5 * ($lo + $hi))
  Wx $P ("VOLT {0}" -f $lo); Start-Sleep -Milliseconds 800
  $cap = Capture 4.5 @(@(1000, { $P.Send(("VOLT {0}" -f $hi.ToString($inv))) }), @(2500, { $P.Send(("VOLT {0}" -f $lo)) }))
  [void](Note ("  {0} values in 4.5 s = {1:F1}/s (stream rate {2:F1}/s); before {3:F4} mA, after the step {4:F4} mA" -f $cap.v.Count, ($cap.v.Count / 4.5), $cap.rate, (1000 * (Mean @($cap.v | Select-Object -First 100))), (1000 * (Mean @($cap.v | Select-Object -Skip 280 -First 60)))))
  foreach ($st in @(@(1000, $true, "$lo -> $hi V"), @(2500, $false, "$hi -> $lo V"))) {
    $tc = $cap.marks[$st[0]]; $tx = Cross $cap $mid $tc $st[1]
    $r10 = Cross $cap (IAt (0.1 * $hi + 0.9 * $lo)) $tc $st[1]; $r90 = Cross $cap (IAt (0.9 * $hi + 0.1 * $lo)) $tc $st[1]
    if (-not $st[1]) { $r10 = Cross $cap (IAt (0.9 * $hi + 0.1 * $lo)) $tc $false; $r90 = Cross $cap (IAt (0.1 * $hi + 0.9 * $lo)) $tc $false }
    [void](Note ("  step {0}: sent at {1:F1} ms; current crossed the middle {2} ms later; 10 % to 90 % in {3} ms" -f $st[2], $tc, $(if ($tx) { [math]::Round($tx - $tc, 1) } else { 'never' }), $(if ($r10 -and $r90) { [math]::Round($r90 - $r10, 1) } else { '?' })))
  }
  $ia = @($cap.v | Select-Object -Skip 20 -First 160); [void](Note ("  stream noise at {0} V: mean {1:F4} mA, sd {2:G3} uA, {3} distinct" -f $lo, (1000 * (Mean $ia)), (1e6 * (Sd $ia)), @($ia | Sort-Object -Unique).Count))

  [void](Note ''); [void](Note '== EasyRamp 1 s at master on, seen by the meter')
  Wx $P 'OUTP:MAST OFF'; Wx $P ("VOLT {0}" -f $hi.ToString($inv)); Wx $P 'VOLT:RAMP:DUR 1'; Wx $P 'VOLT:RAMP ON'; Start-Sleep -Milliseconds 500
  $cap = Capture 3 @(@(500, { $P.Send('OUTP:MAST ON') }))
  $tc = $cap.marks[500]
  $a = Cross $cap (IAt (0.1 * $hi)) $tc $true; $b = Cross $cap (IAt (0.9 * $hi)) $tc $true; $c = Cross $cap (IAt (0.5 * $hi)) $tc $true
  if ($a -and $b -and $c) { [void](Note ("  master on sent at {0:F0} ms: 10 % after {1:F0} ms, 50 % after {2:F0} ms, 90 % after {3:F0} ms (10-90 % {4:F0} ms, a 1 s linear ramp gives 800)" -f $tc, ($a - $tc), ($c - $tc), ($b - $tc), ($b - $a))) } else { [void](Note '  ramp levels not crossed') }
  Wx $P 'OUTP:MAST OFF'; Wx $P 'VOLT:RAMP OFF'

  [void](Note ''); [void](Note '== EasyArb staircase 1-2-3-4-5 V, 0.1 s each, seen by the meter; the supply logs at 10 ms')
  $P.Send("INST:NSEL $Chan"); Wx $P 'ARB:DATA 1,0.02,0.1,0,2,0.02,0.1,0,3,0.02,0.1,0,4,0.02,0.1,0,5,0.02,0.1,0'; Wx $P 'ARB:REP 3'; Wx $P 'ARB:BEH:END HOLD'; Wx $P 'ARB ON'
  if (-not $LogName) { $LogName = 'P' + (Get-Date -Format 'HHmmss') }
  [void](Note ("  stick before: " + (Qx $P 'DATA:LIST? EXT' 6000)))
  Wx $P 'LOG:CHAN ON'; Wx $P ('LOG:FNAM "{0}.CSV",EXT' -f $LogName); [void](Note ("  log file: " + (Qx $P 'LOG:FNAM?'))); Wx $P 'LOG:FORM CSV'; Wx $P 'LOG:MODE COUN'; Wx $P 'LOG:COUN 400'; Wx $P 'LOG:INT 0.01'
  Wx $P 'VOLT 1'
  $cap = Capture 4 @(@(300, { $P.Send('LOG ON') }), @(600, { $P.Send('OUTP:MAST ON') }))
  Start-Sleep -Milliseconds 1500; Wx $P 'ARB OFF'; Wx $P 'OUTP:MAST OFF'; Wx $P 'LOG:CHAN OFF'; Errx $P 'supply'
  # the meter's step times: crossings of each half-volt level going up
  $mSteps = @(); foreach ($k in 1..4) { $lv = IAt ($k + 0.5); $t = $cap.marks[600]; $mSteps += , @(); for ($run = 0; $run -lt 3; $run++) { $x = Cross $cap $lv $t $true; if ($x) { $mSteps[$k - 1] += $x; $t = $x + 300 } } }
  $line = foreach ($k in 1..4) { "{0}->{1} V at {2}" -f $k, ($k + 1), (($mSteps[$k - 1] | ForEach-Object { [math]::Round($_) }) -join '/') }
  [void](Note ("  meter (PC ms from capture start): " + ($line -join '; ')))
  $dw = @(); foreach ($k in 1..3) { for ($run = 0; $run -lt [math]::Min($mSteps[$k - 1].Count, $mSteps[$k].Count); $run++) { $dw += $mSteps[$k][$run] - $mSteps[$k - 1][$run] } }
  if ($dw.Count) { [void](Note ("  dwell between steps from the meter: mean {0:F1} ms, min {1:F1}, max {2:F1} (set 100 ms)" -f (Mean $dw), ($dw | Measure-Object -Minimum).Minimum, ($dw | Measure-Object -Maximum).Maximum)) }
  # the supply's clock against the PC (tick-over), then its log
  $prev = Qx $P 'SYST:TIME?'; $sw = [Diagnostics.Stopwatch]::StartNew(); $off = $null
  while ($sw.Elapsed.TotalSeconds -lt 2.5) { $a0 = [DateTime]::Now; $r = Qx $P 'SYST:TIME?'; $a1 = [DateTime]::Now; if ($r -ne $prev) { $h, $mm, $ss = $r.Split(','); $inst = $a0.Date.AddHours([int]$h).AddMinutes([int]$mm).AddSeconds([int]$ss); $off = ($inst - $a0.AddTicks(($a1 - $a0).Ticks / 2)).TotalMilliseconds; break }; $prev = $r }
  [void](Note ("  supply clock: {0:F0} ms against the PC" -f $off))
  Start-Sleep -Milliseconds 500
  [void](Note ("  stick after: " + (Qx $P 'DATA:LIST? EXT' 6000)))
  $P.Send(('DATA:DATA? "{0}.CSV",EXT' -f $LogName)); $blk = $P.ReadBlock(20000)
  if ($blk) {
    [IO.File]::WriteAllBytes((Join-Path $Out "pair-$LogName.CSV"), $blk)
    $rows = @(([Text.Encoding]::ASCII.GetString($blk) -split "`n") | Where-Object { $_ -match '^\d+\.\d+;' })
    $lt = @(); $lu = @(); foreach ($r in $rows) { $f = $r.Trim().Split(';'); $tp = $f[-1].Split(':'); $lu += Num $f[0]; $lt += $cap.t0.Date.AddHours([int]$tp[0]).AddMinutes([int]$tp[1]).AddSeconds([int]$tp[2]).AddMilliseconds([int]$tp[3]) }
    $lSteps = @(); foreach ($k in 1..4) { $lv = $k + 0.5; $hits = @(); for ($i = 1; $i -lt $lu.Count; $i++) { if ($lu[$i] -ge $lv -and $lu[$i - 1] -lt $lv) { $hits += (($lt[$i] - $cap.t0).TotalMilliseconds - $off) } }; $lSteps += , $hits }
    $line = foreach ($k in 1..4) { "{0}->{1} V at {2}" -f $k, ($k + 1), (($lSteps[$k - 1] | ForEach-Object { [math]::Round($_) }) -join '/') }
    [void](Note ("  supply log, {0} rows, on the PC's clock by the offset: {1}" -f $rows.Count, ($line -join '; ')))
    $d = @(); foreach ($k in 0..3) { for ($run = 0; $run -lt [math]::Min($mSteps[$k].Count, $lSteps[$k].Count); $run++) { $d += $lSteps[$k][$run] - $mSteps[$k][$run] } }
    if ($d.Count) { [void](Note ("  supply log minus meter, per step: mean {0:F1} ms, sd {1:F1}, min {2:F1}, max {3:F1} ({4} steps)" -f (Mean $d), (Sd $d), ($d | Measure-Object -Minimum).Minimum, ($d | Measure-Object -Maximum).Maximum, $d.Count)) }
  } else { [void](Note "  could not read $LogName.CSV") }
  Errx $P 'supply'; Errx $M 'meter'
} finally {
  [void](Note ''); [void](Note '== Restore')
  try { $M.Send('DATA:STREAM 0'); Start-Sleep -Milliseconds 300; [void]$M.Drain(300) } catch { }
  try {
    [void]$P.Drain(300); $P.Send('OUTP:MAST OFF'); [void](Qx $P '*OPC?')
    $notes = Restore-Hmc8042 $P $pBackup; foreach ($n in $notes) { [void](Note "  $n") }
    $after = Get-Hmc8042State $P
    foreach ($ch in '1', '2') { $want = $pBackup.channels[$ch]['ARB:DATA?']; if ($want -and $after.channels[$ch]['ARB:DATA?'] -ne $want) { $P.Send("INST:NSEL $ch"); $P.Send('ARB:DATA ' + $want.TrimEnd(',')); [void](Qx $P '*OPC?' 10000); $P.Send("INST:NSEL $($pBackup.global['INST:NSEL?'])"); $after = Get-Hmc8042State $P } }
    $diff = Compare-Hmc8042 $pBackup $after
    if ($diff.Count) { [void](Note '  supply DIFFERENCES after restore:'); foreach ($d in $diff) { [void](Note "    $d") } } else { [void](Note '  supply restored: every setting matches the backup') }
    if ((Qx $P 'OUTP:MAST?') -ne '0') { Wx $P 'OUTP:MAST OFF'; [void](Note ("  master was ON after the restore (front panel?): switched OFF, now {0}" -f (Qx $P 'OUTP:MAST?'))) }
  } catch { [void](Note ("  SUPPLY RESTORE EXCEPTION " + $_.Exception.Message)) }
  try {
    $rng = (Num ($mSnap['CONF?'].Trim('"').Split(',')[1])).ToString('G', $inv)
    Wx $M "CONF:VOLT:DC $rng"; if ($mSnap['VOLT:DC:RANG:AUTO?'] -eq '1') { Wx $M 'VOLT:DC:RANG:AUTO ON' } else { Wx $M "VOLT:DC:RANG $rng" }
    Wx $M 'CURR:DC:RANG:AUTO ON'; Wx $M "CONF:VOLT:DC $rng"; if ($mSnap['VOLT:DC:RANG:AUTO?'] -ne '1') { Wx $M "VOLT:DC:RANG $rng" }
    Wx $M "ADCR $($mSnap['ADCR?'])"; Wx $M "CALC:FUNC $($mSnap['CALC:FUNC?'])"; Wx $M "CALC:STAT $($mSnap['CALC:STAT?'])"
    Wx $M "VOLT:DC:NULL $($mSnap['VOLT:DC:NULL?'])"; Wx $M "VOLT:DC:NULL:VAL $($mSnap['VOLT:DC:NULL:VAL?'])"
    Errx $M 'meter (restore)'
    $bad = @(); foreach ($k in $mKeys) { $r = Qx $M $k 1500; if ($r -ne $mSnap[$k]) { $bad += "$k : $($mSnap[$k]) -> $r" } }
    if ($bad.Count) { [void](Note '  meter DIFFERENCES after restore:'); foreach ($d in $bad) { [void](Note "    $d") } } else { [void](Note '  meter restored: all 25 settings match') }
  } catch { [void](Note ("  METER RESTORE EXCEPTION " + $_.Exception.Message)) }
  try { $P.Send('SYST:LOC'); $M.Send('SYST:LOC') } catch { }
  $P.Dispose(); $M.Dispose()
}
