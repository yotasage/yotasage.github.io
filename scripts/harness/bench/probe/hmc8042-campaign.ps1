<#
  HMC8042 command campaign: every documented command (and some undocumented ones), timing, readback rate, outputs,
  protections, EasyRamp, EasyArb, logging and screenshots, with every exchange and its time written down.
    powershell -File hmc8042-campaign.ps1 -Com COM11 -Out <dir> [-Outputs] [-Arb] [-Log]
  ONLY WITH NOTHING CONNECTED to the outputs when -Outputs or -Arb is given: it switches outputs on (up to 5 V,
  0.1 A). It reads the whole state first (backup JSON in <dir>), and at the end switches the master output off and
  writes every setting back (hmc8042-lib.ps1 Restore-Hmc8042), then reads the state again and lists any difference.
  It never sends *RST, *SAV, *RCL or DATA:DEL. -Log writes small PT*.CSV logs into the instrument's internal memory
  and leaves them there.
#>
param([string]$Lan, [string]$Com, [string]$Out = '.', [switch]$Outputs, [switch]$Arb, [switch]$Log)
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$inv = [Globalization.CultureInfo]::InvariantCulture

if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
$records = New-Object System.Collections.Generic.List[object]
$step = ''

function Note([string]$s) { Add-Content -Path $script:txt -Value $s -Encoding UTF8 }
function Rec($o) { $o | Add-Member -NotePropertyName step -NotePropertyValue $script:step; $script:records.Add($o) }
function Q([string]$c, [int]$to = 2500) {
  $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); $ms = [math]::Round($sw.Elapsed.TotalMilliseconds, 1)
  if ($null -eq $r) { $late = $L.Drain(300); Rec ([pscustomobject]@{ cmd = $c; reply = $null; ms = $ms; timeout = $true; late = $late }); Note ("  {0,-44} <- TIMEOUT {1} ms{2}" -f $c, $ms, $(if ($late) { " (late $late B)" } else { '' })); return $null }
  $show = if ($r.Length -gt 160) { $r.Substring(0, 160) + "… ($($r.Length) chars)" } else { $r }
  Rec ([pscustomobject]@{ cmd = $c; reply = $show; ms = $ms }); Note ("  {0,-44} <- {1} ({2} ms)" -f $c, $show, $ms); return $r
}
function W([string]$c) { $L.Send($c); Rec ([pscustomobject]@{ cmd = $c; sent = $true }); Note ("  {0}" -f $c) }
# A setting followed by *OPC?: the time until the instrument has done it.
function WO([string]$c) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine(1); $L.Send('*OPC?'); $r = $L.ReadLine(6000); $ms = [math]::Round($sw.Elapsed.TotalMilliseconds, 1); Rec ([pscustomobject]@{ cmd = "$c ;*OPC?"; reply = $r; ms = $ms }); Note ("  {0,-44} +*OPC? <- {1} ({2} ms)" -f $c, $r, $ms) }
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
function ImgSize([byte[]]$b) {
  if ($b.Length -gt 24 -and $b[0] -eq 0x89 -and $b[1] -eq 0x50) { return "PNG {0}x{1}" -f ([int]$b[16] * 16777216 + [int]$b[17] * 65536 + [int]$b[18] * 256 + $b[19]), ([int]$b[20] * 16777216 + [int]$b[21] * 65536 + [int]$b[22] * 256 + $b[23]) }
  if ($b.Length -gt 26 -and $b[0] -eq 0x42 -and $b[1] -eq 0x4D) { return "BMP {0}x{1} {2} bit" -f [BitConverter]::ToInt32($b, 18), [BitConverter]::ToInt32($b, 22), [BitConverter]::ToInt16($b, 28) }
  return 'unknown'
}
function Shot([string]$name, [string]$fmt = 'PNG') {
  W "HCOP:FORM $fmt"; $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(15000); $ms = $sw.ElapsedMilliseconds
  if ($b) { $ext = $fmt.ToLower(); [IO.File]::WriteAllBytes((Join-Path $Out "shot-8042-$serial-$name.$ext"), $b); $sz = ImgSize $b; Rec ([pscustomobject]@{ cmd = "screenshot $name"; bytes = $b.Length; ms = $ms; image = $sz }); Note "  screenshot $name : $($b.Length) B, $sz, in $ms ms" }
  else { Note "  screenshot $name : TIMEOUT after $ms ms"; [void]$L.Drain(1000) }
  W 'HCOP:FORM BMP'
}
function Poll([string]$c, [double]$sec) {
  $vals = New-Object System.Collections.Generic.List[string]; $lat = New-Object System.Collections.Generic.List[double]
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt $sec) { $a = $sw.Elapsed.TotalMilliseconds; $L.Send($c); $r = $L.ReadLine(3000); if ($null -eq $r) { break }; $vals.Add($r); $lat.Add($sw.Elapsed.TotalMilliseconds - $a) }
  $t = $sw.Elapsed.TotalSeconds; $ch = 0; for ($i = 1; $i -lt $vals.Count; $i++) { if ($vals[$i] -ne $vals[$i - 1]) { $ch++ } }
  $s = $lat | Sort-Object; $n = $vals.Count
  if ($n -eq 0) { Note "  poll $c : no reply"; return }
  $o = [pscustomobject]@{ cmd = "poll $c"; n = $n; seconds = [math]::Round($t, 2); perSecond = [math]::Round($n / $t, 1); medianMs = [math]::Round($s[[int]($n / 2)], 2); p95Ms = [math]::Round($s[[int]($n * 0.95)], 2); maxMs = [math]::Round($s[-1], 2); changesPerSecond = [math]::Round($ch / $t, 1); distinct = @($vals | Sort-Object -Unique).Count; sample = ($vals | Select-Object -Last 3) -join ' ' }
  Rec $o; Note ("  poll {0}: {1} in {2} s = {3}/s, median {4} ms, p95 {5} ms, max {6} ms, {7} changes/s, {8} distinct, last {9}" -f $c, $n, $o.seconds, $o.perSecond, $o.medianMs, $o.p95Ms, $o.maxMs, $o.changesPerSecond, $o.distinct, $o.sample)
}
# Polls a query for $sec seconds after running $action, keeping (ms, value): how a reading follows a change.
function Series([string]$name, [string]$c, [double]$sec, [scriptblock]$action) {
  $pts = New-Object System.Collections.Generic.List[object]
  $sw = [Diagnostics.Stopwatch]::StartNew(); & $action; $t0 = $sw.Elapsed.TotalMilliseconds
  while ($sw.Elapsed.TotalSeconds -lt $sec) { $a = $sw.Elapsed.TotalMilliseconds; $L.Send($c); $r = $L.ReadLine(3000); if ($null -eq $r) { break }; $pts.Add(@([math]::Round(($a + $sw.Elapsed.TotalMilliseconds) / 2, 1), $r)) }
  $chg = New-Object System.Collections.Generic.List[string]; $prev = $null
  foreach ($p in $pts) { if ($p[1] -ne $prev) { $chg.Add(("{0}:{1}" -f $p[0], $p[1])); $prev = $p[1] } }
  Rec ([pscustomobject]@{ cmd = "series $name ($c)"; actionMs = [math]::Round($t0, 1); n = $pts.Count; changes = $chg.ToArray() })
  Note ("  series {0} ({1}): action took {2} ms, {3} polls, {4} changes (ms:value):" -f $name, $c, [math]::Round($t0, 1), $pts.Count, $chg.Count)
  $line = '   '; foreach ($x in $chg) { if ($line.Length + $x.Length -gt 150) { Note $line; $line = '   ' }; $line += " $x" }; Note $line
}

