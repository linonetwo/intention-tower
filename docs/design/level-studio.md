# 关卡工坊

一个目录就是一关。作者安排谁能说什么、场上有什么，以及怎样判定目标；角色如何理解刺激、是否回应，仍由游戏模拟。工坊直接读写项目里的关卡，不维护第二套工程文件。

## 开始制作

在 `intention-tower-game` 下安装项目依赖，准备好 Rust 和 Node。执行 `npm run studio`，打开 [本地工坊](http://127.0.0.1:1420/studio.html)。它会启动本机的 Rust 试玩进程（9222），无需另开 `start:mcp`。若已经编好同版本 `intention-tower-mcp`，可用 `STUDIO_ENGINE` 指向它的绝对路径。

1. 选一关，点击“复制为新关”，输入独立的目录 ID。**复制会立即创建目录**，后续修改在按“保存”前只存在于这次编辑中。关闭标签前先保存。
2. 在“关卡与目标 → 基本信息”改名称、说明和默认角色。`presentationId` 复用原关的布景、镜头与专用表现；新关有自己的剧情、规则和存档。保留模板所需的角色、设施和目标 ID。复制不是给任何题材自动生成全新布景。
3. “舞台”中拖动角色与物品，或输入坐标。点平台改范围。没有自定义地形的关卡使用默认地面；创建后才会出现独立地形文件。房间、连接、水平边界与平台关系在“地形与房间”编辑。角色实际落脚点由引擎校准。
4. “关卡与目标”修改人物、物品和判定；“命令”下钻到前提与效果；“初始图谱”选择图谱文件，修改节点、边和阈值。同一图谱文件可被多个角色引用。新建角色可以沿用已有图谱。表单里的 ID 是引用，不是显示名称。
5. “剧情”中选段落，编辑中英文。点“添加选择 → 新段落”，给目标段落一个稳定 ID，填写说话人和台词。把角色组合及目标完成后的开场放在“入口”，行动台词与执行后回应放在“命令”，胜负独白放在“结语”。
6. 保存并试玩。退出试玩回到当前编辑页；切关再切回可验证落盘。提交时只提交经工坊保存的关卡变动。新目录自动进入“自制关卡”，加入正式章节是另一步策划决定。

![朝堂的两轮追问和命令回应](../playtest/studio-story.webp)

![朝堂舞台与角色落脚点](../playtest/studio-stage.webp)

## 编排规则

参考 [Twee 3 的命名段落](https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md) 与 [WebGAL 的条件选择和跳转](https://docs.openwebgal.com/webgal-script/scenes.html)。使用项目自己的 [Story v1 JSON Schema](../../intention-tower-game/assets/schema/story.schema.json)，不执行外部脚本。`story.json` 与 `level.jsonld`、`commands.jsonld`、`scene.json`、各份图谱同目录。没有对白的关卡不用创建空剧情。

| 作者操作 | 游戏如何解释 |
| --- | --- |
| 空手交谈入口 | 按操作者、交谈对象匹配唯一入口。按关卡目标顺序，最后一个已完成且有映射的目标决定开场。 |
| 独白 | 操作者和对象选同一个角色。玩家打开自己的“行动”时触发，例如《崩溃》的考卷背面。 |
| 实线选项 | `when` 指向已完成目标；未指定则总能看见。选项跳转不提交命令，不推进时钟。`@start` 按进度重算入口，`@end` 关闭交谈。 |
| 说话人 | 默认 `@target`，也可用 `@actor`、`@class` 或本关人物 ID。文本可插入 `{{actor}}`、`{{target}}`、`{{item}}`。 |
| 命令与虚线回应 | 段落可收窄当前可用命令。无命令过滤时沿用游戏判定，空列表只允许交谈。排队、撤销不触发回应，执行事件匹配当前操作者和对象才转入回复段落。 |
| 重逢与结局 | 关闭交谈后不保留闲聊光标，重逢看模拟进度。结局读取真实胜负，作者不能用台词直接改写结果。 |

## 通过浏览器 MCP 制作

保持工坊运行，在安装 Playwright 与 Chromium 的环境中执行 `node scripts/browser-mcp.mjs --studio`。服务地址是 `http://127.0.0.1:9233/mcp`。代理和人共用界面，不走另一条直接写文件的通道。

1. `studio_open` 传 `level`，`studio_controls` 查看当前可见控件、选项和校验信息。用 `studio_duplicate` 传新 `level` 创建独立关卡。
2. `click` 传 `selector`，如 `[data-testid="studio-story"]`。`studio_input` 传 `id` 和字符串 `value`，如 `story-line-zh-CN`、`story-line-en`。引用不完整时先修正，避免切走丢失编辑。用 `studio-undo`、`studio-redo` 回退、重做。
3. 点 `studio-save`，确认状态，再打开其他关卡、返回检查。点 `studio-play`，在选择器前加 `preview:`，如 `preview:[data-testid="scene-character-minister"]`。使用 `take_screenshot` 看实际画面，`snapshot` 对照模拟，`step_tick` 推进。点 `studio-return` 返回。

保存检查静态引用、双语文本、段落可达性、磁盘版本与引擎能否加载。关卡是否有解仍需试玩。已有规则能通过表单组合；新物理机制、全新效果类型、专用教程与美术包需要扩展引擎或表现层。工坊不向安装包开放写源码的接口。
