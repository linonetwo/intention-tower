# Windows 试玩指南

## 下载和安装

1. 从[两种节拍 · Windows x64 试玩版](https://github.com/linonetwo/intention-tower/releases/tag/demo-2026-12-02-pavlov)下载 `intention-tower-demo-windows-x64-dbb1c2e.exe`。这个版本包含快慢节拍辨别、图谱上的多巴胺支出，以及水关中的真实拒饮与饮用。
2. 如果下载的是 ZIP，先解压；然后运行其中的 NSIS 安装程序（`.exe`），按提示完成安装。直接下载的 Release `.exe` 无需解压。请只运行来自你信任的提供者的安装包。
3. 安装程序需要 Microsoft Edge WebView2 Runtime。安装时如提示下载该组件，请连接网络并按提示操作；已有该组件的电脑通常无需重复安装。

试玩安装包未配置代码签名，Windows 可能显示未知发布者或 SmartScreen 警告。遇到警告时，请先核实安装包来源；不要运行来源不明的文件。

该包共 355,502,116 字节。用 PowerShell 的 `Get-FileHash .\intention-tower-demo-windows-x64-dbb1c2e.exe` 可比对 SHA-256：`9b4d0f9936f80c4a5d13036e0784ae64f9c14192f55a52537927f1d60e4230c7`。

## 启动和卸载

从开始菜单打开“Experimental Dog’s Tower of Meaning”即可开始游戏。游戏使用安装在本机的 Tauri 程序和游戏核心，不需要启动 MCP 或其他开发服务。

要卸载，请打开 Windows“设置 → 应用 → 已安装的应用”，找到游戏并选择卸载。
