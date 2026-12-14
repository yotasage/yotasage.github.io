<#
  HMC8042 current readback on a known load: CH1 stepped through voltages, MEAS:VOLT? and MEAS:CURR? read many times
  per step (distinct values, mean, spread), a 1 ms log of CH1 at the top voltage to the USB stick (PT*.CSV, left
  there), and energy over a few seconds. ONLY WITH A HIGH-VALUE LOAD (or nothing) on CH1 and nothing on CH2: it switches CH1 on up
  to -MaxV (default 32 V) with a -Limit current limit (default 10 mA). When CH1 draws current at the top
  voltage, it also tests constant current (limit 5 mA), the fuse and OPP; keep -MaxV low enough for the load's rating. Backup and restore as hmc8042-campaign.ps1.
    powershell -File hmc8042-load.ps1 -Com COM10 -Out <dir> [-MaxV 32] [-NoLog]
#>
param([string]$Lan, [string]$Com, [string]$Out = '.', [double]$MaxV = 32, [double]$Limit = 0.01, [switch]$NoLog, [string]$LogName = 'PT6')
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$inv = [Globalization.CultureInfo]::InvariantCulture
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
function Note([string]$s) { Add-Content -Path $script:txt -Value $s -Encoding UTF8; $s }
function WO([string]$c) { $L.Send($c); $L.Send('*OPC?'); [void]$L.ReadLine(8000) }
function Q([string]$c, [int]$to = 3000) { $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300) }; return $r }
function Errs { $all = @(); for ($i = 0; $i -lt 20; $i++) { $e = Q 'SYST:ERR?'; if ($null -eq $e -or $e.StartsWith('0,')) { break }; $all += $e }; if ($all.Count) { [void](Note ("  errors: " + ($all -join ' | '))) } }
function Stats($vals) {
  $x = @($vals | ForEach-Object { [double]::Parse($_, $inv) }); $n = $x.Count; $m = ($x | Measure-Object -Average).Average
  $sd = if ($n -gt 1) { [math]::Sqrt((($x | ForEach-Object { ($_ - $m) * ($_ - $m) }) | Measure-Object -Sum).Sum / ($n - 1)) } else { 0 }
  $d = @($vals | Group-Object | Sort-Object Count -Descending | Select-Object -First 4 | ForEach-Object { "$($_.Name) x$($_.Count)" })
  return ("mean {0:G6}, sd {1:G3}, {2} distinct: {3}" -f $m, $sd, @($vals | Sort-Object -Unique).Count, ($d -join ', '))
}
$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$base = Join-Path $Out "load-8042-$($L.Kind)-$serial"; $txt = "$base.txt"
Set-Content -Path $txt -Value "HMC8042 load test over $($L.Kind) ($Lan$Com), $idn, started $(Get-Date -Format o)" -Encoding UTF8
$backup = Get-Hmc8042State $L; $backup | ConvertTo-Json -Depth 6 | Set-Content -Path "$base-backup.json" -Encoding UTF8
if ($backup.global['OUTP:MAST?'] -ne '0') { $L.Dispose(); throw 'master on' }
try {
  WO 'OUTP:MAST OFF'; WO 'SEQ OFF'
  foreach ($ch in 1, 2) { $L.Send("INST:NSEL $ch"); WO 'OUTP:CHAN OFF'; WO 'VOLT:RAMP OFF'; WO 'SEQ:CHAN OFF'; WO 'ARB OFF'; WO 'FUSE OFF'; WO 'VOLT:PROT OFF'; WO 'POW:PROT OFF'; WO 'LOG:CHAN OFF' }
  $L.Send('INST:NSEL 1'); WO ("APPL 0,{0}" -f $Limit.ToString($inv)); WO 'OUTP:CHAN ON'; WO 'OUTP:MAST ON'
  $steps = @(0, 0.5, 1, 2, 5, 8, 10, 20, $MaxV) | Where-Object { $_ -le $MaxV } | Sort-Object -Unique
  foreach ($v in $steps) {
    WO ("VOLT {0}" -f $v.ToString($inv)); Start-Sleep -Milliseconds 1500
    $vs = New-Object System.Collections.Generic.List[string]; $is = New-Object System.Collections.Generic.List[string]
    $sw = [Diagnostics.Stopwatch]::StartNew(); while ($sw.Elapsed.TotalSeconds -lt 3) { $r = Q 'MEAS:VOLT?;:MEAS:CURR?'; if ($r) { $p = $r.Split(';'); $vs.Add($p[0]); $is.Add($p[1]) } }
    $cc = Q 'STAT:QUES:INST:ISUM1:COND?'; $pw = Q 'MEAS:POW?'
    [void](Note ("  set {0} V: {1} readings; U {2}; I {3}; P {4}; ISUM1:COND {5}" -f $v, $vs.Count, (Stats $vs), (Stats $is), $pw, $cc))
  }
  $iTop = [double]::Parse((Q 'MEAS:CURR?'), $inv)
  if ($iTop -gt 0.0005) {
    [void](Note ''); [void](Note ("  CH1 draws {0} A at {1} V: constant current, fuse and OPP" -f $iTop, $MaxV))
    $show = { param($n) $r = Q 'MEAS:VOLT?;:MEAS:CURR?;:MEAS:POW?;:STAT:QUES:INST:ISUM1:COND?;:STAT:QUES:COND?;:OUTP:CHAN?;:FUSE:TRIP?;:POW:PROT:TRIP?'; [void](Note ("    {0}: U;I;P;ISUM1:COND;QUES:COND;CHAN;FUSE:TRIP;OPP:TRIP = {1}" -f $n, $r)) }
    & $show 'CV at the top voltage'
    WO 'CURR 0.005'; Start-Sleep -Milliseconds 1500; & $show 'limit 5 mA'
    $pts = New-Object System.Collections.Generic.List[string]; $sw = [Diagnostics.Stopwatch]::StartNew(); WO ("CURR {0}" -f $Limit.ToString($inv)); $prev = ''
    while ($sw.Elapsed.TotalSeconds -lt 2) { $r = Q 'MEAS:VOLT?;:MEAS:CURR?;:STAT:QUES:INST:ISUM1:COND?'; if ($r -ne $prev) { $pts.Add(("{0}:{1}" -f $sw.ElapsedMilliseconds, $r)); $prev = $r } }
    [void](Note ("    limit back to {0} A, changes (ms:U;I;COND): {1}" -f $Limit, ($pts -join '  ')))
    & $show 'CV again'
    WO 'FUSE:DEL 0.01'; WO 'FUSE ON'; $sw = [Diagnostics.Stopwatch]::StartNew(); WO 'CURR 0.005'; $prev = ''; $pts.Clear()
    while ($sw.Elapsed.TotalSeconds -lt 2) { $r = Q 'FUSE:TRIP?;:OUTP:CHAN?;:MEAS:VOLT?;:MEAS:CURR?'; if ($r -ne $prev) { $pts.Add(("{0}:{1}" -f $sw.ElapsedMilliseconds, $r)); $prev = $r } }
    [void](Note ("    fuse on (delay 10 ms), limit 5 mA: changes (ms:TRIP;CHAN;U;I): {0}" -f ($pts -join '  ')))
    & $show 'after the fuse'
    WO 'FUSE OFF'; WO ("CURR {0}" -f $Limit.ToString($inv)); [void](Q 'FUSE:TRIP?'); WO 'OUTP:CHAN ON'; Start-Sleep -Milliseconds 800; & $show 'fuse off, armed again'
    WO 'POW:PROT:LEV 0.05'; WO 'POW:PROT ON'; Start-Sleep -Milliseconds 800; & $show 'OPP 50 mW, below the load'
    WO 'POW:PROT:LEV 0'; $sw = [Diagnostics.Stopwatch]::StartNew(); $prev = ''; $pts.Clear()
    while ($sw.Elapsed.TotalSeconds -lt 2) { $r = Q 'POW:PROT:TRIP?;:OUTP:CHAN?;:MEAS:POW?'; if ($r -ne $prev) { $pts.Add(("{0}:{1}" -f $sw.ElapsedMilliseconds, $r)); $prev = $r } }
    [void](Note ("    OPP level 0 W: changes (ms:TRIP;CHAN;P): {0}" -f ($pts -join '  ')))
    & $show 'after OPP'
    WO 'POW:PROT:CLE'; WO 'POW:PROT OFF'; [void](Q 'POW:PROT:TRIP?'); WO 'OUTP:CHAN ON'; Start-Sleep -Milliseconds 800
    $pts.Clear(); $sw = [Diagnostics.Stopwatch]::StartNew(); WO ("VOLT {0}" -f ($MaxV / 2).ToString($inv)); $prev = ''
    while ($sw.Elapsed.TotalSeconds -lt 3) { $r = Q 'MEAS:CURR?'; if ($r -ne $prev) { $pts.Add(("{0}:{1}" -f $sw.ElapsedMilliseconds, $r)); $prev = $r } }
    [void](Note ("    current readback after {0} -> {1} V (ms:I): {2}" -f $MaxV, ($MaxV / 2), ($pts -join '  ')))
    WO ("VOLT {0}" -f $MaxV.ToString($inv)); Start-Sleep -Milliseconds 800
    [void](Note '')
  }
  WO 'MEAS:ENER:STAT ON'; WO 'MEAS:ENER:RES'; $e0 = Q 'MEAS:ENER?'; Start-Sleep -Seconds 5; $e1 = Q 'MEAS:ENER?'; [void](Note ("  energy at {0} V: {1} then {2} Ws after 5 s" -f $MaxV, $e0, $e1)); WO 'MEAS:ENER:STAT OFF'
  if (-not $NoLog) {
    WO 'LOG:CHAN ON'; WO ('LOG:FNAM "{0}.CSV",EXT' -f $LogName); WO 'LOG:FORM CSV'; WO 'LOG:MODE COUN'; WO 'LOG:COUN 2000'; WO 'LOG:INT 0.001'; WO 'LOG ON'
    $sw = [Diagnostics.Stopwatch]::StartNew(); while ($sw.Elapsed.TotalSeconds -lt 30) { if ((Q 'LOG?') -eq '0') { break }; Start-Sleep -Milliseconds 100 }
    WO 'LOG:CHAN OFF'; Start-Sleep -Milliseconds 300
    $L.Send(('DATA:DATA? "{0}.CSV",EXT' -f $LogName)); $b = $L.ReadUntilQuiet(8000, 800, 60000)
    [IO.File]::WriteAllBytes((Join-Path $Out "log-8042-$serial-$LogName.CSV.txt"), $b)
    $rows = @(([Text.Encoding]::ASCII.GetString($b) -split "`n") | Where-Object { $_ -match '^\d+\.\d+;' })
    [void](Note ("  1 ms log, {0} rows: U1 {1}; I1 {2}" -f $rows.Count, (Stats ($rows | ForEach-Object { $_.Split(';')[0] })), (Stats ($rows | ForEach-Object { $_.Split(';')[1] }))))
    Errs
  }
  WO 'OUTP:MAST OFF'; Errs
} finally {
  try {
    [void]$L.Drain(500); $L.Send('OUTP:MAST OFF')
    $notes = Restore-Hmc8042 $L $backup; foreach ($n in $notes) { [void](Note "  $n") }
    $after = Get-Hmc8042State $L
    foreach ($ch in '1', '2') { $want = $backup.channels[$ch]['ARB:DATA?']; if ($want -and $after.channels[$ch]['ARB:DATA?'] -ne $want) { $L.Send("INST:NSEL $ch"); $L.Send('ARB:DATA ' + $want.TrimEnd(',')); [void](Q '*OPC?' 10000); $L.Send("INST:NSEL $($backup.global['INST:NSEL?'])"); $after = Get-Hmc8042State $L } }
    $diff = Compare-Hmc8042 $backup $after
    if ($diff.Count) { [void](Note '  DIFFERENCES after restore:'); foreach ($d in $diff) { [void](Note "    $d") } } else { [void](Note '  restored: every setting matches the backup') }
  } catch { [void](Note ("  RESTORE EXCEPTION " + $_.Exception.Message)) }
  try { $L.Send('SYST:LOC') } catch { }; $L.Dispose()
}
