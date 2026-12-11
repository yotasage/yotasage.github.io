<#
  HMC8012 follow-up to campaign.ps1: range syntax, accepted log intervals, logging rate per ADC rate with one function,
  READ? in single trigger mode with a long timeout. Restores ADC rate, range, trigger mode, log settings and the log
  file name afterwards (pass -LogName as the stick file name the meter had, e.g. A0006.CSV).
    powershell -File followup.ps1 -Lan 169.254.16.32 -LogName A0006.CSV -Out <dir>
#>
param([string]$Lan, [string]$Com, [string]$LogName, [string]$Out = '.')
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$txt = Join-Path $Out "followup-$($L.Kind)-$serial.txt"; Set-Content $txt "follow-up over $($L.Kind), $idn, $(Get-Date -Format o)" -Encoding UTF8
function Note($s) { Add-Content $txt $s -Encoding UTF8 }
function Q($c, $to = 2500) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300); Note ("  {0,-36} <- TIMEOUT {1} ms" -f $c, $sw.ElapsedMilliseconds); return $null }; Note ("  {0,-36} <- {1} ({2} ms)" -f $c, $r, [math]::Round($sw.Elapsed.TotalMilliseconds, 1)); return $r }
function W($c) { $L.Send($c); Note "  $c" }
function Errs { for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(2500); if ($null -eq $e -or $e.StartsWith('0,')) { break }; Note "  error: $e" } }
function Rows([byte[]]$raw) {
  $t = [Text.Encoding]::ASCII.GetString($raw); $ts = @()
  foreach ($l in $t -split "`n") { if ($l -match ';(\d+):(\d+):(\d+):(\d+)\s*$') { $ts += [int]$Matches[1] * 3600000 + [int]$Matches[2] * 60000 + [int]$Matches[3] * 1000 + [int]$Matches[4] } }
  if ($ts.Count -lt 2) { return "rows $($ts.Count)" }
  $d = @(); for ($i = 1; $i -lt $ts.Count; $i++) { $d += $ts[$i] - $ts[$i - 1] }; $s = $d | Sort-Object
  $hdr = ($t -split "`n" | Where-Object { $_ -match '^"DCV|^"ACV|^"DCI|Interval' }) -join ' | '
  return "rows $($ts.Count), step median $($s[[int]($s.Count / 2)]) ms, min $($s[0]), max $($s[-1]); $hdr"
}
[void]$L.Drain(300); Errs
try {
  Note "`n== Range syntax for 400 mV"
  W 'CONF:VOLT:DC 40'
  foreach ($r in '0.4', '400E-3', '4E-1', '0.400', 'MIN', 'MINimum', '400mV') { W "VOLT:DC:RANG $r"; [void](Q 'VOLT:DC:RANG?'); Errs }
  W 'CONF:VOLT:DC 0.4'; [void](Q 'CONF?'); Errs
  W 'CONF:VOLT:DC 400E-3'; [void](Q 'CONF?'); Errs
  W 'VOLT:DC:RANG MAX'; [void](Q 'VOLT:DC:RANG?'); Errs
  W 'CONF:VOLT:DC 40'

  Note "`n== Accepted log intervals (DATA:LOG:INT)"
  foreach ($v in '0.005', '0.01', '0.02', '0.05', '0.1', '0.5', '1', '2', '10', '0', 'MIN', 'MAX') { W "DATA:LOG:INT $v"; [void](Q 'DATA:LOG:INT?'); Errs }

  Note "`n== Logging rate per ADC rate, DC V only, interval 0"
  W 'CONF:VOLT:DC 40'; W 'TRIG:MODE AUTO'; W 'DATA:LOG:FORM CSV'; W 'DATA:LOG:MODE COUN'; W 'DATA:LOG:INT 0'
  foreach ($case in @(@('SLOW', 30), @('MED', 60), @('FAST', 400))) {
    $rate = $case[0]; $n = $case[1]
    W "ADCR $rate"; W "DATA:LOG:FNAM `"BF$rate.CSV`",INT"; W "DATA:LOG:COUN $n"; [void](Q '*OPC?' 3000)
    $sw = [Diagnostics.Stopwatch]::StartNew(); W 'DATA:LOG:STAT ON'
    do { Start-Sleep -Milliseconds 400; $L.Send('DATA:LOG:STAT?'); $st = $L.ReadLine(3000) } while ($st -ne '0' -and $sw.Elapsed.TotalSeconds -lt 60)
    Note "  $rate : $n readings logged in $([math]::Round($sw.Elapsed.TotalSeconds, 2)) s"
    $L.Send("DATA:DATA? `"BF$rate.CSV`",INT"); $raw = $L.ReadUntilQuiet(5000, 400, 60000)
    [IO.File]::WriteAllBytes((Join-Path $Out "followup-$($L.Kind)-$serial-BF$rate.raw"), $raw)
    Note ("  $rate log: " + (Rows $raw)); Errs  # no DATA:DEL (hmc8012.md rule 0)
  }
  Note "`n== Logging with interval 1 s at SLOW (5 readings)"
  W 'ADCR SLOW'; W 'DATA:LOG:FNAM "BFI1.CSV",INT'; W 'DATA:LOG:COUN 5'; W 'DATA:LOG:INT 1'; [void](Q 'DATA:LOG:INT?')
  $sw = [Diagnostics.Stopwatch]::StartNew(); W 'DATA:LOG:STAT ON'
  do { Start-Sleep -Milliseconds 400; $L.Send('DATA:LOG:STAT?'); $st = $L.ReadLine(3000) } while ($st -ne '0' -and $sw.Elapsed.TotalSeconds -lt 30)
  $L.Send('DATA:DATA? "BFI1.CSV",INT'); $raw = $L.ReadUntilQuiet(5000, 400, 30000); Note ("  interval 1 s log: " + (Rows $raw)); Errs  # no DATA:DEL (hmc8012.md rule 0)

  Note "`n== READ? in single trigger mode, long timeout"
  W 'TRIG:MODE SING'; W 'TRIG:COUN 1'; [void](Q '*OPC?' 3000); [void](Q 'READ?' 12000); Errs
  W 'TRIG:MODE AUTO'; [void](Q 'TRIG:MODE?')
}
finally {
  Note "`n== Restore"
  [void]$L.Drain(500)
  W 'ADCR SLOW'; W 'CONF:VOLT:DC 40'; W 'TRIG:MODE AUTO'; W 'TRIG:COUN 1'; W 'TRIG:INT 0'
  W 'DATA:LOG:FORM CSV'; W 'DATA:LOG:MODE UNL'; W 'DATA:LOG:COUN 1'; W 'DATA:LOG:TIME 1'; W 'DATA:LOG:INT 0'
  if ($LogName) { W "DATA:LOG:FNAM `"$LogName`",EXT" }
  [void](Q '*OPC?' 5000)
  foreach ($c in 'CONF?', 'VOLT:DC:RANG:AUTO?', 'ADCR?', 'TRIG:MODE?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'DATA:LOG:FNAM?', 'DATA:LOG:MODE?', 'DATA:LOG:INT?', 'DATA:LIST? INT') { [void](Q $c 5000) }
  Errs; W 'SYST:LOC'; Start-Sleep -Milliseconds 200; $L.Dispose(); Note "finished $(Get-Date -Format o)"
}
