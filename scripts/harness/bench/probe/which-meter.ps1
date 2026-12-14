<#
  With an HMC8042 channel live at 5 V into a resistor and a meter's current input, switches one HMC8012 at a time
  through current ranges and back, watching the supply's current and the meter's reading: which meter is in the
  loop, and which input and mode carry the current. Supply and meters are backed up first and restored after.
    powershell -File which-meter.ps1 -Supply COM11 -Meters COM12,COM9 [-Channel 1]
#>
param([string]$Supply, [string[]]$Meters, [int]$Channel = 1)
$ErrorActionPreference = 'Stop'
$Meters = @($Meters | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$inv = [Globalization.CultureInfo]::InvariantCulture
function Qx($L, $c, $to = 3000) { $L.Send($c); $r = $L.ReadLine($to); if ($null -eq $r) { [void]$L.Drain(300) }; return $r }
function Wx($L, $c) { $L.Send($c); [void](Qx $L '*OPC?' 10000) }
$mKeys = @('CONF?', 'ADCR?', 'TRIG:MODE?', 'TRIG:COUN?', 'TRIG:INT?', 'TRIG:LEV?', 'TRIG:LEV:MODE?', 'CALC:FUNC?', 'CALC:STAT?', 'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?',
  'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'VOLT:DC:ZERO:AUTO?', 'SYST:BEEP:STAT?', 'HCOP:FORM?', 'DATA:LOG:FNAM?', 'DATA:LOG:FORM?', 'DATA:LOG:MODE?', 'DATA:LOG:COUN?',
  'DATA:LOG:TIME?', 'DATA:LOG:INT?', 'DATA:LOG:STAT?', '*ESE?', '*SRE?')
$P = [ScpiLink]::Com($Supply); [void]$P.Drain(200)
$b = Get-Hmc8042State $P
if ($b.global['OUTP:MAST?'] -ne '0') { $P.Dispose(); throw 'master on' }
function Watch($M, [string]$label, [double]$sec) {
  $sw = [Diagnostics.Stopwatch]::StartNew(); $seen = @(); $prev = ''
  while ($sw.Elapsed.TotalSeconds -lt $sec) { $pi = (Qx $P 'MEAS:CURR?'); $mi = if ($M) { Qx $M 'FETC?' } else { '-' }; $mi2 = if ($mi -ne '-') { ([double]::Parse($mi, $inv) * 1000).ToString('F3', $inv) } else { '-' }; $k = "supply $pi A, meter $mi2 mA"; if ($k -ne $prev) { $seen += ("{0} ms: {1}" -f $sw.ElapsedMilliseconds, $k); $prev = $k } }
  "  {0}: {1}" -f $label, (($seen | Select-Object -Last 4) -join ' | ')
}
try {
  Wx $P 'OUTP:MAST OFF'; Wx $P 'SEQ OFF'
  foreach ($ch in 1, 2) { $P.Send("INST:NSEL $ch"); foreach ($c in 'OUTP:CHAN OFF', 'VOLT:RAMP OFF', 'ARB OFF', 'FUSE OFF', 'VOLT:PROT OFF', 'POW:PROT OFF', 'VOLT:AINP OFF', 'SEQ:CHAN OFF') { Wx $P $c } }
  $P.Send("INST:NSEL $Channel"); Wx $P 'APPL 5,0.02'; Wx $P 'OUTP:CHAN ON'; Wx $P 'OUTP:MAST ON'
  Watch $null 'both meters as found (DC V)' 1.5
  foreach ($mp in $Meters) {
    $M = [ScpiLink]::Com($mp); [void]$M.Drain(200); $id = (Qx $M '*IDN?').Split(',')[2]
    $snap = [ordered]@{}; foreach ($k in $mKeys) { $snap[$k] = Qx $M $k 1500 }
    try {
      if ($snap['DATA:LOG:STAT?'] -ne '0') { "  $mp is logging: skipped"; continue }
      "  -- meter $mp ($id)"
      Wx $M 'CONF:CURR:DC'; Watch $M 'CONF:CURR:DC (auto, mA input)' 2.5
      Wx $M 'CURR:DC:RANG 0.2'; Watch $M 'CURR:DC:RANG 0.2' 2
      Wx $M 'CONF:CURR:DC 10'; Watch $M 'CONF:CURR:DC 10 (10 A input)' 2.5
      Wx $M 'CONF:VOLT:DC 40'; Watch $M 'back to DC V' 2
    } finally {
      Wx $M 'CURR:DC:RANG:AUTO ON'
      $rng = ([double]::Parse($snap['CONF?'].Trim('"').Split(',')[1], $inv)).ToString('G', $inv)
      Wx $M "CONF:VOLT:DC $rng"; if ($snap['VOLT:DC:RANG:AUTO?'] -eq '1') { Wx $M 'VOLT:DC:RANG:AUTO ON' } else { Wx $M "VOLT:DC:RANG $rng" }
      Wx $M "ADCR $($snap['ADCR?'])"; Wx $M "CALC:FUNC $($snap['CALC:FUNC?'])"; Wx $M "CALC:STAT $($snap['CALC:STAT?'])"
      Wx $M "VOLT:DC:NULL $($snap['VOLT:DC:NULL?'])"; Wx $M "VOLT:DC:NULL:VAL $($snap['VOLT:DC:NULL:VAL?'])"
      $bad = @(); foreach ($k in $mKeys) { $r = Qx $M $k 1500; if ($r -ne $snap[$k]) { $bad += "$k : $($snap[$k]) -> $r" } }
      "  $mp restore: " + $(if ($bad.Count) { $bad -join '; ' } else { 'all 25 settings match' })
      $M.Send('SYST:LOC'); $M.Dispose()
    }
  }
} finally {
  Wx $P 'OUTP:MAST OFF'
  [void](Restore-Hmc8042 $P $b); $a = Get-Hmc8042State $P; $d = Compare-Hmc8042 $b $a
  "  $Supply restore: " + $(if ($d.Count) { $d -join '; ' } else { 'every setting matches' }) + "; master " + (Qx $P 'OUTP:MAST?')
  $P.Send('SYST:LOC'); $P.Dispose()
}
