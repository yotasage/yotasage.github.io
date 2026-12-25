# BL566: which queries tell an HMC8012's SENSOR settings beyond CONF?'s "TEMP, PT100, RTD" (the panel's PT TYPE,
# CONNECTION 2W/4W, UNIT, NULL). Queries only, each followed by SYST:ERR? so an unknown one is reported and cleared;
# SYST:LOC at the end gives the keys back. Prints one line per query: the reply, or "no reply" and the error.
#   powershell -File hmc8012-temp.ps1 -Com COM14 [-Out results\<file>.txt]
param([Parameter(Mandatory)][string]$Com, [string]$Out = '')
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')
$Q = @('*IDN?', 'CONF?', 'FUNC?',
  'TEMP:TRAN:TYPE?', 'SENS:TEMP:TRAN:TYPE?', 'TEMP:TRAN:RTD:TYPE?', 'TEMP:TRAN:FRTD:TYPE?', 'TEMP:TRAN:RTD:RES?',
  'TEMP:RTD:TYPE?', 'TEMP:TYPE?', 'TEMP:SENS?', 'TEMP:PT?', 'TEMP:CONN?', 'TEMP:WIRE?', 'TEMP:MODE?',
  'UNIT:TEMP?', 'TEMP:UNIT?', 'SENS:TEMP:UNIT?', 'UNIT?',
  'TEMP:NULL?', 'TEMP:NULL:VAL?', 'SENS:TEMP:NULL?', 'CALC:FUNC?', 'CALC:STAT?',
  'TEMP:RANG?', 'TEMP:RANG:AUTO?')
$L = [ScpiLink]::Com($Com)
$lines = @()
try {
  [void]$L.Drain(200)
  $before = Read-ScpiErrors $L
  $lines += "errors before: " + ($(if ($before.Count) { $before -join ' | ' } else { 'none' }))
  foreach ($c in $Q) {
    $r = Invoke-ScpiQuery $L $c 1000
    $e = Read-ScpiErrors $L
    $lines += "{0,-24} {1}{2}" -f $c, $(if ($null -eq $r) { 'no reply' } else { $r }), $(if ($e.Count) { '   [' + ($e -join ' | ') + ']' } else { '' })
  }
} finally { try { $L.Send('SYST:LOC') } catch { }; $L.Dispose() }
$lines
if ($Out -ne '') { $lines | Set-Content -Path $Out -Encoding UTF8 }
