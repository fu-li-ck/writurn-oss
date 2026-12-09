param([Parameter(Mandatory=$true)][string]$Executable,[Parameter(Mandatory=$true)][string]$Icon)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HuiwriteResources {
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] public static extern IntPtr BeginUpdateResource(string path,bool deleteExisting);
  [DllImport("kernel32.dll",SetLastError=true)] public static extern bool UpdateResource(IntPtr handle,IntPtr type,IntPtr name,ushort language,byte[] data,uint size);
  [DllImport("kernel32.dll",SetLastError=true)] public static extern bool EndUpdateResource(IntPtr handle,bool discard);
}
'@
$bytes=[IO.File]::ReadAllBytes($Icon);$count=[BitConverter]::ToUInt16($bytes,4)
$group=New-Object byte[] (6+14*$count);[Array]::Copy($bytes,0,$group,0,6)
$handle=[HuiwriteResources]::BeginUpdateResource($Executable,$false);if($handle -eq [IntPtr]::Zero){throw '无法更新应用图标'}
$ok=$false
try {
  for($i=0;$i -lt $count;$i++){
    $offset=6+16*$i;$length=[BitConverter]::ToUInt32($bytes,$offset+8);$start=[BitConverter]::ToUInt32($bytes,$offset+12);$image=New-Object byte[] $length;[Array]::Copy($bytes,$start,$image,0,$length)
    if(-not [HuiwriteResources]::UpdateResource($handle,[IntPtr]3,[IntPtr]($i+1),1033,$image,$length)){throw '应用图标写入失败'}
    [Array]::Copy($bytes,$offset,$group,(6+14*$i),12);[Array]::Copy([BitConverter]::GetBytes([uint16]($i+1)),0,$group,(18+14*$i),2)
  }
  if(-not [HuiwriteResources]::UpdateResource($handle,[IntPtr]14,[IntPtr]1,1033,$group,$group.Length)){throw '应用图标组写入失败'};$ok=$true
} finally {if(-not [HuiwriteResources]::EndUpdateResource($handle,(-not $ok))){throw '应用图标更新未完成'}}
