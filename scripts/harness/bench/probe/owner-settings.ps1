<#
  Sets an HMC8012 to the owner's usual settings and reads every one back (docs/bench/lab-setup.md, "The owner's
  settings"). Use it after a test, a *RST or a power cycle (which drops the manual range and the null offset).
  It does not use CONF (which would clear the null offset) and never touches files.
    powershell -File owner-settings.ps1 -Lan 169.254.16.32 -NullVal 3.930E-04 -LogName A0006.CSV
    powershell -File owner-settings.ps1 -Com COM9 -NullVal 4.410E-04 -LogName B0005.CSV
  WARNING (notes-R2.md): the meter's own log keeps the null taken at VOLT:DC:NULL ON (the reading at that moment),
  not the value VOLT:DC:NULL:VAL sets, so after this script the stick log is off by that reading. Null at the panel
  with the input shorted instead.
  -NullVal is the meter's null offset as VOLT:DC:NULL:VAL? gave it before; -LogName the log file on the stick.
  Prints each setting with "ok" or "DIFFERS" and a last line saying whether all match.
#>
param([string]$Lan, [string]$Com, [Parameter(Mandatory = $true)][string]$NullVal, [Parameter(Mandatory = $true)][string]$LogName)
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
try { if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 8000) } else { $L = [ScpiLink]::Com($Com) } } catch { "  cannot connect: $($_.Exception.InnerException.Message)"; return }
function Q($c, $to = 4000) { $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300) }; return $r }
function Errs { $a = @(); for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(3000); if ($null -eq $e -or $e.StartsWith('0,')) { break }; $a += $e }; return $a }
"  " + (Q '*IDN?')
$pre = Errs; if ($pre) { "  errors before: $($pre -join ' | ')" }
# the owner's settings (snapshot of 2026-12-11 15:27, both meters); range first, null offset last
$set = @('VOLT:DC:RANG 40', 'ADCR SLOW', 'TRIG:MODE AUTO', 'TRIG:COUN 1', 'TRIG:INT 0', 'TRIG:LEV 0', 'TRIG:LEV:MODE CONT',
  'CALC:FUNC NULL', 'CALC:STAT OFF', 'VOLT:DC:ZERO:AUTO OFF', 'SYST:BEEP:STAT ON', 'HCOP:FORM BMP',
  'DATA:LOG:FORM CSV', 'DATA:LOG:MODE UNL', 'DATA:LOG:COUN 1', 'DATA:LOG:TIME 1', 'DATA:LOG:INT 0', "DATA:LOG:FNAM `"$LogName`",EXT",
  '*ESE 0', '*SRE 0', 'VOLT:DC:NULL ON', "VOLT:DC:NULL:VAL $NullVal")
foreach ($c in $set) { $L.Send($c) }
[void](Q '*OPC?' 10000)
$err = Errs; "  errors after setting: $(if ($err) { $err -join ' | ' } else { 'none' })"
$want = [ordered]@{ 'CONF?' = '"VOLT,4.0000000E+01"'; 'ADCR?' = 'SLOW'; 'TRIG:MODE?' = 'AUTO'; 'TRIG:COUN?' = '1'; 'TRIG:INT?' = '0.0E+00'; 'TRIG:LEV?' = '0.0E+00'; 'TRIG:LEV:MODE?' = 'CONT';
  'CALC:FUNC?' = 'NULL'; 'CALC:STAT?' = '0'; 'VOLT:DC:RANG?' = '4.00000000E+01'; 'VOLT:DC:RANG:AUTO?' = '0'; 'VOLT:DC:NULL?' = '1'; 'VOLT:DC:NULL:VAL?' = $NullVal; 'VOLT:DC:ZERO:AUTO?' = '0';
  'SYST:BEEP:STAT?' = '1'; 'HCOP:FORM?' = 'BMP'; 'DATA:LOG:FNAM?' = "`"/USB_FRONT/$LogName`""; 'DATA:LOG:FORM?' = 'CSV'; 'DATA:LOG:MODE?' = 'UNL'; 'DATA:LOG:COUN?' = '1';
  'DATA:LOG:TIME?' = '1.0E+00'; 'DATA:LOG:INT?' = '0.0E+00'; 'DATA:LOG:STAT?' = '0'; '*ESE?' = '0'; '*SRE?' = '0' }
$bad = 0
foreach ($k in $want.Keys) { $r = Q $k; $ok = $r -eq $want[$k]; if (-not $ok) { $bad++ }; "  {0,-20} {1,-26} {2}" -f $k, $r, $(if ($ok) { 'ok' } else { "DIFFERS (wanted: $($want[$k]))" }) }
"  reading: " + (Q 'FETC?') + "   clock: " + (Q 'SYST:TIME?')
"  => $(if ($bad) { "$bad setting(s) differ" } else { 'all settings match' })"
[void](Errs); $L.Send('SYST:LOC'); Start-Sleep -Milliseconds 300; $L.Dispose()
