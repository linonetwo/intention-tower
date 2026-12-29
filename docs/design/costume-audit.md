# 21 关服饰、身份与陈设考据

## 先解决谁

1. **先修 `king`、`minister` 与上席。** [朝堂姿态图](../art/court-paper-doll-poses.png)中已有冠、交领和束带，但两人都是短上衣、裤腿外露、垂足坐木凳。先定长裳站姿和席坐轮廓，再验走、歇、换装；只换头仍像秦营。廊下休息处与礼庭上席要能一眼分开。
2. **先拆共用身份。** `pavlov`、`lorenz`、`hines` 同头同衣，前两人还共用研究室；`tim`、`student-a`、`student-b` 入组前已经同装同脸。先做研究者工作环境与学生入组前后对照。`luddite-1/2` 与 `energy-employee` 也同头同衣，站务人员须能独立辨认。
3. **秦营先校身份，不必整组重画。** [五人姿态图](../art/camp-paper-doll-poses.png)已有五套；陈胜、吴广是同队屯长，不是王与将军。三名戍卒须能逐人跟踪表态。对照犬 `control-dog` 已配置共图，需区分个体而非补缺图。

## 读法与证据边界

顺序取自 [allLevels.ts](../../intention-tower-game/src/data/levels/allLevels.ts)。每节链接为故事 Wiki；用关卡 ID 在 [levels](../../intention-tower-game/assets/levels) 查 `level.jsonld` 的 `characters`、`items`，有 `story.json`、`scene.json` 时再核台词和空间。人物省略 `it:entity/`。Wiki 是创意来源，关内出现谁以角色清单为准；[后续设计](remaining-levels.md)不能当成已实现画面。

贴图按[默认包清单](../../intention-tower-game/public/mods/gpt-image-2-pack/manifest.json)的 `paperDoll.characters`、`spritesByCharacter`、`backgrounds` 对照。下文「学、青、师、研」分别指 `student`、`teal`、`teacher`、`scientist` 衣型，不代表职业或年龄。现有映射与建议分列；**凡未获出处直接支持的衣色、裁剪、家具、道具造型和具体年代均为创作设定**，不代表已绘制。背景名不是陈设实物证据。

## 01–05｜观察、叙事与归属

### 01 [巴甫洛夫的狗](../../wiki/tiddlers/巴甫洛夫的狗.tid) · `pavlov`

