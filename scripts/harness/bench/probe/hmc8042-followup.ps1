<#
  HMC8042 follow-up: how often the readback updates (an interpolated EasyArb ramp, polled), EasyRamp and sequencing
  with screenshots, EasyArb point checks, and what the logger does. ONLY WITH NOTHING CONNECTED: it switches
  outputs on (up to 10 V, 0.1 A). Backup first and restore at the end, as hmc8042-campaign.ps1.
    powershell -File hmc8042-followup.ps1 -Com COM11 -Out <dir> [-Ext]
  -Ext logs to the USB stick (PT*.CSV, left there) instead of internal memory.
#>
param([string]$Lan, [string]$Com, [string]$Out = '.', [switch]$Ext)
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }

function Note([string]$s) { Add-Content -Path $script:txt -Value $s -Encoding UTF8 }
function Q([string]$c, [int]$to = 2500) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); $ms = [math]::Round($sw.Elapsed.TotalMilliseconds, 1); if ($null -eq $r) { [void]$L.Drain(300); Note ("  {0,-44} <- TIMEOUT {1} ms" -f $c, $ms); return $null }; $show = if ($r.Length -gt 200) { $r.Substring(0, 200) + "… ($($r.Length) chars)" } else { $r }; Note ("  {0,-44} <- {1} ({2} ms)" -f $c, $show, $ms); return $r }
function W([string]$c) { $L.Send($c); Note "  $c" }
function WO([string]$c) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $L.Send('*OPC?'); $r = $L.ReadLine(8000); Note ("  {0,-44} +*OPC? <- {1} ({2} ms)" -f $c, $r, [math]::Round($sw.Elapsed.TotalMilliseconds, 1)) }
function Errs { $all = @(); for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(2500); if ($null -eq $e -or $e.StartsWith('0,')) { break }; $all += $e }; if ($all.Count) { Note ("  errors: " + ($all -join ' | ')) } }
function Shot([string]$name) { W 'HCOP:FORM PNG'; $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(15000); if ($b) { [IO.File]::WriteAllBytes((Join-Path $Out "shot-8042-$serial-$name.png"), $b); Note "  screenshot $name ($($b.Length) B)" }; W 'HCOP:FORM BMP' }
# Polls $c for $sec s after $action and keeps every reply with its time; prints the changes and the gaps between them.
function Series([string]$name, [string]$c, [double]$sec, [scriptblock]$action, [int]$shotAtMs = -1) {
  $pts = New-Object System.Collections.Generic.List[object]; $shot = $false
  $sw = [Diagnostics.Stopwatch]::StartNew(); & $action; $t0 = $sw.Elapsed.TotalMilliseconds
  while ($sw.Elapsed.TotalSeconds -lt $sec) {
    if ($shotAtMs -ge 0 -and -not $shot -and $sw.ElapsedMilliseconds -ge $shotAtMs) { $shot = $true; Shot $name; continue }
    $a = $sw.Elapsed.TotalMilliseconds; $L.Send($c); $r = $L.ReadLine(3000); if ($null -eq $r) { break }; $pts.Add(@((($a + $sw.Elapsed.TotalMilliseconds) / 2), $r))
  }
  $chg = New-Object System.Collections.Generic.List[object]; $prev = $null
  foreach ($p in $pts) { if ($p[1] -ne $prev) { $chg.Add($p); $prev = $p[1] } }
  Note ("  series {0} ({1}): action {2} ms, {3} polls, {4} changes (ms:value):" -f $name, $c, [math]::Round($t0), $pts.Count, $chg.Count)
  $line = '   '; foreach ($x in $chg) { $s = "{0}:{1}" -f [math]::Round($x[0]), $x[1]; if ($line.Length + $s.Length -gt 150) { Note $line; $line = '   ' }; $line += " $s" }; Note $line
  if ($chg.Count -gt 3) { $g = for ($i = 2; $i -lt $chg.Count; $i++) { $chg[$i][0] - $chg[$i - 1][0] }; $g = $g | Sort-Object; Note ("   gaps between changes: median {0} ms, min {1}, max {2}" -f [math]::Round($g[[int]($g.Count / 2)]), [math]::Round($g[0]), [math]::Round($g[-1])) }
}

