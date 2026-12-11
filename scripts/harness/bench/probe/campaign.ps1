<#
  HMC8012 command campaign: runs the same list of tests over LAN or USB VCP and writes every exchange with its timing.
    powershell -File campaign.ps1 -Lan 169.254.16.32 -Out <dir>
    powershell -File campaign.ps1 -Com COM9 -Out <dir>
  It saves the meter's settings first and restores them at the end (also after an error). It changes settings, runs
  short logs into the meter's internal memory (files BT*.CSV/TXT, left in place: DATA:DEL broke file access, hmc8012.md rule 0), sends *RST once, and only reads
  the USB stick. Only run it when the owner has said the meter is free. Results: <dir>/campaign-<kind>-<serial>.json
  and a readable .txt beside it.
#>
param([string]$Lan, [string]$Com, [string]$Out = '.', [switch]$SkipBigFile)
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')

if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
$records = New-Object System.Collections.Generic.List[object]
$step = ''
$txt = $null

function Note([string]$s) { Add-Content -Path $script:txt -Value $s -Encoding UTF8 }
function Rec($o) { $o | Add-Member -NotePropertyName step -NotePropertyValue $script:step; $script:records.Add($o) }
function Q([string]$c, [int]$to = 2500) {
  $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); $ms = [math]::Round($sw.Elapsed.TotalMilliseconds, 1)
  if ($null -eq $r) { $late = $L.Drain(300); Rec ([pscustomobject]@{ cmd = $c; reply = $null; ms = $ms; timeout = $true; late = $late }); Note ("  {0,-44} <- TIMEOUT {1} ms{2}" -f $c, $ms, $(if ($late) { " (late $late B)" } else { '' })); return $null }
  Rec ([pscustomobject]@{ cmd = $c; reply = $r; ms = $ms }); Note ("  {0,-44} <- {1} ({2} ms)" -f $c, $r, $ms); return $r
}
function W([string]$c) { $L.Send($c); Rec ([pscustomobject]@{ cmd = $c; sent = $true }); Note ("  {0}" -f $c) }
function Errs {
  $all = @(); for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(2500); if ($null -eq $e -or $e.StartsWith('0,')) { break }; $all += $e }
  if ($all.Count) { Rec ([pscustomobject]@{ cmd = 'errors'; reply = ($all -join ' | ') }); Note ("  errors: " + ($all -join ' | ')) }
  return $all
}
function Step([string]$name, [scriptblock]$body) {
  $script:step = $name; Note ""; Note "== $name"
  try { & $body } catch { Note ("  EXCEPTION " + $_.Exception.Message); Rec ([pscustomobject]@{ cmd = 'exception'; reply = $_.Exception.Message }); [void]$L.Drain(800) }
  [void](Errs)
}
function Shot([string]$name) {
  $sw = [Diagnostics.Stopwatch]::StartNew(); W 'HCOP:FORM PNG'; $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(15000); $ms = $sw.ElapsedMilliseconds
  if ($b) { [IO.File]::WriteAllBytes((Join-Path $Out "shot-$($L.Kind)-$name.png"), $b); Note "  screenshot $name : $($b.Length) B in $ms ms" }
  W 'HCOP:FORM BMP'
}
# Poll a query for $sec seconds: query rate, latency, and how often the reply changes.
function Poll([string]$c, [double]$sec) {
  $vals = New-Object System.Collections.Generic.List[string]; $lat = New-Object System.Collections.Generic.List[double]
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt $sec) { $a = $sw.Elapsed.TotalMilliseconds; $L.Send($c); $r = $L.ReadLine(3000); if ($null -eq $r) { break }; $vals.Add($r); $lat.Add($sw.Elapsed.TotalMilliseconds - $a) }
  $t = $sw.Elapsed.TotalSeconds; $ch = 0; for ($i = 1; $i -lt $vals.Count; $i++) { if ($vals[$i] -ne $vals[$i - 1]) { $ch++ } }
  $s = $lat | Sort-Object; $n = $vals.Count
  $o = [pscustomobject]@{ cmd = "poll $c"; n = $n; seconds = [math]::Round($t, 2); perSecond = [math]::Round($n / $t, 1); medianMs = [math]::Round($s[[int]($n / 2)], 2); p95Ms = [math]::Round($s[[int]($n * 0.95)], 2); maxMs = [math]::Round($s[-1], 2); changesPerSecond = [math]::Round($ch / $t, 1); sample = ($vals | Select-Object -Last 3) -join ' ' }
  Rec $o; Note ("  poll {0}: {1} in {2} s = {3}/s, median {4} ms, p95 {5} ms, max {6} ms, {7} changes/s, last {8}" -f $c, $n, $o.seconds, $o.perSecond, $o.medianMs, $o.p95Ms, $o.maxMs, $o.changesPerSecond, $o.sample)
  return $o
}
function Snapshot {
  $s = [ordered]@{}
  foreach ($c in 'CONF?', 'ADCR?', 'TRIG:MODE?', 'TRIG:COUN?', 'TRIG:INT?', 'TRIG:LEV?', 'TRIG:LEV:MODE?', 'CALC:FUNC?', 'CALC:STAT?',
    'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'VOLT:DC:ZERO:AUTO?', 'SYST:BEEP:STAT?', 'HCOP:FORM?',
    'DATA:LOG:FNAM?', 'DATA:LOG:FORM?', 'DATA:LOG:MODE?', 'DATA:LOG:COUN?', 'DATA:LOG:TIME?', 'DATA:LOG:INT?', 'DATA:LOG:STAT?', '*ESE?', '*SRE?') {
    $s[$c] = Q $c 1500
  }
  return $s
}
function ParseNum($s) { if ($null -eq $s) { return $null }; return [double]::Parse(($s -replace '"', '').Split(',')[-1], [Globalization.CultureInfo]::InvariantCulture) }

