# Shared by the HMC8042 probes: reading the whole state (the backup) and writing back what can be written.
# Dot-source after Add-Type of ScpiLink.cs.

$Hmc8042Global = @('*IDN?', 'SYST:VERS?', 'INST:NSEL?', 'INST?', 'OUTP:MAST?', 'SEQ?', 'SEQ:TRIG?', 'TRIG:SLOP?',
  'LOG?', 'LOG:FNAM?', 'LOG:FORM?', 'LOG:MODE?', 'LOG:TIME?', 'LOG:COUN?', 'LOG:INT?', 'LOG:TRIG?',
  'HCOP:FORM?', 'HCOP:SIZE:X?', 'HCOP:SIZE:Y?', 'SYST:BEEP:STAT?', '*ESE?', '*SRE?', '*STB?',
  'STAT:QUES?', 'STAT:QUES:COND?', 'STAT:QUES:ENAB?', 'STAT:OPER?', 'STAT:OPER:COND?', 'STAT:OPER:ENAB?',
  'STAT:QUES:INST?', 'STAT:QUES:INST:ISUM1:COND?', 'STAT:QUES:INST:ISUM2:COND?')
$Hmc8042Channel = @('VOLT?', 'CURR?', 'VOLT:STEP?', 'CURR:STEP?', 'APPL?', 'OUTP:CHAN?', 'OUTP?',
  'MEAS:VOLT?', 'MEAS:CURR?', 'MEAS:POW?', 'MEAS:ENER:STAT?', 'MEAS:ENER?',
  'FUSE?', 'FUSE:DEL?', 'FUSE:TRIP?',
  'VOLT:PROT?', 'VOLT:PROT:LEV?', 'VOLT:PROT:MODE?', 'VOLT:PROT:TRIP?',
  'POW:PROT?', 'POW:PROT:LEV?', 'POW:PROT:TRIP?',
  'ARB?', 'ARB:REP?', 'ARB:ENDP?', 'ARB:BEH:END?', 'ARB:TRIG?', 'ARB:TRIG:MODE?', 'ARB:FNAM?', 'ARB:DATA?',
  'VOLT:AINP?', 'VOLT:AINP:INP?', 'VOLT:AINP:MODE?', 'VOLT:AINP:THR?', 'VOLT:RAMP?', 'VOLT:RAMP:DUR?',
  'SEQ:CHAN?', 'SEQ:DEL?', 'LOG:CHAN?')

function Invoke-ScpiQuery($L, [string]$c, [int]$to) {
  $L.Send($c); $r = $L.ReadLine($to)
  if ($null -eq $r) { [void]$L.Drain(300) }
  return $r
}
function Read-ScpiErrors($L) {
  $all = @(); for ($i = 0; $i -lt 30; $i++) { $e = Invoke-ScpiQuery $L 'SYST:ERR?' 2000; if ($null -eq $e -or $e.StartsWith('0,')) { break }; $all += $e }
  return , $all
}
function Get-Hmc8042State($L, [int]$to = 1500) {
  $s = [ordered]@{ time = (Get-Date -Format o); idn = $null; errorsBefore = @(); global = [ordered]@{}; channels = [ordered]@{}; timeouts = @(); errorsAfter = @() }
  $s.idn = Invoke-ScpiQuery $L '*IDN?' 3000
  $s.errorsBefore = Read-ScpiErrors $L
  foreach ($c in $Hmc8042Global) { $r = Invoke-ScpiQuery $L $c $to; $s.global[$c] = $r; if ($null -eq $r) { $s.timeouts += $c } }
  $sel = $s.global['INST:NSEL?']
  foreach ($ch in 1, 2) {
    $L.Send("INST:NSEL $ch"); $m = [ordered]@{}
    foreach ($c in $Hmc8042Channel + "FUSE:LINK? $(3 - $ch)") { $r = Invoke-ScpiQuery $L $c $to; $m[$c] = $r; if ($null -eq $r) { $s.timeouts += "CH$ch $c" } }
    $s.channels["$ch"] = $m
  }
  if ($sel -match '^[12]$') { $L.Send("INST:NSEL $sel") }
  $s.errorsAfter = Read-ScpiErrors $L
  return $s
}

