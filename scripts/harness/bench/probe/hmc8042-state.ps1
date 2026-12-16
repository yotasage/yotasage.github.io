<#
  Reads every documented setting and reading of an HMC8042 (both channels) and writes it as JSON: the backup that
  hmc8042-restore.ps1 puts back and that later tests compare against. Queries only, plus INST:NSEL to read each
  channel (the selection read first is selected again at the end) and SYST:LOC at the end.
    powershell -File hmc8042-state.ps1 -Com COM10 -Out <file.json>
  Also works over LAN with -Lan <ip>.
#>
param([string]$Lan, [string]$Com, [Parameter(Mandatory)][string]$Out, [int]$Timeout = 1500)
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')

if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
try {
  [void]$L.Drain(200)
  $s = Get-Hmc8042State $L $Timeout
  $s | ConvertTo-Json -Depth 6 | Set-Content -Path $Out -Encoding UTF8
  "{0}  errors before: {1}" -f $s.idn, ($s.errorsBefore -join ' | ')
  "selected channel {0}, master {1}" -f $s.global['INST:NSEL?'], $s.global['OUTP:MAST?']
  foreach ($ch in 1, 2) { $c = $s.channels["$ch"]; "CH{0}: set {1} V {2} A, output {3}, measured {4} V {5} A, OVP {6} {7}, OPP {8} {9}, fuse {10} {11}" -f $ch, $c['VOLT?'], $c['CURR?'], $c['OUTP:CHAN?'], $c['MEAS:VOLT?'], $c['MEAS:CURR?'], $c['VOLT:PROT?'], $c['VOLT:PROT:LEV?'], $c['POW:PROT?'], $c['POW:PROT:LEV?'], $c['FUSE?'], $c['FUSE:DEL?'] }
  if ($s.timeouts.Count) { "no reply: " + ($s.timeouts -join ', ') }
  if ($s.errorsAfter.Count) { "errors after: " + ($s.errorsAfter -join ' | ') }
} finally { try { $L.Send('SYST:LOC') } catch { }; $L.Dispose() }
