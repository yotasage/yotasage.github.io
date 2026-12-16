<#
  HMC8012 resistance on a known resistor: auto range and settling after CONF:RES, every range (mean, spread, distinct
  values, time to the first good reading), the ADC rates and DATA:STREAM on the best range, 4-wire with the sense
  inputs open, continuity, diode, MEAS:RES?. Reads the 25 owner's settings first; at the end sets DC V 40 V (manual),
  the ADC rate, CALC:FUNC and the null offset back (no file commands) and compares all 25.
    powershell -File hmc8012-res.ps1 -Com COM9 -Out <dir>
#>
param([string]$Lan, [string]$Com, [string]$Out = '.')
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
$inv = [Globalization.CultureInfo]::InvariantCulture
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
function Note([string]$s) { Add-Content -Path $script:txt -Value $s -Encoding UTF8 }
function Q([string]$c, [int]$to = 3000) { $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300) }; return $r }
function QN([string]$c, [int]$to = 3000) { $sw = [Diagnostics.Stopwatch]::StartNew(); $r = Q $c $to; Note ("  {0,-30} <- {1} ({2} ms)" -f $c, $(if ($null -eq $r) { 'TIMEOUT' } else { $r }), $sw.ElapsedMilliseconds); return $r }
function WO([string]$c) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = Q '*OPC?' 10000; Note ("  {0,-30} +*OPC? {1} ms" -f $c, $sw.ElapsedMilliseconds) }
function Errs { $all = @(); for ($i = 0; $i -lt 20; $i++) { $e = Q 'SYST:ERR?'; if ($null -eq $e -or $e.StartsWith('0,')) { break }; $all += $e }; if ($all.Count) { Note ("  errors: " + ($all -join ' | ')) } }
function Num([string]$s) { return [double]::Parse($s.Trim(), $inv) }
function Stats($vals) {
  $x = @($vals | ForEach-Object { Num $_ }); $n = $x.Count; if (-not $n) { return 'no values' }
  $m = ($x | Measure-Object -Average).Average
  $sd = if ($n -gt 1) { [math]::Sqrt((($x | ForEach-Object { ($_ - $m) * ($_ - $m) }) | Measure-Object -Sum).Sum / ($n - 1)) } else { 0 }
  $mn = ($x | Measure-Object -Minimum).Minimum; $mx = ($x | Measure-Object -Maximum).Maximum
  return ("n {0}, mean {1:G9}, sd {2:G3} ({3:G3} ppm), min {4:G9}, max {5:G9}, {6} distinct" -f $n, $m, $sd, $(if ($m) { 1e6 * $sd / [math]::Abs($m) } else { 0 }), $mn, $mx, @($vals | Sort-Object -Unique).Count)
}
# Polls FETC? for $sec s after $action: the time of the first reading that is within 0.1 % of the final one, and the
# statistics of the readings after it (changed values only, as polling repeats the last reading).
function Settle([string]$name, [double]$sec, [scriptblock]$action) {
  $pts = New-Object System.Collections.Generic.List[object]; $sw = [Diagnostics.Stopwatch]::StartNew(); & $action; $t0 = $sw.ElapsedMilliseconds
  while ($sw.Elapsed.TotalSeconds -lt $sec) { $r = Q 'FETC?' 3000; if ($null -ne $r) { $pts.Add(@($sw.ElapsedMilliseconds, $r)) } }
  $fin = Num $pts[$pts.Count - 1][1]; $fi = -1
  for ($i = 0; $i -lt $pts.Count; $i++) { $v = Num $pts[$i][1]; if ($fin -lt 1e30 -and [math]::Abs($v - $fin) -le 1e-3 * [math]::Abs($fin)) { $fi = $i; break } }
  $first = if ($fi -ge 0) { $pts[$fi] } else { $null }
  $chg = New-Object System.Collections.Generic.List[string]; $prev = $null; $seq = @()
  for ($i = 0; $i -lt $pts.Count; $i++) { $p = $pts[$i]; if ($p[1] -ne $prev) { $chg.Add(("{0}:{1}" -f $p[0], $p[1])); if ($fi -ge 0 -and $i -ge $fi) { $seq += $p[1] }; $prev = $p[1] } }
  Note ("  {0}: command {1} ms; first good reading at {2} ms; {3} polls; readings after it: {4}" -f $name, $t0, $(if ($first) { $first[0] } else { 'never' }), $pts.Count, (Stats $seq))
  Note ("    first changes: " + (($chg | Select-Object -First 6) -join '  '))
  return $fin
}

$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$txt = Join-Path $Out "res-8012-$($L.Kind)-$serial.txt"
Set-Content -Path $txt -Value "HMC8012 resistance test over $($L.Kind) ($Lan$Com), $idn, started $(Get-Date -Format o)" -Encoding UTF8
$keys = @('CONF?', 'ADCR?', 'TRIG:MODE?', 'TRIG:COUN?', 'TRIG:INT?', 'TRIG:LEV?', 'TRIG:LEV:MODE?', 'CALC:FUNC?', 'CALC:STAT?', 'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?',
  'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'VOLT:DC:ZERO:AUTO?', 'SYST:BEEP:STAT?', 'HCOP:FORM?', 'DATA:LOG:FNAM?', 'DATA:LOG:FORM?', 'DATA:LOG:MODE?', 'DATA:LOG:COUN?',
  'DATA:LOG:TIME?', 'DATA:LOG:INT?', 'DATA:LOG:STAT?', '*ESE?', '*SRE?')
