# Windows 试玩指南

## 下载和安装

1. 下载[浪潮实验 · Windows x64 安装包](https://github.com/linonetwo/intention-tower/releases/download/demo-2026-12-04-wave/intention-tower-demo-windows-x64-bf25f02.exe)。进入「浪潮实验」，观察学生坐立、受认可和回应异议。前三项目标完成后，以温格尔老师身份点「宣布解散」，接下来只用单步或播放。观察期最多 12 刻；结算只记录真正自发做了手势的学生。[完整操作与两种结局实拍](wave-dismissal/)。
2. 如果下载的是 ZIP，先解压；然后运行其中的 NSIS 安装程序（`.exe`），按提示完成安装。直接下载的 Release `.exe` 无需解压。请只运行来自你信任的提供者的安装包。
3. 安装程序需要 Microsoft Edge WebView2 Runtime。安装时如提示下载该组件，请连接网络并按提示操作；已有该组件的电脑通常无需重复安装。

试玩安装包未配置代码签名，Windows 可能显示未知发布者或 SmartScreen 警告。遇到警告时，请先核实安装包来源；不要运行来源不明的文件。

该包共 262,297,531 字节，用 PowerShell 的 `Get-FileHash .\intention-tower-demo-windows-x64-bf25f02.exe` 可比对 SHA-256：`51e0d05fca1a626b2e1bdc95b00a51b7509eca126ef469314c9f33b9e139f21f`。[上一版「幻境挣扎」](https://github.com/linonetwo/intention-tower/releases/tag/demo-2026-12-03-awakening)仍可下载。

## 启动和卸载

从开始菜单打开“Experimental Dog’s Tower of Meaning”即可开始游戏。游戏使用安装在本机的 Tauri 程序和游戏核心，不需要启动 MCP 或其他开发服务。

要卸载，请打开 Windows“设置 → 应用 → 已安装的应用”，找到游戏并选择卸载。
