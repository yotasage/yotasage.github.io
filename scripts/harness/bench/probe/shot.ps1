# One screenshot of an HMC8012 or HMC8042 over its USB VCP port: HCOP:DATA? in the format the instrument is set to
# (BMP by default; nothing is set), saved as <Out>\<Name>.bmp and .png, then SYST:LOC gives the keys back.
# For pictures of the instrument's own menus (BL554): the owner presses the keys, this takes the screen.
#   powershell -File shot.ps1 -Com COM14 -Name sensor-menu -Out <folder>
param([Parameter(Mandatory)][string]$Com, [Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'ScpiLink.cs')
Add-Type -AssemblyName System.Drawing
New-Item -ItemType Directory -Force $Out | Out-Null
$L = [ScpiLink]::Com($Com)
try {
  [void]$L.Drain(200)
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $L.Send('HCOP:DATA?')
  $b = $L.ReadBlock(15000)
  if ($null -eq $b) { throw "no picture from $Com" }
  $bmp = Join-Path $Out "$Name.bmp"
  [IO.File]::WriteAllBytes($bmp, $b)
  $img = [Drawing.Image]::FromFile($bmp)
  try { $img.Save((Join-Path $Out "$Name.png"), [Drawing.Imaging.ImageFormat]::Png); $size = "$($img.Width)x$($img.Height)" } finally { $img.Dispose() }
  "{0}: {1} B, {2}, in {3} ms" -f $Name, $b.Length, $size, $sw.ElapsedMilliseconds
} finally { try { $L.Send('SYST:LOC') } catch { }; $L.Dispose() }
