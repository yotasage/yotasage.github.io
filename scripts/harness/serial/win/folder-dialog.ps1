# The storage check's native dialogs (research-storage-view 1.2), for Edge started by path with a profile whose path
# holds -marker. fill: the folder dialog ("Select where this site can save changes", #32770) gets -path by WM_SETTEXT
# on its Edit (id 1152) and BM_CLICK on "Select Folder" (id 1). allow: UI Automation presses Edge's own sheet button
# whose name matches -arg. kill: stops every msedge.exe whose command line holds -marker.
param([string]$mode, [string]$path = '', [string]$marker = '', [string]$arg = '^(Allow|Edit files|Save changes|View files)$', [int]$timeoutSec = 15)
$deadline = (Get-Date).AddSeconds($timeoutSec)
function EdgePids { @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($marker) } | ForEach-Object { [int]$_.ProcessId }) }
if ($mode -eq 'kill') { foreach ($p in EdgePids) { try { Stop-Process -Id $p -Force -ErrorAction Stop } catch {} }; 'KILLED'; exit 0 }
if ($mode -eq 'front') {
  Add-Type @"
using System; using System.Runtime.InteropServices;
public class SerialFront { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); }
"@
  foreach ($p in EdgePids) { $pr = Get-Process -Id $p -ErrorAction SilentlyContinue; if ($pr -and $pr.MainWindowHandle -ne [IntPtr]::Zero) { [void][SerialFront]::ShowWindow($pr.MainWindowHandle, 9); [void][SerialFront]::SetForegroundWindow($pr.MainWindowHandle); "FRONT $p"; exit 0 } }
  'NO_WINDOW'; exit 1
}
if ($mode -eq 'fill') {
  Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public class SerialDlg {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public static string Txt(IntPtr h){var s=new StringBuilder(512);GetWindowText(h,s,512);return s.ToString();}
  public static string Cls(IntPtr h){var s=new StringBuilder(256);GetClassName(h,s,256);return s.ToString();}
  public static List<IntPtr> Tops(){var r=new List<IntPtr>();EnumWindows((h,l)=>{if(IsWindowVisible(h)&&Cls(h)=="#32770")r.Add(h);return true;},IntPtr.Zero);return r;}
  public static List<IntPtr> Kids(IntPtr p){var r=new List<IntPtr>();EnumChildWindows(p,(h,l)=>{r.Add(h);return true;},IntPtr.Zero);return r;}
}
"@
  $title = 'Select where this site can save changes'
  $dlg = [IntPtr]::Zero
  while ($dlg -eq [IntPtr]::Zero -and (Get-Date) -lt $deadline) { foreach ($h in [SerialDlg]::Tops()) { if ([SerialDlg]::Txt($h) -eq $title) { $dlg = $h } }; if ($dlg -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 250 } }
  if ($dlg -eq [IntPtr]::Zero) { 'NO_DIALOG'; exit 1 }
  Start-Sleep -Milliseconds 800
  $edit = $null; $first = $null; $ok = $null
  foreach ($k in [SerialDlg]::Kids($dlg)) { $c = [SerialDlg]::Cls($k); $id = [SerialDlg]::GetDlgCtrlID($k); if ($c -eq 'Edit') { if ($id -eq 1152) { $edit = $k }; if (-not $first) { $first = $k } }; if ($c -eq 'Button' -and $id -eq 1) { $ok = $k } }
  if (-not $edit) { $edit = $first }
  if (-not $edit -or -not $ok) { 'NO_CONTROLS'; exit 1 }
  [void][SerialDlg]::SendMessage($edit, 0x000C, [IntPtr]::Zero, $path)
  Start-Sleep -Milliseconds 300
  [void][SerialDlg]::SendMessage($ok, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 800
  foreach ($h in [SerialDlg]::Tops()) { if ([SerialDlg]::Txt($h) -eq $title) { 'STILL_OPEN'; exit 1 } }
  'FILLED'; exit 0
}
if ($mode -eq 'allow') {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]
  $btn = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
  while ((Get-Date) -lt $deadline) {
    $pids = EdgePids
    foreach ($w in $AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
      if ($pids -notcontains $w.Current.ProcessId) { continue }
      foreach ($b in $w.FindAll($TS::Descendants, $btn)) { if ($b.Current.Name -match $arg) { "CLICKED '$($b.Current.Name)'"; $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); exit 0 } }
    }
    Start-Sleep -Milliseconds 300
  }
  $seen = @(); $pids = EdgePids
  foreach ($w in $AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) { if ($pids -notcontains $w.Current.ProcessId) { continue }; $seen += "[$($w.Current.Name)]"; foreach ($b in $w.FindAll($TS::Descendants, $btn)) { if ($b.Current.Name) { $seen += $b.Current.Name } } }
  "NO_BUTTON seen: $(($seen | Select-Object -First 90) -join ' | ')"; exit 1
}
'UNKNOWN_MODE'; exit 2
