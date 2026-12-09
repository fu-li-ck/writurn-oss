param([string]$Cache=(Join-Path $env:TEMP 'huiwrite-desktop-runtime'))
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Net.Http
$version='45.5.0';$size=158528093;$digest='20155c8b8aa5b1f575f3757bdf21490e0bac2f19a65a26ce9ba99bcf9f2c69bd'
New-Item -ItemType Directory -Path $Cache -Force | Out-Null
$target=Join-Path $Cache "electron-v$version-win32-x64.zip"
if((Test-Path -LiteralPath $target) -and (Get-Item -LiteralPath $target).Length -eq $size){if((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLower() -eq $digest){$target;exit}}
$parts=Join-Path $Cache ('parts-'+[guid]::NewGuid().ToString('N'));New-Item -ItemType Directory -Path $parts | Out-Null
$prefix=0;$files=@()
if(Test-Path -LiteralPath $target){$prefix=(Get-Item -LiteralPath $target).Length;if($prefix -ge $size){throw '已有下载长度不正确，请使用新的缓存目录'};$first=Join-Path $parts 'prefix';Move-Item -LiteralPath $target -Destination $first;$files+= $first}
$client=[System.Net.Http.HttpClient]::new();$client.Timeout=[TimeSpan]::FromMinutes(30);$jobs=@()
try {
  $chunk=[long][math]::Ceiling(($size-$prefix)/8)
  for($i=0;$i -lt 8;$i++){
    $start=$prefix+$i*$chunk;if($start -ge $size){break};$end=[math]::Min($size-1,$start+$chunk-1)
    $request=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get,"https://github.com/electron/electron/releases/download/v$version/electron-v$version-win32-x64.zip?segment=$start")
    $request.Headers.Range=[System.Net.Http.Headers.RangeHeaderValue]::new($start,$end)
    $jobs+=@{request=$request;responseTask=$client.SendAsync($request,[System.Net.Http.HttpCompletionOption]::ResponseHeadersRead);file=(Join-Path $parts ('chunk-'+$i));start=$start;end=$end}
  }
  foreach($job in $jobs){$r=$job.responseTask.GetAwaiter().GetResult();if([int]$r.StatusCode -ne 206 -or $r.Content.Headers.ContentRange.From -ne $job.start -or $r.Content.Headers.ContentRange.To -ne $job.end){throw '下载服务器未返回要求的文件分段'};$job.response=$r;$job.input=$r.Content.ReadAsStreamAsync().GetAwaiter().GetResult();$job.output=[System.IO.File]::Create($job.file);$job.copy=$job.input.CopyToAsync($job.output);$files+=$job.file}
  foreach($job in $jobs){$job.copy.GetAwaiter().GetResult();$job.output.Dispose();$job.input.Dispose();$job.response.Dispose();$job.request.Dispose()}
} finally {$client.Dispose()}
$output=[System.IO.File]::Create($target)
try{foreach($file in $files){$inputStream=[System.IO.File]::OpenRead($file);try{$inputStream.CopyTo($output)}finally{$inputStream.Dispose()}}}finally{$output.Dispose()}
if((Get-Item -LiteralPath $target).Length -ne $size -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLower() -ne $digest){throw '运行时完整性校验失败'}
$target
