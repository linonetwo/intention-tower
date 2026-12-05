# Windows 试玩指南

## 下载和安装

1. 下载[验灯行会 · Windows x64 安装包](https://github.com/linonetwo/intention-tower/releases/download/demo-2026-12-05-lantern/intention-tower-demo-windows-x64-8a29255.exe)。选「验灯行会」，先问阿岑「该记下什么」，单步推进到他在讲台开口。再请两名学徒轮流点灯：分别试试两块不同的符片，或者保持同一块不换。打开验灯手记看看哪些记录可以比较，再问阿岑同一个问题，看他这次走到哪里。[桌面与窄屏实拍](guild-lamp/)。
2. 如果下载的是 ZIP，先解压；然后运行其中的 NSIS 安装程序（`.exe`），按提示完成安装。直接下载的 Release `.exe` 无需解压。请只运行来自你信任的提供者的安装包。
3. 安装程序需要 Microsoft Edge WebView2 Runtime。安装时如提示下载该组件，请连接网络并按提示操作；已有该组件的电脑通常无需重复安装。

试玩安装包未配置代码签名，Windows 可能显示未知发布者或 SmartScreen 警告。遇到警告时，请先核实安装包来源；不要运行来源不明的文件。

该包共 264,291,165 字节，用 PowerShell 的 `Get-FileHash .\intention-tower-demo-windows-x64-8a29255.exe` 可比对 SHA-256：`15c5636bff51f31e2a599c178eef01ad6658354a07b078dee090f271c3043e1c`。[上一版「死要面子活受罪」](https://github.com/linonetwo/intention-tower/releases/tag/demo-2026-12-04-court)仍可下载。

## 启动和卸载

从开始菜单打开“Experimental Dog’s Tower of Meaning”即可开始游戏。游戏使用安装在本机的 Tauri 程序和游戏核心，不需要启动 MCP 或其他开发服务。

要卸载，请打开 Windows“设置 → 应用 → 已安装的应用”，找到游戏并选择卸载。
