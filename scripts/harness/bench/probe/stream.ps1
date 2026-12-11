<#
  HMC8012: the undocumented DATA:STREAM {0|1} and FETC2? (docs/bench/firmware.md) on the present firmware.
  Streams 3 s at SLOW and 3 s at FAST and counts the lines, then tries FETC2? with no second function and with the
  power calculation's DC I as second function, trying CALC:FUNC NULL and CONF:VOLT:DC 40 to turn that off.
  Leaves ADC SLOW; the caller sets the owner's settings again afterwards (CONF clears the null offset).
    powershell -File stream.ps1 -Lan 169.254.16.32 -Out <dir>
#>
param([string]$Lan, [string]$Com, [string]$Out = '.')
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 8000) } else { $L = [ScpiLink]::Com($Com) }
$L.Send('*IDN?'); $idn = $L.ReadLine(3000); $serial = $idn.Split(',')[2]
$txt = Join-Path $Out "stream-$($L.Kind)-$serial.txt"; Set-Content $txt "DATA:STREAM and FETC2? over $($L.Kind), $idn, $(Get-Date -Format o)" -Encoding UTF8
function Note($s) { Add-Content $txt $s -Encoding UTF8 }
function Q($c, $to = 2500) { $sw = [Diagnostics.Stopwatch]::StartNew(); $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300); $r = 'TIMEOUT' }; Note ("  {0,-30} <- {1} ({2} ms)" -f $c, $r, $sw.ElapsedMilliseconds); return $r }
function W($c) { $L.Send($c); Note "  $c" }
function Errs { for ($i = 0; $i -lt 20; $i++) { $L.Send('SYST:ERR?'); $e = $L.ReadLine(3000); if ($null -eq $e -or $e.StartsWith('0,')) { break }; Note "  error: $e" } }
function Stream([string]$rate) {
  Note "`n== DATA:STREAM at $rate"
  W "ADCR $rate"; [void](Q '*OPC?' 5000)
  $sw = [Diagnostics.Stopwatch]::StartNew(); W 'DATA:STREAM 1'
  $raw = $L.ReadUntilQuiet(2000, 3000, 3000); $t = $sw.Elapsed.TotalSeconds
  W 'DATA:STREAM 0'; $tail = $L.ReadUntilQuiet(1500, 500, 10000)
  $s = [Text.Encoding]::ASCII.GetString($raw); $lines = @($s -split "`n" | Where-Object { $_.Trim() })
  Note ("  streamed {0} B in {1:N2} s: {2} lines = {3:N1}/s; after STREAM 0 another {4} B came" -f $raw.Length, $t, $lines.Count, ($lines.Count / [math]::Max($t, 0.001)), $tail.Length)
  Note ("  first lines: " + (($lines | Select-Object -First 4) -join ' | ')); Note ("  last line: " + ($lines | Select-Object -Last 1))
  [IO.File]::WriteAllBytes((Join-Path $Out "stream-$($L.Kind)-$serial-$rate.raw"), $raw)
  Errs; [void](Q '*IDN?')
}
[void]$L.Drain(300); Errs
[void](Q 'DATA:STREAM?' 1500); Errs
Stream 'SLOW'
Stream 'FAST'
W 'ADCR SLOW'
Note "`n== FETC2? (second function)"
[void](Q 'FETC2?'); [void](Q 'FETCH2?'); Errs
W 'CALC:FUNC POW'; [void](Q '*OPC?' 5000); Start-Sleep -Milliseconds 800
[void](Q 'FETC2?'); [void](Q 'FETC?'); [void](Q 'CALC:POW?'); [void](Q 'FETC2?;FETC?'); Errs
W 'CALC:FUNC NULL'; [void](Q '*OPC?' 5000); Start-Sleep -Milliseconds 800; [void](Q 'FETC2?'); Errs
W 'CONF:VOLT:DC 40'; [void](Q '*OPC?' 5000); Start-Sleep -Milliseconds 800; [void](Q 'FETC2?'); Errs
W 'HCOP:FORM PNG'; $L.Send('HCOP:DATA?'); $b = $L.ReadBlock(15000); if ($b) { [IO.File]::WriteAllBytes((Join-Path $Out "stream-$($L.Kind)-$serial-after.png"), $b) }; W 'HCOP:FORM BMP'
Errs; W 'SYST:LOC'; Start-Sleep -Milliseconds 300; $L.Dispose(); Note "finished $(Get-Date -Format o)"
