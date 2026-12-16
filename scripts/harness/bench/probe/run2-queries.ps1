<#
  Run 2's queries (docs/bench/real-run.md, "Run 2", step 1; notes-X1.md F5 and F6). Queries only, then SYST:LOC.
  The tool must not hold the port.
    powershell -File run2-queries.ps1 -Supply COM10
    powershell -File run2-queries.ps1 -Meter COM12 -Tag "hold off"
  A supply: for each channel (selected as the tool's poll does, the selection put back after) the questionable-status
  registers of that channel, then the summary registers. Reading an event register (:EVEN?, *ESR?) clears it; that is
  all these change. A meter: the state and status queries and the HOLD guesses; run once with HOLD off and once with
  HOLD on, and compare. Unknown commands leave entries in the error queue, which is read until empty.
#>
param([string]$Supply, [string]$Meter, [string]$Tag = '')
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
$port = if ($Supply) { $Supply } else { $Meter }
try { $L = [ScpiLink]::Com($port) } catch { "cannot open ${port}: $($_.Exception.InnerException.Message)"; return }
function Q($c, $to = 2000) { $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300); $r = '(no answer)' }; "  {0,-34} {1}" -f $c, $r }
function Errs { for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(2000); if ($null -eq $e -or $e.StartsWith('0,')) { break }; "  error queue: $e" } }
[void]$L.Drain(200)
$L.Send('*IDN?'); "== $port $Tag  $($L.ReadLine(2000))  $(Get-Date -Format 'HH:mm:ss.fff')"
Errs
if ($Supply) {
  $L.Send('INST:NSEL?'); $sel = $L.ReadLine(2000); "  INST:NSEL? (found)                 $sel"
  foreach ($n in 1, 2) {
    $L.Send("INST:NSEL $n"); "  -- channel $n"
    foreach ($q in "STAT:QUES:INST:ISUM${n}:COND?", "STAT:QUES:INST:ISUM${n}:ENAB?", "STAT:QUES:INST:ISUM${n}:PTR?",
      "STAT:QUES:INST:ISUM${n}:NTR?", "STAT:QUES:INST:ISUM${n}:EVEN?", "STAT:QUES:INST:ISUM${n}:COND?", 'OUTP:CHAN?', 'MEAS:VOLT?', 'MEAS:CURR?', 'CURR?') { Q $q }
  }
  if ($sel -match '^[12]$') { $L.Send("INST:NSEL $sel") }
  foreach ($q in 'STAT:QUES:COND?', 'STAT:QUES:INST:COND?', 'STAT:QUES:ENAB?', 'STAT:QUES:INST:ENAB?', 'OUTP:MAST?', 'INST:NSEL?') { Q $q }
} else {
  foreach ($q in 'CONF?', 'TRIG:MODE?', 'CALC:FUNC?', 'CALC:STAT?', '*STB?', '*ESR?', 'STAT:OPER:COND?', 'STAT:QUES:COND?',
    'FETC?', 'DISP:HOLD?', 'CALC:HOLD?', 'SENS:HOLD?', 'HOLD?', 'FETC?') { Q $q }
}
Errs
$L.Send('SYST:LOC'); Start-Sleep -Milliseconds 300; $L.Dispose()
