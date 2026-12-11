<#
  HMC8012: reproduce the stuck file access after DATA:DEL (docs/bench/hmc8012.md, rule 0), step by step.
  Step 1 logs 20 readings to internal memory, reads them, deletes the file; steps 2-4 do the same on the USB stick
  with new names until the stick's file access is stuck. After every step it checks internal and stick access with
  DATA:LIST? and DATA:POIN? of one of the owner's files (read only). Only run with the owner's leave: it writes and
  deletes test files (BT*.CSV) and changes the log settings; a power cycle and the owner's settings follow.
    powershell -File repro-del.ps1 -Lan 169.254.16.32 -OwnerFile A0.CSV -Out <dir>
#>
param([string]$Lan, [string]$Com, [string]$OwnerFile, [string]$Out = '.')
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 8000) } else { $L = [ScpiLink]::Com($Com) }
$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$txt = Join-Path $Out "repro-del-$($L.Kind)-$serial.txt"; Set-Content $txt "DATA:DEL reproduction over $($L.Kind), $idn, $(Get-Date -Format o)" -Encoding UTF8
function Note($s) { Add-Content $txt $s -Encoding UTF8; $s }
function Q($c, $to = 4000) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300); $r = 'TIMEOUT' }; [void](Note ("    {0,-34} <- {1} ({2} ms)" -f $c, $r, $sw.ElapsedMilliseconds)); return $r }
function W($c) { $L.Send($c); [void](Note "    $c") }
function Errs { $a = @(); for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(3000); if ($null -eq $e -or $e.StartsWith('0,')) { break }; $a += $e }; if ($a) { [void](Note ("    errors: " + ($a -join ' | '))) }; return $a }
function Check([string]$when) {
  [void](Note "  -- check $when")
  $li = Q 'DATA:LIST? INT' 6000; $ei = Errs
  $le = Q 'DATA:LIST? EXT' 6000; $p = Q "DATA:POIN? `"$OwnerFile`",EXT" 6000; $ee = Errs
  $intOk = -not ($ei -match '-257'); $extOk = ($p -match '^\d+$') -and -not ($ee -match '-257')
  [void](Note ("  => internal: {0}; stick: {1}" -f $(if ($intOk) { 'works' } else { 'STUCK (-257)' }), $(if ($extOk) { 'works' } else { 'STUCK (-257)' })))
  return @{ int = $intOk; ext = $extOk }
}
function Cycle([string]$name, [string]$place) {
  [void](Note "`n== log 20 readings to $name,$place, read it, delete it")
  W "DATA:LOG:FNAM `"$name`",$place"; [void](Q '*OPC?' 10000); [void](Errs)
  W 'DATA:LOG:STAT ON'; $sw = [Diagnostics.Stopwatch]::StartNew()
  do { Start-Sleep -Milliseconds 400; $L.Send('DATA:LOG:STAT?'); $st = $L.ReadLine(4000) } while ($st -ne '0' -and $sw.Elapsed.TotalSeconds -lt 30)
  [void](Note "    logging ended after $([math]::Round($sw.Elapsed.TotalSeconds, 1)) s")
  [void](Q "DATA:POIN? `"$name`",$place" 6000)
  $L.Send("DATA:DATA? `"$name`",$place"); $raw = $L.ReadUntilQuiet(6000, 1500, 30000); [void](Note "    DATA:DATA? -> $($raw.Length) B")
  [void](Errs)
  W "DATA:DEL `"$name`",$place"; [void](Q '*OPC?' 10000); [void](Errs)
}
[void]$L.Drain(300); [void](Errs)
[void](Note "`n== settings for the test logs: ADC SLOW, COUNT 20, interval 0, CSV")
W 'ADCR SLOW'; W 'TRIG:MODE AUTO'; W 'DATA:LOG:FORM CSV'; W 'DATA:LOG:MODE COUN'; W 'DATA:LOG:COUN 20'; W 'DATA:LOG:INT 0'; [void](Q '*OPC?' 8000); [void](Errs)
$s = Check 'before'
Cycle 'BT1.CSV' 'INT'; $s = Check 'after deleting an internal file'
foreach ($n in 'BT6.CSV', 'BT7.CSV', 'BT8.CSV') { Cycle $n 'EXT'; $s = Check "after deleting $n on the stick"; if (-not $s.ext) { break } }
[void](Note "`nfinished $(Get-Date -Format o)")
W 'SYST:LOC'; Start-Sleep -Milliseconds 300; $L.Dispose()
