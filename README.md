<div align="center">

<img src="docs/icon.png" width="108" height="108" alt="Amac View" />

# Amac View

**Windows 端 macOS 级无框毛玻璃空格快速预览（Quick Look） + 仿 Eagle 瀑布流图库**

*Designed & Released by **Ainyus***

<p>
  <a href="https://github.com/jys2277869464/amac-view/releases/latest">
    <img src="https://img.shields.io/badge/Download-v1.1.0_Windows-111111?style=for-the-badge&logo=windows11&logoColor=white" alt="Download v1.1.0" />
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows_10_%2F_11_(x64)-2B2D38?style=for-the-badge" alt="Platform" />
  <img src="https://img.shields.io/badge/Stack-Tauri_v2_%2B_Rust_%2B_React-E63E26?style=for-the-badge" alt="Tech Stack" />
  <img src="https://img.shields.io/badge/RAM-~45MB_常驻-2E7D32?style=for-the-badge" alt="Lightweight" />
</p>

[⬇️ 立即下载 v1.1.0 安装包（推荐）](https://github.com/jys2277869464/amac-view/releases/download/v1.1.0/AmacView_v1.1.0_Windows_Setup.exe) · [📦 v1.1.0 绿色免安装版 (.zip)](https://github.com/jys2277869464/amac-view/releases/download/v1.1.0/AmacView_v1.1.0_Windows_Portable.zip) · [📋 查看全部发布版本](https://github.com/jys2277869464/amac-view/releases)

</div>

---

## ✨ 实机功能演示

### 1. 资源管理器空格秒开（无框毛玻璃悬浮预览）
> 在 Windows 桌面或任意文件夹（支持 Win11 多标签页精准识别）选中图片、视频或音频，按 **`Space`** 毫秒级弹出无边框悬浮预览；四周保留带微虚化的真实桌面，支持鼠标滚轮自由放大缩小、方向键严格同步当前文件夹真实排序翻页；再按 **`Space`** 或**鼠标右键**瞬间收回。

<div align="center">
  <img src="docs/demo-quicklook.gif" width="840" alt="Amac View Quick Look 空格无框毛玻璃悬浮预览演示" />
</div>

### 2. 仿 Eagle 瀑布流图库 ↔ 沉浸看图 & 视频精确逐帧拉片
> 双击打开或从悬浮预览一键进入 **Eagle / Pinterest 风格虚拟化瀑布流**；支持 Rust 多线程缩略图磁盘缓存、`Ctrl + 滚轮` 实时调密度、时间线分组、视频悬停静音预览、顶部自适应取色微顶栏，以及基于内置 **FFmpeg / FFprobe** 的真实帧率精确逐帧拉片。

<div align="center">
  <img src="docs/demo-masonry.gif" width="840" alt="Amac View Eagle 风格瀑布流与沉浸查看视频拉片演示" />
</div>

---

## ⬇️ 快速下载与安装

前往 [**Releases v1.1.0 页面**](https://github.com/jys2277869464/amac-view/releases/tag/v1.1.0) 或直接点击下方直链下载：

| 版本 | 体积 | 说明 | 下载链接 |
| :--- | :---: | :--- | :--- |
| **标准中文安装版（推荐）** | ~63 MB | 免管理员权限一键安装，自动配置桌面快捷方式、可选开机静默托盘与 Windows「打开方式」候选，支持系统内干净卸载 | [**AmacView_v1.1.0_Windows_Setup.exe**](https://github.com/jys2277869464/amac-view/releases/download/v1.1.0/AmacView_v1.1.0_Windows_Setup.exe) |
| **绿色免安装版** | ~85 MB | 无需安装，解压后直接双击 `Amac View.exe` 运行 | [**AmacView_v1.1.0_Windows_Portable.zip**](https://github.com/jys2277869464/amac-view/releases/download/v1.1.0/AmacView_v1.1.0_Windows_Portable.zip) |

### 🆕 v1.1.0 更新亮点
- **全格式 macOS 级 Quick Look 补齐**：除图片/视频/音频外，现已全面支持 **TXT / 源码 / RTF（自动识别 UTF-8/UTF-16/GBK 零乱码）、Markdown（排版/源码一键切换）、PDF（离线高清多页懒渲染）、Word（`.docx` 纯 Rust 原生排版解析）以及文件夹信息卡（一键进瀑布流）**；
- **专业图片格式全面扩容**：新增 `TIFF / PSD / PSB / HEIC / HEIF / TGA / EXR / HDR / DDS / QOI / JXL / JP2 / RAW (CR2/CR3/NEF/ARW/DNG/ORF/RW2/RAF)` 三级万能解码与缓存；
- **切图收回精准同步选框**：在 Quick Look 中按方向键连续浏览后，按空格收回时桌面/资源管理器选框精准停留在最后浏览的文件上。

> 💡 **系统要求与安装说明**：
> - 支持 64 位 **Windows 10 / Windows 11**，内置 `WebView2Loader.dll`、`ffmpeg` 与 `ffprobe`，无需额外安装任何运行库。
> - 因个人开源项目未购买商业代码签名证书，首次双击安装时若出现 Windows SmartScreen 蓝色提示框，点击 **「更多信息 → 仍要运行」** 即可。

---

## 🎨 核心亮点

- **零侵入式系统尊重**：绝不强绑任何文件格式。安装后可在 Windows「设置 → 应用 → 默认应用」中按个人喜好自由挑选交给 **Amac View** 打开的格式。
- **极简克制美学**：
  - **Quick Look 悬浮预览**：无矩形窗框、无多余标题栏，整屏透出极轻桌面毛玻璃虚化，仅悬浮纯媒体内容。
  - **26px 自适应取色微顶栏**：双击打开看图时，顶部微细色带实时采样当前画面边缘主色平滑融合，右上角仅保留低存在感的小 `×`。
- **高性能大图与多视频引擎**：
  - Rust 多线程异步生成 `520px` 本地磁盘缩略图缓存，浏览上千张 4K 大图依旧丝滑 60fps。
  - 视频卡片平时展示静态封面与精确时长，仅在鼠标悬停时按需挂载静音预览，彻底告别多视频卡顿。
- **超轻量常驻后台**：基于 Tauri v2 + Rust 构建，开机静默驻留系统托盘仅占约 **40 MB 内存**。

---

## ⌨️ 快捷键速查

### 资源管理器 / 桌面（Quick Look 悬浮预览）
| 按键 / 操作 | 功能 |
| :--- | :--- |
| `Space` | 弹出预览 / 再按一下立刻收回（图片、视频、音频全统一） |
| 鼠标右键 / 点击四周空白桌面 / `Esc` | 立刻收回预览 |
| 鼠标滚轮 / 拖拽 | 以指针为中心自由放大缩小 / 拖拽平移（中键或 `0` 复原 100%） |
| `←` `→` `↑` `↓` | 严格同步资源管理器当前排序切换上/下一个文件 |
| 双击画面 / 点击底部 `⊞ 进入瀑布流图库` | 无缝进入主视窗 / Eagle 瀑布流图库 |

### 主视窗（沉浸查看 ↔ Eagle 瀑布流）
| 场景 | 按键 / 操作 | 功能 |
| :--- | :--- | :--- |
| **图片查看态** | `Space` / `Tab` | 平滑缩小进入瀑布流（瀑布流中按 `Space` 放大看图；设置中可改双击空格） |
| **图片查看态** | 滚轮 / 双击 / `R` | 指针中心缩放 / 200% 复原 / 向右旋转 90° |
| **视频查看态** | `Space`（单击） | 正常暂停 / 播放 |
| **视频查看态** | `←` `→` 或小键盘 `4` `6` | 快退 / 快进 5 秒（偏好设置中可调 1–15 秒） |
| **视频查看态** | `[` / `]` | 按 FFprobe 真实帧率精确逐帧后退 / 前进一帧 |
| **视频查看态** | 快速双击 `Space` / `Tab` | 平滑缩回瀑布流视窗（超时自动清零，绝不误触发） |
| **瀑布流视窗** | `Ctrl + 滚轮` / `Ctrl + F` | 无级调节列宽密度 / 关键词瞬间筛选文件名 |
| **全局通用** | `I` / `Ctrl + ,` / 右键 | 查看文件信息与帧率 / 打开偏好设置 / 定位资源管理器 |

---

<div align="center">
  <sub>Designed & Released by <b>Ainyus</b> · Built with Tauri v2, Rust, React & FFmpeg</sub>
</div>
