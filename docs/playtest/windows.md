# Windows 试玩指南

## 下载和安装

1. 下载[人从众 · Windows x64 安装包](https://github.com/linonetwo/intention-tower/releases/download/demo-2026-12-04-market/intention-tower-demo-windows-x64-418d4de.exe)。进入「人从众」，在集市张贴广告、开厂、烤第一炉蜂蜜面包。暂停时，点一次经营指令后用单步结算。看到库存 5、已售 0 时，再走一步观察居民自己购买。[路线与结算实拍](crowd-market/)。
2. 如果下载的是 ZIP，先解压；然后运行其中的 NSIS 安装程序（`.exe`），按提示完成安装。直接下载的 Release `.exe` 无需解压。请只运行来自你信任的提供者的安装包。
3. 安装程序需要 Microsoft Edge WebView2 Runtime。安装时如提示下载该组件，请连接网络并按提示操作；已有该组件的电脑通常无需重复安装。

试玩安装包未配置代码签名，Windows 可能显示未知发布者或 SmartScreen 警告。遇到警告时，请先核实安装包来源；不要运行来源不明的文件。

该包共 262,377,860 字节，用 PowerShell 的 `Get-FileHash .\intention-tower-demo-windows-x64-418d4de.exe` 可比对 SHA-256：`861e20dc61d84806e62b055b9da21a807aba4116c6b2a0d44aabe72d3bcea587`。[上一版「浪潮实验」](https://github.com/linonetwo/intention-tower/releases/tag/demo-2026-12-04-wave)仍可下载。

## 启动和卸载

从开始菜单打开“Experimental Dog’s Tower of Meaning”即可开始游戏。游戏使用安装在本机的 Tauri 程序和游戏核心，不需要启动 MCP 或其他开发服务。

要卸载，请打开 Windows“设置 → 应用 → 已安装的应用”，找到游戏并选择卸载。