[void]$L.Drain(200); Errs
$snap = [ordered]@{}; foreach ($k in $keys) { $snap[$k] = Q $k 1500 }
Note ("  saved: " + (($snap.Keys | ForEach-Object { "$_ $($snap[$_])" }) -join '; '))
if ($snap['DATA:LOG:STAT?'] -ne '0') { Note '  the meter is logging: stopping, nothing changed'; $L.Dispose(); throw 'logging' }
try {
  Note ''; Note '== CONF:RES (auto range) from DC V'
  $v = Settle 'CONF:RES' 4 { WO 'CONF:RES' }
  [void](QN 'CONF?'); [void](QN 'RES:RANG?'); [void](QN 'RES:RANG:AUTO?'); Errs
  $open = $v -gt 1e30
  if ($open) { Note '  open input (no resistor on this meter): short tests only' }

  Note ''; Note '== Each range (manual), SLOW'
  foreach ($r in '400', '4000', '40000', '400000', '4000000', '40000000', '250000000', '4E3', '4k', 'MIN', 'MAX') {
    Note "  -- RES:RANG $r"
    [void](Settle "RES:RANG $r" $(if ($open) { 1.5 } else { 3 }) { $L.Send("RES:RANG $r") }); [void](QN 'RES:RANG?'); Errs
  }
  Note ''; Note '== Back to auto range from the 250 MOhm range'
  WO 'RES:RANG MAX'; Start-Sleep -Milliseconds 800
  [void](Settle 'RES:RANG:AUTO ON' 4 { $L.Send('RES:RANG:AUTO ON') }); [void](QN 'RES:RANG?'); Errs

  if (-not $open) {
    Note ''; Note '== ADC rates on the 4 kOhm range'
    WO 'RES:RANG 4000'
    foreach ($a in 'SLOW', 'MED', 'FAST') {
      [void](Settle "ADCR $a (polled FETC?, 6 s)" 6 { $L.Send("ADCR $a") })
      $L.Send('DATA:STREAM 1'); $b = $L.ReadUntilQuiet(1000, 4000, 4000); $L.Send('DATA:STREAM 0'); Start-Sleep -Milliseconds 300; $tail = $L.ReadUntilQuiet(300, 300, 3000)
      $all = [Text.Encoding]::ASCII.GetString($b + $tail) -split ','
      $vals = @($all | Where-Object { $_ -match '^[-+]?\d\.\d{4}E[-+]\d\d$' })
      Note ("  DATA:STREAM at {0}, 4 s: {1} values (about {2}/s); {3}" -f $a, $vals.Count, [math]::Round($vals.Count / 4, 1), (Stats $vals))
    }
    WO 'ADCR SLOW'; Errs
    Note ''; Note '== MEAS:RES? (configure and read in one)'
    WO 'CONF:VOLT:DC 40'; Start-Sleep -Milliseconds 500
    [void](QN 'MEAS:RES?' 8000); [void](QN 'MEAS:RES?' 8000); [void](QN 'CONF?'); Errs
  }

  Note ''; Note '== 4-wire with the sense inputs open'
  [void](Settle 'CONF:FRES' 3 { WO 'CONF:FRES' }); [void](QN 'FRES:RANG?'); Errs
  Note ''; Note '== Continuity and diode'
  [void](Settle 'CONF:CONT' 2.5 { WO 'CONF:CONT' }); [void](QN 'CONT:THR?'); Errs
  [void](Settle 'CONF:DIOD' 2.5 { WO 'CONF:DIOD' }); Errs
} finally {
  Note ''; Note '== Restore'
  try {
    [void]$L.Drain(500)
    $rng = (Num ($snap['CONF?'].Trim('"').Split(',')[1])).ToString('G', $inv)
    WO "CONF:VOLT:DC $rng"
    if ($snap['VOLT:DC:RANG:AUTO?'] -eq '1') { WO 'VOLT:DC:RANG:AUTO ON' } else { WO "VOLT:DC:RANG $rng" }
    WO "ADCR $($snap['ADCR?'])"; WO "CALC:FUNC $($snap['CALC:FUNC?'])"; WO "CALC:STAT $($snap['CALC:STAT?'])"
    WO "VOLT:DC:NULL $($snap['VOLT:DC:NULL?'])"; WO "VOLT:DC:NULL:VAL $($snap['VOLT:DC:NULL:VAL?'])"
    Errs
    $bad = @(); foreach ($k in $keys) { $r = Q $k 1500; if ($r -ne $snap[$k]) { $bad += "$k : $($snap[$k]) -> $r" } }
    if ($bad.Count) { Note '  DIFFERENCES after restore:'; foreach ($d in $bad) { Note "    $d" } } else { Note '  restored: all 25 settings match' }
    Note ("  reading now: " + (Q 'FETC?'))
  } catch { Note ("  RESTORE EXCEPTION " + $_.Exception.Message) }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
"done: $txt"