$L.Send('*IDN?'); $idn = $L.ReadLine(3000)
if (-not $idn) { [void]$L.Drain(1000); $L.Send('*IDN?'); $idn = $L.ReadLine(3000) }
$serial = $idn.Split(',')[2]
$base = Join-Path $Out "campaign-8042-$($L.Kind)-$serial"
$txt = "$base.txt"; Set-Content -Path $txt -Value "HMC8042 campaign over $($L.Kind) ($Lan$Com), $idn, started $(Get-Date -Format o)" -Encoding UTF8
$backup = Get-Hmc8042State $L
$backup | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-backup.json" -Encoding UTF8
Note ("backup read; errors before: {0}; no reply: {1}" -f ($backup.errorsBefore -join ' | '), ($backup.timeouts -join ', '))
if ($backup.global['OUTP:MAST?'] -ne '0') { Note 'master output is ON: stopping, nothing changed'; $L.Dispose(); throw 'master output is on' }

try {
  Step 'IEEE 488.2 and system' {
    foreach ($c in '*IDN?', '*ESR?', '*STB?', '*ESE?', '*SRE?', '*OPC?', 'SYST:VERS?', 'SYST:ERR?', 'SYST:ERR:NEXT?') { [void](Q $c) }
    W '*CLS'; W '*WAI'; [void](Q '*OPC?'); W '*OPC'; [void](Q '*ESR?')
    foreach ($c in '*OPT?', 'SYST:ERR:ALL?', 'SYST:ERR:COUN?', 'SYST:DATE?', 'SYST:TIME?', 'SYST:BEEP?', 'SYST:COMM:LAN:IPAD?', 'DISP?', 'DISP:TEXT?') { [void](Q $c 1500); [void](Errs) }
    W 'SYST:BEEP:IMM'
  }
  Step 'Command syntax: long forms, lower case, compound, two queries in a row, unknown query' {
    [void](Q 'SOURce:VOLTage:LEVel:IMMediate:AMPLitude?'); [void](Q 'MEASure:SCALar:VOLTage:DC?'); [void](Q 'meas:curr?'); [void](Q 'INSTrument:SELect?'); [void](Q 'INST?')
    [void](Q 'MEAS:VOLT?;MEAS:CURR?'); [void](Errs); [void](Q 'MEAS:VOLT?;:MEAS:CURR?'); [void](Errs); [void](Q 'VOLT?;CURR?;OUTP:CHAN?'); [void](Errs)
    [void](Q 'INST:NSEL 2;:MEAS:VOLT?'); [void](Errs); [void](Q 'INST:NSEL?')
    [void](Q 'INST:NSEL 1;:VOLT?;:INST:NSEL 2;:VOLT?'); [void](Errs)
    $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send('*IDN?'); $L.Send('*IDN?'); $r1 = $L.ReadLine(2000); $r2 = $L.ReadLine(1500); Note ("  two *IDN? in a row: [{0}] [{1}] ({2} ms)" -f $r1, $r2, $sw.ElapsedMilliseconds); [void](Errs)
    [void](Q 'FOO?' 3000); [void](Errs); [void](Q 'VOLT:FOO?' 3000); [void](Errs)
    W 'INST:NSEL 1'; [void](Q 'FUSE:LINK? 1' 2000); [void](Errs); [void](Q 'FUSE:LINK? 3' 2000); [void](Errs)
    W 'INST:NSEL 3'; [void](Errs); W 'INST OUT3'; [void](Errs); [void](Q 'INST:NSEL?'); W 'INST:NSEL 1'
  }
  Step 'Query timing (outputs as found)' {
    W 'INST:NSEL 1'
    foreach ($c in '*IDN?', 'MEAS:VOLT?', 'MEAS:CURR?', 'MEAS:POW?', 'VOLT?', 'OUTP:MAST?', 'STAT:QUES:INST:ISUM1:COND?', 'MEAS:VOLT?;:MEAS:CURR?', 'INST:NSEL 1;:MEAS:VOLT?;:MEAS:CURR?;:INST:NSEL 2;:MEAS:VOLT?;:MEAS:CURR?') { Poll $c 2 }
    $sw = [Diagnostics.Stopwatch]::StartNew(); [void](Q 'ARB:DATA?' 10000); Note ("  ARB:DATA? took {0} ms" -f $sw.ElapsedMilliseconds)
  }
  Step 'Screenshots' {
    [void](Q 'HCOP:FORM?'); [void](Q 'HCOP:SIZE:X?'); [void](Q 'HCOP:SIZE:Y?')
    Shot 'png1' 'PNG'; Shot 'png2' 'PNG'; Shot 'bmp1' 'BMP'
    W 'DISP:TEXT "Bench probe: testing"'; Shot 'disptext' 'PNG'; W 'DISP:TEXT:CLE'
    W 'SYST:REM'; Shot 'remote' 'PNG'; W 'SYST:RWL'; Shot 'rwlock' 'PNG'; W 'SYST:LOC'; Shot 'local' 'PNG'
  }
  Step 'Set values, limits and resolution (CH2, output off or master off)' {
    W 'INST:NSEL 2'
    foreach ($v in '1.2345', '1.23456', '0.0004', '32.05', '32.051', '33', '-1', 'MAX', 'MIN', '1V', '1500mV', '1.5E+00', 'DEF') { W "VOLT $v"; [void](Q 'VOLT?'); [void](Errs) }
    [void](Q 'VOLT? MAX'); [void](Q 'VOLT? MIN'); [void](Errs)
    foreach ($v in '0.12345', '0.00012', '0.0004', '0.0005', '1.2345', '5', '5.001', '5.1', 'MAX', 'MIN', 'DEF', '100mA') { W "CURR $v"; [void](Q 'CURR?'); [void](Errs) }
    [void](Q 'CURR? MAX'); [void](Q 'CURR? MIN'); [void](Errs)
    W 'VOLT 1'; W 'VOLT:STEP 0.5'; W 'VOLT UP'; [void](Q 'VOLT?'); W 'VOLT DOWN'; W 'VOLT DOWN'; [void](Q 'VOLT?'); W 'VOLT:STEP DEF'; [void](Q 'VOLT:STEP?'); [void](Q 'VOLT:STEP? DEF'); [void](Errs)
    W 'CURR 0.1'; W 'CURR:STEP 0.05'; W 'CURR UP'; [void](Q 'CURR?'); W 'CURR:STEP DEF'; [void](Q 'CURR:STEP?'); [void](Errs)
    WO 'VOLT 2'; WO 'CURR 0.2'; WO 'APPL 3,0.3'; [void](Q 'APPL?'); WO 'APPL 1.5,0.15,OUT1'; [void](Q 'INST:NSEL?'); W 'INST:NSEL 1'; [void](Q 'APPL?'); W 'INST:NSEL 2'; WO 'APPL DEF,DEF'; [void](Q 'APPL?'); [void](Errs)
    $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send('VOLT 2.5'); $L.Send('VOLT?'); $r = $L.ReadLine(3000); Note ("  VOLT 2.5 then VOLT? at once: {0} in {1} ms" -f $r, $sw.ElapsedMilliseconds)
    foreach ($v in '5', '0', '32.05', '33', 'MAX', 'MIN', 'DEF') { W "VOLT:PROT:LEV $v"; [void](Q 'VOLT:PROT:LEV?'); [void](Errs) }
    [void](Q 'VOLT:PROT:LEV? MAX'); [void](Q 'VOLT:PROT:LEV? DEF'); [void](Errs)
    foreach ($v in '10', '33', '50', '50.01', '60', 'MAX', 'MIN', 'DEF') { W "POW:PROT:LEV $v"; [void](Q 'POW:PROT:LEV?'); [void](Errs) }
    [void](Q 'POW:PROT:LEV? MAX'); [void](Errs)
    foreach ($v in '0.1', '0.005', '0', '10', '11', 'MAX', 'MIN') { W "FUSE:DEL $v"; [void](Q 'FUSE:DEL?'); [void](Errs) }
    W 'FUSE:LINK 1'; [void](Q 'FUSE:LINK? 1'); W 'INST:NSEL 1'; [void](Q 'FUSE:LINK? 2'); W 'INST:NSEL 2'; W 'FUSE:UNL 1'; [void](Q 'FUSE:LINK? 1'); [void](Errs)
    foreach ($v in '0.5', '0.001', '11', 'MAX', 'MIN', 'DEF') { W "VOLT:RAMP:DUR $v"; [void](Q 'VOLT:RAMP:DUR?'); [void](Errs) }
    foreach ($v in '0.5', '0.0005', '61', 'MAX', 'MIN') { W "SEQ:DEL $v"; [void](Q 'SEQ:DEL?'); [void](Errs) }
    foreach ($v in '2.5', '10.5', 'MAX', 'MIN', 'DEF') { W "VOLT:AINP:THR $v"; [void](Q 'VOLT:AINP:THR?'); [void](Errs) }
    W 'MEAS:ENER:STAT ON'; [void](Q 'MEAS:ENER:STAT?'); [void](Q 'MEAS:ENER?'); W 'MEAS:ENER:RES'; [void](Q 'MEAS:ENER?'); W 'MEAS:ENER:STAT OFF'
    foreach ($c in 'STAT:QUES:ENAB 3', 'STAT:QUES:ENAB?', 'STAT:QUES:ENAB 0', 'STAT:OPER:ENAB?', 'STAT:PRES', 'STAT:QUES:INST:ISUM1?', 'STAT:QUES:INST:ISUM1:ENAB?') { if ($c.EndsWith('?')) { [void](Q $c 1500) } else { W $c }; [void](Errs) }
    [void](Q 'DATA:STREAM?' 1500); [void](Errs)
  }

  if ($Outputs) {
    Step 'Outputs: arming, master, OUTP ON and OFF (nothing connected)' {
      WO 'OUTP:MAST OFF'
      foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO 'OUTP:CHAN OFF'; WO 'VOLT:PROT OFF'; WO 'POW:PROT OFF'; WO 'FUSE OFF'; WO 'VOLT:RAMP OFF'; WO 'SEQ:CHAN OFF'; WO 'VOLT:AINP OFF' }
      WO 'SEQ OFF'
      W 'INST:NSEL 1'; WO 'APPL 1,0.1'; W 'INST:NSEL 2'; WO 'APPL 2,0.1'
      W 'INST:NSEL 1'; WO 'OUTP:CHAN ON'; [void](Q 'OUTP:CHAN?'); [void](Q 'OUTP?'); [void](Q 'OUTP:MAST?'); [void](Q 'MEAS:VOLT?')
      W 'INST:NSEL 1'; Series 'master on, CH1 1 V' 'MEAS:VOLT?' 1.5 { WO 'OUTP:MAST ON' }
      [void](Q 'STAT:QUES:COND?'); [void](Q 'STAT:QUES:INST:ISUM1:COND?'); [void](Q 'STAT:QUES:INST:ISUM2:COND?'); [void](Q 'STAT:QUES?'); [void](Q 'MEAS:CURR?'); [void](Q 'MEAS:POW?')
      Shot 'ch1-on' 'PNG'
      W 'INST:NSEL 2'; Series 'arm CH2 while master on' 'MEAS:VOLT?' 1.5 { WO 'OUTP:CHAN ON' }
      Series 'master off' 'MEAS:VOLT?' 3 { WO 'OUTP:MAST OFF' }
      [void](Q 'OUTP:CHAN?'); W 'INST:NSEL 1'; [void](Q 'OUTP:CHAN?')
      W 'INST:NSEL 2'; WO 'OUTP:CHAN OFF'; W 'INST:NSEL 1'; WO 'OUTP:CHAN OFF'
      W 'INST:NSEL 1'; WO 'OUTP ON'; [void](Q 'OUTP:MAST?'); [void](Q 'OUTP:CHAN?'); WO 'OUTP OFF'; [void](Q 'OUTP:MAST?'); [void](Q 'OUTP:CHAN?'); WO 'OUTP:MAST OFF'
    }
    Step 'Readback: rate, noise, steps, settling (CH1 on, nothing connected)' {
      W 'INST:NSEL 1'; WO 'APPL 2,0.1'; WO 'OUTP:CHAN ON'; WO 'OUTP:MAST ON'
      Start-Sleep -Milliseconds 500
      Poll 'MEAS:VOLT?' 4; Poll 'MEAS:CURR?' 3; Poll 'MEAS:POW?' 2; Poll 'MEAS:VOLT?;:MEAS:CURR?' 3
      Series 'step 2 -> 5 V' 'MEAS:VOLT?' 2 { WO 'VOLT 5' }
      Series 'step 5 -> 1 V (no load)' 'MEAS:VOLT?' 4 { WO 'VOLT 1' }
      Series 'step 1.000 -> 1.001 V' 'MEAS:VOLT?' 2 { WO 'VOLT 1.001' }
      W 'INST:NSEL 2'; WO 'APPL 3,0.1'; WO 'OUTP:CHAN ON'; W 'INST:NSEL 1'
      Poll 'INST:NSEL 1;:MEAS:VOLT?;:MEAS:CURR?;:INST:NSEL 2;:MEAS:VOLT?;:MEAS:CURR?' 3
      Shot 'both-on' 'PNG'
      WO 'VOLT:RAMP:DUR 1'; WO 'VOLT:RAMP ON'
      Series 'EasyRamp 1 s, CH1 1 -> 4 V while on' 'MEAS:VOLT?' 2 { WO 'VOLT 4' }
      WO 'OUTP:MAST OFF'; Start-Sleep -Milliseconds 2500
      Series 'EasyRamp 1 s, master on' 'MEAS:VOLT?' 2 { WO 'OUTP:MAST ON' }
      WO 'VOLT:RAMP OFF'
      W 'MEAS:ENER:STAT ON'; W 'MEAS:ENER:RES'; Start-Sleep -Seconds 1; [void](Q 'MEAS:ENER?'); W 'MEAS:ENER:STAT OFF'
      WO 'OUTP:MAST OFF'
    }
    Step 'OVP in MEAS and PROT mode (CH1, nothing connected)' {
      W 'INST:NSEL 2'; WO 'OUTP:CHAN OFF'; W 'INST:NSEL 1'
      WO 'APPL 2,0.1'; WO 'VOLT:PROT:LEV 3'; WO 'VOLT:PROT:MODE MEAS'; WO 'VOLT:PROT ON'; WO 'OUTP:CHAN ON'; WO 'OUTP:MAST ON'
      Series 'MEAS mode: set 4 V over OVP 3 V' 'VOLT:PROT:TRIP?;:MEAS:VOLT?;:OUTP:CHAN?;:OUTP:MAST?' 2 { WO 'VOLT 4' }
      [void](Q 'STAT:QUES?'); [void](Q 'STAT:QUES:COND?'); [void](Q 'STAT:QUES:INST:ISUM1:COND?'); [void](Q '*STB?'); [void](Q '*ESR?')
      Shot 'ovp-tripped' 'PNG'
      WO 'VOLT:PROT:CLE'; [void](Q 'VOLT:PROT:TRIP?'); [void](Q 'OUTP:CHAN?'); [void](Q 'OUTP:MAST?')
      WO 'VOLT 2'; WO 'OUTP:CHAN ON'; WO 'OUTP:MAST ON'; [void](Q 'MEAS:VOLT?'); WO 'OUTP:MAST OFF'
      WO 'VOLT:PROT:MODE PROT'; WO 'VOLT 4'; [void](Q 'VOLT?'); [void](Errs)
      Series 'PROT mode: master on with 4 V over OVP 3 V' 'VOLT:PROT:TRIP?;:MEAS:VOLT?;:OUTP:CHAN?;:OUTP:MAST?' 2 { WO 'OUTP:MAST ON' }
      WO 'OUTP:MAST OFF'; WO 'VOLT:PROT:CLE'; WO 'VOLT 2'; WO 'OUTP:CHAN ON'; WO 'OUTP:MAST ON'
      Series 'PROT mode: raise to 4 V while on' 'VOLT:PROT:TRIP?;:MEAS:VOLT?;:OUTP:CHAN?;:OUTP:MAST?' 2 { WO 'VOLT 4' }
      [void](Q 'VOLT?'); [void](Errs)
      WO 'OUTP:MAST OFF'; WO 'VOLT:PROT:CLE'; WO 'VOLT:PROT OFF'; WO 'VOLT:PROT:MODE MEAS'
      WO 'POW:PROT:LEV 0'; WO 'POW:PROT ON'; WO 'VOLT 2'; WO 'OUTP:CHAN ON'
      Series 'OPP at 0 W, no load' 'POW:PROT:TRIP?;:MEAS:VOLT?;:OUTP:CHAN?' 1.5 { WO 'OUTP:MAST ON' }
      WO 'OUTP:MAST OFF'; WO 'POW:PROT:CLE'; WO 'POW:PROT OFF'
      WO 'FUSE:DEL 0.01'; WO 'FUSE ON'; WO 'CURR 0.0005'
      Series 'fuse on, 0.5 mA limit, no load' 'FUSE:TRIP?;:MEAS:VOLT?;:MEAS:CURR?;:OUTP:CHAN?' 1.5 { WO 'OUTP:MAST ON' }
      WO 'OUTP:MAST OFF'; WO 'FUSE OFF'; WO 'CURR 0.1'
    }
    Step 'Sequencing (CH1 then CH2 after 0.5 s)' {
      foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO "APPL $ch,0.1"; WO 'OUTP:CHAN ON'; WO 'SEQ:CHAN ON' }
      W 'INST:NSEL 1'; WO 'SEQ:DEL 0.001'; W 'INST:NSEL 2'; WO 'SEQ:DEL 0.5'; WO 'SEQ ON'
      Series 'sequence on master on' 'INST:NSEL 1;:MEAS:VOLT?;:INST:NSEL 2;:MEAS:VOLT?' 2 { WO 'OUTP:MAST ON' }
      WO 'OUTP:MAST OFF'; WO 'SEQ OFF'; foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO 'SEQ:CHAN OFF' }
    }
  }

  if ($Arb) {
    Step 'EasyArb (CH1, nothing connected)' {
      W 'INST:NSEL 1'; WO 'OUTP:MAST OFF'
      WO 'ARB:DATA 1,0.1,0.2,0,3,0.1,0.2,0,2,0.1,0.2,1,4,0.1,0.2,0'; [void](Q 'ARB:DATA?'); [void](Q 'ARB:ENDP?'); [void](Errs)
      WO 'ARB:REP 2'; WO 'ARB:BEH:END HOLD'; WO 'ARB:ENDP 4'; [void](Q 'ARB:ENDP?'); [void](Errs)
      WO 'OUTP:CHAN ON'; WO 'ARB ON'; [void](Q 'ARB?'); [void](Errs)
      Series 'ARB 4 points x 0.2 s, 2 runs' 'MEAS:VOLT?;:ARB?' 3 { WO 'OUTP:MAST ON' }
      Shot 'arb' 'PNG'
      WO 'ARB OFF'; WO 'OUTP:MAST OFF'
      foreach ($d in '1,0.1,0.005,0', '1,0.1,601,0', '40,0.1,1,0', '1,0.1,1') { W "ARB:DATA $d"; [void](Errs) }
      $pts = (1..513 | ForEach-Object { '1,0.1,0.01,0' }) -join ','; W "ARB:DATA $pts"; [void](Errs); [void](Q 'ARB:ENDP?')
      W 'ARB:CLEar'; $r = Q 'ARB:DATA?' 10000; [void](Errs)
    }
  }

  if ($Log) {
    Step 'Logging into internal memory' {
      [void](Q 'DATA:LIST? INT' 6000); [void](Errs); [void](Q 'DATA:LIST? EXT' 6000); [void](Errs); [void](Q 'DATA:LIST?' 6000); [void](Errs)
      foreach ($v in '0.001', '0.0005', '0.01', '0.1', '0.5', '1.5', '3600', '3601', 'MIN', 'MAX') { W "LOG:INT $v"; [void](Q 'LOG:INT?'); [void](Errs) }
      foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO 'LOG:CHAN ON' }
      if ($Outputs) { W 'INST:NSEL 1'; WO 'APPL 1.5,0.1'; WO 'OUTP:CHAN ON'; W 'INST:NSEL 2'; WO 'APPL 2.5,0.1'; WO 'OUTP:CHAN ON'; WO 'OUTP:MAST ON' }
      $n = 0
      foreach ($cfg in @(@{ int = '0.001'; cnt = 200 }, @{ int = '0.1'; cnt = 20 })) {
        $n++; $name = "PT$n.CSV"
        WO ('LOG:FNAM "{0}",INT' -f $name); [void](Q 'LOG:FNAM?'); WO 'LOG:FORM CSV'; WO 'LOG:MODE COUN'; WO "LOG:COUN $($cfg.cnt)"; WO "LOG:INT $($cfg.int)"; [void](Q 'LOG:COUN?'); [void](Q 'LOG:INT?')
        $sw = [Diagnostics.Stopwatch]::StartNew(); WO 'LOG ON'
        while ($sw.Elapsed.TotalSeconds -lt 60) { $st = Q 'LOG?' 2000; if ($st -eq '0') { break }; Start-Sleep -Milliseconds 100 }
        Note ("  log {0}: LOG? fell to 0 after {1} ms" -f $name, $sw.ElapsedMilliseconds)
        [void](Q ('DATA:POIN? "{0}",INT' -f $name) 5000)
        $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send(('DATA:DATA? "{0}",INT' -f $name)); $b = $L.ReadUntilQuiet(5000, 600, 60000); $ms = $sw.ElapsedMilliseconds
        [IO.File]::WriteAllBytes((Join-Path $Out "log-8042-$serial-$name"), $b)
        $t = [Text.Encoding]::ASCII.GetString($b); $lines = $t -split "`n"
        Rec ([pscustomobject]@{ cmd = "DATA:DATA? $name"; bytes = $b.Length; ms = $ms; lines = $lines.Count })
        Note ("  DATA:DATA? {0}: {1} B, {2} lines in {3} ms; first lines:" -f $name, $b.Length, $lines.Count, $ms)
        foreach ($x in ($lines | Select-Object -First 40)) { Note ("    | " + $x.TrimEnd()) }
        Note '    | …'; foreach ($x in ($lines | Select-Object -Last 3)) { Note ("    | " + $x.TrimEnd()) }
        [void](Errs)
      }
      [void](Q 'DATA:LIST? INT' 6000)
      WO 'OUTP:MAST OFF'
    }
  }
} finally {
  $script:step = 'Restore'; Note ""; Note "== Restore"
  try {
    [void]$L.Drain(500); $L.Send('OUTP:MAST OFF'); [void](Q '*OPC?' 4000)
    $savedArb = @{}; foreach ($ch in '1', '2') { $savedArb[$ch] = $backup.channels[$ch]['ARB:DATA?'] }
    $notes = Restore-Hmc8042 $L $backup
    foreach ($n in $notes) { Note "  $n" }
    $after = Get-Hmc8042State $L
    foreach ($ch in '1', '2') {
      if ($after.channels[$ch]['ARB:DATA?'] -ne $savedArb[$ch] -and $savedArb[$ch]) {
        W "INST:NSEL $ch"; $L.Send('ARB:DATA ' + $savedArb[$ch].TrimEnd(',')); [void](Q '*OPC?' 10000); [void](Errs)
      }
    }
    if ($after.channels['1']['ARB:DATA?'] -ne $savedArb['1'] -or $after.channels['2']['ARB:DATA?'] -ne $savedArb['2']) { $L.Send("INST:NSEL $($backup.global['INST:NSEL?'])"); $after = Get-Hmc8042State $L }
    $after | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-after.json" -Encoding UTF8
    $diff = Compare-Hmc8042 $backup $after
    if ($diff.Count) { Note "  DIFFERENCES after restore:"; foreach ($d in $diff) { Note "    $d" } } else { Note "  restored: every setting matches the backup" }
    Note ("  errors after: " + ($after.errorsAfter -join ' | '))
  } catch { Note ("  RESTORE EXCEPTION " + $_.Exception.Message) }
  try { $L.Send('SYST:LOC') } catch { }
  $records | ConvertTo-Json -Depth 5 | Set-Content -Path "$base.json" -Encoding UTF8
  $L.Dispose()
}
"done: $txt"
