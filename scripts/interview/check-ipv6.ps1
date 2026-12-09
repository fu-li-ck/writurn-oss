param([switch]$TemporaryFirewall, [switch]$NoPause)

$ErrorActionPreference = 'Stop'

if ($TemporaryFirewall) {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        $arguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -TemporaryFirewall'
        try {
            Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -Verb RunAs -ArgumentList $arguments
        } catch {
            Write-Host '未获得管理员确认。可以先运行常规检测。'
            if (-not $NoPause) { $null = Read-Host '按回车退出' }
        }
        return
    }
}

$report = Join-Path $PSScriptRoot '检测结果.txt'
$lines = New-Object 'System.Collections.Generic.List[string]'
$jobs = @()
$rules = @()
$curl = Join-Path $env:SystemRoot 'System32\curl.exe'
$failure = 0

function Report($Text) {
    Write-Host $Text
    $lines.Add($Text)
}

function Invoke-ProbeApi($Method, $Path, $Value) {
    $url = 'https://api.globalping.io/v1/measurements' + $Path
    $options = @('-q', '--noproxy', '*', '--silent', '--fail', '--max-time', '9', $url)
    if ($Method -eq 'POST') {
        $json = $Value | ConvertTo-Json -Depth 6 -Compress
        $response = $json | & $curl @options --header 'Content-Type: application/json' --data-binary '@-'
    } else {
        $response = & $curl @options
    }
    if ($LASTEXITCODE -ne 0) { throw '无法连接 Globalping 探测接口。' }
    return ($response | ConvertFrom-Json)
}

$listenerCode = {
    param($Address, $Port, $Marker)

    $server = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Parse($Address), $Port)
    try {
        $server.Start(8)
        'listening'
        $deadline = [DateTime]::UtcNow.AddSeconds(105)
        while ([DateTime]::UtcNow -lt $deadline) {
            if (-not $server.Pending()) {
                Start-Sleep -Milliseconds 80
                continue
            }
            $incoming = $server.AcceptTcpClient()
            try {
                $incoming.SendTimeout = 1500
                $stream = $incoming.GetStream()
                $headers = New-Object Text.StringBuilder
                $readUntil = [DateTime]::UtcNow.AddMilliseconds(1500)
                $complete = $false
                for ($index = 0; $index -lt 8192; $index++) {
                    $remaining = [int]($readUntil - [DateTime]::UtcNow).TotalMilliseconds
                    if ($remaining -le 0) { break }
                    $incoming.ReceiveTimeout = $remaining
                    $byte = $stream.ReadByte()
                    if ($byte -lt 0) { break }
                    $null = $headers.Append([char]$byte)
                    if ($byte -eq 10 -and $headers.Length -ge 4 -and $headers.ToString($headers.Length - 4, 4) -eq "`r`n`r`n") {
                        $complete = $true
                        break
                    }
                }
                if (-not $complete) { continue }
                $matchesMarker = $headers.ToString().StartsWith(('GET /' + $Marker + ' HTTP/1.'), [StringComparison]::Ordinal)
                $status = if ($matchesMarker) { '200 OK' } else { '404 Not Found' }
                $body = if ($matchesMarker) { $Marker } else { '' }
                $payload = "HTTP/1.1 $status`r`nContent-Type: text/plain`r`nCache-Control: no-store`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n$body"
                $bytes = [Text.Encoding]::ASCII.GetBytes($payload)
                $stream.Write($bytes, 0, $bytes.Length)
            } catch {
                # A visitor may leave before receiving the test response.
            } finally {
                $incoming.Close()
            }
        }
    } finally {
        $server.Stop()
    }
}

