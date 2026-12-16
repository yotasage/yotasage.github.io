<#
  HMC8042 second follow-up: a 1 ms log during an EasyArb ramp (does the logger sample that fast?), EasyRamp switched
  on while the output is on, sequencing with the channels armed after SEQ ON, a TXT log read back, the screen at the
  end. ONLY WITH NOTHING CONNECTED (outputs on up to 10 V, 0.1 A). Backup and restore as hmc8042-campaign.ps1.
    powershell -File hmc8042-followup2.ps1 -Com COM11 -Out <dir>
#>
param([string]$Lan, [string]$Com, [string]$Out = '.')
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
function Note([string]$s) { Add-Content -Path $script:txt -Value $s -Encoding UTF8 }
function Q([string]$c, [int]$to = 2500) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); $ms = [math]::Round($sw.Elapsed.TotalMilliseconds, 1); if ($null -eq $r) { [void]$L.Drain(300); Note ("  {0,-44} <- TIMEOUT {1} ms" -f $c, $ms); return $null }; Note ("  {0,-44} <- {1} ({2} ms)" -f $c, $r, $ms); return $r }
function W([string]$c) { $L.Send($c); Note "  $c" }
function WO([string]$c) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $L.Send('*OPC?'); $r = $L.ReadLine(8000); Note ("  {0,-44} +*OPC? <- {1} ({2} ms)" -f $c, $r, [math]::Round($sw.Elapsed.TotalMilliseconds, 1)) }
function Errs { $all = @(); for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(2500); if ($null -eq $e -or $e.StartsWith('0,')) { break }; $all += $e }; if ($all.Count) { Note ("  errors: " + ($all -join ' | ')) } }
function Shot([string]$name) { W 'HCOP:FORM PNG'; $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(15000); if ($b) { [IO.File]::WriteAllBytes((Join-Path $Out "shot-8042-$serial-$name.png"), $b); Note "  screenshot $name ($($b.Length) B)" }; W 'HCOP:FORM BMP' }
function ReadLog([string]$fn) {
  $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send(('DATA:DATA? "{0}",EXT' -f $fn)); $b = $L.ReadUntilQuiet(8000, 800, 180000); $ms = $sw.ElapsedMilliseconds
  [IO.File]::WriteAllBytes((Join-Path $Out "log-8042-$serial-$fn.txt"), $b); $t = [Text.Encoding]::ASCII.GetString($b)
  Note ("  DATA:DATA? {0}: {1} B in {2} ms, starts {3}" -f $fn, $b.Length, $ms, ($t.Substring(0, [math]::Min(14, $t.Length)) -replace "`n", '\n')); return $t
}
$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$base = Join-Path $Out "followup2-8042-$($L.Kind)-$serial"; $txt = "$base.txt"
Set-Content -Path $txt -Value "HMC8042 follow-up 2 over $($L.Kind) ($Lan$Com), $idn, started $(Get-Date -Format o)" -Encoding UTF8
$backup = Get-Hmc8042State $L; $backup | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-backup.json" -Encoding UTF8
if ($backup.global['OUTP:MAST?'] -ne '0') { $L.Dispose(); throw 'master on' }
try {
  Shot 'start'
  WO 'OUTP:MAST OFF'; WO 'SEQ OFF'
  foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO 'OUTP:CHAN OFF'; WO 'VOLT:RAMP OFF'; WO 'SEQ:CHAN OFF'; WO 'ARB OFF'; WO 'LOG:CHAN OFF'; WO 'APPL 1,0.1' }

  Note ''; Note '== 1 ms log of CH1 during an EasyArb ramp 0 -> 10 V in 4 s'
  W 'INST:NSEL 1'; WO 'ARB:DATA 0,0.1,4,1,10,0.1,1,0'; WO 'ARB:REP 1'; WO 'ARB:BEH:END HOLD'; WO 'OUTP:CHAN ON'; WO 'LOG:CHAN ON'; WO 'ARB ON'
  WO 'LOG:FNAM "PT4.CSV",EXT'; WO 'LOG:FORM CSV'; WO 'LOG:MODE COUN'; WO 'LOG:COUN 5000'; WO 'LOG:INT 0.001'
  WO 'OUTP:MAST ON'; WO 'LOG ON'
  $sw = [Diagnostics.Stopwatch]::StartNew(); while ($sw.Elapsed.TotalSeconds -lt 30) { $L.Send('LOG?'); if ($L.ReadLine(2000) -eq '0') { break }; Start-Sleep -Milliseconds 100 }; Note "  log ended after $($sw.ElapsedMilliseconds) ms"
  WO 'ARB OFF'; WO 'OUTP:MAST OFF'; WO 'LOG:CHAN OFF'; WO 'ARB:CLE'; Errs
  [void](Q 'DATA:POIN? "PT4.CSV",EXT' 5000)
  $t = ReadLog 'PT4.CSV'
  $rows = @($t -split "`n" | Where-Object { $_ -match '^\d+\.\d+;' })
  $v = $rows | ForEach-Object { $_.Split(';')[0] }; $ch = 0; $runs = New-Object System.Collections.Generic.List[int]; $run = 1
  for ($i = 1; $i -lt $v.Count; $i++) { if ($v[$i] -ne $v[$i - 1]) { $ch++; $runs.Add($run); $run = 1 } else { $run++ } }
  $r = $runs | Sort-Object
  Note ("  {0} rows, U1 changes {1} times; rows per value: median {2}, min {3}, max {4}; first {5}, last {6}" -f $rows.Count, $ch, $r[[int]($r.Count / 2)], $r[0], $r[-1], $rows[0].Trim(), $rows[-1].Trim())
  $ts = $rows | ForEach-Object { $p = $_.Trim().Split(';')[-1].Split(':'); [int]$p[0] * 3600000 + [int]$p[1] * 60000 + [int]$p[2] * 1000 + [int]$p[3] }
  $d = for ($i = 1; $i -lt $ts.Count; $i++) { $ts[$i] - $ts[$i - 1] }; $d = $d | Group-Object | Sort-Object Count -Descending | Select-Object -First 5 | ForEach-Object { "$($_.Name) ms x$($_.Count)" }
  Note ("  timestamp steps: " + ($d -join ', '))
  foreach ($x in ($rows | Select-Object -Skip 1000 -First 12)) { Note ("    | " + $x.Trim()) }

  Note ''; Note '== EasyRamp switched on while the output is on'
  W 'INST:NSEL 1'; WO 'APPL 3,0.1'; WO 'OUTP:CHAN ON'; WO 'OUTP:MAST ON'; Start-Sleep -Milliseconds 600; [void](Q 'MEAS:VOLT?')
  WO 'VOLT:RAMP:DUR 1'; WO 'VOLT:RAMP ON'; [void](Q 'VOLT:RAMP?'); [void](Q 'OUTP:CHAN?'); [void](Q 'OUTP:MAST?'); Start-Sleep -Milliseconds 600; [void](Q 'MEAS:VOLT?'); Shot 'ramp-on-while-on'
  WO 'OUTP:CHAN ON'; [void](Q 'OUTP:CHAN?'); Start-Sleep -Milliseconds 1500; [void](Q 'MEAS:VOLT?')
  WO 'OUTP:MAST OFF'; WO 'VOLT:RAMP OFF'; Errs

  Note ''; Note '== Sequencing: SEQ ON first, then the channels armed'
  WO 'SEQ ON'; foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO "APPL $($ch * 2),0.1"; WO 'SEQ:CHAN ON'; WO "SEQ:DEL $($ch - 0.5)"; WO 'OUTP:CHAN ON'; [void](Q 'OUTP:CHAN?') }
  [void](Q 'SEQ?'); Shot 'seq-armed'
  $sw = [Diagnostics.Stopwatch]::StartNew(); WO 'OUTP:MAST ON'; $prev = ''
  while ($sw.Elapsed.TotalSeconds -lt 4) { $L.Send('INST:NSEL 1;:MEAS:VOLT?;:OUTP:CHAN?;:INST:NSEL 2;:MEAS:VOLT?;:OUTP:CHAN?'); $r = $L.ReadLine(2000); if ($r -ne $prev) { Note ("    {0} ms: {1}" -f $sw.ElapsedMilliseconds, $r); $prev = $r } }
  Shot 'seq-running'
  WO 'OUTP:MAST OFF'; WO 'SEQ OFF'; foreach ($ch in 1, 2) { W "INST:NSEL $ch"; WO 'SEQ:CHAN OFF' }; Errs

  Note ''; Note '== TXT log read back'
  [void](Q 'DATA:LIST? EXT' 6000)
  $t = ReadLog 'PT3.TXT'; foreach ($x in ($t -split "`n" | Select-Object -First 8)) { Note ("    | " + $x.TrimEnd()) }; Errs
  Note ''; Note '== Internal memory'
  WO 'LOG:FNAM "PT5.CSV",INT'; [void](Q 'LOG:FNAM?'); W 'INST:NSEL 1'; WO 'LOG:CHAN ON'; WO 'LOG:MODE COUN'; WO 'LOG:COUN 5'; WO 'LOG:INT 0.1'; WO 'LOG ON'; Start-Sleep -Seconds 2; [void](Q 'LOG?')
  [void](Q 'DATA:LIST? INT' 6000); [void](Q 'DATA:LIST? DEF' 6000); [void](Q 'DATA:POIN? "PT5.CSV",INT' 4000); [void](Q 'DATA:POIN? "PT5.CSV"' 4000); Errs
  WO 'LOG:CHAN OFF'
} finally {
  Note ''; Note '== Restore'
  try {
    [void]$L.Drain(500)
    $notes = Restore-Hmc8042 $L $backup; foreach ($n in $notes) { Note "  $n" }
    $after = Get-Hmc8042State $L
    foreach ($ch in '1', '2') { $want = $backup.channels[$ch]['ARB:DATA?']; if ($want -and $after.channels[$ch]['ARB:DATA?'] -ne $want) { $L.Send("INST:NSEL $ch"); $L.Send('ARB:DATA ' + $want.TrimEnd(',')); [void](Q '*OPC?' 10000); $L.Send("INST:NSEL $($backup.global['INST:NSEL?'])"); $after = Get-Hmc8042State $L } }
    $after | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-after.json" -Encoding UTF8
    $diff = Compare-Hmc8042 $backup $after
    if ($diff.Count) { Note '  DIFFERENCES after restore:'; foreach ($d in $diff) { Note "    $d" } } else { Note '  restored: every setting matches the backup' }
    Shot 'end'
  } catch { Note ("  RESTORE EXCEPTION " + $_.Exception.Message) }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
"done: $txt"
