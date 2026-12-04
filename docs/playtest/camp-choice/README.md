# 营地点名：同一个问题，两次不同的回答

陈胜问的是同一句点名问题，不是“服从”或“拒绝”的口令。甲先报到，再看误期文书、听吴广谈另一条路。消息本身没有改变他的行动记录；陈胜再次点名，甲才拒绝报到。结算只记录营地中的个人决定，不是秦朝被推翻。

| 时刻 | 实际发生的事 | 甲的目标 |
|---|---|---|
| T1 → T2 | 陈胜第一次点甲；甲选择报到。 | 1/3 |
| T3 → T8 | 乙先报到，经吴广、陈胜依次提供两条消息，在第二次点名后拒绝报到。甲没有收到乙的消息。 | 仍为 1/3 |
| T9 → T10 | 甲先收到陈胜的误期文书，再听到吴广谈另一种出路与风险。没有第二个决定。 | 2/3 |
| T11 → T12 | 陈胜再次点甲；甲拒绝报到，行动收据引用了本人的 T9、T10 两条输入。 | 3/3 |

丙全程没有收到点名，也没有替别人回答。四次回答都有实际 `Choice` 结果，并各自绑定一个点名时刻和发问者；`autonomous:false` 表示回答由外部点名引出，不表示选择由发问者指定。[21 关 Rust MCP 实跑记录与个人收据](mcp/all-levels.json)。

## 同一局的桌面与窄屏实拍

Chromium 加载生产前端 `index-DjDr1Oyd.js`，从选关进入，用 8 次命令、12 次单步完成。桌面先在场景中点选说话人和乙；随后用真实行走把陈胜带到甲附近，切为 390×844。窄屏点名册上的陈胜／吴广按钮（107×44）会同时选择正确发问者和甲，命令按钮为 374×48，单步为 44×44。未修改存档、角色状态或选择记录。

| 实拍 | 可见证据 |
|---|---|
| [桌面 · 甲第一次回答](browser/desktop-initial-report.png) | 赭衣的甲将手放在胸前；点名册记为“到营门报到”。 |
| [桌面 · 乙拒绝报到](browser/desktop-other-soldier.png) | 灰绿衣的乙抬臂；事件栏显示乙的回答，甲的点名册仍只有第一次回答。 |
| [窄屏 · 两条消息已到](browser/narrow-compared-not-decided.png) | 吴广、陈胜、甲同屏。点名册列出两条消息及来源，甲尚未改选。 |
| [窄屏 · 最终两次回答](browser/narrow-decision-receipts.png) · [桌面 · 同一份点名册](browser/desktop-decision-receipts.png) | T2 报到、T12 拒绝报到；甲的第二次选择列出 T9 和 T10 的两项依据，不把乙记成甲。 |

五人的营地服装及各自十个纸偶部件均已解码，脚底对齐营地地面。四次动作都采到前臂关节变化（每次 24 个不同角度），丙没有对应动作。终局弹窗「同一个问题，不同的回答」会盖住场景，因此拒绝动作另在乙的非终局画面核对。没有横向溢出或未捕获的程序异常。窄屏为 Chromium 的视口，不是实体手机或 Windows 安装测试。[浏览器报告](browser/report.json)。

复跑：按[本地验证说明](../../../intention-tower-game/scripts/PLAYTEST.md)启动 Rust MCP 和浏览器 MCP，在游戏目录分别运行：

```sh
EVIDENCE_DIR=../docs/playtest/camp-choice/mcp node scripts/verify-all-levels-mcp.mjs
EVIDENCE_DIR=../docs/playtest/camp-choice/browser node scripts/verify-browser-mcp.mjs --camp-choice
```
