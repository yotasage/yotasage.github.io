<#
  Reads an HMC8012's identity, clock, error queue and the 25 settings of docs/bench/lab-setup.md ("The owner's
  settings") and writes them as JSON. Queries only, plus SYST:LOC at the end.
    powershell -File hmc8012-state.ps1 -Com COM9 -Out <file.json>
#>
param([string]$Lan, [string]$Com, [Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
. (Join-Path $PSScriptRoot 'hmc8042-lib.ps1')

$Q = @('*IDN?', 'SYST:VERS?', 'SYST:DATE?', 'SYST:TIME?', 'CONF?', 'ADCR?', 'TRIG:MODE?', 'TRIG:COUN?', 'TRIG:INT?', 'TRIG:LEV?',
  'TRIG:LEV:MODE?', 'CALC:FUNC?', 'CALC:STAT?', 'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?',
  'VOLT:DC:ZERO:AUTO?', 'SYST:BEEP:STAT?', 'HCOP:FORM?', 'DATA:LOG:FNAM?', 'DATA:LOG:FORM?', 'DATA:LOG:MODE?', 'DATA:LOG:COUN?',
  'DATA:LOG:TIME?', 'DATA:LOG:INT?', 'DATA:LOG:STAT?', '*ESE?', '*SRE?', 'FETC?')
if ($Lan) { $L = [ScpiLink]::Lan($Lan, 5025, 5000) } else { $L = [ScpiLink]::Com($Com) }
try {
  [void]$L.Drain(200)
  $s = [ordered]@{ time = (Get-Date -Format o); errorsBefore = (Read-ScpiErrors $L); q = [ordered]@{}; timeouts = @() }
  foreach ($c in $Q) { $r = Invoke-ScpiQuery $L $c 1500; $s.q[$c] = $r; if ($null -eq $r) { $s.timeouts += $c } }
  $s.errorsAfter = Read-ScpiErrors $L
  $s | ConvertTo-Json -Depth 5 | Set-Content -Path $Out -Encoding UTF8
  "{0} | {1} {2} | {3} | rate {4} | null {5} {6} | log {7} {8} | errors before: {9}" -f $s.q['*IDN?'], $s.q['SYST:DATE?'], $s.q['SYST:TIME?'], $s.q['CONF?'], $s.q['ADCR?'], $s.q['VOLT:DC:NULL?'], $s.q['VOLT:DC:NULL:VAL?'], $s.q['DATA:LOG:STAT?'], $s.q['DATA:LOG:FNAM?'], ($s.errorsBefore -join ' | ')
  if ($s.timeouts.Count) { "no reply: " + ($s.timeouts -join ', ') }
} finally { try { $L.Send('SYST:LOC') } catch { }; $L.Dispose() }
