# 关卡工坊

从游戏选关页点击「关卡工坊」。作者安排谁能说什么、场上有什么，以及怎样判定目标；角色如何理解刺激、是否回应，仍由游戏模拟。

## 开始制作

游戏内的「本机创作」保存到本机应用数据，开关游戏后保留。保存的修改会作用于该关，点击「恢复原版」可以移除内置关卡的本机修改。想保留两个版本就先复制。试玩中的进度、换装不会写入正常游戏，不能在试玩中保存游戏进度。

1. 选一关，点击“复制为新关”，输入独立的关卡 ID。**复制会立即建立副本**，后续修改在按“保存”前只存在于这次编辑中。
2. 在“关卡与目标 → 基本信息”改名称、说明和默认角色。`presentationId` 复用原关的布景、镜头与专用表现；新关有自己的剧情、规则和存档。保留模板所需的角色、设施和目标 ID。复制不是给任何题材自动生成全新布景。
3. “舞台”中拖动角色与物品，或输入坐标。点平台改范围。没有自定义地形的关卡使用默认地面；创建后才会出现独立地形文件。房间、连接、水平边界与平台关系在“地形与房间”编辑。角色实际落脚点由引擎校准。
4. “关卡与目标”修改人物、物品和判定；“命令”下钻到前提与效果；“初始图谱”选择图谱文件，修改节点、边和阈值。同一图谱文件可被多个角色引用。新建角色可以沿用已有图谱。表单里的 ID 是引用，不是显示名称。
5. “剧情”中选段落，编辑中英文。点“添加选择 → 新段落”，给目标段落一个稳定 ID，填写说话人和台词。把角色组合及目标完成后的开场放在“入口”，行动台词与执行后回应放在“命令”，胜负独白放在“结语”。
6. 保存并试玩。退出试玩回到当前编辑页；切关再切回可验证落盘。提交时只提交经工坊保存的关卡变动。新目录自动进入“自制关卡”，加入正式章节是另一步策划决定。

![朝堂的两轮追问和命令回应](../playtest/studio-story.webp)

![朝堂舞台与角色落脚点](../playtest/studio-stage.webp)

## 角色造型

选「角色造型」→ 选人物。可以在站立、行走和坐下之间切换，调整肩宽、肩部下沉、身体前倾、头部俯仰、颈部前伸、身高和朝向。先选「年长」或「挺拔」，再按人物微调。「恢复」只重置体态。头部、成套服装和对话头像可以独立选择；非人形可选择整套动作贴图。

![角色造型](../playtest/character-studio.webp)

角色在 `level.jsonld` 的 `characters[].appearance` 中引用美术包的 `headId`、`outfitId`、`portraitId` 或 `spriteId`，并记录 `height`、`facing` 与 `posture`。没有改过的部分沿用素材包。调整角色不改共享贴图。`posture` 在站立、坐下、行走和手持动作混合后叠加，骨架坐标的偏移单位为像素，角度单位为度。大臣的身体前倾 7°，头相对躯干回正 3°，颈部前伸 3，肩膀下沉 2、每侧内收 1。预设只是编辑起点，年龄不决定人物体态。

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

仓库作者在 `intention-tower-game` 下执行 `pnpm studio`，打开[项目工坊](http://127.0.0.1:1420/studio.html)。它启动 Rust 试玩进程（9222），直接写入仓库。保持工坊运行，执行 `node scripts/browser-mcp.mjs --studio`。MCP 地址为 `http://127.0.0.1:9233/mcp`。使用已构建的游戏测试本机副本时，启动 Rust MCP 后省略 `--studio`。

1. `studio_open` 传 `level`，`studio_controls` 查看当前可见控件、选项和校验信息。用 `studio_duplicate` 传新 `level` 创建独立关卡。
2. `click` 传 `selector`，如 `[data-testid="studio-story"]`。`studio_input` 传 `id` 和字符串 `value`，如 `story-line-zh-CN`、`story-line-en`。引用不完整时先修正，避免切走丢失编辑。用 `studio-undo`、`studio-redo` 回退、重做。
3. 调整大臣：点 `studio-characters`、`character-select-minister`、`character-preset-elder`，通过 `studio_input` 改 `character-posture-lean`。点 `character-pose-walking` 看步态。
4. 点 `studio-save`，确认状态，再打开其他关卡、返回检查。点 `studio-play` 后直接用游戏选择器，如 `[data-testid="scene-character-minister"]`。使用 `take_screenshot` 看实际画面，`snapshot` 对照模拟，`step_tick` 推进。点 `studio-return` 返回。

保存检查静态引用、双语文本、段落可达性、磁盘版本与引擎能否加载。关卡是否有解仍需试玩。已有规则能通过表单组合；新物理机制、全新效果类型、专用教程与美术包需要扩展引擎或表现层。工坊不向安装包开放写源码的接口。