$idn = ''
$L.Send('*IDN?'); $idn = $L.ReadLine(3000)
if (-not $idn) { [void]$L.Drain(1000); $L.Send('*IDN?'); $idn = $L.ReadLine(3000) }
$serial = $idn.Split(',')[2]
$base = Join-Path $Out "campaign-$($L.Kind)-$serial"
$txt = "$base.txt"; Set-Content -Path $txt -Value "HMC8012 campaign over $($L.Kind) ($Lan$Com), $idn, started $(Get-Date -Format o)" -Encoding UTF8
[void](Errs)
$snap = $null

try {
  Step 'Snapshot of settings (restored at the end)' { $script:snap = Snapshot }

  Step 'IEEE 488.2 common commands' {
    foreach ($c in '*IDN?', '*OPT?', '*ESR?', '*STB?', '*ESE?', '*SRE?', '*OPC?') { [void](Q $c) }
    W '*CLS'; W '*WAI'; [void](Q '*OPC?'); W '*OPC'; [void](Q '*ESR?')
    W '*ESE 255'; [void](Q '*ESE?'); W '*ESE 0'
  }

  Step 'SYSTem and display' {
    foreach ($c in 'SYST:VERS?', 'SYST:ERR?', 'SYST:ERR:ALL?', 'SYST:ERR:COUN?', 'SYST:ERR:NEXT?', 'SYST:BEEP:STAT?', 'SYST:DATE?', 'SYST:TIME?', 'HCOP:SIZE:X?', 'HCOP:SIZE:Y?') { [void](Q $c 1500) }
    W 'SYST:REM'; Shot 'remote'; W 'SYST:RWL'; [void](Q '*IDN?'); W 'SYST:LOC'
    W 'DISP:TEXT "LAB BENCH TEST"'; Shot 'display-text'; W 'DISP:TEXT:CLE'
    W 'SYST:BEEP:IMM'; [void](Q '*OPC?')
  }

  Step 'Compound queries (several in one line)' {
    [void](Q '*IDN?;SYST:ERR?'); [void](Q 'CONF?;ADCR?;TRIG:MODE?'); [void](Q 'FETC?;FETC?;FETC?'); [void](Q 'ADCR?;:SYST:VERS?')
  }

  Step 'Latency of single queries (DC V, SLOW)' {
    W 'CONF:VOLT:DC AUTO'; W 'ADCR SLOW'; [void](Q '*OPC?' 3000)
    foreach ($c in '*IDN?', 'SYST:ERR?', 'CONF?', 'ADCR?', 'FETC?', 'SYST:TIME?') { [void](Poll $c 1.5) }
  }

  Step 'ADC rates: readings per second, READ? and MEAS? timing' {
    foreach ($r in 'SLOW', 'MED', 'FAST') {
      W "ADCR $r"; [void](Q 'ADCR?'); Start-Sleep -Milliseconds 500
      [void](Poll 'FETC?' 3)
      [void](Poll 'READ?' 2)
      for ($i = 0; $i -lt 3; $i++) { [void](Q 'MEAS:VOLT:DC?' 5000) }
    }
    W 'ADCR SLOW'
  }

  Step 'DC V ranges' {
    W 'CONF:VOLT:DC AUTO'
    foreach ($rg in '0.4', '4', '40', '400', '1000') { W "VOLT:DC:RANG $rg"; [void](Q 'VOLT:DC:RANG?'); [void](Q 'VOLT:DC:RANG:AUTO?'); [void](Q 'READ?' 4000); [void](Q 'CONF?') }
    W 'VOLT:DC:RANG:AUTO ON'; [void](Q 'VOLT:DC:RANG:AUTO?'); [void](Q 'READ?' 4000); [void](Q 'VOLT:DC:RANG?')
    W 'VOLT:DC:RANG 5000'; [void](Q 'VOLT:DC:RANG?')
  }

  Step 'Every function (CONF, read back, one reading)' {
    $funcs = 'VOLT:DC', 'VOLT:AC', 'CURR:DC', 'CURR:AC', 'RES', 'FRES', 'FREQ', 'FREQ:CURR', 'CONT', 'DIOD', 'CAP', 'TEMP', 'SENS'
    foreach ($f in $funcs) {
      W "CONF:$f"; [void](Q 'CONF?' 3000); [void](Q 'FUNC?'); Start-Sleep -Milliseconds 700; [void](Q 'FETC?' 3000); [void](Q 'READ?' 5000)
      if ($f -in 'VOLT:AC', 'CURR:DC', 'CURR:AC', 'RES', 'FRES', 'CAP') { [void](Q "$($f):RANG?" 1500); [void](Q "$($f):RANG:AUTO?" 1500) }
    }
    W 'CONF:VOLT:AC'; [void](Q 'VOLT:AC:BAND?' 1500); [void](Q 'FREQ:APER?' 1500); Shot 'acv'
    W 'CONF:TEMP RTD,PT100'; [void](Q 'CONF?'); [void](Q 'TEMP:TRAN?' 1500)
    foreach ($m in 'MEAS:VOLT:AC?', 'MEAS:RES?', 'MEAS:FREQ?') { [void](Q $m 6000) }
    W 'CONF:VOLT:DC AUTO'; [void](Q 'CONF?')
  }

  Step 'Null, auto zero' {
    [void](Q 'VOLT:DC:NULL?'); W 'VOLT:DC:NULL ON'; [void](Q 'VOLT:DC:NULL?'); [void](Q 'VOLT:DC:NULL:VAL?'); [void](Q 'READ?' 3000)
    W 'VOLT:DC:NULL OFF'; [void](Q 'VOLT:DC:ZERO:AUTO?'); [void](Q 'CALC:FUNC?')
  }

  Step 'CALCulate: statistics, limits, dB, power' {
    W 'CALC:FUNC AVER'; W 'CALC:STAT ON'; [void](Q 'CALC:FUNC?'); [void](Q 'CALC:STAT?'); W 'CALC:AVER:CLE'; Start-Sleep -Milliseconds 2500
    foreach ($c in 'CALC:AVER:AVER?', 'CALC:AVER:MAX?', 'CALC:AVER:MIN?', 'CALC:AVER:PTP?', 'CALC:AVER:SDEV?', 'CALC:AVER:COUN?', 'CALC:AVER?', 'CALC:STAT:AVER?') { [void](Q $c 1500) }
    Shot 'stats'
    W 'CALC:FUNC LIM'; W 'CALC:LIM:LOW -1'; W 'CALC:LIM:UPP 1'; [void](Q 'CALC:LIM:LOW?'); [void](Q 'CALC:LIM:UPP?'); [void](Q 'CALC:FUNC?'); [void](Q 'READ?' 3000)
    W 'CALC:FUNC DB'; [void](Q 'CALC:DB:REF?'); [void](Q 'READ?' 3000)
    W 'CALC:FUNC DBM'; [void](Q 'CALC:DBM:REF?'); [void](Q 'READ?' 3000)
    W 'CALC:FUNC POW'; [void](Q 'CALC:POW?'); [void](Q 'CALC:FUNC?')
    W 'CALC:FUNC NULL'; W 'CALC:STAT OFF'; [void](Q 'CALC:STAT?')
  }

  Step 'Trigger modes' {
    [void](Q 'TRIG:MODE?'); [void](Q 'TRIG:COUN?'); [void](Q 'TRIG:INT?'); [void](Q 'TRIG:LEV?'); [void](Q 'TRIG:LEV:MODE?')
    W 'TRIG:MODE SING'; W 'TRIG:COUN 3'; W 'TRIG:INT 0'; [void](Q 'TRIG:MODE?'); [void](Q 'FETC?')
    W '*TRG'; Start-Sleep -Milliseconds 1500; [void](Q 'FETC?'); [void](Q 'READ?' 5000); [void](Q 'READ?' 5000)
    W 'TRIG:MODE MAN'; [void](Q 'TRIG:MODE?'); [void](Q 'FETC?'); W '*TRG'; Start-Sleep -Milliseconds 600; [void](Q 'FETC?'); [void](Q 'READ?' 5000)
    W 'TRIG:MODE AUTO'; W 'TRIG:LEV:MODE CONT'; [void](Q 'TRIG:MODE?')
  }

  Step 'Undocumented guesses (expect timeouts; they show what is missing)' {
    foreach ($c in 'VOLT:DC:IMP?', 'INP:IMP?', 'SENS:VOLT:DC:IMP:AUTO?', 'FUNC2?', 'SENS:FUNC2?', 'SYST:LANG?', 'STAT:OPER?', 'STAT:QUES?', 'SYST:COMM:LAN:IPAD?', 'SYST:SER?', 'DISP?', 'DISP:STAT?', 'SYST:DISP:UPD?', 'ROUT:TERM?', 'SYST:BEEP?') { [void](Q $c 900) }
  }

  Step 'Error behaviour' {
    W 'FOO:BAR 1'; [void](Errs)
    W 'ADCR SUPERFAST'; [void](Errs)
    W 'VOLT:DC:RANG -5'; [void](Errs)
    [void](Q 'FOO:BAR?' 1200); [void](Errs)
    W 'ADCR'; [void](Errs)
    # a query whose reply is not read before the next command
    $L.Send('*IDN?'); $L.Send('*IDN?'); Start-Sleep -Milliseconds 300; $x = $L.ReadUntilQuiet(500, 200, 3000); Note ("  two *IDN? without reading between: " + [Text.Encoding]::ASCII.GetString($x).Replace("`n", '\n')); [void](Errs)
    # a screenshot whose block is abandoned after 1000 bytes: what comes next
    $L.Send('HCOP:DATA?'); Start-Sleep -Milliseconds 2500; $L.Send('*IDN?'); $y = $L.ReadUntilQuiet(1000, 300, 8000)
    Note ("  HCOP:DATA? abandoned, then *IDN?: got {0} B, ends with '{1}'" -f $y.Length, [Text.Encoding]::ASCII.GetString($y, [math]::Max(0, $y.Length - 40), [math]::Min(40, $y.Length)).Replace("`n", '\n'))
    [void](Errs)
  }

  Step 'Screenshots: BMP and PNG timing' {
    foreach ($f in 'BMP', 'PNG', 'PNG') { W "HCOP:FORM $f"; $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(15000); Rec ([pscustomobject]@{ cmd = "HCOP:DATA? $f"; bytes = $b.Length; ms = $sw.ElapsedMilliseconds }); Note "  HCOP:DATA? $f : $($b.Length) B in $($sw.ElapsedMilliseconds) ms" }
    W 'HCOP:FORM BMP'
  }

  Step 'Files: internal memory and USB stick (read only)' {
    [void](Q 'DATA:LIST? INT' 4000); [void](Q 'DATA:LIST? EXT' 6000); [void](Q 'DATA:LIST?' 4000)
  }

  Step 'Logging to internal memory: 400 readings at 5 ms, FAST, no polling' {
    W 'ADCR FAST'; W 'TRIG:MODE AUTO'; W 'DATA:LOG:FNAM "BT1.CSV",INT'; W 'DATA:LOG:FORM CSV'; W 'DATA:LOG:MODE COUN'; W 'DATA:LOG:COUN 400'; W 'DATA:LOG:INT 0.005'
    foreach ($c in 'DATA:LOG:FNAM?', 'DATA:LOG:FORM?', 'DATA:LOG:MODE?', 'DATA:LOG:COUN?', 'DATA:LOG:INT?') { [void](Q $c 1500) }
    $sw = [Diagnostics.Stopwatch]::StartNew(); W 'DATA:LOG:STAT ON'
    do { Start-Sleep -Milliseconds 500; $st = Q 'DATA:LOG:STAT?' } while ($st -eq '1' -and $sw.Elapsed.TotalSeconds -lt 30)
    Note "  logging finished after $([math]::Round($sw.Elapsed.TotalSeconds, 2)) s (polled every 0.5 s)"
    [void](Q 'DATA:LIST? INT' 4000); [void](Q 'DATA:POIN? "BT1.CSV",INT' 3000)
    $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send('DATA:DATA? "BT1.CSV",INT'); $raw = $L.ReadUntilQuiet(5000, 400, 60000)
    [IO.File]::WriteAllBytes("$base-BT1.raw", $raw); Rec ([pscustomobject]@{ cmd = 'DATA:DATA? BT1'; bytes = $raw.Length; ms = $sw.ElapsedMilliseconds })
    Note ("  DATA:DATA? BT1.CSV: {0} B in {1} ms, starts '{2}'" -f $raw.Length, $sw.ElapsedMilliseconds, [Text.Encoding]::ASCII.GetString($raw, 0, [math]::Min(120, $raw.Length)).Replace("`r", '\r').Replace("`n", '\n'))
  }

  Step 'Logging again while polling FETC? as fast as the link allows' {
    W 'DATA:LOG:FNAM "BT2.CSV",INT'; W 'DATA:LOG:COUN 400'; W 'DATA:LOG:INT 0.005'
    $sw = [Diagnostics.Stopwatch]::StartNew(); W 'DATA:LOG:STAT ON'
    $n = 0; do { $L.Send('FETC?'); [void]$L.ReadLine(3000); $n++; if ($n % 20 -eq 0) { $st = Q 'DATA:LOG:STAT?' } } while ($st -ne '0' -and $sw.Elapsed.TotalSeconds -lt 30)
    Note "  logging finished after $([math]::Round($sw.Elapsed.TotalSeconds, 2)) s with $n FETC? polls"
    $L.Send('DATA:DATA? "BT2.CSV",INT'); $raw = $L.ReadUntilQuiet(5000, 400, 60000); [IO.File]::WriteAllBytes("$base-BT2.raw", $raw); Note "  DATA:DATA? BT2.CSV: $($raw.Length) B"
  }

  Step 'Logging formats and modes: TXT, TIME mode, interval 0.1 s' {
    W 'ADCR SLOW'; W 'DATA:LOG:FNAM "BT3.TXT",INT'; W 'DATA:LOG:FORM TXT'; W 'DATA:LOG:MODE TIME'; W 'DATA:LOG:TIME 2'; W 'DATA:LOG:INT 0.1'
    [void](Q 'DATA:LOG:TIME?'); [void](Q 'DATA:LOG:FORM?')
    W 'DATA:LOG:STAT ON'; $sw = [Diagnostics.Stopwatch]::StartNew(); do { Start-Sleep -Milliseconds 500; $st = Q 'DATA:LOG:STAT?' } while ($st -eq '1' -and $sw.Elapsed.TotalSeconds -lt 15)
    [void](Q 'DATA:POIN? "BT3.TXT",INT' 3000)
    $L.Send('DATA:DATA? "BT3.TXT",INT'); $raw = $L.ReadUntilQuiet(5000, 400, 30000); [IO.File]::WriteAllBytes("$base-BT3.raw", $raw); Note "  DATA:DATA? BT3.TXT: $($raw.Length) B"
    # what logging with no limit does to the session and the screen (stopped after 3 s)
    W 'DATA:LOG:FNAM "BT4.CSV",INT'; W 'DATA:LOG:FORM CSV'; W 'DATA:LOG:MODE UNL'; W 'DATA:LOG:INT 0.5'; W 'DATA:LOG:STAT ON'; Start-Sleep -Milliseconds 1500; Shot 'logging'; [void](Q 'DATA:LOG:STAT?'); W 'DATA:LOG:STAT OFF'; [void](Q 'DATA:LOG:STAT?'); [void](Q 'DATA:POIN? "BT4.CSV",INT' 3000)
    # no DATA:DEL: it leaves the meter's file access broken (-257), docs/bench/hmc8012.md rule 0; test files are left
    [void](Q 'DATA:LIST? INT' 4000)
  }

  Step 'A file on the USB stick (read only)' {
    $list = Q 'DATA:LIST? EXT' 6000
    if ($list) {
      $names = [regex]::Matches($list, '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value }
      if (-not $names) { $names = $list.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '\.(CSV|TXT)$' } }
      Note ("  files: " + ($names -join ', '))
      $small = $null; $big = $null
      foreach ($nm in $names) { $p = ParseNum (Q "DATA:POIN? `"$nm`",EXT" 4000); if ($p -gt 0 -and ($null -eq $small -or $p -lt $small.p)) { $small = @{ n = $nm; p = $p } }; if ($p -gt 0 -and ($null -eq $big -or $p -gt $big.p)) { $big = @{ n = $nm; p = $p } } }
      $pick = @($small); if (-not $SkipBigFile -and $big -and $big.n -ne $small.n) { $pick += $big }
      foreach ($f in $pick) { if ($null -eq $f) { continue }
        $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send("DATA:DATA? `"$($f.n)`",EXT"); $raw = $L.ReadUntilQuiet(10000, 3000, 600000)
        $ms = $sw.ElapsedMilliseconds; Rec ([pscustomobject]@{ cmd = "DATA:DATA? $($f.n),EXT"; points = $f.p; bytes = $raw.Length; ms = $ms })
        Note ("  DATA:DATA? {0},EXT ({1} points): {2} B in {3} ms = {4} kB/s, starts '{5}'" -f $f.n, $f.p, $raw.Length, $ms, [math]::Round($raw.Length / [math]::Max(1, $ms), 1), [Text.Encoding]::ASCII.GetString($raw, 0, [math]::Min(80, $raw.Length)).Replace("`r", '\r').Replace("`n", '\n'))
        if ($raw.Length) { [IO.File]::WriteAllBytes("$base-EXT-$($f.n).head.raw", [byte[]]$raw[0..([math]::Min(4095, $raw.Length - 1))]) }
      }
    }
  }

  Step '*RST and the state it leaves' {
    W '*RST'; [void](Q '*OPC?' 5000); $script:rst = Snapshot
  }

  if ($L.Kind -eq 'lan') {
    Step 'Session: reconnect timing and an idle minute' {
      $L.Dispose()
      for ($i = 0; $i -lt 5; $i++) { $sw = [Diagnostics.Stopwatch]::StartNew(); $script:L = [ScpiLink]::Lan($Lan, 5025, 15000); $c = $sw.ElapsedMilliseconds; $L.Send('*IDN?'); $r = $L.ReadLine(3000); Note "  reconnect $i : connect $c ms, first reply after $($sw.ElapsedMilliseconds) ms"; if ($i -lt 4) { $L.Dispose() } }
      Start-Sleep -Seconds 70; [void](Q '*IDN?'); Note '  (query after 70 s idle)'
    }
  } else {
    Step 'Session: COM port close and reopen timing' {
      $L.Dispose()
      for ($i = 0; $i -lt 5; $i++) { $sw = [Diagnostics.Stopwatch]::StartNew(); $script:L = [ScpiLink]::Com($Com); $c = $sw.ElapsedMilliseconds; $L.Send('*IDN?'); $r = $L.ReadLine(3000); Note "  reopen $i : open $c ms, first reply after $($sw.ElapsedMilliseconds) ms ($r)"; if ($i -lt 4) { $L.Dispose() } }
      Start-Sleep -Seconds 70; [void](Q '*IDN?'); Note '  (query after 70 s idle)'
    }
  }
}
finally {
  $script:step = 'Restore settings'; Note ""; Note "== Restore settings"
  try {
    [void]$L.Drain(500)
    if ($snap) {
      $conf = ($snap['CONF?'] -replace '"', '').Split(',')
      if ($conf[0] -eq 'VOLT') { W ("CONF:VOLT:DC " + $conf[1]) }
      if ($snap['VOLT:DC:RANG:AUTO?'] -eq '1') { W 'VOLT:DC:RANG:AUTO ON' } elseif ($snap['VOLT:DC:RANG?']) { W ('VOLT:DC:RANG ' + $snap['VOLT:DC:RANG?']) }
      if ($snap['ADCR?']) { W ('ADCR ' + $snap['ADCR?']) }
      if ($snap['TRIG:MODE?']) { W ('TRIG:MODE ' + $snap['TRIG:MODE?']) }
      if ($snap['CALC:FUNC?']) { W ('CALC:FUNC ' + $snap['CALC:FUNC?']) }
      if ($snap['CALC:STAT?'] -eq '1') { W 'CALC:STAT ON' } else { W 'CALC:STAT OFF' }
      # NULL ON takes the present reading as the offset, so the saved offset is written back after it
      if ($snap['VOLT:DC:NULL?'] -eq '1') { W 'VOLT:DC:NULL ON'; if ($snap['VOLT:DC:NULL:VAL?']) { W ('VOLT:DC:NULL:VAL ' + $snap['VOLT:DC:NULL:VAL?']) } } else { W 'VOLT:DC:NULL OFF' }
      if ($snap['SYST:BEEP:STAT?'] -eq '0') { W 'SYST:BEEP:STAT OFF' } elseif ($snap['SYST:BEEP:STAT?'] -eq '1') { W 'SYST:BEEP:STAT ON' }
      if ($snap['HCOP:FORM?']) { W ('HCOP:FORM ' + $snap['HCOP:FORM?']) }
      # FNAM? answers a path such as "/USB_FRONT/A0006.CSV" (the stick) or a bare name (internal memory)
      if ($snap['DATA:LOG:FNAM?']) { $fn = $snap['DATA:LOG:FNAM?'] -replace '"', ''; if ($fn -match '^/USB_FRONT/(.+)$') { W ("DATA:LOG:FNAM `"" + $Matches[1] + "`",EXT") } else { W ("DATA:LOG:FNAM `"" + ($fn -replace '^/.*/', '') + "`",INT") } }
      if ($snap['DATA:LOG:FORM?']) { W ('DATA:LOG:FORM ' + $snap['DATA:LOG:FORM?']) }
      if ($snap['DATA:LOG:MODE?']) { W ('DATA:LOG:MODE ' + $snap['DATA:LOG:MODE?']) }
      if ($snap['DATA:LOG:COUN?']) { W ('DATA:LOG:COUN ' + $snap['DATA:LOG:COUN?']) }
      if ($snap['DATA:LOG:TIME?']) { W ('DATA:LOG:TIME ' + $snap['DATA:LOG:TIME?']) }
      if ($snap['DATA:LOG:INT?']) { W ('DATA:LOG:INT ' + $snap['DATA:LOG:INT?']) }
      [void](Q '*OPC?' 5000); $after = Snapshot
      $diff = @(); foreach ($k in $snap.Keys) { if ($snap[$k] -ne $after[$k]) { $diff += "$k was $($snap[$k]) now $($after[$k])" } }
      Note ("  settings that differ from the start: " + $(if ($diff.Count) { $diff -join '; ' } else { 'none' }))
    }
    [void](Errs); W 'SYST:LOC'; Start-Sleep -Milliseconds 200
  } catch { Note ("  RESTORE FAILED " + $_.Exception.Message) }
  $L.Dispose()
  $records | ConvertTo-Json -Depth 4 | Set-Content -Path "$base.json" -Encoding UTF8
  Note ""; Note "finished $(Get-Date -Format o)"
}
