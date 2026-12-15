<#
  Puts an HMC8012 back to the owner's usual settings and reads every one back (docs/bench/lab-setup.md, "The owner's
  settings"). Use it after a test, a *RST or a power cycle (which drops the manual range and the null offset).
  It reads each setting first and sends only those that differ. It does not use CONF (which would clear the null
  offset) and never touches files.
    powershell -File owner-settings.ps1 -Lan 169.254.16.32 -LogName A0006.CSV
    powershell -File owner-settings.ps1 -Com COM9 -LogName B0005.CSV -NullVal 4.410E-04
  It NEVER sets the null (notes-R2.md, hmc8012.md rule 6): the meter's own log keeps the null taken at VOLT:DC:NULL ON
  (the reading at that moment), not the value VOLT:DC:NULL:VAL sets, so a remote null leaves the stick log off by that
  reading. It reports the null's state and value; when the null is off it asks for a null at the panel (input shorted
  at the measuring end, then the NULL key). -NullVal is optional: the value expected, only compared and reported.
  -LogName is the log file on the stick. When the meter logs on its own, nothing is sent and the settings are only
  read. Prints each setting with "ok", "set" or "DIFFERS" and a last line saying whether all match.
#>
param([string]$Lan, [string]$Com, [string]$NullVal, [Parameter(Mandatory = $true)][string]$LogName)
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
try { if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 8000) } else { $L = [ScpiLink]::Com($Com) } } catch { "  cannot connect: $($_.Exception.InnerException.Message)"; return }
function Q($c, $to = 4000) { $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300) }; return $r }
function Errs { $a = @(); for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(3000); if ($null -eq $e -or $e.StartsWith('0,')) { break }; $a += $e }; return $a }
"  " + (Q '*IDN?')
$pre = Errs; if ($pre) { "  errors before: $($pre -join ' | ')" }
# The owner's settings (snapshot of 2026-12-11 15:27, both meters): query, wanted reply, command that sets it.
# Range first. A range or function change may drop the null, so the null is read after any setting is sent.
$rows = @(
  @('CONF?', '"VOLT,4.0000000E+01"', 'VOLT:DC:RANG 40'), @('VOLT:DC:RANG?', '4.00000000E+01', 'VOLT:DC:RANG 40'),
  @('VOLT:DC:RANG:AUTO?', '0', 'VOLT:DC:RANG 40'), @('ADCR?', 'SLOW', 'ADCR SLOW'), @('TRIG:MODE?', 'AUTO', 'TRIG:MODE AUTO'),
  @('TRIG:COUN?', '1', 'TRIG:COUN 1'), @('TRIG:INT?', '0.0E+00', 'TRIG:INT 0'), @('TRIG:LEV?', '0.0E+00', 'TRIG:LEV 0'),
  @('TRIG:LEV:MODE?', 'CONT', 'TRIG:LEV:MODE CONT'), @('CALC:FUNC?', 'NULL', 'CALC:FUNC NULL'), @('CALC:STAT?', '0', 'CALC:STAT OFF'),
  @('VOLT:DC:ZERO:AUTO?', '0', 'VOLT:DC:ZERO:AUTO OFF'), @('SYST:BEEP:STAT?', '1', 'SYST:BEEP:STAT ON'), @('HCOP:FORM?', 'BMP', 'HCOP:FORM BMP'),
  @('DATA:LOG:FNAM?', "`"/USB_FRONT/$LogName`"", "DATA:LOG:FNAM `"$LogName`",EXT"), @('DATA:LOG:FORM?', 'CSV', 'DATA:LOG:FORM CSV'),
  @('DATA:LOG:MODE?', 'UNL', 'DATA:LOG:MODE UNL'), @('DATA:LOG:COUN?', '1', 'DATA:LOG:COUN 1'), @('DATA:LOG:TIME?', '1.0E+00', 'DATA:LOG:TIME 1'),
  @('DATA:LOG:INT?', '0.0E+00', 'DATA:LOG:INT 0'), @('*ESE?', '0', '*ESE 0'), @('*SRE?', '0', '*SRE 0'))
$readOnly = (Q 'DATA:LOG:STAT?') -ne '0'
if ($readOnly) { "  the meter is logging on its own: nothing is sent, the settings are only read" }
$sent = @()
foreach ($r in $rows) {
  if ((Q $r[0]) -ne $r[1] -and -not $readOnly -and $sent -notcontains $r[2]) { $L.Send($r[2]); $sent += $r[2] }
}
if ($sent) { [void](Q '*OPC?' 10000); "  sent: $($sent -join '; ')" } else { "  nothing sent" }
$err = Errs; "  errors after: $(if ($err) { $err -join ' | ' } else { 'none' })"
$bad = 0
foreach ($r in $rows) {
  $got = Q $r[0]; $ok = $got -eq $r[1]; if (-not $ok) { $bad++ }
  $how = if (-not $ok) { "DIFFERS (wanted: $($r[1]))" } elseif ($sent -contains $r[2]) { 'set' } else { 'ok' }
  "  {0,-20} {1,-26} {2}" -f $r[0], $got, $how
}
# The null: read only, never set (hmc8012.md rule 6).
$nOn = Q 'VOLT:DC:NULL?'; $nVal = Q 'VOLT:DC:NULL:VAL?'
"  {0,-20} {1,-26} {2}" -f 'VOLT:DC:NULL?', $nOn, $(if ($nOn -eq '1') { 'ok' } else { 'OFF: null at the panel (input shorted, NULL key)' })
$valNote = if (-not $NullVal) { 'read only' } elseif ($nVal -eq $NullVal) { 'as expected' } else { "differs from $NullVal (expected only; not set)" }
"  {0,-20} {1,-26} {2}" -f 'VOLT:DC:NULL:VAL?', $nVal, $valNote
if ($nOn -ne '1') { $bad++ }
if ($sent | Where-Object { $_ -like 'VOLT:DC:RANG*' }) { "  the range was set: if the null was taken before, take it again at the panel" }
"  reading: " + (Q 'FETC?') + "   clock: " + (Q 'SYST:TIME?')
"  => $(if ($bad) { "$bad setting(s) differ" } else { 'all settings match' })"
[void](Errs); $L.Send('SYST:LOC'); Start-Sleep -Milliseconds 300; $L.Dispose()