年代与身份：[诺奖资料](https://www.nobelprize.org/prizes/medicine/1904/pavlov/facts/)可定位俄国圣彼得堡的生理学家，1904 年获奖事由是消化生理；[巴甫洛夫第二讲](https://psychclassics.yorku.ca/Pavlov/lecture2.htm)明确写到节拍器声、食物和狗的唾液反应。取 20 世纪初实验室语汇，不把获奖年当本关实验日，也不以铃铛代替节拍器。

现为 `pavlov` 研装、`dog` 犬图；[实验道具组件](../../intention-tower-game/src/components/scene/LabProps.tsx)列两犬，主清单没有 `control-dog` 独立图键。创作设定：年长、须髯、衬衣外罩浅工作衣；两犬同类、以耳斑和台位区别。实验台分两位，快慢节拍器并置，肉食另放备餐间 `pavlov_pantry`。双犬布局及节速配对按游戏，不称原实验照片复原。

### 02 [聪明猫](../../wiki/tiddlers/聪明猫.tid) · `smart-cat`

Wiki 取材于 2020 年起的 Billi 家庭训练，时间为故事锚点。`trainer` 用师装，身份是照料者；`cat-billi` 为家猫。创作设定：居家针织衫、软鞋，猫不拟人着衣；`cat-room` 地垫上分开食物和猫薄荷按钮，矮柜放奖励物，猫能从地面按到。不是讲堂或临床实验台。

### 03 [雏鹅的印刻行为](../../wiki/tiddlers/雏鹅的印刻行为.tid) · `gosling`

[洛伦茨自述](https://www.nobelprize.org/prizes/medicine/1973/lorenz/biographical/)记阿尔滕贝格与灰鹅研究；取 20 世纪动物行为观察，不能把滚卵研究、雏鸟跟随及获奖年合并成一次实验。`lorenz` 研装、`gosling` 雏鹅，共用巴甫洛夫的 `research-room`。创作设定：卷袖衬衣、户外长裤和靴；低巢、母鹅模型和通畅跟随路径取代犬台，观察桌靠边。模型是道具，不是第二只活鹅。

### 04 [触发网瘾](../../wiki/tiddlers/触发网瘾.tid) · `trigger-addiction`

架空多层叙事，无实年。`player-agent` 学装、`enemy-target` 青装，是行动者与目标，不是师生。创作设定：短外套配腕标与素色便服相对；基底桌面放故事信物，`narrative_board` 与 `narrative_game` 用同一醒目标记接续。换叙事层不等于基底身体换衣。

### 05 [浪潮实验](../../wiki/tiddlers/浪潮实验.tid) · `the-wave`

[片方 Constantin Film](https://constantin.film/kino/die-welle/)列 2008 年、当代德国、中学教师 Rainer Wenger 与项目周。Wiki 点名蒂姆。采用影片时代的普通高中，不倒推成美国原型课堂或战时军校。

`teacher-wenger` 师装；`tim`、`student-a`、`student-b` 均男生头＋学装；`outsider` 女生头＋青装，有纸偶和别名。创作设定：教师便装，学生初始以发型、袖长和背包区分，入组才统一浅色衬衫，局外人保留原衣；解散后仍能凭脸和手势认出蒂姆。`classroom` 留可移动单桌椅、后排空隙及靠窗刻痕桌，对应开场挪桌台词；统一衣是群体状态，不是常设校服。

## 06–09｜城市和日常

| 关卡与年代依据 | 身份与现衣 | 服饰、家具建议（创作设定） |
| --- | --- | --- |
| 06 [人从众](../../wiki/tiddlers/人从众.tid) `crowd`：广告、工厂和跨区消费，现代城市模型 | 经营者 `player-capitalist` 青；城区 `citizen-1/2/3/4/5` 依次学、青、师、研、青；河岸 `riverside-1/2/3/4/5` 学、青、师、师、研 | 经营者带账夹；两区居民分别用通勤包、提篮区分，不让研装暗示医生。广告牌、货摊、工厂出货台分开。`crowd_riverside` 借流浪关背景，不把河岸居民画成营地成员。 |
| 07 [崩溃](../../wiki/tiddlers/崩溃.tid) `collapse`：考卷与工作压力，现代未定年 | `student-worker` 青，一人面对成绩和任务；批语里的老师不是第二个角色 | 学生便服卷袖，书桌一侧摊开带批注的考卷，另一侧留作业区；同一把椅子前后表现停笔和重新尝试。 |
| 08 [赛博梦中梦](../../wiki/tiddlers/赛博梦中梦.tid) `cyber-dream`：嵌套虚拟世界，假想未来 | `player` 青，三层六室仍是同一人 | 保留同一袖口，外层加投影边，内层加档案符号。现实工位有餐盘，外层交易柜台、内层档案架各有返回标记；虚拟桌面不摆可吃的现实餐。 |
| 09 [网瘾少年](../../wiki/tiddlers/网瘾少年.tid) `internet-addict`：电脑排行和课本，当代 | `addict-teen` 学；现实朋友 `real-friend` 青，有纸偶，非游戏角色 | 少年家居衫，来访者外套夹课本。电脑桌、键盘下半张草稿纸与旁座说明谁在家、谁来访；绿色留给游戏反馈。 |

## 10 [死要面子活受罪](../../wiki/tiddlers/死要面子活受罪.tid) · `face-saving`

春秋礼遇题材。[出处说明](court-source.md)与[《左传·襄公十四年》](https://github.com/kanripo/KR1e0001/blob/dc3dc18e0039e05679d98bc650c2f980f8dcabac/KR1e0001_009.txt#L4037-L4048)对读：卫献公约孙文子、甯惠子，二臣「皆服而朝」，君射鸿后「不釋皮冠而與之言」。皮冠是失礼情境的线索，不是君主朝服模板。游戏 `king` 是诸侯式君上，`minister` 是一位受礼大臣；夏日让席、换手执笏、体力和廊下歇息均为创作设定。

- 发与衣：[《仪礼·士冠礼》](https://github.com/kanripo/KR1d0026/blob/master/KR1d0026_001.txt)有栉、纚和加冠次序；[《论语·宪问》](https://github.com/kanripo/KR1h0004/blob/master/KR1h0004_014.txt#L199)「吾其被髮左衽矣」是反面对照，不是裁衣图。建议束发戴冠、交领右衽（本人左襟覆右襟，系向本人右侧），转身不要把衣襟整体镜反。上衣下接遮腿长裳，君赭红宽缘、臣灰青窄缘，保留 `court-royal`、`court-minister` 头部差异。长裳长度、冠形、颜色与等级对应均为创作设定，不照搬士冠礼。
- 席与器：[《仪礼·燕礼》](https://github.com/kanripo/KR1d0026/blob/master/KR1d0026_006.txt#L29-L32)写「設公席于阼階上西鄕」「設加席」，可据层席与相对位置表现尊卑，不能把公席直接认作臣的上席。建议礼庭铺席、低案承器，屈膝席坐，空席仍留；廊下另铺素席。`court-rest-bench` 当前是阴凉处歇脚凳，并非上席；若保留垂足坐，明标创作设定。[星墨工坊](../../intention-tower-game/src/components/scene/InkShopProps.tsx)也引用此凳，朝堂替换须分开。
- 馆藏比对：克利夫兰艺术博物馆[东周馆藏记录](https://openaccess-api.clevelandart.org/api/artworks/?q=Eastern%20Zhou&limit=42)含[带钩 1992.49](https://www.clevelandart.org/art/1992.49)及[镈钟 1962.44](https://www.clevelandart.org/art/1962.44)。前者断代约前六世纪晚期至前五世纪早期，后者前五世纪早期；只作较晚东周金属配件、青铜器材质参照，不能指定卫献公所佩，更不能把钟画成宴饮用器。

## 11–14｜模因与信念

| 关卡与年代依据 | 身份与现衣 | 服饰、家具建议（创作设定） |
| --- | --- | --- |
| 11 [模因和魔法](../../wiki/tiddlers/模因和魔法.tid) `meme-magic`：触媒直接作用现实，架空 | 工程师 `meme-engineer` 师；接触者 `meme-target` 学 | 工具围裙对普通短衫；一张工作台分普通载体、魔法载体两格，形状相近，仅后者有特殊边纹。不是学校讲台。 |
| 12 [逆模因部](../../wiki/tiddlers/逆模因部.tid) `antimeme-division`：记忆药与可遗忘空间，假想机构 | 特工 `antimeme-agent`、旁人 `bystander` 均青，分别男生头、教师头 | 特工用证夹和药袋，接待者用卷袖。接待桌留双绳笔与重复登记簿；档案柜、地图桌、花架分别识别三室。别用换衣表示建筑被遗忘。 |
| 13 [消费主义魔法](../../wiki/tiddlers/消费主义魔法.tid) `consumerism-magic`：魔法社会，关内落实为[星墨工坊](../art/ink-shop.md) | 商人 `magic-merchant` 青、科学家头；顾客 `citizen-1/2/3` 学、青、师 | 店主有染墨围裙，顾客保留普通袖口；调墨台、商品柜、可撤广告牌、带座试写桌分开。市民 ID 与第 06 关共用，不等于同一年代。 |
| 14 [巫师血统理论](../../wiki/tiddlers/巫师血统理论.tid) `ideology`：反例检验改写为架空制灯行会 | 师父 `ideologue` 师、信服者 `believer` 青、质疑者 `skeptic` 研 | 同门围裙，师父有磨旧工具带，学徒分用符片袋、记录夹，不用白衣暗示谁正确。按[行会道具](../art/guild-props.md)分讲台、共用试灯台、原始簿册；书脊留烟黑。 |

## 15 [等死死国可乎](../../wiki/tiddlers/等死死国可乎.tid) · `chen-sheng-uprising`

[《史记·陈涉世家》](https://github.com/kanripo/KR2a0001/blob/master/KR2a0001_400.txt#L22127-L22138)定位秦二世元年七月（前 209 年）大泽乡，发闾左戍渔阳，陈胜、吴广「為屯長」，大雨道阻，估计已经误期。「失期，法皆斬」是本篇叙述及关内人物判断，不外推为全部秦律的定论。取起事前的行军营地，无王服、将军仪仗。

现图：`chen-sheng` 褐衣发髻、`wu-guang` 蓝巾蓝衣；`soldier-1` 赭衣髻、`soldier-2` 浅巾灰绿衣、`soldier-3` 灰须陶红衣。创作设定：保留交领短衣、束带、裤、束胫和简履，以湿泥、磨损表现行路；头巾、年龄、配色不是秦军等级证据。陈胜持文书，吴广面向队伍，普通戍卒以各自应答辨认；不从帝陵军阵俑推出征发者全员披甲。

陈设按[点名对白](../../intention-tower-game/assets/levels/chen-sheng-uprising/story.json)：营门火把、木片、湿文书、手提草鞋；可设低木架搁行囊，围火蹲踞，不设帅案高椅。通用坐姿图不证明此处有凳。文书材质、鞋样、营具均为创作设定。

## 16–21｜假想实验与终章

| 关卡与年代依据 | 身份与现衣 | 服饰、家具建议（创作设定） |
| --- | --- | --- |
| 16 [水是有毒的](../../wiki/tiddlers/水是有毒的.tid) `water-is-poison`：思想钢印是科幻前提，非真实实验 | 希恩斯 `hines` 研，大学生受试者 `subject` 学；研究者也会自试 | 希恩斯用高领工作衣、记录夹，学生用日常外套。实验桌双水样仅一份署名，钢印机座与烤面包炉、干粮架分区；不沿用犬台。 |
| 17 [毁灭虫族主脑](../../wiki/tiddlers/毁灭虫族主脑.tid) `destroy-hive-mind`：梁柱岩政权建立千年后的星际社会，古风来自当地传统 | 外勤公务员 `player-agent` 学、同僚 `ally-agent` 青；`luddite-1/2` 与 `energy-employee` 全是教师头＋青装；`hive-mind` 独立虫体图 | 两外勤共用权限肩标，当地二人用交领短褂、铜线腕饰与异色绑腿区分，能源职员有站徽和工装；主脑不穿人衣。微波中继台、聚变站控制席分置，不能因卢德之名套英国工业时代。 |
| 18 [克苏鲁神话](../../wiki/tiddlers/克苏鲁神话.tid) `cthulhu`：禁书压倒注意力，未指定年代 | 调查员 `investigator` 青、受害者 `victim` 学，同男生头 | 调查员短风衣带工具包，受害者便衫，两人改变发际线。阅览桌可合书，侧柜放调查工具。旧木和罩灯只营造气氛，不能据题材锁定 1920 年代。 |
| 19 [集群意识](../../wiki/tiddlers/集群意识.tid) `hive-self`：复制体协议与资源冲突，假想生态 | `clone-a`、`clone-c` 男生头＋学，`clone-b` 女生头＋青；都是协作者 | 若强调同源，统一基础衣型，领、臂、腰三处标识各一；不拿性别外观暗示等级。共用栖台与一个限量食槽，不加虫族主脑王座。 |
| 20 [幻境挣扎](../../wiki/tiddlers/幻境挣扎.tid) `illusion-trap`：幻术与现实观测室并置，时代不定 | 受困者 `trapped-person` 学，呼名者 `illusionist` 师；按台词辨认阿澜，不仅凭 ID 判定善恶 | 同一袖缘跨层，受困者衣角沾水，呼名者短外套。幻境水面留倒影，`illusion_waking` 观测桌旁保留窗上水位线与警铃，不因 Wiki 类比 VR 就加头盔。 |
| 21 [后现代解构流浪](../../wiki/tiddlers/后现代解构流浪.tid) `postmodern-vagrant`：高度自动化城市外的互助营地，假想未来 | `protagonist`、`friend` 学；`vagrant-leader`、`vagrant-1/2` 师；五人全是男生头 | 城里二人用轻便外套与不同背包，营地三人用围裙、补缀袖和工具带分别标识。城市配餐台对照营地共餐长桌、多摆的一只碗和修棚工具；不以破衣作为领袖标志。 |

## 交叉审核口径

21 关共 67 个出场位、63 个不同 ID。重复的是 `player-agent` 和 `citizen-1`、`citizen-2`、`citizen-3`。按关检查，不用全局改衣解决单关问题。按[外观解析](../../intention-tower-game/src/store/useModAssets.ts#L82)复核：[对照犬](../../intention-tower-game/assets/levels/pavlov/level.jsonld#L34)指定 `appearance.spriteId: "dog"`；`real-friend`、`outsider` 即便没有独立头像键仍有纸偶。以上为默认配置与静态素材审核，不包括玩家换装存档和实机逐帧验收。

复看时先遮住姓名：能否区分君臣与屯长、入组前后的学生、两只犬和站内三人？再看动作：转向后右衽是否保持、落座时长裳是否遮腿、臣离席后位置是否仍留、星墨店试写凳是否不受影响。最后检查跨层与跨关复用：同一人换空间仍可追踪，同一套衣服不替代不同故事的身份依据。
