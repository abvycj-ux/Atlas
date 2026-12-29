param([long]$Window,[string]$File)
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class AtlasSnapshot {
[DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr dc, uint flags);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
public struct Rect { public int l,t,r,b; }
}
'@
[AtlasSnapshot]::SetThreadDpiAwarenessContext([IntPtr](-4)) | Out-Null
$rect=New-Object AtlasSnapshot+Rect
[AtlasSnapshot]::GetWindowRect([IntPtr]$Window,[ref]$rect) | Out-Null
$bmp=New-Object System.Drawing.Bitmap(($rect.r-$rect.l),($rect.b-$rect.t))
$g=[System.Drawing.Graphics]::FromImage($bmp)
$dc=$g.GetHdc()
try { [AtlasSnapshot]::PrintWindow([IntPtr]$Window,$dc,2) | Out-Null }finally{ $g.ReleaseHdc($dc) }
$bmp.Save($File,[System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
