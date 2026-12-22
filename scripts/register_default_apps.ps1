<#
.SYNOPSIS
    AuraLook Windows 默认应用可选注册脚本（仅 HKCU，安全非侵入式）

.DESCRIPTION
    在当前用户注册表 (HKCU) 中将 AuraLook 注册为 Windows「打开方式」和「设置 -> 默认应用」的可选程序。
    绝不修改 HKLM，绝不篡改 UserChoice，绝不强制劫持任何已关联软件。
    使用 -Unregister 可随时干净移除。
#>

[CmdletBinding()]
param(
    [string]$ExePath = "",
    [switch]$Unregister
)

$ErrorActionPreference = "Stop"

$ProgId            = "AuraLook.Media"
$AppName           = "AuraLook"
$ExeName           = "auralook.exe"
$CapabilitiesKey   = "HKCU:\Software\AuraLook\Capabilities"
$FileAssocKey      = "HKCU:\Software\AuraLook\Capabilities\FileAssociations"
$RegisteredAppsKey = "HKCU:\Software\RegisteredApplications"
$ProgIdKey         = "HKCU:\Software\Classes\$ProgId"
$ApplicationsKey   = "HKCU:\Software\Classes\Applications\$ExeName"
$AppCommandKey     = "$ApplicationsKey\shell\open\command"

$Extensions = @(
    "jpg", "jpeg", "jfif", "png", "webp", "gif", "bmp", "avif",
    "mp4", "m4v", "webm", "mov", "mkv", "avi",
    "mp3", "wav", "flac", "m4a", "ogg", "aac"
)

function Ensure-Key([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        New-Item -Path $Path -Force | Out-Null
    }
}

function Set-KeyDefault([string]$Path, [string]$Value) {
    Ensure-Key $Path
    Set-ItemProperty -LiteralPath $Path -Name "(default)" -Value $Value -Force
}

function Set-KeyString([string]$Path, [string]$Name, [string]$Value) {
    Ensure-Key $Path
    New-ItemProperty -LiteralPath $Path -Name $Name -Value $Value -PropertyType String -Force | Out-Null
}

function Remove-KeyIfExists([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        Remove-Item -LiteralPath $Path -Recurse -Force
        return $true
    }
    return $false
}

if ([string]::IsNullOrWhiteSpace($ExePath)) {
    $scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
    $projectRoot = Split-Path -Parent $scriptDir
    $ExePath = Join-Path $projectRoot "src-tauri\target\release\$ExeName"
}

if ($Unregister) {
    Write-Host "[信息] 开始移除 AuraLook 的 HKCU 注册项..." -ForegroundColor Cyan
    $removed = 0
    if (Remove-KeyIfExists $ProgIdKey) { $removed++ }
    if (Remove-KeyIfExists $ApplicationsKey) { $removed++ }
    if (Remove-KeyIfExists "HKCU:\Software\AuraLook") { $removed++ }
    if (Test-Path -LiteralPath $RegisteredAppsKey) {
        $existing = Get-ItemProperty -LiteralPath $RegisteredAppsKey -Name $AppName -ErrorAction SilentlyContinue
        if ($null -ne $existing) {
            Remove-ItemProperty -LiteralPath $RegisteredAppsKey -Name $AppName -Force
            $removed++
        }
    }
    Write-Host "[成功] 卸载完成，共移除 $removed 项。" -ForegroundColor Green
    return
}

$ExePath = [System.IO.Path]::GetFullPath($ExePath)
if (-not (Test-Path -LiteralPath $ExePath)) {
    Write-Host "[警告] 未找到可执行文件：$ExePath（请先完成 Release 编译，或通过 -ExePath 指定路径）" -ForegroundColor Yellow
}

$quotedExe = "`"$ExePath`""

# 1. ProgID
Ensure-Key $ProgIdKey
Set-KeyDefault $ProgIdKey "AuraLook 媒体文件"
Set-KeyString  $ProgIdKey "FriendlyTypeName" "AuraLook 媒体文件"
Set-KeyDefault "$ProgIdKey\DefaultIcon" "$quotedExe,0"
Set-KeyDefault "$ProgIdKey\shell\open\command" "$quotedExe `"%1`""

# 2. Capabilities & Supported Extensions
Ensure-Key $CapabilitiesKey
Set-KeyString $CapabilitiesKey "ApplicationName" $AppName
Set-KeyString $CapabilitiesKey "ApplicationDescription" "AuraLook — macOS 风格无框毛玻璃媒体预览与瀑布流图库"
Ensure-Key $FileAssocKey
foreach ($ext in $Extensions) {
    Set-KeyString $FileAssocKey ".$ext" $ProgId
}

# 3. RegisteredApplications
Ensure-Key $RegisteredAppsKey
Set-KeyString $RegisteredAppsKey $AppName "Software\AuraLook\Capabilities"

# 4. Applications (Open With menu)
Ensure-Key $ApplicationsKey
Set-KeyString $ApplicationsKey "FriendlyAppName" $AppName
Set-KeyDefault $AppCommandKey "$quotedExe `"%1`""

Write-Host "[成功] AuraLook 已注册为 Windows 可选打开方式（仅 HKCU，不强绑任何格式）。" -ForegroundColor Green
Write-Host "[提示] 你现在可以随时在「右键 -> 打开方式」或「Windows 设置 -> 应用 -> 默认应用」中按个人喜好自由选择 AuraLook。" -ForegroundColor Cyan
