<#
.SYNOPSIS
    一键启动或构建 AuraLook（自动配置 Cargo 与 MinGW 工具链路径）
.PARAMETER Mode
    dev = 开发模式热重载；build = 构建独立 Release 可执行文件；run = 直接运行已编译的 Release 程序
#>
param(
    [ValidateSet("dev", "build", "run")]
    [string]$Mode = "run"
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$mingwBin = (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\BrechtSanders.WinLibs*" -Recurse -Filter "dlltool.exe" -ErrorAction SilentlyContinue | Select-Object -First 1).DirectoryName

if ($mingwBin) {
    $env:PATH = "$cargoBin;$mingwBin;$env:PATH"
} else {
    $env:PATH = "$cargoBin;$env:PATH"
}

Set-Location $projectRoot

switch ($Mode) {
    "dev" {
        npm.cmd run tauri dev
    }
    "build" {
        npm.cmd run build
        Set-Location (Join-Path $projectRoot "src-tauri")
        cargo build --release --features custom-protocol
        Write-Host "[完成] Release 可执行文件位于: $(Join-Path $projectRoot 'src-tauri\target\release\auralook.exe')" -ForegroundColor Green
    }
    "run" {
        $releaseExe = Join-Path $projectRoot "src-tauri\target\release\auralook.exe"
        $debugExe = Join-Path $projectRoot "src-tauri\target\debug\auralook.exe"
        if (Test-Path $releaseExe) {
            Start-Process $releaseExe
        } elseif (Test-Path $debugExe) {
            Start-Process $debugExe
        } else {
            Write-Host "[提示] 尚未编译，正在先构建前端并编译 Release 版本..." -ForegroundColor Yellow
            npm.cmd run build
            Set-Location (Join-Path $projectRoot "src-tauri")
            cargo build --release --features custom-protocol
            Start-Process $releaseExe
        }
    }
}