# Writes back every setting of a state from Get-Hmc8042State that the tests may change, in a safe order: master
# off and both channels disarmed first, values, then each channel's armed state as saved. It never switches the
# master output on: a saved master ON is reported and left off.
function Restore-Hmc8042($L, $s) {
  $notes = @()
  $send = { param($c) $L.Send($c); [void](Invoke-ScpiQuery $L '*OPC?' 4000) }
  & $send 'OUTP:MAST OFF'
  foreach ($ch in 1, 2) { & $send "INST:NSEL $ch"; & $send 'OUTP:CHAN OFF'; & $send 'ARB OFF'; & $send 'VOLT:PROT:CLE'; & $send 'POW:PROT:CLE' }
  foreach ($ch in 1, 2) {
    $c = $s.channels["$ch"]; $o = 3 - $ch
    & $send "INST:NSEL $ch"
    foreach ($k in 'VOLT', 'CURR', 'VOLT:STEP', 'CURR:STEP', 'FUSE:DEL', 'VOLT:PROT:LEV', 'VOLT:PROT:MODE', 'POW:PROT:LEV',
      'ARB:REP', 'ARB:ENDP', 'ARB:BEH:END', 'ARB:TRIG:MODE', 'VOLT:AINP:INP', 'VOLT:AINP:MODE', 'VOLT:AINP:THR', 'VOLT:RAMP:DUR', 'SEQ:DEL') {
      $v = $c["${k}?"]; if ($null -ne $v) { & $send "$k $v" }
    }
    foreach ($k in 'FUSE', 'VOLT:PROT', 'POW:PROT', 'ARB:TRIG', 'VOLT:AINP', 'VOLT:RAMP', 'SEQ:CHAN', 'LOG:CHAN', 'MEAS:ENER:STAT') {
      $v = $c["${k}?"]; if ($null -ne $v) { & $send "$k $v" }
    }
    if ($c["FUSE:LINK? $o"] -eq '0') { & $send "FUSE:UNL $o" } elseif ($c["FUSE:LINK? $o"] -eq '1') { & $send "FUSE:LINK $o" }
  }
  $g = $s.global
  foreach ($k in 'SEQ', 'SEQ:TRIG', 'TRIG:SLOP', 'LOG:FORM', 'LOG:MODE', 'LOG:TIME', 'LOG:COUN', 'LOG:INT', 'LOG:TRIG', 'HCOP:FORM', 'SYST:BEEP:STAT', '*ESE', '*SRE') {
    $v = $g["${k}?"]; if ($null -ne $v) { & $send "$k $v" }
  }
  if ($g['LOG:FNAM?'] -match '^"([^"]*)",\s*(\w+)$') { & $send ('LOG:FNAM "{0}",{1}' -f $Matches[1], $Matches[2]) }
  foreach ($ch in 1, 2) { & $send "INST:NSEL $ch"; & $send ("OUTP:CHAN {0}" -f $s.channels["$ch"]['OUTP:CHAN?']) }
  if ($g['OUTP:MAST?'] -eq '1') { $notes += 'saved master was ON: left OFF on purpose' }
  & $send ("INST:NSEL {0}" -f $g['INST:NSEL?'])
  # the master output must be off at the end, whatever switched it on meanwhile (a test, the front panel)
  if ((Invoke-ScpiQuery $L 'OUTP:MAST?' 2000) -ne '0') { & $send 'OUTP:MAST OFF'; $notes += 'master was ON during the restore: switched OFF' }
  return , $notes
}

# Lists the differences between two states, leaving out readings that change by themselves.
function Compare-Hmc8042($a, $b) {
  $skip = '^(\*STB\?|STAT:|MEAS:VOLT\?|MEAS:CURR\?|MEAS:POW\?|MEAS:ENER\?)'
  $d = @()
  foreach ($k in $a.global.Keys) { if ($k -notmatch $skip -and "$($a.global[$k])" -ne "$($b.global[$k])") { $d += "$k : $($a.global[$k]) -> $($b.global[$k])" } }
  foreach ($ch in '1', '2') { foreach ($k in $a.channels[$ch].Keys) { if ($k -notmatch $skip -and "$($a.channels[$ch][$k])" -ne "$($b.channels[$ch][$k])") { $v1 = "$($a.channels[$ch][$k])"; $v2 = "$($b.channels[$ch][$k])"; if ($v1.Length -gt 60) { $v1 = $v1.Substring(0, 60) + '…' }; if ($v2.Length -gt 60) { $v2 = $v2.Substring(0, 60) + '…' }; $d += "CH$ch $k : $v1 -> $v2" } } }
  return , $d
}
