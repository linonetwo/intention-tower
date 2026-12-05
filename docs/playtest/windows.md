# Windows 试玩指南

## 下载和安装

1. 下载[星墨工坊 · Windows x64 安装包](https://github.com/linonetwo/intention-tower/releases/download/demo-2026-12-05-ink/intention-tower-demo-windows-x64-692aa5c.exe)。选「消费主义魔法：星墨工坊」，花 4 币调两瓶墨，给两位顾客分别展示招牌。等他们到架前付款、在书桌把首瓶用尽，熄牌并补货。先不送星印开一次柜，等几拍；再送一枚星印，重新开柜。比较两次是谁起身、谁的钱包和持瓶量变了。[桌面与窄屏实拍](ink-refills/)。
2. 如果下载的是 ZIP，先解压；然后运行其中的 NSIS 安装程序（`.exe`），按提示完成安装。直接下载的 Release `.exe` 无需解压。请只运行来自你信任的提供者的安装包。
3. 安装程序需要 Microsoft Edge WebView2 Runtime。安装时如提示下载该组件，请连接网络并按提示操作；已有该组件的电脑通常无需重复安装。

试玩安装包未配置代码签名，Windows 可能显示未知发布者或 SmartScreen 警告。遇到警告时，请先核实安装包来源；不要运行来源不明的文件。

该包共 264,651,852 字节，用 PowerShell 的 `Get-FileHash .\intention-tower-demo-windows-x64-692aa5c.exe` 可比对 SHA-256：`97f2ab9a085647b296ac22f36b77f313f8ea07a46f48cf0e6104b35b70bcaf12`。[上一版「验灯行会」](https://github.com/linonetwo/intention-tower/releases/tag/demo-2026-12-05-lantern)仍可下载。

## 启动和卸载

从开始菜单打开“Experimental Dog’s Tower of Meaning”即可开始游戏。游戏使用安装在本机的 Tauri 程序和游戏核心，不需要启动 MCP 或其他开发服务。

要卸载，请打开 Windows“设置 → 应用 → 已安装的应用”，找到游戏并选择卸载。