try {
    Report ('回写 · 公网 IPv6 直连检测 ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
    $routes = @(Get-NetRoute -AddressFamily IPv6 -DestinationPrefix '::/0' -ErrorAction SilentlyContinue | Sort-Object { $_.RouteMetric + $_.InterfaceMetric })
    $selected = $null
    foreach ($route in $routes) {
        $selected = Get-NetIPAddress -AddressFamily IPv6 -InterfaceIndex $route.InterfaceIndex -AddressState Preferred -ErrorAction SilentlyContinue |
            Where-Object { $_.IPAddress -match '^[23][0-9a-f:]+$' -and -not $_.SkipAsSource } |
            Sort-Object { $_.SuffixOrigin -eq 'Random' } | Select-Object -First 1
        if ($selected) { break }
    }
    if (-not $selected) {
        Report '目前这条网络没有可用的公网 IPv6 地址和默认路由。'
        return
    }
    Report '已发现公网 IPv6。正在让校外节点连接本机临时探测页。'
    if (-not (Test-Path -LiteralPath $curl)) {
        Report '当前 Windows 缺少系统自带的 curl。需要 Windows 10 1803 或更新版本。'
        return
    }
    $marker = 'writurn-' + [Guid]::NewGuid().ToString('N')
    $ports = @(80, 443)

    if ($TemporaryFirewall) {
        $profile = (Get-NetConnectionProfile -InterfaceIndex $selected.InterfaceIndex).NetworkCategory.ToString()
        if ($profile -eq 'DomainAuthenticated') { throw '单位或学校的域网络请由管理员处理入站规则。' }
        $program = (Get-Process -Id $PID).Path
        Report '管理员复测。只在当前网卡和这个 IPv6 地址放行本次 PowerShell 探测。'
    }

    $listening = @()
    foreach ($port in $ports) {
        $job = Start-Job -ScriptBlock $listenerCode -ArgumentList $selected.IPAddress, $port, $marker
        $jobs += $job
        $ready = $false
        $until = [DateTime]::UtcNow.AddSeconds(7)
        while ([DateTime]::UtcNow -lt $until -and $job.State -notin @('Failed','Stopped','Completed')) {
            $state = Receive-Job $job -ErrorAction SilentlyContinue
            if ($state -contains 'listening') {
                $ready = $true
                break
            }
            Start-Sleep -Milliseconds 180
        }
        if (-not $ready) {
            Report ('端口 ' + $port + ' 在本机无法启动，可能已被其他程序使用。')
            continue
        }
        if ($TemporaryFirewall) {
            $rule = 'Writurn IPv6 temporary probe ' + [Guid]::NewGuid().ToString()
            $null = New-NetFirewallRule -Name $rule -DisplayName '回写 IPv6 临时测试' -Direction Inbound -Action Allow -Profile $profile -InterfaceAlias $selected.InterfaceAlias -Program $program -LocalAddress $selected.IPAddress -LocalPort $port -Protocol TCP -EdgeTraversalPolicy Block
            $rules += $rule
        }
        $listening += $port
    }
    if (-not $listening.Count) { return }

    $locations = @(@{country='CN';limit=3}, @{country='HK';limit=1})
    $pending = @{}
    foreach ($port in $listening) {
        try {
            $request = @{
                type='http'
                target=$selected.IPAddress
                locations=$locations
                measurementOptions=@{port=$port;protocol='HTTP';request=@{method='GET';path=('/'+$marker)}}
            }
            $measurement = Invoke-ProbeApi 'POST' '' $request
            $pending[$port] = $measurement.id
        } catch {
            Report ('端口 ' + $port + ' 未能提交外部探测。无法据此判断公网是否可达。')
        }
    }
    $reachable = @()
    $deadline = [DateTime]::UtcNow.AddSeconds(36)
    while ($pending.Count -and [DateTime]::UtcNow -lt $deadline) {
        foreach ($port in @($pending.Keys | Sort-Object)) {
            try {
                $measurement = Invoke-ProbeApi 'GET' ('/'+$pending[$port]) $null
                if ($measurement.status -eq 'in-progress') { continue }
                $pending.Remove($port)
                $confirmed = @($measurement.results | Where-Object { $_.result.statusCode -eq 200 -and ([string]$_.result.rawBody).Trim() -eq $marker })
                $timeouts = @($measurement.results | Where-Object { $_.result.rawOutput -match '(?i)timeout|timed out' })
                if ($confirmed.Count) { $reachable += $port }
                Report ('端口 ' + $port + '  外部节点 ' + @($measurement.results).Count + '，确认直连 ' + $confirmed.Count + '，超时 ' + $timeouts.Count + '。')
                foreach ($node in $measurement.results) {
                    $state = if ($confirmed -contains $node) { '已收到本机探测页' }
                        elseif ($timeouts -contains $node) { '连接超时' }
                        else { '未验证' }
                    Report ('  ' + $node.probe.country + ' ' + $node.probe.city + '  ' + $state)
                }
            } catch {
                # Results can still become available before the overall deadline.
            }
        }
        if ($pending.Count) { Start-Sleep -Seconds 2 }
    }
    if ($pending.Count) { Report '有外部测试未在时限内返回。' }
    if ($reachable -contains 443) {
        Report '结果：443 端口已收到外网请求，可以继续验证域名和 HTTPS。'
    } elseif ($reachable -contains 80) {
        Report '结果：80 端口可以直连。尚需确认 443 能否提供 HTTPS。'
    } else {
        Report '结果：本次未验证到公网直连。封锁位置可能是本机、路由器或宽带线路。'
    }
} catch {
    $failure = 1
    Report '检测中断，无法据此判断公网是否可达。'
} finally {
    if ($jobs.Count) { $jobs | Remove-Job -Force -ErrorAction SilentlyContinue }
    foreach ($rule in $rules) {
        try { Remove-NetFirewallRule -Name $rule } catch {
            $failure = 1
            Report ('请在 Windows 防火墙中删除本次临时规则 ' + $rule)
        }
    }
    if ($rules.Count -and -not $failure) { Report '临时防火墙规则已撤销。' }
    $lines | Set-Content -LiteralPath $report -Encoding UTF8
    Write-Host '已保存检测结果.txt。结果不包含你的公网地址。'
    if (-not $NoPause) { $null = Read-Host '按回车退出' }
}
exit $failure
