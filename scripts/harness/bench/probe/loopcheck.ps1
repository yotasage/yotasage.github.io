<#
  Finds which HMC8042 channel has a load: each channel in turn at -Volts with a 20 mA limit for 1.5 s, reading the
  supply's own current. Backup first, restore and compare at the end.
    powershell -File loopcheck.ps1 -Supplies COM10,COM11 [-Volts 5]
#>
param([string[]]$Supplies, [double]$Volts = 5)
$ErrorActionPreference = 'Stop'
$Supplies = @($Supplies | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
foreach ($port in $Supplies) {
  $L = [ScpiLink]::Com($port); [void]$L.Drain(200)
  $b = Get-Hmc8042State $L
  if ($b.global['OUTP:MAST?'] -ne '0') { "$port master on: skipped"; $L.Dispose(); continue }
  try {
    $L.Send('OUTP:MAST OFF'); $L.Send('SEQ OFF')
    foreach ($ch in 1, 2) { $L.Send("INST:NSEL $ch"); foreach ($c in 'OUTP:CHAN OFF', 'VOLT:RAMP OFF', 'ARB OFF', 'FUSE OFF', 'VOLT:PROT OFF', 'POW:PROT OFF', 'VOLT:AINP OFF', 'SEQ:CHAN OFF') { $L.Send($c) } }
    [void](Invoke-ScpiQuery $L '*OPC?' 5000)
    foreach ($ch in 1, 2) {
      $L.Send("INST:NSEL $ch"); $L.Send("APPL $Volts,0.02"); $L.Send('OUTP:CHAN ON'); $L.Send('OUTP:MAST ON'); [void](Invoke-ScpiQuery $L '*OPC?' 5000)
      Start-Sleep -Milliseconds 1500
      "{0} {1} CH{2}: U;I;P = {3}" -f $port, $b.idn.Split(',')[2], $ch, (Invoke-ScpiQuery $L 'MEAS:VOLT?;:MEAS:CURR?;:MEAS:POW?' 3000)
      $L.Send('OUTP:MAST OFF'); $L.Send('OUTP:CHAN OFF'); [void](Invoke-ScpiQuery $L '*OPC?' 5000)
    }
  } finally {
    $L.Send('OUTP:MAST OFF'); [void](Invoke-ScpiQuery $L '*OPC?' 5000)
    [void](Restore-Hmc8042 $L $b); $a = Get-Hmc8042State $L; $d = Compare-Hmc8042 $b $a
    "{0} restore: {1}" -f $port, $(if ($d.Count) { $d -join '; ' } else { 'every setting matches' })
    $L.Send('SYST:LOC'); $L.Dispose()
  }
}
