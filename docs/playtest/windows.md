# Windows 试玩指南

## 下载和安装

1. 下载[同伴的游戏邀请 · Windows x64 安装包](https://github.com/linonetwo/intention-tower/releases/download/demo-2026-12-02-teen/intention-tower-demo-windows-x64-f6ab166.exe)。进入「网瘾少年」，用默认的朋友向少年「发出游戏邀请」。先看看他的选择，再提供学习机会，改变排名和同伴学习对他的吸引力，用同一种邀请再试。点图谱可比较虚线绿环的虚拟意义与现实行动。本版也包含聪明猫双键、巴甫洛夫两种节拍与希恩斯水关。
2. 如果下载的是 ZIP，先解压；然后运行其中的 NSIS 安装程序（`.exe`），按提示完成安装。直接下载的 Release `.exe` 无需解压。请只运行来自你信任的提供者的安装包。
3. 安装程序需要 Microsoft Edge WebView2 Runtime。安装时如提示下载该组件，请连接网络并按提示操作；已有该组件的电脑通常无需重复安装。

试玩安装包未配置代码签名，Windows 可能显示未知发布者或 SmartScreen 警告。遇到警告时，请先核实安装包来源；不要运行来源不明的文件。

该包共 269,947,659 字节。用 PowerShell 的 `Get-FileHash .\intention-tower-demo-windows-x64-f6ab166.exe` 可比对 SHA-256：`50ccbbb3052e91fbc0b6e7f9bdc2439e324a2910dbb42155b64a846f7c212b51`。[上一版「比利的发声板」](https://github.com/linonetwo/intention-tower/releases/tag/demo-2026-12-02-billi)仍可下载。

## 启动和卸载

从开始菜单打开“Experimental Dog’s Tower of Meaning”即可开始游戏。游戏使用安装在本机的 Tauri 程序和游戏核心，不需要启动 MCP 或其他开发服务。

要卸载，请打开 Windows“设置 → 应用 → 已安装的应用”，找到游戏并选择卸载。
