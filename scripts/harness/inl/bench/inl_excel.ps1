# INL and DNL of an HMC8012 DAC staircase log in an Excel workbook built with formulas, as an engineer would set it up
# by hand (L15 benchmark): paste the readings, add helper columns, AVERAGEIFS per code, INL and DNL on the terminal line.
# Usage: powershell -NoProfile -File inl_excel.ps1 A0.CSV [B0.CSV]   (two files: also the differential A - B)
# Runs its own hidden Excel and opens only its own new workbook, never saved; stops only the Excel process it started.
param([Parameter(Mandatory)][string]$A, [string]$B)
$ErrorActionPreference = 'Stop'
$inv = [Globalization.CultureInfo]::InvariantCulture
$before = @(Get-Process EXCEL -ErrorAction SilentlyContinue | ForEach-Object Id)
$xl = New-Object -ComObject Excel.Application
$mine = @(Get-Process EXCEL -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | ForEach-Object Id)
$t = [Diagnostics.Stopwatch]::StartNew()
try {
  $xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.ScreenUpdating = $false
  $wb = $xl.Workbooks.Add()
  $xl.Calculation = -4135   # manual while the sheets are built

  function Add-Log([string]$name, [string]$path) {
    # Sheet "<name> data": the readings as pasted (value, flag), then the helper columns.
    $all = [IO.File]::ReadAllLines($path); $n = $all.Count - 21
    while ($all[20 + $n] -eq '') { $n-- }
    $rows = $all[21..(20 + $n)]; $r = $n + 1
    $arr = New-Object 'object[,]' $n, 2
    for ($i = 0; $i -lt $n; $i++) { $f = $rows[$i].Split(';'); $arr[$i, 0] = [double]::Parse($f[0], $inv); $arr[$i, 1] = $f[1].Trim() }
    $d = $wb.Worksheets.Add(); $d.Name = "$name data"
    $d.Range('A1:G1').Value2 = [object[]]@('V', 'Flag', 'Step', 'From start', 'To end', 'Settled', 'Code')
    $d.Range("A2:B$r").Value2 = $arr
    $d.Range('C2').Value2 = 1; $d.Range("C3:C$r").Formula = '=IF(ABS(A3-A2)>0.02,1,0)'       # a step: > 20 mV
    $d.Range('D2').Value2 = 1; $d.Range("D3:D$r").Formula = '=IF(C3=1,1,D2+1)'
    $d.Range("E$r").Value2 = 1; $d.Range("E2:E$($r - 1)").Formula = '=IF(C3=1,1,E3+1)'
    $d.Range("F2:F$r").Formula = '=AND(B2="",D2>1,E2>1,D2+E2-1>=7)'   # unflagged, not at an edge, 5 left
    $d.Range('I1').Formula = '=MIN(A:A)'; $d.Range('I2').Formula = '=MAX(A:A)'; $d.Range('I3').Value2 = 64
    $d.Range('I4').Formula = '=(I2-I1)/(I3-1)'
    $d.Range("G2:G$r").Formula = '=IF(F2,ROUND((A2-$I$1)/$I$4,0),"")'
    # Sheet "<name>": one row per code.
    $s = $wb.Worksheets.Add(); $s.Name = $name
    $s.Range('A1:E1').Value2 = [object[]]@('Code', 'Level V', 'Readings', 'INL', 'DNL')
    $s.Range('A2:A65').Formula = '=ROW()-2'
    $s.Range('B2:B65').Formula = "=AVERAGEIFS('$name data'!A:A,'$name data'!G:G,A2)"
    $s.Range('C2:C65').Formula = "=COUNTIFS('$name data'!G:G,A2)"
    Set-Lines $s
  }
  function Set-Lines($s) {
    $s.Range('G1').Value2 = 'LSB'; $s.Range('H1').Formula = '=(B65-B2)/63'               # terminal (end-point) line
    $s.Range('D2:D65').Formula = '=(B2-$B$2)/$H$1-A2'
    $s.Range('E3:E65').Formula = '=(B3-B2)/$H$1-1'
    $s.Range('G2').Value2 = 'max |DNL|'; $s.Range('H2').Formula = '=INDEX(E3:E65,MATCH(MAX(INDEX(ABS(E3:E65),0)),INDEX(ABS(E3:E65),0),0))'
    $s.Range('I2').Formula = '=INDEX(A3:A65,MATCH(MAX(INDEX(ABS(E3:E65),0)),INDEX(ABS(E3:E65),0),0))'
    $s.Range('G3').Value2 = 'max |INL|'; $s.Range('H3').Formula = '=INDEX(D2:D65,MATCH(MAX(INDEX(ABS(D2:D65),0)),INDEX(ABS(D2:D65),0),0))'
    $s.Range('I3').Formula = '=INDEX(A2:A65,MATCH(MAX(INDEX(ABS(D2:D65),0)),INDEX(ABS(D2:D65),0),0))'
  }
  function Show($s, [string]$name) {
    $v = $s.Range('A2:E65').Value2
    $f = { param($x) if ($null -eq $x -or $x -is [int]) { 'nan' } else { ([double]$x).ToString('F6', $inv) } }
    "== $name"
    '64 codes, LSB {0} mV' -f (1e3 * $s.Range('H1').Value2).ToString('F4', $inv)
    'max |DNL| {0} LSB at code {1}' -f ([double]$s.Range('H2').Value2).ToString('+0.0000;-0.0000', $inv), $s.Range('I2').Value2
    'max |INL| {0} LSB at code {1}' -f ([double]$s.Range('H3').Value2).ToString('+0.0000;-0.0000', $inv), $s.Range('I3').Value2
    'code INL DNL'
    for ($i = 1; $i -le 64; $i++) { '{0} {1} {2}' -f ($i - 1), (& $f $v[$i, 4]), (& $f $v[$i, 5]) }
  }

  Add-Log 'A' $A
  if ($B) {
    Add-Log 'B' $B
    $s = $wb.Worksheets.Add(); $s.Name = 'A-B'
    $s.Range('A1:B1').Value2 = [object[]]@('Code', 'Level V')
    $s.Range('A2:A65').Formula = '=ROW()-2'
    $s.Range('B2:B65').Formula = '=INDEX(A!$B$2:$B$65,A2+1)-INDEX(B!$B$2:$B$65,64-A2)'   # B at code 63-k
    Set-Lines $s
  }
  $xl.CalculateFull()
  Show $wb.Worksheets.Item('A') 'A'
  if ($B) { Show $wb.Worksheets.Item('B') 'B'; Show $wb.Worksheets.Item('A-B') 'A-B' }
  '# work {0} s' -f $t.Elapsed.TotalSeconds.ToString('F3', $inv)
} finally {
  if ($wb) { $wb.Close($false) }
  $xl.Quit()
  [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($xl)
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  Start-Sleep -Milliseconds 500
  foreach ($id in $mine) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
}
