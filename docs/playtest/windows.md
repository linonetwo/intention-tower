# Windows 试玩指南

## 下载和安装

1. 下载[棋身与下层叙事 · Windows x64 安装包](https://github.com/linonetwo/intention-tower/releases/download/demo-2026-12-03-duel/intention-tower-demo-windows-x64-3415490.exe)。进入「触发网瘾」，向守卫展示故事信物，观察它守岗。施放模因、再次展示信物后，可以切换视角查看下层的守卫，再回基底消除它留下的棋身。本版也包含网瘾少年的游戏邀请、聪明猫双键、巴甫洛夫两种节拍与希恩斯水关。
2. 如果下载的是 ZIP，先解压；然后运行其中的 NSIS 安装程序（`.exe`），按提示完成安装。直接下载的 Release `.exe` 无需解压。请只运行来自你信任的提供者的安装包。
3. 安装程序需要 Microsoft Edge WebView2 Runtime。安装时如提示下载该组件，请连接网络并按提示操作；已有该组件的电脑通常无需重复安装。

试玩安装包未配置代码签名，Windows 可能显示未知发布者或 SmartScreen 警告。遇到警告时，请先核实安装包来源；不要运行来源不明的文件。

该包共 268,520,371 字节。用 PowerShell 的 `Get-FileHash .\intention-tower-demo-windows-x64-3415490.exe` 可比对 SHA-256：`e25539c38da3d902eb195fc96702965afb301749cb3bd3d0224def1d1b727726`。[上一版「同伴的游戏邀请」](https://github.com/linonetwo/intention-tower/releases/tag/demo-2026-12-02-teen)仍可下载。

## 启动和卸载

从开始菜单打开“Experimental Dog’s Tower of Meaning”即可开始游戏。游戏使用安装在本机的 Tauri 程序和游戏核心，不需要启动 MCP 或其他开发服务。

要卸载，请打开 Windows“设置 → 应用 → 已安装的应用”，找到游戏并选择卸载。
