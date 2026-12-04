# Windows 试玩指南

## 下载和安装

1. 下载[死要面子活受罪 · Windows x64 安装包](https://github.com/linonetwo/intention-tower/releases/download/demo-2026-12-04-court/intention-tower-demo-windows-x64-7578ccc.exe)。选同名关卡，问大臣是否歇息，推进时间直到他在廊下坐定。许他上席后试两次：一局先再问，一局先免礼再问。比较大臣的脚步、体力和最后的朝议记录。[两种结局与实拍](court-recess/)。
2. 如果下载的是 ZIP，先解压；然后运行其中的 NSIS 安装程序（`.exe`），按提示完成安装。直接下载的 Release `.exe` 无需解压。请只运行来自你信任的提供者的安装包。
3. 安装程序需要 Microsoft Edge WebView2 Runtime。安装时如提示下载该组件，请连接网络并按提示操作；已有该组件的电脑通常无需重复安装。

试玩安装包未配置代码签名，Windows 可能显示未知发布者或 SmartScreen 警告。遇到警告时，请先核实安装包来源；不要运行来源不明的文件。

该包共 263,835,731 字节，用 PowerShell 的 `Get-FileHash .\intention-tower-demo-windows-x64-7578ccc.exe` 可比对 SHA-256：`37b889705781de850d82d011d6224628a34c8d2e964db51e796ec32f244ff8af`。[上一版「等死死国可乎」](https://github.com/linonetwo/intention-tower/releases/tag/demo-2026-12-04-camp)仍可下载。

## 启动和卸载

从开始菜单打开“Experimental Dog’s Tower of Meaning”即可开始游戏。游戏使用安装在本机的 Tauri 程序和游戏核心，不需要启动 MCP 或其他开发服务。

要卸载，请打开 Windows“设置 → 应用 → 已安装的应用”，找到游戏并选择卸载。