$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$base = Join-Path $Out "followup-8042-$($L.Kind)-$serial"; $txt = "$base.txt"
Set-Content -Path $txt -Value "HMC8042 follow-up over $($L.Kind) ($Lan$Com), $idn, started $(Get-Date -Format o)" -Encoding UTF8
$backup = Get-Hmc8042State $L; $backup | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-backup.json" -Encoding UTF8
if ($backup.global['OUTP:MAST?'] -ne '0') { Note 'master output is ON: stopping'; $L.Dispose(); throw 'master on' }
try {
  WO 'OUTP:MAST OFF'; WO 'SEQ OFF'
  foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO 'OUTP:CHAN OFF'; WO 'VOLT:PROT OFF'; WO 'POW:PROT OFF'; WO 'FUSE OFF'; WO 'VOLT:RAMP OFF'; WO 'SEQ:CHAN OFF'; WO 'VOLT:AINP OFF'; WO 'ARB OFF'; WO 'APPL 1,0.1' }

  Note ''; Note '== Readback update rate: EasyArb 0 -> 10 V in 10 s, interpolated, polled'
  W 'INST:NSEL 1'; WO 'ARB:DATA 0,0.1,10,1,10,0.1,1,0'; WO 'ARB:REP 1'; WO 'ARB:BEH:END HOLD'; [void](Q 'ARB:DATA?'); [void](Q 'ARB:ENDP?'); Errs
  WO 'OUTP:CHAN ON'; WO 'ARB ON'
  Series 'arb-ramp' 'MEAS:VOLT?' 12 { WO 'OUTP:MAST ON' } 5000
  Series 'arb-ramp-hold set value' 'VOLT?' 1 { }
  WO 'ARB OFF'; WO 'OUTP:MAST OFF'; Errs

  Note ''; Note '== Same ramp, polling VOLT? (set value) and MEAS:VOLT? together'
  WO 'ARB ON'
  Series 'arb-ramp-both' 'VOLT?;:MEAS:VOLT?' 12 { WO 'OUTP:MAST ON' }
  WO 'ARB OFF'; WO 'OUTP:MAST OFF'; WO 'ARB:CLE'; Errs

  Note ''; Note '== EasyArb point limits (each read back)'
  foreach ($d in '1,0.1,0.005,0', '1,0.1,601,0', '40,0.1,1,0', '1,6,1,0', '1,0.1,0.01,2') { W "ARB:DATA $d"; Errs; [void](Q 'ARB:DATA?' 5000); [void](Q 'ARB:ENDP?') }
  WO 'ARB:CLE'

  Note ''; Note '== EasyRamp 2 s'
  W 'INST:NSEL 1'; WO 'APPL 1,0.1'; WO 'VOLT:RAMP:DUR 2'; WO 'VOLT:RAMP ON'; [void](Q 'VOLT:RAMP?'); WO 'OUTP:CHAN ON'
  Series 'ramp-master-on' 'MEAS:VOLT?;:OUTP:CHAN?;:OUTP:MAST?' 4 { WO 'OUTP:MAST ON' } 1000
  Series 'ramp-1-to-6V' 'MEAS:VOLT?;:VOLT?' 4 { WO 'VOLT 6' } 1000
  WO 'OUTP:MAST OFF'; WO 'VOLT:RAMP OFF'; Errs

  Note ''; Note '== Sequencing: CH1 0.001 s, CH2 1 s'
  foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO "APPL $($ch * 2),0.1"; WO 'OUTP:CHAN ON'; WO 'SEQ:CHAN ON' }
  W 'INST:NSEL 1'; WO 'SEQ:DEL 0.001'; W 'INST:NSEL 2'; WO 'SEQ:DEL 1'; WO 'SEQ ON'; [void](Q 'SEQ?'); [void](Q 'SEQ:TRIG?')
  Series 'seq-master-on' 'INST:NSEL 1;:MEAS:VOLT?;:OUTP:CHAN?;:INST:NSEL 2;:MEAS:VOLT?;:OUTP:CHAN?;:OUTP:MAST?' 4 { WO 'OUTP:MAST ON' } 500
  WO 'OUTP:MAST OFF'; WO 'SEQ OFF'; foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO 'SEQ:CHAN OFF' }; Errs

  Note ''; Note '== Readback when master is switched on after a set-value change with master off'
  W 'INST:NSEL 1'; WO 'APPL 7,0.1'; WO 'OUTP:CHAN ON'; W 'INST:NSEL 2'; WO 'OUTP:CHAN OFF'; W 'INST:NSEL 1'
  Series 'master-on-7V' 'MEAS:VOLT?' 1.5 { WO 'OUTP:MAST ON' }
  WO 'OUTP:MAST OFF'; WO 'VOLT 3'
  Series 'master-on-3V' 'MEAS:VOLT?' 1.5 { WO 'OUTP:MAST ON' }
  Series 'master-off' 'MEAS:VOLT?;:MEAS:CURR?' 1.5 { WO 'OUTP:MAST OFF' }

  Note ''; Note '== Logging'
  $where = if ($Ext) { 'EXT' } else { 'INT' }
  [void](Q "DATA:LIST? $where" 6000); Errs
  foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO "APPL $ch.5,0.1"; WO 'OUTP:CHAN ON'; WO 'LOG:CHAN ON' }
  WO 'OUTP:MAST ON'
  $i = 0
  foreach ($cfg in @(@{ int = '0.001'; cnt = 300; f = 'CSV' }, @{ int = '0.1'; cnt = 20; f = 'CSV' }, @{ int = '1'; cnt = 5; f = 'TXT' })) {
    $i++; $name = "PT$i"
    WO ('LOG:FNAM "{0}.{1}",{2}' -f $name, $cfg.f, $where); [void](Q 'LOG:FNAM?'); WO "LOG:FORM $($cfg.f)"; WO 'LOG:MODE COUN'; WO "LOG:COUN $($cfg.cnt)"; WO "LOG:INT $($cfg.int)"; Errs
    $sw = [Diagnostics.Stopwatch]::StartNew(); WO 'LOG ON'; $n = 0
    while ($sw.Elapsed.TotalSeconds -lt 60) { $L.Send('LOG?'); $st = $L.ReadLine(2000); $n++; if ($st -eq '0') { break }; Start-Sleep -Milliseconds 50 }
    Note ("  {0}: LOG? fell to 0 after {1} ms ({2} polls)" -f $name, $sw.ElapsedMilliseconds, $n)
    Start-Sleep -Milliseconds 500
    [void](Q "DATA:LIST? $where" 6000); Errs
    foreach ($fn in "$name.$($cfg.f)", $name, "$name.CSV") {
      $p = Q ('DATA:POIN? "{0}",{1}' -f $fn, $where) 4000; Errs
      if ($p) {
        $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send(('DATA:DATA? "{0}",{1}' -f $fn, $where)); $b = $L.ReadUntilQuiet(8000, 800, 120000); $ms = $sw.ElapsedMilliseconds
        [IO.File]::WriteAllBytes((Join-Path $Out "log-8042-$serial-$fn.txt"), $b); $lines = [Text.Encoding]::ASCII.GetString($b) -split "`n"
        Note ("  DATA:DATA? {0}: {1} B, {2} lines in {3} ms:" -f $fn, $b.Length, $lines.Count, $ms)
        foreach ($x in ($lines | Select-Object -First 45)) { Note ("    | " + $x.TrimEnd()) }; Note '    | …'; foreach ($x in ($lines | Select-Object -Last 3)) { Note ("    | " + $x.TrimEnd()) }
        Errs; break
      }
    }
  }
  WO 'OUTP:MAST OFF'
} finally {
  Note ''; Note '== Restore'
  try {
    [void]$L.Drain(500); $L.Send('OUTP:MAST OFF'); [void]$L.ReadLine(100)
    $notes = Restore-Hmc8042 $L $backup; foreach ($n in $notes) { Note "  $n" }
    $after = Get-Hmc8042State $L
    foreach ($ch in '1', '2') { $want = $backup.channels[$ch]['ARB:DATA?']; if ($want -and $after.channels[$ch]['ARB:DATA?'] -ne $want) { $L.Send("INST:NSEL $ch"); $L.Send('ARB:DATA ' + $want.TrimEnd(',')); [void](Q '*OPC?' 10000); $L.Send("INST:NSEL $($backup.global['INST:NSEL?'])"); $after = Get-Hmc8042State $L } }
    $after | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-after.json" -Encoding UTF8
    $diff = Compare-Hmc8042 $backup $after
    if ($diff.Count) { Note '  DIFFERENCES after restore:'; foreach ($d in $diff) { Note "    $d" } } else { Note '  restored: every setting matches the backup' }
    Note ('  errors after: ' + ($after.errorsAfter -join ' | '))
  } catch { Note ("  RESTORE EXCEPTION " + $_.Exception.Message) }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
"done: $txt"
