#define MyAppName "Amac View"
#define MyAppVersion "1.1.0"
#define MyAppExeName "Amac View.exe"
#define MyAppPublisher "Ainyus"

[Setup]
AppId={{B6E9A84C-7C12-4A9E-9A51-4F8C3D2E1099}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\release\dist
OutputBaseFilename=AmacView_v1.1.0_Windows_Setup
SetupIconFile=..\src-tauri\icons\icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=force

[Languages]
Name: "zhcn"; MessagesFile: "compiler:Default.isl"

[Messages]
SetupAppTitle=安装 - {#MyAppName}
SetupWindowTitle=安装 - {#MyAppName} {#MyAppVersion}
WelcomeLabel1=欢迎使用 {#MyAppName} 安装向导
WelcomeLabel2=本向导将在你的电脑上安装 {#MyAppName} {#MyAppVersion} (by {#MyAppPublisher})。%n%n核心特性：%n• 资源管理器/桌面按空格，全格式无框毛玻璃悬浮预览（图片全格式/视频/音频/TXT/Markdown/PDF/Word/文件夹）%n• 方向键切图收回精准同步桌面与文件夹选框%n• 自适应取色极简看图 + 仿 Eagle 瀑布流图库 + 内置 FFmpeg 逐帧拉片
ButtonNext=下一步(&N) >
ButtonBack=< 上一步(&B)
ButtonCancel=取消
ButtonInstall=立即安装(&I)
ButtonFinish=完成(&F)
ButtonBrowse=浏览(&R)...
WizardSelectDir=选择安装位置
SelectDirDesc=你想将 {#MyAppName} 安装到哪里？
SelectDirLabel3=安装程序将把 {#MyAppName} 安装到以下文件夹。
SelectDirBrowseLabel=点击「下一步」继续；如需更换目录，请点击「浏览」。
WizardSelectTasks=选择附加任务
SelectTasksDesc=你希望在安装时一并配置哪些选项？
SelectTasksLabel2=勾选希望在安装 {#MyAppName} 时执行的附加选项，然后点击「下一步」：
WizardReady=准备安装
ReadyLabel1=安装程序已准备好将 {#MyAppName} 安装到你的电脑。
ReadyLabel2a=点击「立即安装」开始安装，或点击「上一步」检查/修改设置。
WizardInstalling=正在安装
InstallingLabel=正在解压并配置 {#MyAppName}，请稍候…
FinishedHeadingLabel={#MyAppName} 安装完成
FinishedLabelNoIcons={#MyAppName} 已成功安装到你的电脑。
FinishedLabel={#MyAppName} 已成功安装到你的电脑。现在可以直接启动，并在资源管理器选中文件按空格体验无框毛玻璃悬浮预览。
ClickFinish=点击「完成」退出安装向导。
ExitSetupTitle=退出安装
ExitSetupMessage=安装尚未完成，确定要现在退出吗？

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "快捷方式："
Name: "autostart"; Description: "开机静默启动到系统托盘（不弹窗口，随时在资源管理器按空格预览）"; GroupDescription: "系统集成："
Name: "openwith"; Description: "注册为 Windows「打开方式 / 默认应用」可选程序（不强绑任何格式）"; GroupDescription: "系统集成："

[Files]
Source: "..\release\Amac View\Amac View.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\release\Amac View\WebView2Loader.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\release\Amac View\ffmpeg.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\release\Amac View\ffprobe.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\release\Amac View\使用说明.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "AmacView"; ValueData: """{app}\{#MyAppExeName}"" --silent"; Flags: uninsdeletevalue; Tasks: autostart

Root: HKCU; Subkey: "Software\Classes\AmacView.Media"; ValueType: string; ValueName: ""; ValueData: "{#MyAppName} 媒体文件"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\Classes\AmacView.Media\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"",0"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\Classes\AmacView.Media\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" ""%1"""; Flags: uninsdeletekey; Tasks: openwith

Root: HKCU; Subkey: "Software\Classes\Applications\{#MyAppExeName}"; ValueType: string; ValueName: "FriendlyAppName"; ValueData: "{#MyAppName}"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\Classes\Applications\{#MyAppExeName}\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" ""%1"""; Flags: uninsdeletekey; Tasks: openwith

Root: HKCU; Subkey: "Software\AmacView\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "{#MyAppName}"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "{#MyAppName} (by Ainyus) — 无框毛玻璃快速预览与瀑布流图库"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".jpg"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".jpeg"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".png"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".webp"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".gif"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".bmp"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".avif"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".mp4"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".webm"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".mov"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".mkv"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".avi"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".mp3"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".wav"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".flac"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".m4a"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith
Root: HKCU; Subkey: "Software\AmacView\Capabilities\FileAssociations"; ValueType: string; ValueName: ".ogg"; ValueData: "AmacView.Media"; Flags: uninsdeletekey; Tasks: openwith

Root: HKCU; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "AmacView"; ValueData: "Software\AmacView\Capabilities"; Flags: uninsdeletevalue; Tasks: openwith

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "立即启动 {#MyAppName}"; Flags: nowait postinstall skipifsilent
