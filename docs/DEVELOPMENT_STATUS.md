# 开发状态

> 本文件是项目唯一任务状态源。每次实际代码修改后必须同步更新。
> 状态标记：`Completed` / `Partial` / `Blocked`。

---

## 项目概览

- 纯前端文字修仙 Roguelike / 人生模拟器。
- 确定性核心：**`4 Tick = 1 季`、`4 季 = 1 年`（`16 Tick = 1 年`）**，同 seed + 同命令序列 ⇒ 同局面（mulberry32 RNG 单流消耗）。
- 境界体系：**凡人 → 炼气 → 筑基 → 金丹 → 元婴**（后四大境界均分 初期 / 中期 / 后期 / 大圆满，共 17 节点；跨大境界突破增加寿元上限：筑基 +60、金丹 +120、元婴 +240）。
- 规则源层级：`AGENTS.md` > 版本规格 > 本文件 > 历史记忆。

---

## 最新完成

### 文字刷宝核心追求大扩充（170 装备 / 80 心法[神话天品9槽] / 146 武技 / 8 秘境 64 怪 / 78 塔原型 / 万象藏宝图鉴）（Completed，2026-12-25）

- **Domain / Owner**：
  - `inventory`（唯一 State Owner，`@arsenal-data`）：`src/modules/inventory/{StateSchema,index}.ts`、`src/data/module/inventory/index.ts`、`src/modules/inventory/Module.test.ts`。
  - `techniques`（唯一 State Owner，`@arts-data`）：`src/modules/techniques/validateTechniqueTable.ts`、`src/data/module/techniques/{index,arts}.ts`、`src/modules/techniques/BattleEquipment.test.ts`。
  - `exploration` / `app`（唯一 State Owner，`@realms-data`）：`src/modules/exploration/{StateSchema,validateExplorationConfig,Module,index}.ts`、`src/data/module/exploration/index.ts`、`src/modules/exploration/Module.test.ts`、`src/app/assembleGameplay.ts`。
  - `pagoda`（唯一 State Owner，`@pagoda-core`）：`src/data/module/pagoda/index.ts`、`src/modules/pagoda/Module.test.ts`。
  - `ui`（`@pagoda-ui`）：`src/ui/components/{GameplayPanel,LoadoutConfigModal,CharacterSheetPanel,ForgingPanel}.tsx`、`src/ui/styles.css`、`src/ui/session/GameSession.ts`、`src/ui/App.test.tsx`。
  - `docs / tables`（`@tables-docs`）：全部 5 份策划表（[1_事件池表.xlsx](docs/tables/1_事件池表.xlsx)、[2_对象数值模型表.xlsx](docs/tables/2_对象数值模型表.xlsx)、[3_公式逻辑表.xlsx](docs/tables/3_公式逻辑表.xlsx)、[4_物品表.xlsx](docs/tables/4_物品表.xlsx)、[5_补充系统与配置表.xlsx](docs/tables/5_补充系统与配置表.xlsx)）及本文件（`src/core/contracts/` 零改动）。
- **Implemented**：
  - **170 件跨文化神话装备底材（`73 → 170`）**：新增 `EQUIPMENT_ORIGIN_TAGS` / `EquipmentOriginTag`（`修真奇珍 64` / `历史名器 23` / `华夏神话 29` / `东瀛神话 23` / `西方神话 31`）；保留既有 73 件底材与 16 材料/16 丹药/16 配方数值零改动；扩充为 **124 武器**（7 类常规 × 12 = 84，同系 12 条词条签名互不相同；5 行异质 × 8 = 40）+ **28 防具** + **18 饰品**，全部 `grade: "凡品"` 且穿戴无限制，`170` 个 `implicitLabel` 与 `34` 个底材护盾 ID 全局唯一。
  - **80 门心法与 146 门双分类武技（`50 → 80` / `85 → 146`）**：
    - 心法扩为五行各 `16` 门（`凡10 / 黄15 / 玄15 / 地20 / 天20`）；按裁定（#21）既有 50 门保持 `凡4/黄4-5/玄5-6/地6-7/天7-8`，新增 30 门设为 `黄5 / 玄6 / 地7 / 神话天品 9 槽`（**10 门神话天品拥有全游戏最高 `artCapacity: 9`**，共 `58/80` 门配备独特主动技）。
    - 武技扩为 **`56` 门无属性兵器武技（`7×8`）+ `90` 门有属性五行武技（`5×18`）**（火系 100% `magical` 且零 `heal`），`validateMartialArtsTable` 同步更新 `requireProductionCounts`。
  - **8 大秘境 × 64 怪、炼器通货直掉与定向追梦（`4→8` / `16→64`）**：
    - 扩展 `ExplorationMonsterTier`（`normal 32 / elite 16 / mythic_boss 16`）、`originTag`、`mechanicTag`、`signatureDrops`、`currencyDrops` 与 `ExplorationResultSummary.currencies`；`ExplorationModule` 新增 `addCurrency` 端口并由 `assembleGameplay.ts` 接入 `appAddForgingCurrency`（原 16 怪无 `currencyDrops` 零额外 RNG 消耗）。
    - 新增 `百鬼雾隐林` / `高天原妖樱谷` / `英灵迷雾峡` / `诸神黄昏神陨渊` 4 大跨文化秘境，16 精英与 16 神话领主配备真实 `BattlePassive` 被动、护盾、减益与定向追梦高权重掉落池，实现 **170 装备 / 16 材料 / 80 心法 / 146 武技 100% 掉落覆盖**。
  - **试炼塔 78 种原型、F20 文案修复与神话首通奖**：`pagoda/index.ts` 原型池由 `36` 扩至 **`78` 种**（`48` 普通 × 5 轮演进 + `27` 首领 + `3` 终局）；全部 `on_opponent_action` 被动描述改为与 `fixedDamage` 同源（**修复 F20「荆棘反刺」文案 `6 → 8` 点**）；12 大首领与 3 百层终局首通奖励升级纳入历史名器与跨神话追梦神兵；兼容锚点、60 段线性平台曲线、4 灵兽层位（`40/100/200/300`）与 25 道号保持不变。
  - **UI 谱系徽章、八秘境刷宝与万象藏宝图鉴**：`CharacterSheetPanel` / `ForgingPanel` / `LoadoutConfigModal` / `GameplayPanel` 全面接入 `.origin-badge` 与谱系筛选；`ExplorationPanel` 支持 8 秘境切换、怪物层级筛选、被动/通货预览与 `★追梦` 拥有状态标记（`GameSession.ts` 日志输出 `result.currencies`）；行囊新增第 4 页签「图鉴」（`万象藏宝图鉴`），实时统计 `170 / 80 / 146` 收集度、高亮 9 槽神话天品并自动索引秘境与试炼塔掉落来源。
  - **5 份策划与数值表格全量同步（`AGENTS.md` §1.8，`npx tsx` 实时导出）**：
    - [1_事件池表.xlsx](docs/tables/1_事件池表.xlsx)：更新 `遭遇（战斗）!A22` 附注为 `8 大秘境共 64 只怪物` 与 `300 层试炼塔守卫（78 种原型）`。
    - [2_对象数值模型表.xlsx](docs/tables/2_对象数值模型表.xlsx)：`敌人` 补齐新增字段定义并扩至 **407 名战斗对象**（`15 + 4 + 64 + 24 + 300`，汇总 `A22:A428`，合计 `R429`；F20 文本已为 `伤8`）；`世界!E48/G48` 修正旧灵兽层位为 `F40/100/200/300` 并新增 `R49` 内容规模摘要。
    - [3_公式逻辑表.xlsx](docs/tables/3_公式逻辑表.xlsx)：`公式总目录` 连续扩展至 `F01..F52`（更新 `F31`/`F35`/`F48`，新增 `F51` 秘境通货直掉、`F52` 80 心法 9 槽容量分层与 146 武技规模）；`L3-L4 事件抽取与掉落公式` 新增通货掉落规则并下移高斯分布验算表修正引用。
    - [4_物品表.xlsx](docs/tables/4_物品表.xlsx)：同步全部 **170 装备**（新增「文化/神话谱系」列）、**80 心法**（金底高亮 10 门 `artCapacity: 9` 神话天品）、**146 武技 + 1 保底** 及 16 材料 8 秘境来源；**`物品总览` 全部 `COUNTIF`/`COUNTA` 范围收紧至精确表尾行界（零越界警告）**。
    - [5_补充系统与配置表.xlsx](docs/tables/5_补充系统与配置表.xlsx)：重建 `历练秘境与完整掉率表`（**8 秘境 × 64 怪 / 1,192 条掉落拆解，含 191 条 `★追梦`**）；同步 `试炼塔与道号`（78 原型、F20 `伤8`、神话首通物品）；全量重建 `词条、Buff与护盾图鉴`（**29 属性 / 279 Buff[278 独立 + 1 `聚气蓄势`模板] / 277 护盾**）；同步 `世界配置与系统待扩展项`。
  - **默认静态配置预校验深冻结单例缓存（`@realms-data`）**：`assembleGameplay.ts` 及 `Pagoda`/`Exploration`/`Inventory`/`Techniques`/`Forging`/`Sect`/`Sanctuary`/`LifeEvents` 8 模块在未传自定义覆盖配置时懒初始化并复用 `freezeDeep(structuredClone(DEFAULT_*))` 与预校验只读索引（自定义配置路径仍保持逐实例克隆与完整校验），消除高频建局阻塞 Vitest RPC 心跳问题，零规则/零 RNG/零表格改动。
- **Tests / Validation**：
  - 分阶段实测结果：
    - `@realms-data` 联合验证：`npx vitest run src/modules/inventory/ src/modules/techniques/ src/modules/exploration/ src/app/LifeEventsRuntime.test.ts` **6/6 文件 / 49/49 通过**（含 170 装备 / 16 材料 / 80 心法 / 146 武技 100% 掉落覆盖与 `seed: 314159` 金标），`typecheck` 0 错误。
    - `@pagoda-core`：`npx vitest run src/modules/pagoda/ src/app/DeepSystemsRuntime.test.ts` **2/2 文件 / 16/16 通过**（含 78 原型、300 层被动描述=数值零漂移、F20 `8 点` 回归与神话奖励断言），`typecheck` 0 错误。
    - `@pagoda-ui`：`npx vitest run src/ui/` **4/4 文件 / 68/68 通过**，`typecheck` 0 错误。
  - **5 份 `docs/tables/*.xlsx` 零容忍联合审计（`openpyxl` + `export_wave2.json`）**：共 **33 Sheet / 1,937 条 Excel 公式**（`1_` 167、`2_` 22、`3_` 141、`4_` 63、`5_` 1,544），输出 **`WAVE2_AUDIT_PASSED_ZERO_ISSUES`**（零错误标记、零括号/引号失衡、零范围越界、全量数值与实时 TS 导出 100% 匹配）。
  - 全量门禁（`typecheck` / `npm test` / `verify:architecture` / `verify:simulation` / `verify:diff` / `build`）交由独立 `@verifier` 环节实测验收。
- **Remaining Issues**：
  - 本机未安装 LibreOffice，5 份 `.xlsx` 表格仅通过 `openpyxl` 语法/引号括号/引用边界与 Python 数值复算核验，未在 Excel/LibreOffice 中重算缓存值。
  - 既有待办：真实浏览器下八大秘境刷宝面板、万象藏宝图鉴与 300 层试炼塔筛选交互及窄屏（`<= 960px`）视觉走查尚未执行；生产包 JS 分包优化仍未开展。

### 三百重试炼塔线性平台演进、三阶首领独特机制与元神出窍模拟系统（Completed，2026-12-25）

- **Domain / Owner**：
  - `battle` / `app`（`@battle-mech`）：`src/modules/battle/{StateSchema,Module}.ts`、`src/modules/battle/TribulationPassive.test.ts`、`src/app/{BattleRuntime,assembleGameplay,battleReport}.ts`、`src/app/battleReport.test.ts`。
  - `pagoda`（唯一 State Owner，`@pagoda-core`）：`src/modules/pagoda/{StateSchema,validatePagodaConfig,Module,Query,index}.ts`、`src/data/module/pagoda/index.ts`、`src/modules/pagoda/Module.test.ts`、`src/app/DeepSystemsRuntime.test.ts`。
  - `ui`（`@pagoda-ui`）：`src/ui/components/{PagodaPanel,BattleReportModal}.tsx`、`src/ui/styles.css`、`src/ui/session/GameSession.ts`、`src/ui/App.test.tsx`。
  - `docs / tables`（`@tables-docs`）：[2_对象数值模型表.xlsx](docs/tables/2_对象数值模型表.xlsx)、[3_公式逻辑表.xlsx](docs/tables/3_公式逻辑表.xlsx)、[5_补充系统与配置表.xlsx](docs/tables/5_补充系统与配置表.xlsx) 与本文件（`1_事件池表.xlsx` 与 `4_物品表.xlsx` 仅做只读审计；`src/core/contracts/` 零改动）。
- **Implemented**：
  - **战斗被动双触发器与元神出窍非致命模拟**：
    - `BattlePassive` 扩展为判别联合类型：兼容原有 `on_opponent_action`（新增可选 `scaleWithTargetResist` 随属抗缩放与 `unshieldedMultiplier` 无护盾倍率，均 `Math.max(1, Math.floor(...))`），并新增 `on_self_action`（支持 `everyActions`、`hpBelowRatio`、`maxTriggers`、`selfBuff`、`selfShield`、`selfHealRatio` 记 `reason="被动回春"`），全程零额外 RNG 消耗，`validateBattle` 完整校验两类参数。
    - `battleReport.ts` 将 `"被动回春"` 计入 `healAmount`；`BattleReportModal.tsx` 改用 `switch (passive.trigger)` 穷尽收窄展示两类被动。
    - `resolveIllusionEncounter` 扩展 `fullSpiritProjection?: boolean`；`PagodaModule.startIllusionBattle` 传入 `fullSpiritProjection: true`，以 `deriveBattleStats` 满 `maxHp / maxQi` 元神化身入战，战后绝不扣减战外气血/真气/寿元、不写终局 Flag、不触发死亡或终局事件（宗门试炼保持原有行为）。
  - **300 层线性平台演进体系、三阶首领机制与 25 枚永久道号**：
    - `totalFloors` 由 `36` 升至 `300`（`sweepCooldownSeasons = 4` 不变；境界分层 `1..40` 炼气 / `41..100` 筑基 / `101..200` 金丹 / `201..300` 元婴），新增 `PagodaBossTier`（`normal` 240 / `mini_boss` 45 / `major_boss` 12 / `finale_boss` 3）及 `resolvePagodaBossTier(floor)`，保留 `guardianId` 兼容格式且全部 300 层 ID/名称与被动 ID 全局唯一。
    - 按 `60 段 × 5 层` 构造线性平台曲线：段内 `pos = 1..4` 普通怪无被动且三维算术线性递增，跨段跃升 `gapMult = 1.8`（小首领）/ `2.8`（大首领），首领叠加 `BOSS_SPIKE`（小首领 `1.18/1.12/1.10`、大首领 `1.48/1.26/1.22`、百层终局 `1.95/1.45/1.34`）后下一层回落至新平台继续递增；12 名大首领轮换 6 大差异化机制并附 `mechanicTitle` / `tacticalHint`，3 名百层终局首领（F100 筑基 / F200 金丹 / F300 元婴）均配备 3 项独特被动（领域光环+叠层狂暴+半血单次二阶段觉醒）与 4 招专属技能。
    - `PAGODA_BOSS_BEAST_UNLOCKS` 更新为 `{ 40: "离火金猊", 100: "厚土麒麟", 200: "太白剑灵", 300: "九天朱雀" }`；`PAGODA_DAO_TITLE_FLOORS` 扩展为 **25 枚永久道号**（首枚 F5 `破阵新秀`，里程碑 F100 `百重筑基镇塔尊` / F200 `二百重金丹剑圣` / F300 `三百重万古塔尊`）；300 层首通总计 `180,539` 灵石 / `324,564` 修为，扫荡 `1..300` 合计 `6,555` 灵石 / `8,284` 基础修为及 `点灵石60 / 洗练砂69 / 天工玉27 / 淬灵晶6`。
  - **UI 与日志升级**：`PagodaPanel.tsx`（零内联 `style=`）升级为「三百重试炼塔 · 元神出窍 · 模拟试炼 · 战败不陨」，展示四级首领徽章、机制特征、破局构筑指引、25 阶道号与 `[40, 100, 200, 300]` 灵兽里程碑；新增 9 档智能楼层筛选栏（默认 `当前进度`）；`GameSession.ts` 优化 `pagoda.challenge_failed` / `pagoda.floor_cleared` 日志文案。
  - **策划与数值表格同步（`AGENTS.md` §1.8）**：全部通过 `npx tsx` 从生产模块实时导出写入：
    - [2_对象数值模型表.xlsx](docs/tables/2_对象数值模型表.xlsx)：`敌人` Sheet 更新 `fighter.passives` 联合类型说明并写入完整 **359 名战斗对象**（15 遭遇 + 4 雷劫 + 16 秘境 + 24 宗门 + 300 试炼塔[240/45/12/3]），汇总公式更新至 `A21:A379`（合计行 `R380`）；`世界!E48` 同步为 300 层 / 4 季冷却 / 25 道号。
    - [3_公式逻辑表.xlsx](docs/tables/3_公式逻辑表.xlsx)：`公式总目录` 连续扩展至 `F01..F50`（更新 `F35` / `F47`，新增 `F48` 线性平台演进、`F49` 元神出窍模拟、`F50` 25 道号规则）；`L3-L4 战斗核心公式` 更新规则 13 并新增规则 14（下移验算器并修正全部引用）；`L3-L4 深度系统公式` 补齐 300 层曲线/首领倍率/终局三重机制与 F100 实时 Excel 验算器（`HP=4150`、无盾领域伤=`107`），下移淬炼表并修正全部引用。
    - [5_补充系统与配置表.xlsx](docs/tables/5_补充系统与配置表.xlsx)：重建 `试炼塔与道号`（300 层全量配置 + 核心属性 + 被动/破局指引 + 动态 `COUNTA/COUNTIF/SUM` 汇总 + 25 阶道号）；`词条、Buff与护盾图鉴` 替换 5 条旧塔Buff为 21 条大/终局首领独特Buff + 1 条 `聚气蓄势` 模板（`29 属性 / 157 Buff / 150 护盾`，新增 5 项首领被动护盾）；`洞府灵兽与本命法宝` 更新灵兽首通解锁层位为 `40/100/200/300`；`世界配置与系统待扩展项` 新增 300 层试炼塔实装项并修正合并区位移。
- **Tests / Validation**：
  - 模块级验证（各负责环节实测通过）：
    - `@battle-mech`：`npx vitest run src/modules/battle/ src/app/battleReport.test.ts src/app/LifeEventsRuntime.test.ts` **4 文件 / 44/44 通过**（`seed: 314159` 金标未漂移）。
    - `@pagoda-core`：`npx vitest run src/modules/pagoda/ src/app/DeepSystemsRuntime.test.ts` **2 文件 / 16/16 通过**（含线性平台式曲线断言、F20/F40/F100/F200/F300 错配压制与针对构筑 `< 60` 行动破局、残血 `25` 连续模拟战败无损不致死与推季无终局事件）。
    - `@pagoda-ui`：`npx vitest run src/ui/` **4 文件 / 65/65 通过**，`npm run typecheck` **0 错误**。
  - **5 份 `docs/tables/*.xlsx` 联合审计（`openpyxl` + `export_live.json`）**：共 **33 个 Sheet / 1,003 条公式**（`1_` 167、`2_` 20、`3_` 141、`4_` 63、`5_` 612），**全部零错误标记、零括号/引号失衡、与实时 TS 导出数量 100% 一致**（`96` 事件、`359` 战斗对象、`F01..F50`、`300` 层试炼塔、`25` 道号、`29` 属性 / `157` Buff / `150` 护盾）。
  - 全量门禁（`typecheck` / `npm test` / `verify:architecture` / `verify:simulation` / `verify:diff` / `build`）待独立 `@verifier` 环节实测验收。
- **Remaining Issues**：
  - `src/data/module/pagoda/index.ts` 中 F20「荆棘反刺」`description` 文案写 `6` 点，而实际数值字段 `fixedDamage` 为 `8`（UI 与 Excel 表格均已以实时数值 `8` 为准；后续可顺手修正描述文案）。
  - `docs/tables/1_事件池表.xlsx`（本次只读审计，事件池 96 条零漂移）→ `遭遇（战斗）!A22` 附注文字仍保留历史字样 `36 层试炼塔守卫`；`docs/tables/4_物品表.xlsx`（本次只读审计）→ `物品总览` 有 26 个 `COUNTIF` 沿用既往宽上界范围（如 `F4:F120`、`C4:C30`、`C4:C60`），Excel 语法完全有效且零公式错误，仅静态行界检查提示超出当前 `max_row`。
  - 本机未安装 LibreOffice，5 份 `.xlsx` 表格仅通过 `openpyxl` 公式文本/括号/引用范围及 Python 复算关键格校验，未在 Excel/LibreOffice 中重算缓存值。
  - 既有待办：真实浏览器下 300 层试炼塔筛选交互与窄屏（`<= 960px`）视觉走查尚未执行；生产包 JS 分包优化仍未开展。

### 全界面高可读性与顶级游戏 UI/UX 交互重构（Completed，2026-12-25）

- **Domain / Owner**：纯展示与交互层重构，仅修改 `src/ui/` 与 `docs/DEVELOPMENT_STATUS.md`；**零游戏规则、零数值数据、零存档结构、零表格改动**（`src/core/`、`src/modules/`、`src/data/` 及 5 份 `docs/tables/*.xlsx` 工作簿零修改、零漂移）。
- **Implemented**：
  - **`src/ui/styles.css`**：移除全局 `body { overflow: hidden }`（滚动锁定收敛至 `.game-shell`，`.start-page` 恢复自然滚动）；桌面基础字号提至 `14px`、深化主副墨色与 WCAG AA 对比度、消除全部 `<=10px` 字号；补齐四大深度面板桌面独立滚动（`.ui-scroll-panel` / 自定义细滚动条）及全套共享设计系统类（`.elem-*`、`.rarity-*`、`.tier-*`、`.ui-filter-*`、`.ui-search-input`、`.ui-progress-*`、`progress.ui-progress-track`、`.ui-level-pips`/`.pip`、`.req-chip`、`.ui-hero-card`、`.ui-bench-zone`、`.ui-weakness-chip`、`.kbd-hint`、`.dock-dot*`、`.advisor-*` 含 `.advisor-chip.is-warn`、`.hotkey-*`、`.pagoda-*`、`.stat-val-pos/neg`、`.topbar-*`、`.start-*`、`.gauge-fill`），强化日志分类左侧色条与弹窗层次。
  - **`StatusBar.tsx`**：气血/真气/修为改用按真实上限计算的 `.gauge-fill` 比例填充条（不引入 `role="meter"`）；顶栏补充灵石/声望状态胶囊（负声望高亮），新增 `全局暂停或继续`（`onTogglePause`）与 `查看快捷键`（`onToggleShortcuts`）快捷按钮。
  - **`StartScreen.tsx`**：主灵根、天赋、八字日主与五行亲和统一接入 `.elem-badge.elem-*`；通过 `deriveAffinityElementModifiers` 实时预览先天五行 `属强/属抗`（随种子即时更新，正负值色标区分），并高亮突出高先天五维（`>= 8`）。
  - **`GameScreen.tsx`**：抽出共用 `togglePause` helper 同时服务 `StatusBar` 与全局 `Space` 快捷键；接入全局快捷键（`Space` 暂停/继续、`1`–`8` 切换底栏 8 大页签、`?` 开关快捷键指南弹窗、`Escape` 关闭，自动忽略输入框与修饰键）；为 7 个功能页签渲染空元素 `.dock-dot` 可行动红点（保持 8 个页签 `textContent` 严格不变）及 `[1]`–`[8]` 提示；右侧「当前修行」升级为可点击快捷跳转并增加「道途指引」`.advisor-list`（最多 3 条高价值提示，含低血量警示）；向 `SectPanel` 实时传入 `itemCounts={inventoryState.counts}`；移除顶栏下方独立的 `EndgamePanel` 区块（不再顶下三栏主体），终局时仅在「修炼」页签显示警示红点引导。
  - **`LogPanel.tsx`**：新增快捷分类胶囊（`全部 / 奇遇事件 / 修炼突破 / 战斗历练 / 宗门洞府`）与关键词搜索框（`aria-label="搜索事件记录"`），扩展日志下拉筛选覆盖深度系统事件类型，并严格保持 `.log-summary` 在无 `debugDetail` 时为 `span:last-child`；**终局时在 `character.died` 终局事件行同一行末尾内联渲染「再入轮回」按钮**（`奇遇事件`/`战斗历练` 分类均保留 `character.died` 行，搜索无匹配时兜底展示「暂无匹配记录 + 再入轮回」）。
  - **`CharacterSheetPanel.tsx`**：三件已穿戴装备槽位同步呈现锻造品质徽章（`.rarity-badge.rarity-*` + `+temperLevel`）与经淬炼缩放后的词缀修正摘要；新增属性速查搜索框（`aria-label="筛选属性"`）；五行标签接入 `.elem-badge`，正负属性强化/抗性/回气/修炼值着色高亮。
  - **`LoadoutConfigModal.tsx`**：装备当前栏与卡片同步呈现锻造品质、词缀阶级（`.tier-badge`）、五行徽章与缩放后词缀；新增兵器类型（8 系）、心法五行（5 行）及武技（`全部 / 仅看当前可装 / 无属性兵器 / 五行法术`）筛选胶囊。
  - **`BattleReportModal.tsx`**：新增键盘切回合（`ArrowLeft` / `ArrowRight`）与推演中 `Space` 显示全部（忽略输入框），按钮附 `<kbd className="kbd-hint">` 提示（不改变按钮可访问名称）；双方五行面板接入 `.elem-badge`、正负色标与负抗 `.ui-weakness-chip`（`弱X`）。
  - **`GameplayPanel.tsx`**：修炼突破卡增加模式徽章、进度条与超额冲关分提示；行囊补全锻造品质/词缀渲染，功法增加五行与武技筛选、装备增加部位筛选、炼丹炉增加可炼筛选与材料 `.req-chip` 并提供「炼制 ×5」批量炼制；历练增加气血/真气迷你进度条、「定位当前境界秘境」按钮、妖兽五行强弱及负抗 `.ui-weakness-chip`。
  - **`ForgingPanel.tsx`**：根容器支持 `.ui-scroll-panel`；新增槽位/已穿戴筛选胶囊与「一键拆解全部富余（×N）」（严格保护已穿戴 1 件）；锻造台重组为 `① 阶位晋升 / ② 词条塑形 / ③ 数值精铸` 三大 `.ui-bench-zone`；词缀卡增加阶级/五行/双刃负值高亮及主副掷值完美度进度条；穿戴共鸣区域增加五行与古宝实时进度追踪器。
  - **`SectPanel.tsx`**：未入门与已入门视图均接入 `.ui-scroll-panel`；未入门增加「当前可入 / 正道 / 中立·魔道」筛选与逐项 `.req-chip` 诊断；已入门增加 6 阶职阶可视化步进条、晋升贡献进度条、接收实时 `itemCounts` 的丹材/灵石充足度诊断，以及任务/宝库/藏经阁三套筛选胶囊。
  - **`SanctuaryPanel.tsx`**：接入 `.ui-scroll-panel` 与 `ArrowLeft`/`ArrowRight`/`Home`/`End` 页签键盘导航；移除易造成双倍触发误解的手动「结算本季产出」按钮，改为只读「洞府四季灵收总览条」（含 4 季 `.ui-level-pips`）；设施展示 5 级点阵与 `当前 → 下一级` 对比及 `.req-chip` 消耗诊断；灵兽园支持拥有/五行筛选、置顶出战灵兽与 12 级四阶进化条；本命法宝未凝练时提供 `1阶 / 5阶化神 / 9阶先天道宝` 成长预览切换，已凝练时展示 9 阶进度与 5 阶「本命神通」重点卡片。
  - **`PagodaPanel.tsx`**：接入 `.ui-scroll-panel` 并彻底移除全部内联 `style={{ ... }}` 对象（全部迁入 `.pagoda-*` 与 `.ui-*` CSS）；顶部新增「下一目标层 / 绝巅圆满」Hero Spotlight 卡片（含五行、负抗弱点、首领被动、属性、奖励与精确「挑战第 1 层」/「一键扫荡」/「道号谱」入口）；补全 36 层 `<progress>` 进度条、4 大稀有灵兽里程碑与多维楼层筛选胶囊。
- **Tests / Validation**：
  - **全量门禁（#56）**：`npm run verify` 退出码 `0`（`typecheck` 0 错误；Vitest **`111/111` 测试文件 / `1171/1171` 用例全部通过**，耗时 `180.91s`，含 `src/ui/App.test.tsx` **`33/33`**；`verify:architecture` `架构检查通过`；`verify:simulation` `full-life` 200 局 + `character-genesis` 2000 局全部通过；`verify:diff` 通过）。
  - **截图驱动视觉打磨与终局内联复验（#59 `GameplayPanel.tsx` / #60 `styles.css` / #62 复验 + 终局「再入轮回」内联改造）**：`typecheck` 0 错误、`npx vitest run src/ui/` **`4/4` 文件 / `63/63` 用例全部通过**（`11.14s`，含 `App.test.tsx` **`33/33`**）、`verify:architecture` 通过、`verify:diff` 通过、`vite build` **`1.04s`**（`dist/index.html` **`0.40 kB`** / gzip `0.29 kB`、`dist/assets/index-CnEKbpw1.css` **`73.59 kB`** / gzip **`14.20 kB`**、`dist/assets/index-DvCUPNrW.js` **`1,068.78 kB`** / gzip **`286.34 kB`**）。
  - **Headless Chrome 1440×900 真实截图走查**：覆盖 `StartScreen`、全部 8 个主界面页签与快捷键指南弹窗，零水平/垂直溢出（`1440×900`）；已修复并复验通过 5 项视觉细节（`.hotkey-list` 改为左右并排对齐、`PagodaPanel` 紧凑里程碑徽章/聚焦头排/`0/36` 进度条清晰描边、`CharacterSheetPanel` 属性标签完整不截断、`ExplorationPanel` 攻击属强徽章显式携带五行字形如 `木强+12`、`ForgingPanel` 六列单行紧凑通货条及 `StatusBar` 进度条右侧留白）。
  - **代码卫生**：25 个 `src/ui/` TS/TSX 文件零 `any`/`as any`/`Math.random`/`Date.now`/`@ts-*`，`PagodaPanel.tsx` 零内联 `style=`，5 份 `docs/tables/*.xlsx` 表格零修改、零漂移。
- **Remaining Issues**：
  - 尚未在真实浏览器执行窄屏/移动端（`<= 960px` / `<= 640px`）视觉走查及后期状态（已锻造词缀/已入宗门/已收服灵兽/试炼塔首领层）全交互点击巡检。
  - 生产包 JS 产物为 `1,068.59 kB`（gzip `286.36 kB`），存在非阻塞的 Rollup `> 500 kB` chunk 体积警告（未做代码分包，不影响功能）。
  - 5 份 `docs/tables/*.xlsx` 工作簿本次无变动、零漂移（既往记录：本机未安装 LibreOffice，未做重算缓存值校验）。

### 四大深度系统（炼器词条 / 八大宗门 / 洞府灵兽本命 / 36层试炼塔）与炼丹事件海量扩充（Completed，2026-12-25）

- **Domain / Owner**：
  - `forging`（唯一 State Owner）：新建 `src/modules/forging/`（8 文件）与 `src/data/module/forging/index.ts`，持有 `currencies`、`imprints`、`totalForges`、`totalSalvages`；实现 6 大锻造通货（点灵石/天工玉/洗练砂/崇高灵粹/锁词符/淬灵晶）、品质上限（凡器 0/0 → 灵器 1/1 → 宝器 2/2 → 古宝 3/3）、**64 组 × 4 阶（凡纹/灵纹/玄纹/道纹）= 256 条分阶前后缀**（覆盖全部 29 项 `BattleStats`，含 10 组双刃狂暴后缀 `+属强/-属抗`）、6 项锻造操作（点灵/升华/重铸/添词/神圣洗值/淬炼 0..10 按 `× (1 + temperLevel * 0.03)` 缩放）、锁词/解锁、富余装备拆解（保护 1 件穿戴）及 Query 期纯派生的 **6 大共鸣**（建木回春/赤炎焚天/后土不灭/太白诛仙/玄冥镇海/三才古宝）。
  - `sect`（唯一 State Owner）：新建 `src/modules/sect/`（8 文件）与 `src/data/module/sect/index.ts`，实现 **8 大宗门 × 6 职阶 = 48 档**（含正道/中立/魔道与声望/五行亲和门槛、每季俸禄、常驻属性加成与 40 项职阶护盾）、**24 名晋升试炼守关**（非致命幻境战斗）、**24 项任务**（8 共通 + 16 专属，覆盖 `patrol`/`alchemy`/`donation`/`bounty`）、**32 项宝库兑换**（16 共通 + 16 专属限购）与 **32 门藏经阁典籍**（8 宗门 × 2 心法 + 2 武技，全部复用真实规范 ID）。
  - `sanctuary`（唯一 State Owner）：新建 `src/modules/sanctuary/`（8 文件）与 `src/data/module/sanctuary/index.ts`，实现 **4 大设施 × 5 级 = 20 档**（聚灵阵每季修为；百草灵田/地火丹器室每 4 季产材料与洗练砂/淬灵晶；护山大阵防御与 5 项护盾，纯确定性无 RNG）、**15 只五行灵兽**（每行 3 只，1～12 级四阶进化 `1-3/4-6/7-9/10-12` 乘 `stageBonusScale`，各含被动护盾与专属招式）与 **8 种本命法宝器型 × 5 行 × 9 阶**（筑基 `realmIndex >= 5` 可凝练，5 阶起解锁带法宝五行本命神通大招，含 8 项基础护盾）。
  - `pagoda`（唯一 State Owner）：新建 `src/modules/pagoda/`（8 文件）与 `src/data/module/pagoda/index.ts`，实现 **36 层试炼塔**（炼气/筑基/金丹/元婴各 9 层，禁跳层、非致命幻境战斗；含 **12 名首领被动** `fixedDamage 3→190`；F9/F18/F27/F36 首通分别解锁稀有灵兽 `离火金猊`/`厚土麒麟`/`太白剑灵`/`九天朱雀`；首通领全奖、重战领 `sweepYield`、扫荡严格 **4 季冷却**）及 **12 大道号**（每 3 层解锁，最高已解锁生效）。
  - `inventory` / `exploration`：新增 `inventoryConsumeItem`（`inventory.consume_item`，守卫未知物品/非正整数/余量不足/穿戴中保留 ≥1 件除非 `allowEquipped: true`）与 `itemConsumed` 事件；保留 73 件装备底材，将材料 **8 → 16**、丹药 **8 → 16**、炼丹配方 **8 → 16** 翻倍扩充，并将全部 16 种材料接入 4 大历练秘境妖兽掉落池。
  - `life-events`：新增零 RNG 条件 `sect.joined`、`sect.none`、`sect.is`、`pagoda.at_least`（经 `LifeEventExternalContext` 可选 `sectId`/`pagodaHighestFloor` 注入）与效果 `forging.add_currency`、`sect.add_contribution`、`sanctuary.unlock_beast`；事件总量 **72 → 96**（终局 5、遭遇 15、季恢复 5、修炼 12→18、日常 15→22、奇遇 20→31，`修炼+日常+奇遇` 3～6 分支占比 **67/71 = 94.4%**），覆盖全部 6 大通货、8 新材料、8 新丹药与 3 只灵兽解锁，零 `technique.learn` 与零自动拜宗。
  - `app` / `ui`：`GameState`/`localSave` 兼容新增可选 `forging`/`sect`/`sanctuary`/`pagoda` 切片；`assembleGameplay.ts` 接入 4 模块（合并 24 宗门守关 + 36 试炼塔守卫共 **95 名战斗对象**，非致命 `resolveIllusionEncounter` 与 `battleContinue` 幂等结算，灵兽解锁幂等去重，`seasonAdvanced` 挂载宗门季俸与洞府周期产出）；战斗属性按 `affinity → tech → gear → forging → sect → sanctuary → pagoda` 顺序聚合；新建 4 个解耦面板 `ForgingPanel.tsx`/`SectPanel.tsx`/`SanctuaryPanel.tsx`/`PagodaPanel.tsx`，`eventFeed.ts` 与 `characterDetails.ts` 完整适配新条件/来源/摘要，底部页签栏扩充为 **8 页签**（修炼 / 人物 / 行囊 / 历练 / 炼器 / 宗门 / 洞府 / 试炼塔）。
- **Implemented**：
  - 完成四大深度系统闭环、通用物品消耗守卫、炼丹与事件大规模扩充及全链 UI/存档/战斗整合。
  - **策划与数值表格同步（`AGENTS.md` §1.8）**：全部更新 [1_事件池表.xlsx](docs/tables/1_事件池表.xlsx)（7 Sheet，96 事件全量同步与总览公式修正）、[2_对象数值模型表.xlsx](docs/tables/2_对象数值模型表.xlsx)（3 Sheet，新增 4 切片状态模型 + 完整 **95 名战斗对象**）、[3_公式逻辑表.xlsx](docs/tables/3_公式逻辑表.xlsx)（7 Sheet，恢复并补齐 `F01..F47` 无重复无缺失总目录 + `F19` 改 29 项 + 新增「L3-L4 深度系统公式」与实时 Excel 验算器）、[4_物品表.xlsx](docs/tables/4_物品表.xlsx)（8 Sheet，73 装备 / 50 心法 / 85 武技+1 保底 / 16 丹药 / 16 材料 / 16 配方 + 新增「炼器通货与词条图鉴」6 通货/6 共鸣/256 词缀 + 新增「宗门宝库与藏经阁」32 宝库/32 藏经）、[5_补充系统与配置表.xlsx](docs/tables/5_补充系统与配置表.xlsx)（8 Sheet，重建含全部 16 材料的完整掉率表 + 新增「八大宗门与任务」「洞府灵兽与本命法宝」「试炼塔与道号」 + 护盾图鉴扩至 145 条含宗门/洞府/灵兽/本命 + 更新待扩展项）；`audit_tables_v2.py` 审计输出 **`AUDIT_PASSED_ZERO_ISSUES`**（共 **33 个 Sheet / 996 条 Excel 公式零错误**，与 `npx tsx` 实时导出 JSON 100% 数量对齐）。
- **Tests / Validation**：
  - 新增/更新模块与端到端测试：`src/modules/forging/Module.test.ts`、`src/modules/sect/Module.test.ts`、`src/modules/sanctuary/Module.test.ts`、`src/modules/pagoda/Module.test.ts`、`src/app/DeepSystemsRuntime.test.ts`（5 项深度系统全链路 E2E），并同步确定性金标（`LifeEventsRuntime.test.ts`、`createGameRuntime.test.ts`、`RuntimeGame.resources.test.ts`、`App.test.tsx`）。
  - 代码全量验证门禁（`verifier` 实测通过）：
    - `npm run typecheck`（`tsc --noEmit`）：退出码 `0`（0 错误）。
    - `npm test`（`vitest run`）：**`111/111` 测试文件 / `1163/1163` 用例全部通过**（`176.47s`）。
    - `npm run verify:architecture`：`架构检查通过`（0 违规）。
    - `npm run verify:simulation`：`passed: true`（`full-life` 200 局 + `character-genesis` 2000 局，`failedCheckIds: []`）。
    - `npm run verify:diff`：退出码 `0`。
    - `npm run build`（`vite build`）：`930ms` 构建成功（`dist/index.html` `0.40 kB`、`dist/assets/index-Ro3L9Mcz.css` `55.87 kB`、`dist/assets/index-CGUCKdfy.js` `1,014.45 kB` / gzip `272.09 kB`）。
- **Remaining Issues**：
  - 尚未在真实浏览器中对桌面端（`100svh`）与窄屏（`<= 960px`）的 **8 页签底部栏**及新增 4 个面板（炼器 / 宗门 / 洞府 / 试炼塔）执行视觉与交互走查。
  - 生产包 JS 产物体积为 `1,014.45 kB`（gzip `272.09 kB`），存在 Vite `> 500 kB` chunk 体积警告（未做代码分包，不影响功能）。
  - 本机未安装 LibreOffice，5 份 `.xlsx` 表格仅通过 `openpyxl` 语法/公式文本/引用范围与实数对齐审计，未在 Excel/LibreOffice 中重算缓存值。

### 五行属强/属抗数值系统（仿 DNF）、双分类 85 武技重构与 8 系 55 兵器底材扩充（Completed，2026-12-24）

- **Domain / Owner**：
  - `battle`（唯一 State Owner）：`StateSchema.ts` 将战斗属性从 `19` 项扩充至 `29` 项（新增木/火/土/金/水 5 项属强 `*Boost` 与 5 项属抗 `*Resist`，均允许负值）；新增 `CONVENTIONAL_WEAPON_TYPES`（7 类：`剑 / 刀 / 枪 / 锤 / 鞭 / 鼎 / 印`）、`WEAPON_TYPES`（8 类：加入 `异质`）与 `MartialArtKind`；`BattleMove`、`FighterInput`、`BattleConfig`（可选 `elementK=220`、`elementMinMultiplier=0.1`）与 `BattleFact.damage` 支持可选元素归属；`Attributes.ts` 导出 `deriveAffinityElementModifiers`（`baseline: 220, boostPerPoint: 0.08, resistPerPoint: 0.06`，`-0` 归一化为 `0`）与 `computeElementalMultiplier`（`max(minMult, 1 + (boost - resist) / elementK)`）；`Module.ts` 结算 `effectiveElement = move.element ?? actor.input.element` 并应用元素倍率；全部 `15` 个 `ENEMY_TEMPLATES` 与 `4` 个 `TRIBULATION_ENEMIES` 补齐正负属强/属抗与招式元素标签。
  - `inventory`（唯一 State Owner）：移除 `棍 / 拂尘 / 暗器`，新增 `枪 / 锤 / 鞭 / 鼎 / 印 / 异质`；`EquipmentItemDefinition` 新增可选 `weaponElement?: BattleElement`；`validateInventoryTable.ts` 强制校验 `异质` 武器必须带合法 `weaponElement`、法术攻击为正且物理攻击不得为正，禁止常规武器与非武器携带 `weaponElement`；`queryInventoryLoadout` 返回 `weaponElement`；`src/data/module/inventory/index.ts` 重写为 **55 件兵器底材**（7 类常规 × 5 = 35；5 行异质 × 4 = 20，纯法攻特化并附对应属强）+ 12 件防具 + 6 件饰品 = **73 件凡品装备底材**（全部唯一 `implicitLabel` 与唯一护盾 ID）。
  - `techniques`（唯一 State Owner）：`src/data/module/techniques/arts.ts` 重写为 **85 门武技**（**35 门无属性武技**：7 类常规兵器各 5 门，一般为物理伤害、属性跟随主修心法；**50 门有属性武技**：五行各 10 门，绑定对应主修心法元素、一般为法术伤害，五系差异化定位）；`index.ts` 为全部 45 门非入门心法补充主题属强/属抗与弱点（保留 5 门入门主灵根凡品心法不变以维持兼容）；`validateTechniqueTable.ts` 新增 `validateMartialArtsTable`；`Query.ts` 新增 `activeElement`；`Module.ts` 同步校验兵器类型与主修心法五行并自动卸下不兼容武技。
  - `exploration` / `life-events`：秘境 16 只怪物补齐属强/属抗与元素标签，掉落池实现 **73 件装备 / 50 门心法 / 85 门武技 100% 覆盖**；`演武入门` 5 条分支更新为对应兵器与「无属性 + 有属性」双武技组合（`金灵演剑` / `火灵演刀` / `土灵演锤` / `木灵演鼎` / `水灵演鞭`）。
  - `app` / `ui`：`BattleRuntime.ts` 注入先天亲和派生的属强/属抗及 `activeElement`；`presentation.ts` 与 `characterDetails.ts` 扩充 29 项战斗属性、负值说明、先天亲和转换来源与 `elementalDamageDetail`；`battleReport.ts` 区分「X属性物理伤害 / X属性法术伤害」；`CharacterSheetPanel.tsx` 新增「五行强化与抗性」第 7 组；`LoadoutConfigModal.tsx`、`GameplayPanel.tsx`、`GameScreen.tsx` 与 `BattleReportModal.tsx` 展示 `异质·X`、双分类武技徽章、错配禁用说明与双方属强/属抗面板。
- **Implemented**：
  - 完成 DNF 风格五行属性强化与抗性数值体系（含负数）、无属性 35 + 有属性 50 双分类差异化武技重构、8 类 55 把兵器底材（含 20 把纯法攻异质兵器）扩充及全链 UI 接入。
  - **纯只读热点路径优化（零行为/金标漂移）**：为 `queryInventoryItem` / `queryInventoryLoadout` 与 `queryTechniqueLoadout` 引入模块级 `WeakMap` ID 索引，并将 `deriveBattleStats` 改为单趟 `O(29 + M)` 累加（无主动 Buff 时跳过 `effectiveModifiers` 临时 `Map` 分配），保持浮点加法顺序与金标完全一致，消除全量模拟器回归接近 Vitest 60s worker RPC 超时阈值的问题。
  - **策划与数值表格同步（`AGENTS.md` §1.8）**：全部更新 [1_事件池表.xlsx](docs/tables/1_事件池表.xlsx)、[2_对象数值模型表.xlsx](docs/tables/2_对象数值模型表.xlsx)、[3_公式逻辑表.xlsx](docs/tables/3_公式逻辑表.xlsx)、[4_物品表.xlsx](docs/tables/4_物品表.xlsx)、[5_补充系统与配置表.xlsx](docs/tables/5_补充系统与配置表.xlsx)，`audit_tables.py` 审计输出 **`AUDIT_PASSED_ZERO_ISSUES`**（共 **811 条公式零错误**；武技分类 `无属性: 35 / 有属性: 50 / 保底: 1`；常规兵器各 5、五行各 10）。
- **Tests / Validation**：
  - 新增/更新模块与端到端测试：`src/modules/battle/Module.test.ts`、`src/modules/inventory/Module.test.ts`、`src/modules/techniques/BattleEquipment.test.ts`、`src/app/BattleRuntime.test.ts`、`src/app/characterDetails.test.ts`、`src/app/battleReport.test.ts`、`src/ui/App.test.tsx`。
  - 确定性种子测试同步：`src/app/LifeEventsRuntime.test.ts`（`seed: 314159` 因 `火灵演刀` 改为 `["断金劈", "炎弹连珠"]` 及五行数值生效，于第 446 季 / 1784 Tick / 113 岁 `筑基大圆满` 战败于 `古墓千年旱魃`，5516 条事件，新 SHA-256 `2b43a78f926c2a081893e089298dc36412c4b00743445d79b6f92c6d19a10010`）、`src/app/RuntimeGame.resources.test.ts`（寿终闭环单局改用 `seed: 3`：`白帝纳气诀` 143 岁寿尽）、`src/ui/session/GameSession.test.ts`（平和池 `seed: 314159` 过三阶雷劫至 254 年 / 256 岁寿尽自动停止）。
  - 门禁：`npm run verify && npm run build` 覆盖 `typecheck`、Vitest（`106` 个测试文件 / `1116` 个用例）、`verify:architecture`、`verify:simulation`（200 局完整人生 + 2000 局创生统计）、`verify:diff` 与 `vite build`；`src/` 中已无 `棍 / 拂尘 / 暗器` 残留。
- **Remaining Issues**：
  - 尚未在真实浏览器中对桌面端（`100svh`，人物面板现为 7 组属性）与窄屏（`<= 960px`）执行视觉走查及战报弹窗属强/属抗面板布局核验。
  - 生产包 JS 产物为 `687.48 kB`（gzip `189.50 kB`），存在 Vite `> 500 kB` 体积警告（未做代码分包，不影响功能）。
  - 本机未安装 LibreOffice，5 份 `.xlsx` 表格仅通过 `openpyxl` 语法/公式文本/引用范围与读回审计，未在 Excel/LibreOffice 中重算缓存值。

### 终局雷劫死亡优先级修复、人物全属性面板/弹窗配置暂停与一屏紧凑布局（Completed，2026-12-24）

- **Domain / Owner**：
  - `life-events`（唯一 State Owner）：在 `LifeEventBase` 新增可选 `priority?: number`（`validateLifeEventPools.ts` 校验为有限数值）；`LifeEventScheduler.selectOne` 在 `weightedPick` 前先过滤出 `priority` 最大值子集（优先级相同时零额外 RNG 消耗）；新增并导出 `lifeEventsTriggerTerminal`（`life_events.trigger_terminal`）命令用于即时触发终局死亡事件（记录事件历史、广播 `life_event.triggered`、调用 `characterDie` 并清空挂起续段）。
  - `resources` / `app`：`ResourcesApplyChangePayload` 新增可选 `suppressDeath?: boolean`；`BattleRuntime.ts` 新增 `onTribulationDefeat` 回调，在 `deathCause === "天劫" && report.outcome === "defeat"` 时以 `suppressDeath: true` 同步资源并优先调用 `lifeEventsTriggerTerminal({ eventId: "天雷劫陨" })`；`assembleGameplay.ts` 仅在存活且满足大境界失败条件时置 `突破引动天劫`（兼容自定义 `凡人→炼气` 策略测试）。
  - `data/module/life-events`：`天雷劫陨` 设 `priority: 20`，`重伤败亡` 设 `priority: 10`，并同步更新 `chainSchedule`；将非终局事件 `强行冲关`（`引动天雷`）改为置 `心魔深种`、`雷池淬体`（`雷劫失控`）改为置 `败战道伤`，消除非雷劫化形战斗渠道误触发 `天雷劫陨`。
  - `app`（同源只读查询）：新建 `src/app/characterDetails.ts`（`buildPlayerCharacterDetails`）并在 `BattleRuntime.ts` 注册导出 `playerCharacterDetailsQuery`，复用现有战斗派生、修炼效率、护盾与寿元逻辑汇总全部人物属性及公式/实时计算明细（零规则重复）。
  - `ui`：`GameSession.ts` 新增 `characterDetails`、`configModalOpen`、`configModalTab`、`debugMode`（默认开启）及弹窗开关方法，**配置弹窗打开期间自动暂停事件推进，关闭后恢复**；新增 `CharacterSheetPanel.tsx`（人物面板）与 `LoadoutConfigModal.tsx`（沿用战报弹窗样式的 5 槽卡片配置弹窗，零 `<select>` 下拉框）；统一全局 Debug 开关至 `StatusBar.tsx`；移除 `GameplayPanel.tsx` 功法配置下拉框；更新 `GameScreen.tsx` 为 4 页签（修炼 / 人物 / 行囊 / 历练）并在 `styles.css` 实现桌面 `100svh` 一屏紧凑布局（`<= 960px` 回退自然纵向流）。
- **Implemented**：
  - **终局雷劫死亡优先级修复**：`天雷劫陨` 仅由突破大境界与雷劫化形战斗失败触发（战败即时触发，平局存活置 `突破引动天劫`），且在终局池内通过 `priority=20 > 10` 严格优先于普通战斗失败死亡 `重伤败亡`。
  - **人物面板与悬停/Debug 公式**：新增「人物」页签，按 6 组紧凑展示资源与道途、攻击、防御与生存、速度与暴击、真气与修炼（含当前主修心法名）、先天命格与五行亲和的全部当前属性；鼠标悬停或键盘聚焦显示大白话介绍，开启全局「Debug模式」时同步显示计算公式与代入数值；底行 3 组提示向上弹出（`place-above`）防止底边裁切。
  - **无下拉框配置弹窗与暂停推进**：武器、防具、饰品、心法、武技全部通过战报同款卡片弹窗配置，移除界面配置下拉框；弹窗打开期间自动暂停事件推进并禁用调速按钮，关闭弹窗后恢复。
  - **一屏紧凑化布局**：桌面端（`min-width: 961px`）锁定 `100svh` 高度，压缩顶栏、三栏与底栏间距，移除独立页脚，保证主视图一屏呈现无需整页滚动（窄屏保留自然滚动）。
  - **策划与数值表格同步（`AGENTS.md` §1.8）**：更新 [1_事件池表.xlsx](docs/tables/1_事件池表.xlsx)（`总览与调度规则!N5`、`终局!K6:K7`、`修炼!K32/O35`、`奇遇!K50/O53`）、[3_公式逻辑表.xlsx](docs/tables/3_公式逻辑表.xlsx)（`L3-L4 事件抽取与掉落公式!C6/E6/B8/C8/E8`）与 [5_补充系统与配置表.xlsx](docs/tables/5_补充系统与配置表.xlsx)（`世界配置与系统待扩展项!C35/E35`）。脚本审计 5 份表格共 **621 条公式零错误**（`AUDIT_PASSED_ZERO_ISSUES`，且非终局表无残留 `突破引动天劫` 写入引用）。
- **Tests / Validation**：
  - 新增/更新测试：`src/app/RuntimeGame.terminals.test.ts`（+3 项雷劫终局与 30 种子优先级回归）、`src/app/characterDetails.test.ts`（1 项全属性与心法名明细验证，已修复 `+心法·${activeTech.name}` 字符串后通过）、`src/ui/App.test.tsx`（24 项，覆盖 4 页签、无下拉框弹窗配置、人物面板悬停提示/Debug 公式切换、弹窗暂停与恢复）。
  - `src/app/LifeEventsRuntime.test.ts`：`seed: 314159` 金标 SHA-256 保持不变。
  - 全量验证 `npm run verify && npm run build` 全部通过（退出码 `0`）：`typecheck` 0 错误；Vitest `106` 个测试文件 / `1111` 个用例全部通过；`verify:architecture` 通过；`verify:simulation`（200 局完整人生 + 2000 局创生统计）通过；`verify:diff` 通过；`vite build` 生产构建成功（880ms）。
- **Remaining Issues**：
  - 尚未在真实浏览器中对桌面端（`100svh` 多种常见分辨率）及窄屏（`<= 960px`）执行一屏无滚动视觉走查、Tooltip 边界定位与弹窗键盘焦点/动画验收。
  - 生产包 JS 产物体积为 `624.29 kB`（gzip `176.24 kB`），Vite 提示超过 `500 kB` 阈值（本次未做代码分包，不影响功能）。
  - 本机未安装 LibreOffice，`.xlsx` 表格已通过 `openpyxl` 语法/公式文本/引用范围与读回审计，未在 Excel/LibreOffice 中重算缓存值。

### 仿《流放之路》装备底材体系与新增 10 件装备（8 防具 + 2 饰品）（Completed，2026-12-23）

- **Domain / Owner**：
  - `inventory`（唯一 State Owner）：将 `EquipmentItemDefinition.grade` 类型收窄为 `"凡品"`（全部 38 件装备底材不设品级、统一为凡品；消耗品与材料原有品级保留不变）；强化 `validateInventoryTable.ts`，拒绝任何非凡品装备底材，并复用 `EQUIPMENT_BASE_ARCHETYPES` 严格校验底材流派与槽位/兵器类型匹配关系、非空 `implicitLabel`、`implicitModifiers` 与 `implicitShields`（全表护盾 ID 唯一且数值/冷却合法）；`queryInventoryLoadout` 已统一聚合 `modifiers + implicitModifiers` 与 `shields + implicitShields`；装备穿戴无境界限制（`realmTier` 仅表示秘境掉落阶位）。
  - `data/module/inventory`：为原有 28 件装备全部补齐 `baseArchetype`、`implicitLabel`、`implicitModifiers` / `implicitShields`（**总聚合属性与护盾 100% 等价**，零金标漂移）；新增 **10 件装备底材**（8 件防具 + 2 件饰品），装备总数由 `28 → 38`（20 把五系兵器 + 12 件防具底材覆盖全部 7 种防具流派 + 6 件饰品）；**全部 38 件装备底材 `grade` 统一为 `"凡品"`**。
  - `data/module/exploration`：将新增 10 件装备底材全部接入 4 大秘境装备掉落池（池总权重：`清风灵脉` 22、`玄冥荒原` 24、`紫府古墟` 24、`太虚魔渊` 22）。
  - `ui`：`GameplayPanel.tsx` 与 `styles.css` 升级装备页签与当前穿戴槽位，新增 `.archetype-chip` 底材流派徽章与 `.implicit-meta` 独立底材固有属性区块，并明确标示「底材均为凡品 · 穿戴无境界限制」「掉落·XX」。
- **Implemented**：
  - **原有 28 件底材化**：全部拆分出专属 `implicitLabel` 及对应固有属性/护盾（含 7 件原有装备护盾迁入 `implicitShields`）。
  - **全部 38 件装备底材统一为「凡品」**：筑基期 10 件、金丹期 10 件、元婴期 9 件的底材品级已全部改为 `凡品`，仅消耗品丹药（8 种）与历练材料（8 种）保留原有四品级。
  - **新增 10 件装备底材**（均无穿戴境界限制）：
    - 炼气掉落（凡品底材）：`犀皮轻甲`（`轻甲·闪避`）、`黑铁锁子鳞甲`（`鳞甲·防闪`）；
    - 筑基掉落（凡品底材）：`墨玉法袍`（`法袍·灵盾`，固有盾`墨玉灵障`）、`幽影夜行衣`（`幽衣·闪盾`，固有盾`幽影薄纱`）、`赤血珊瑚坠`（`灵佩·饰品`）；
    - 金丹掉落（凡品底材）：`青铜镇岳战铠`（`法铠·防盾`，固有盾`镇岳金盾`）、`赤蛟龙鳞战袍`（`鳞甲·防闪`）、`太阴寒玉镯`（`灵佩·饰品`）；
    - 元婴掉落（凡品底材）：`太古星辰重铠`（`重甲·物防`）、`太虚无相道衣`（`异宝·特化`，固有盾`无相虚盾`）。
  - **策划与数值表格同步（`AGENTS.md` §1.8）**：更新 [4_物品表.xlsx](docs/tables/4_物品表.xlsx)（装备页扩为 11 列、38 行且品阶全为 `凡品`，总览公式改为 `F4:F60`）、[5_补充系统与配置表.xlsx](docs/tables/5_补充系统与配置表.xlsx)（重建 306 行完整掉率表含 152 条装备掉落公式、护盾图鉴增至 11 条装备护盾、更新待扩展项说明）与 [3_公式逻辑表.xlsx](docs/tables/3_公式逻辑表.xlsx)（补充底材固有词条与固有护盾聚合规则）。脚本审计 5 份表格共 **621 条公式零错误**（`AUDIT_PASSED_ZERO_ISSUES`，装备品阶统计 `凡品: 38 / 灵品: 0 / 玄品: 0 / 真品: 0`）。
- **Tests / Validation**：
  - `src/modules/inventory/Module.test.ts`：更新为 38 件装备并新增全量底材/唯一固有标签/7 大防具流派覆盖/掉落池接线/非法底材与重名护盾拒绝/固有属性聚合测试。
  - `src/app/BattleRuntime.test.ts`：新增凡人无境界限制穿戴元婴阶底材（`太古星辰重铠`、`太虚无相道衣`、`赤血珊瑚坠`）并实时生效百分比固有词条与固有护盾 `无相虚盾` 的集成测试。
  - `src/ui/App.test.tsx`：验证装备页显示底材流派徽章、固有属性与无境界限制说明，同时保留 `灵蚕法衣` 气血上限 `179` 断言。
  - `src/app/LifeEventsRuntime.test.ts`：`seed: 314159` 金标 SHA-256 保持不变。
  - 全量验证结果见本次交付汇报。
- **Remaining Issues**：
  - 当前装备底材的固有属性与基础词条仍为固定配置；如需仿《流放之路》前后缀随机词条与洗练/通货系统，需另行设计词条池与存档实例结构。
  - 尚未在真实浏览器进行装备页桌面与窄屏视觉走查。
  - 注意：本机未安装 LibreOffice，`.xlsx` 表格已通过 `openpyxl` 语法/公式文本/引用范围审计，未在 Excel/LibreOffice 中重算缓存值。

### 投胎转世系统与开局 / 再入轮回 UI 升级（Completed，2026-12-23）

- **Domain / Owner**：
  - `data` / `rebirth`：新建 `src/data/module/rebirth/names.ts`（40 个古风姓氏 × 60 个典雅名字 = 2400 种组合，长度上限 16 字符），由 `rebirth/Query.ts`（`queryCharacterNamePool`）公开导出；`rebirthCreateCharacter` payload 扩展为可选 `{ name? }`。
  - `character`：`CharacterState` 新增可选 `readonly name?: string`（`createCharacterState` 与 `validateCharacterState` 统一校验首尾去空白后长度 `1～16`），零额外 RNG 消耗，完全兼容既有无姓名测试与金标。
  - `app`：`createGameRuntime` / `createNewGame` 透传可选 `characterName`；`gameStateProjection.ts` 保留 `name`；`BattleRuntime.ts` 战斗名使用 `c.name ?? "玩家"`；`generateGameSetup.ts` 新增纯只读同源预览 `previewGameSetup(seed)`（与正式开局共用同一套生成链）。
  - `ui`：新建 `src/ui/session/trueRandom.ts`（使用 Web Crypto CSPRNG `globalThis.crypto.getRandomValues` 生成真随机种子 `[1, 999_999_999]` 与随机修仙姓名，零 `Math.random()`、零游戏 RNG 污染）；`localSave.ts` 新增 `peekLocalSave` 与 `LocalSaveSummary`；`GameSession.ts` 管理 `hasSave`、`saveSummary`、`rebirthReason`、`rebirthRevision`、`rollSeed()`、`rollName()`、`reincarnate()`。
- **Implemented**：
  - **无存档加载 & 身故后再入轮回自动进入投胎转世页**：自动调用真随机生成全新种子与姓名；有本地存档且非身故重入时顶部展示存档摘要（姓名/境界/纪年/种子）与「继续本地存档」。
  - **可改姓名 + 真随机重掷 + 三栏实时命盘预览**：支持自由编辑姓名（1～16 字）或点「随机姓名」单换名讳；支持手填种子复现或点「重掷命数」换新种子；实时预览「世界参数（背景/灵气/综合修正）」「角色命格（主灵根/品级/开局年龄/先天寿元/可展开八字/五行亲和）」「先天五维（五项数值/说明/总和）」；点击「确认启程」后正式开启新一局。
  - **局内姓名展示**：状态栏、左栏命格、开局日志、讣告及战斗弹窗均展示角色姓名；身故点击「再入轮回」直达全新真随机投胎页。
  - **5 份策划表格同步（`AGENTS.md` §1.8）**：`2_对象数值模型表.xlsx` 补充 `name` 字段，`3_公式逻辑表.xlsx` 补充真随机种子/姓名与同源预览，`5_补充系统与配置表.xlsx` 补充姓名库统计；审计输出 `AUDIT_PASSED_ZERO_ISSUES`（581 条公式零错误）。
- **Tests / Validation**：
  - 新增 `src/modules/rebirth/CharacterName.test.ts`（4 项）；更新 `src/ui/App.test.tsx`（23 项，含无存档真随机投胎、单换姓名/重掷种子、自由改名启程、身故再入轮回自动重掷及有存档摘要恢复）。
  - 全量验证结果见本次交付汇报。
- **Remaining Issues**：
  - 尚未在真实浏览器进行投胎页桌面与窄屏视觉走查。

### 战报弹窗回合数值细节遮挡修复与变化量/步进增强（Completed，2026-12-23）

- **根因**：`src/ui/styles.css` 中 `.battle-turn-content` 将 `.battle-turn-summary` 与 `.battle-turn-detail` 强行挤在同一横向 flex 行内并设置 `white-space: nowrap; overflow: hidden;`，导致回合具体数值（回气/耗气/盾吸收/跑条/Buff 效果）被压成极窄甚至不可见；同时 `.battle-modal` / `.battle-stage-grid` 缺少 `overflow: hidden` 且 `.battle-fighter-card` 缺少 `min-height: 0`，在小屏高度下易溢出裁切。
- **Implemented**：
  - `src/ui/components/BattleReportModal.tsx`：左右 `FighterStatsPanel` 新增顶部「当前查看：第 X 回合」横幅、相对上一回合的气血/真气/护盾/跑条及 13 项属性变化量徽标（`.battle-delta`）与变动高亮（`.battle-stat-changed`）；中间栏新增「上一回合」「下一回合」步进按钮（边界禁用，点击同步重置 15 秒无操作自动关闭计时）。
  - `src/ui/styles.css`：将 `.battle-turn-content` 改为纵向两层布局（主概要在上、具体数值详情在下并允许自然换行，完整展示不再截断）；约束 `.battle-modal`、`battle-stage-grid`、`battle-fighter-card` 高度与滚动；未改变任何游戏数值公式或事件数据（5 份 `docs/tables/*.xlsx` 零漂移）。
- **Tests / Validation**：更新 `src/ui/App.test.tsx` 验证「上一回合」「下一回合」切换、回合横幅与 `.battle-delta` 变化徽标。

### 突破系统重构：小境界事件化（5因子4分支鉴定）+ 大境界雷劫化形强制战斗 + 寿尽渡劫修炼事件（Completed，2026-12-23）

- **Domain / Owner**：
  - `battle`：`StateSchema.ts` 新增 `BattleElement`、`BattlePassive`（`on_opponent_action` 固定元素伤害）及 `BattleFact` 的 `passive_damage` 变体；`Module.ts` 在对手存活且玩家完成行动后结算固定伤害（先扣护盾再扣气血、不受防御衰减与暴击影响、即时判死）；`Query.ts` 导出 `queryTribulationEnemyByStage`；`src/data/module/battle/index.ts` 新增 4 阶 `TRIBULATION_ENEMIES`（`炼气雷劫化形`/`筑基雷劫化形`/`金丹雷劫化形`/`元婴雷劫化形`）。
  - `cultivation`：`StateSchema.ts` 新增可选 `PendingTribulation`；`Command.ts` 新增 `cultivationAdvancePhase` 与 `cultivationSettleTribulation`；`Events.ts` 新增 `CULTIVATION_PHASE_EVENT_ONLY`；`Query.ts` 扩展 `BreakthroughPreview`（`kind`、`tribulationEnemyId`、`expRatio`）并导出 `queryCultivationConfig`；`Module.ts` 拒绝手动小境界突破、大境界在生产装配下强制进入雷劫战斗并在关闭战报后结算（胜利晋升延寿、战败死因为「天劫」）。
  - `resources`：`Command.ts` 与 `Module.ts` 的 `deathCause` 支持 `"天劫"`。
  - `life-events`：新增 `breakthroughAppraisal.ts`（5 因子 4 分支随机鉴定：功法品级 + 世界修炼参数 + `exp/requiredExp` 比值（如 `120%` → `+12` 分）+ 灵气亲和度（基准 330）+ 先天五维均值；以及 `remainingLifespanSeasons`、`computeLifespanUrgencyWeight`、`isLifespanGuaranteed`）；新增条件 `breakthrough.ready` / `life.remaining_years_under`、效果 `cultivation.advance_phase` / `cultivation.major_breakthrough`、`LifeEventExternalContext.worldCultivation`、`outcomeResolution: "phase_breakthrough_appraisal"` 与 `lifespanUrgency` 动态加权及倒数第二季必触发。
  - `app` / `ui`：`assembleGameplay.ts` 并入 `TRIBULATION_ENEMIES`、接通 `startTribulationBattle` 与 `eventContext` 五因子字段；`BattleRuntime.ts` 在 `battleContinue` 结算 `cultivationSettleTribulation`；`GameplayPanel.tsx` 区分小境界自动突破与大境界雷劫战斗提示；`battleReport.ts` / `BattleReportModal.tsx` 渲染雷劫被动固定金伤；`eventFeed.ts` 支持新条件格式化与突破事件单行聚合。
- **Implemented**：
  - **小境界突破事件化**（`src/data/module/life-events/index.ts`，修炼池 `10 → 12`，总计 `70 → 72`）：满足小境界修为阈值入修炼池，5 因子综合鉴定 4 分支（`破境大成` / `顺遂破境` / `勉强冲关` / `冲关受阻`）。
  - **大境界雷劫化形强制战斗**：手动突破大境界或触发 `寿尽渡劫` 均强制弹窗对阵对应境界雷劫化形；4 阶雷劫被动每玩家回合固定金属性伤害分别为 `2 / 12 / 48 / 175`。
  - **寿尽渡劫修炼事件**：满足大境界突破条件且剩余寿元不足 3 年（`< 12` 季）入池，随剩余寿元减少动态加权（最高 ×12），到倒数第二个季（剩余 `<= 2` 季）跳过池概率骰 100% 必触发。
  - **5 份策划表格同步（`AGENTS.md` §1.8）**：全部重新导出并审计通过（`AUDIT_PASSED_ZERO_ISSUES`，72 事件、35 敌人、581 条公式零错误）。
- **Tests / Validation**：
  - 新增 `src/modules/battle/TribulationPassive.test.ts` 与 `src/modules/life-events/breakthroughAppraisal.test.ts`；更新 `src/modules/cultivation/Module.test.ts`、`src/app/RuntimeGame.breakthrough.test.ts`、`src/app/StateOwnership.test.ts`、`src/data/domain-mapping.test.ts`、`src/data/life-events.test.ts`、`src/modules/life-events/Module.test.ts`、`src/app/LifeEventsRuntime.test.ts`（seed 314159 新金标：254 年金丹后期、12816 事件、SHA-256 `fc3df3ec0f5b9e3c0763acb32756716a65556fbf5bfbcc813f01917d803402f1`）、`src/app/RuntimeGame.resources.test.ts`、`src/simulator/scenarios/life/runLifeSimulation.test.ts`、`src/ui/components/eventFeed.test.ts`。
  - 全量验证结果见本次交付汇报。
- **Remaining Issues**：
  - 尚未在真实浏览器对突破卡片与雷劫战报弹窗做手动视觉走查。

### 战报页面全面优化（单行回合战报 + 左右头像与按回合实时战斗数值面板）（Completed，2026-12-23）

- **Domain / Owner**：
  - `battle`：`StateSchema.ts` 新增 `FighterTurnBuffSnapshot`、`FighterTurnState`、`BattleTurnSnapshot` 与 `BattleReport.snapshots?`；`Module.ts` 的 `simulateBattle` 复用生产函数 `deriveBattleStats` 在开场（`turn=0`）与每回合结束（`turn=1..N`，清空战后护盾/Buff 前）记录双方精确数值快照，**零额外 RNG 消耗**、不改变 `facts` 顺序。
  - `app` / `ui`：`src/app/battleReport.ts` 新增人类易读回合聚合器 `buildBattleTurns` 与 `formatBuffEffects`（保留既有 `formatBattleFact`）；新建 `src/ui/components/BattleReportModal.tsx` 并由 `LogPanel.tsx` 转导出。未改变战斗数值公式、事件池或物品配置（5 份 `docs/tables/*.xlsx` 零漂移）。
- **Implemented**：
  - **每回合一行、主次分明**：明显文字 `.battle-turn-summary` 呈现回合概要（如「玩家回合 释放「青锋斩」 命中青风妖狼 造成30点物理伤害」）；弱化灰字 `.battle-turn-detail` 呈现回合具体信息（回气/耗气/治疗/盾吸收/跑条进度与双方已有 Buff 具体属性效果）。
  - **左右头像与按回合实时战斗数值观察面板**：左侧角色（青玉剑修内联 SVG 头像）、右侧敌人（朱砂妖兽内联 SVG 头像），头像下方实时展示当前选中回合的双方气血/真气/护盾/跑条进度条、完整 13 项局内战斗参数（双攻/双防/双穿/速/命/闪/暴击及暴击率/暴伤/盾强/行动回气）及生效中 Buff 明细。
  - **选中回合联动与挂机兼容**：推演中自动跟随最新回合实时跳动；点击任意回合行即可锁定观察该回合双方数值，同时重置 15 秒无操作自动关闭计时；提供「回到最新」按钮。
- **Tests / Validation**：
  - `src/modules/battle/Module.test.ts` 新增快照验证（Buff 生效与过期回合的物攻、跑条与 Buff 列表）。
  - 新增 `src/app/battleReport.test.ts`（回合单行聚合、主概要与次详情格式化校验）。
  - `src/ui/App.test.tsx` 新增端到端测试（左右头像、13 项数值、点击开场/第 1 回合参数切换及重置 15 秒计时）。
  - `src/app/LifeEventsRuntime.test.ts` 金标 SHA-256 同步为 `58f0da8f76255ad4fb1f6634b5a1d4ac5aa4ddab3148ef1e727cdbf8a33021b1`（年数 74、事件数 3512、修为 10699、资源与武器武技全部逐项未变）。
  - 全量验证结果见本次交付汇报。
- **Remaining Issues**：
  - 尚未在真实浏览器进行视觉与窄屏（≤960px / ≤640px）排版走查。

### 事件主视图单行化与 Debug 级分支详情 UI 优化（Completed，2026-12-23）

- **Domain / Owner**：
  - `life-events`：在 `Query.ts` 新增并导出只读查询 `queryLifeEventPools()`，供展示层读取事件描述与分支条件。
  - `ui`：新增纯函数聚合模块 `src/ui/components/eventFeed.ts`，更新 `LogPanel.tsx` 与 `styles.css`；不修改游戏状态、事件数据、存档格式或数值公式（5 份 `docs/tables/*.xlsx` 零漂移）。
- **Implemented**：
  - **单行事件聚合**：将同一人生事件及其分支、修为/资源/功法/物品/因果/战斗子日志严格合并为 **1 行**展示；`演武入门` 等含 `inventory.equip_item` 的事件自动归并穿戴记录，而手动换装、服丹、突破、历练各自保持独立单行不误并。
  - **主次层级分明**：主描述 `.log-summary`（明显加粗、清晰字色）呈现自然事件文案（如「平淡度日，无事发生」「潜心修炼，修为少量增加，真气充盈」）；次要 `.log-debug-detail[data-log-level="debug"]`（弱化灰字、悬停提亮、可经「Debug详情」开关显隐）呈现精确格式 `xx事件 条件xx xx分支 修为+x 气血-x`。
- **Tests / Validation**：
  - 新增 `src/ui/components/eventFeed.test.ts`（4 项单行聚合与边界隔离测试）；更新 `src/ui/App.test.tsx` 验证单行折叠、主描述与 debug 详情内容及开关切换。
  - 全量验证结果见本次交付汇报。
- **Remaining Issues**：
  - 尚未在真实浏览器进行手动视觉与窄屏单行截断效果走查。

### 50 门五行特化五品心法、50 门五大兵器系武技与太吾式兵器限制（Completed，2026-12-22）

- **Domain / Owner**：
  - `battle`：`StateSchema.ts` 新增兵器类型单一数据源 `WEAPON_TYPES = ["剑", "刀", "棍", "拂尘", "暗器"] as const` 与 `WeaponType`；`BattleMove` 新增可选 `weaponType`、`styleTag`、`description`。
  - `inventory`：`EquipmentItemDefinition` 新增 `weaponType`；`validateInventoryTable` 强制校验武器必填合法 `weaponType` 且非武器禁填；`inventoryLoadoutQuery` 返回当前武器类型 `weaponType`。
  - `techniques`：`TechniqueGrade` 升级为 **「天地玄黄凡」五品**（`["凡", "黄", "玄", "地", "天"]`），`TechniqueDefinition` 新增可选 `specialty`、`description`；**学习/主修无境界限制**（凡人即可习修天阶心法）；新增 `techniquesPruneIncompatibleArts` 命令，`equipArts` 与 `queryTechniqueLoadout` 实施太吾式兵器匹配校验与战斗层双重过滤。
  - `life-events` / `app`：新增效果 `inventory.equip_item`；`assembleGameplay.ts` 注入 `equippedWeaponTypeQuery` 并订阅 `equipmentChanged`（切换或卸下兵器时自动剔除不兼容武技、保留已学记录）；`BattleRuntime.ts` 透传 `equippedWeaponType`。
- **Implemented**：
  - **50 门心法**（`src/data/module/techniques/index.ts`）：5 行（木/火/土/金/水）× 5 品（凡/黄/玄/地/天）× 2 流派，保留全部 11 个既有 ID 与 5 门凡品起步数值契约（`cultivationSpeedBonusBps: 1000, baseSpeedCapBps: 15000`）；五行各自特化（木气血盾强修炼速/火法攻法穿暴伤/土双防气血重盾/金物攻物穿暴击/水真气回气速闪），其中 28 门配备独特 `activeSkill`。
  - **50 门武技**（`src/data/module/techniques/arts.ts`）：剑/刀/棍/拂尘/暗器各 10 门（保留 6 个既有常用 ID），每门绑定 `weaponType` 并覆盖多段、蓄力、打断、治疗、护盾、自增益、敌减益等高度差异化机制。
  - **28 件装备与掉落接线**（`src/data/module/inventory/index.ts`、`src/data/module/exploration/index.ts`、`src/data/module/life-events/index.ts`）：补齐 4 境界 × 5 类兵器共 20 把武器（+4 防具 +4 饰品 = 28 件）；`演武入门` 升级为 5 灵根分支（金剑/火刀/土棍/木拂尘/水暗器），赐予并自动穿戴入门兵器与 2 门配套入门武技；16 阶秘境妖兽掉落完整覆盖 5 类兵器、50 门心法（含低阶奇缘高阶心法）与 50 门武技（掉落率严格保持 `<= 0.05`）。
  - **UI 展示与限制提示**（`src/ui/components/GameplayPanel.tsx`、`src/ui/styles.css`）：新增五品徽章 `.grade-凡/黄/玄/地/天` 与兵器徽章 `.weapon-chip`；功法页与装备页展示心法特化/简介/主动技、武技兵器要求/流派/招式效果摘要，未持匹配兵器时禁用装配并提示所需兵器。
  - **5 份策划表格同步**（`AGENTS.md` §1.8）：重新导出并同步全部 5 份 `docs/tables/*.xlsx` 工作簿（50 心法、50 武技+1 保底普攻、28 装备/20 兵器、16 阶掉率、Buff/护盾图鉴、太吾式兵器限制与全境界可学规则、`演武入门` 5 分支），`audit_xlsx.py` 输出 `MULTI_BRANCH_CHECK: 42/45 (93.3%)`、`AUDIT_PASSED_ZERO_ISSUES`。
- **Tests / Validation**：
  - 更新 `src/modules/cultivation/globalModifiers.test.ts`、`src/modules/techniques/validateTechniqueTable.test.ts`、`src/modules/inventory/Module.test.ts`（28 装备/20 五系兵器与 `weaponType` 校验）、`src/modules/techniques/BattleEquipment.test.ts`（50 心法五行五品特化、50 武技五系多样性、太吾式兵器限制与双重过滤）、`src/app/BattleRuntime.test.ts`（凡人习修天阶心法、换兵器自动卸下不兼容武技且战报绝不释放异兵器招式）、`src/ui/App.test.tsx`（木系特化 +24 气血上限 → 179）、`src/app/LifeEventsRuntime.test.ts`（seed `314159` 新金标：`3512` 事件、`10699` 修为、`百炼环首刀`+`["断金劈", "蓄势斩"]`）。
  - 全量验证结果见本次交付汇报。
- **Remaining Issues**：
  - 其余 22 门心法偏常驻 passive 未配置主动技；妖兽侧尚未配置敌方减益招式与常驻被动盾，后续可按需扩展。
  - 尚未在真实浏览器进行手动视觉与交互走查。

### 事件池剧情描述与事件链调度专栏、多分支扩容（修炼/日常/奇遇 91.1%）、终局无分支直出（Completed，2026-12-22）

- **Domain / Owner**：
  - `life-events`：`LifeEventDefinition.ts` 的 `LifeEventBase` 新增可选 `description`（事件剧情描述）与 `chainSchedule`（事件链调度说明），`validateLifeEventPools.ts` 增加非空校验。
  - `data/module/life-events`：保持 6 池 70 事件不变，为全部 70 事件补齐唯一剧情描述与精确上下游事件链调度；**`终局`、`遭遇`、`季恢复` 全部无分支直出**（终局 5 事件改为按终局条件直接结算 `character.die`，护身标记以 `flag.not_exists` 免疫抽取）；其余 3 池（`修炼`/`日常`/`奇遇`）共 45 个事件中，**41 个（91.1% ≥ 80%）**拥有 **3～6 个**差异化分支。
- **Implemented**：
  - 分池多分支达标统计：`终局` 0/5（全部无分支直出死亡）、`遭遇` 0/15、`季恢复` 0/5、`修炼` 8/10（80.0%）、`日常` 14/15（93.3%）、`奇遇` 19/20（95.0%），目标口径合计 **41/45 = 91.1%**（仅保留 `演武入门`、`偶有所悟`、`平淡的一天`、`云游老道` 4 个直出锚点）。
  - 事件链覆盖：全表 70 事件中 **59 个（84.3%）**为链事件并在 `chainSchedule` 中明确列出所属链、上游前置、读写/清除标记与下游解锁。
  - [1_事件池表.xlsx](docs/tables/1_事件池表.xlsx) 升级为 **15 列**明细，独立新增「**事件剧情描述**」「**事件链调度**」「**分支数**」专栏；总览页跨表公式统计事件链数量/占比与 `修炼+日常+奇遇` 3～6 分支达标率（91.1%），其余 4 份表格同步重生成（零错误）。
- **Tests / Validation**：
  - `src/data/life-events.test.ts` 断言：70 事件均含非空 `description` 与 `chainSchedule`、终局 5 事件无分支直出死亡、全部 Outcome ID 为纯中文且无重复、`修炼/日常/奇遇` 3～6 分支占比 ≥ 80%。
  - `src/app/RuntimeGame.terminals.test.ts` 同步校验持有 `避雷法阵` 时免疫抽取 `天雷劫陨` 并保持存活。
  - `audit_xlsx.py` 审计输出 `MULTI_BRANCH_CHECK: 41/45 (91.1%)`、`AUDIT_PASSED_ZERO_ISSUES`。
- **Remaining Issues**：
  - 30/50 局小样本种子在高风险天劫/战败并存下寿尽计数偏低（74 年单局 `seed: 314159` 仍正常寿终，且 200 局 `verify:simulation` 全项守恒通过），后续平衡阶段可微调高危事件与遭遇频率。

### 扩充人生事件池至 70 事件（10 条互锁事件链、遭遇境界正态分布、5 种终局）与 5 份数值表格同步（Completed，2026-12-22）

- **Domain / Owner**：
  - `character`：将 `DeathCause` 统一收敛为 `DEATH_CAUSES = ["寿尽", "气血耗尽", "战败", "天劫", "走火入魔"] as const` 单一来源，校验与模拟器全量同步。
  - `cultivation`：导出 `cultivationBreakthroughFailed` 事件；`app/assembleGameplay.ts` 订阅跨大境界突破失败（`toStage !== "炼气"`）自动写入 `突破引动天劫` 因果标记。
  - `life-events`：新增 `realmDistribution.ts`（17 阶境界序号与离散高斯正态分布权重函数）、条件 `realm.at_least` / `realm.at_most`、效果 `inventory.add_item`、`battle.encounter.draw?`、事件 `realmIndex?` 与池选择项 `realmGaussian` / `skipRollIfNoEligible`（确保终局池在非终局季度保持 0 RNG 短路）。
  - `data/module/battle` & `data/module/life-events`：`ENEMY_TEMPLATES` 扩充至 15 名独立遭遇敌人（凡人→元婴大圆满）；`LIFE_EVENT_POOLS` 扩充至 6 池共 **70 个事件**。
  - `simulator`：`FULL_LIFE_DEATH_CAUSES` 对齐 `DEATH_CAUSES`，`FullLifeAggregator` 补全全部 5 种死因初始化；`SimulationChecks.ts` 对 `scalesWithBattle` 资源（气血/真气）启用 `allowFractionalValues` 以兼容百分比恢复小数。
- **Implemented**：
  - **6 池精确数量（70 事件，无换皮）**：`终局` **5**、`遭遇` **15**、`季恢复` **5**、`修炼` **10**、`日常` **15**、`奇遇` **20**，保留全部 14 个既有事件 ID。
  - **事件链覆盖率 > 70%（≥ 50% 目标）**：通过 `flag.set` / `flag.exists` / `flag.unset` / `event.occurred` 串联 10 条因果链（天劫、侠义、蛇窟、宗门悬赏、血煞追杀、剑冢/心魔、黑市、寒毒/医修、仙盟进阶、星图古墟、同道知己、魔渊天魔）。
  - **遭遇境界离散高斯正态分布**：`realmGaussian: { sigma: 0.85, maxAbove: 1 }`，以玩家当前境界序号为均值，允许遭遇高于自身 1 阶的敌人；15 个遭遇事件覆盖 `realmIndex` 0..16，各配独立敌人与专属招式。
  - **5 种终局**：`寿终正寝`（寿尽）、`天雷劫陨`（天劫，跨大境界突破失败/强冲/雷池失控触发，有 `避雷法阵` 可避劫）、`重伤败亡`（战败，道伤且气血≤60，战斗直接归零亦立即战败死亡）、`心魔噬体`（走火入魔，心魔深种且真气≤60，可用 `清心道印` 或 `问心静坐` 化解）、`血枯神散`（气血耗尽，寒毒入髓且气血≤25）。
  - **策划/数值 `.xlsx` 同步（`AGENTS.md` §1.8）**：同步更新 `docs/tables/` 下全部 5 份工作簿（70 事件全量、31 名敌人、5 死因、高斯权重 `EXP()` 实时验算表、物品事件来源），`audit_xlsx.py` 审计输出 `AUDIT_PASSED_ZERO_ISSUES`。
- **Tests / Validation**：
  - 新增 `src/modules/life-events/realmDistribution.test.ts`（17 阶序号解析与 5 境界各 3000 次正态抽样统计验证）与 `src/app/RuntimeGame.terminals.test.ts`（5 终局闭环、突破天劫、避雷存活、零 RNG 短路回归测试）。
  - 更新 `src/data/life-events.test.ts`（6 池数量 5/15/10/15/20/5=70、链覆盖率 ≥ 50%、全部跨表引用存在、非主灵根功法必带 `technique.active`）与 `src/data/domain-mapping.test.ts`，并同步受 70 事件池/5 死因影响的既有测试金标与断言。
  - `npm run verify && npm run build` 实测全绿：`typecheck` 0 错误、`vitest run` **100/100 文件、1071/1071 用例通过**、`verify:architecture` 通过、`verify:simulation`（`full-life` 200 局、`character-genesis` 2000 局）全部 `passed: true`、`verify:diff` 通过、`vite build` 构建成功（`dist/assets/index-B3FCph2w.js`）。
  - 5 份 Excel 审计：`events=70/70, enemies=31/31, eq=12, tech=11, art=9(incl basic), con=8, mat=8, rec=8, realms=17`，零公式错误。
- **Remaining Issues**：
  - `200` 局 `full-life` 模拟（`check-commit-v1`）中 `走火入魔` 因 `问心静坐` 可化解且要求 `真气≤60` 占比为 `0.00%`（单测已覆盖其触发路径），后续可在万局平衡迭代中按玩家体验进一步微调高阶心魔压力与遭遇触发率。
  - 尚未在真实浏览器做手动交互走查。

### 右侧栏固定战报摘要与弹窗推演、战斗强制弹窗暂停事件推进、开局随机 0～16 岁（Completed，2026-12-22）

- **Domain / Owner**：
  - `rebirth` / `character` / `data/module/rebirth`：`RebirthModule` 开局通过注入 `RNG` 在 `initialAgeMin..initialAgeMax`（生产表为 `0..16` 岁）抽取初始年龄，经 `character.initialize` 写入唯一 Owner `CharacterModule`。
  - `ui/session`：`GameSession` 新增 `battleModalOpen` 与 `openBattleModal` / `closeBattleModal`，统一接管强制弹窗、推演期间禁关与事件自动推进暂停/恢复。
  - `ui/components`：`LogPanel.tsx` 拆分 `BattleSummaryPanel` 与 `BattleReportModal`，`GameScreen.tsx` 固定右栏战报摘要并在顶层挂载弹窗，`GameplayPanel.tsx` 移除快速跳过战报开关。
- **Implemented**：
  - **右侧栏固定战报摘要 + 详细战报弹窗**：移除原中央栏顶部内联战报；在 `.right-column` 的「当前修行」下方常驻显示 `BattleSummaryPanel`（桌面端右栏 sticky 固定），展示无战报提示或对阵双方、推演进度/战果、行动数、战后气血真气与匹配战利品，点击按钮打开 `BattleReportModal` 查看逐步推演明细与结算摘要。
  - **手动历练与事件战斗强制弹窗推演且暂停事件推进**：移除 `challengeMonster` 的 `quickResolve` 参数和界面「快速结算战报」复选框；无论是手动历练还是人生事件 `battle.encounter` 触发的战斗，均强制弹出 `BattleReportModal` 从第 0 步开始逐步推演；推演中禁止关闭弹窗（可通过「显示全部」快进推演），推演完毕后仍保留弹窗展示结果且不推进时间与事件，并启动 15 秒无操作自动关闭计时（点击、滚动、滚轮、触摸、按键会重置计时，不响应鼠标悬停）；手动关闭或满 15 秒自动关闭后恢复原有速度自动推进；人生事件面板速度按钮在弹窗期间同步禁用并显示暂停提示。
  - **开局随机 0～16 岁**：`LifeConfig` 新增可选 `initialAgeMin` / `initialAgeMax`（缺省 `0`，保持短寿元夹具兼容），`validateLifeConfig` 校验成对出现、非负有限整数与 `min <= max`；`LIFE_CONFIG` 配置 `initialAgeMin: 0, initialAgeMax: 16`；`generateCharacter` 在寿元随机后固定消费一次 `rng.int(min, max)`；`Clock` 仍从修行纪年 `第 0 年 春季` 起步，角色年龄为 `initialAge + time.year`，寿尽仍按 `age >= lifespanLimit` 触发。
- **Tests / Validation**：
  - 新增/扩展测试：`src/data/life.test.ts`、`src/modules/rebirth/CreateCharacter.test.ts`（含 100 种子覆盖 `0..16`）、`src/modules/rebirth/calculateInitialLifespan.test.ts`（非法初始年龄配置拦截）、`src/modules/character/Life.test.ts`（非零初始年龄递增与非法值拒绝）、`src/app/createNewGame.test.ts`（多 seed 年龄范围覆盖）、`src/ui/session/BattleSession.test.ts`（事件战斗与手动历练强制弹窗、禁关、暂停恢复及 15 秒无操作自动关闭/重置回归）、`src/ui/App.test.tsx`（右栏战报摘要、手动历练与事件战斗弹窗端到端交互、15 秒提示与滚动重置自动关闭）。
  - 同步受新随机流与初始年龄影响的固定种子测试与金标：`src/app/LifeEventsRuntime.test.ts`（seed `314159`：初始 2 岁，1184 Tick / 74 年寿终 76 岁 / 2727 事件 / 修为 6454 / SHA-256 `54cc174649accfea7f48afdfbb2fa26e0ff61f465a001e88d0e3a9147b8ea6a7`）、`src/app/createGameRuntime.test.ts`、`src/app/CalendarRuntime.test.ts`、`src/ui/session/GameSession.test.ts`、`src/ui/App.test.tsx`。
  - 全量验证 `npm run verify && npm run build` 实测通过：`tsc --noEmit` 零错误；`vitest run` **98/98 文件、1061/1061 用例通过**；`verify:architecture` 架构检查通过；`verify:simulation`（`full-life` 200 局、`character-genesis` 2000 局）全部 `passed: true`；`verify:diff` 通过；`vite build` 生产构建成功（`dist/assets/index-h-NC4kHc.css`、`dist/assets/index-w_O3lN2N.js`）。
- **Remaining Issues**：
  - 尚未在真实浏览器进行手动视觉与移动端窄屏交互走查（已由 jsdom 组件测试与生产构建覆盖）。
  - 开局年龄范围 `0..16` 与 `山道遇狼` 等事件的 `age.at_least: 10` 条件联动：随机到 10～16 岁开局的角色会在第 0 年即满足部分事件门槛（属于预期行为）。

### 季度历法、三页签行囊系统与主动历练（打怪）系统（Completed，2026-12-21）

- **Domain / Owner**：
  - `core/clock`：唯一持有累计 `ticks`，派生年、季（1～4 春/夏/秋/冬）、季内进度（0～3）。
  - `character`：新增突破延寿命令 `character.extend_lifespan` 与纯查询 `queryRealmLifespanBonus`。
  - `inventory`（新增模块）：唯一持有装备、消耗品、历练材料数量及三槽位（武器 / 防具 / 饰品）穿戴状态，支持纯材料炼丹与使用消耗品。功法与武技仍由 `techniques` 唯一持有。
  - `exploration`（新增模块）：唯一持有主动历练（打怪）统计、战报待结算状态 `pending` 与最近战果，通过公开命令/查询衔接 `battle`、`cultivation`、`inventory`、`techniques`。
  - `life-events`：改为订阅 `time.season_advanced`，记录 `lastTriggeredSeason`，冷却单位为季；`月恢复` 池更名为 `季恢复`。
- **Implemented**：
  - **季度推进单位**：`TICKS_PER_SEASON = 4`、`SEASONS_PER_YEAR = 4`、`TICKS_PER_YEAR = 16`，新增 `SEASON_NAMES` / `formatSeason` / `elapsedSeasons`；`ShieldSource.cooldownMonths` → `cooldownSeasons`；`TECHNIQUE_TIME.secondsPerTick` 按 90 天/季调整为 `1944000`；顶部状态栏显示「第 X 年 春/夏/秋/冬」与「本季 X/4」，日志筛选与记录改为「纪季」。
  - **境界与功法扩展**：修炼节点扩展至 `元婴:大圆满`；`REALM_BATTLE_STATS` 与 `worldRecoveryByRealm` 覆盖全部 17 境界；`TechniqueGrade` 扩展为 `凡品 / 灵品 / 玄品 / 真品`，新增 6 本高阶心法与 4 门高阶武技；`techniques.learn_art` 返回 `{ alreadyKnown }`。
  - **行囊系统（三页签）**：新增 `src/modules/inventory/`（6+ 契约文件齐全）与 `src/data/module/inventory/index.ts`（12 件四境界三槽位装备、8 种材料、8 种消耗品丹药、8 条纯材料炼丹配方）。UI 行囊面板严格分 **`功法`、`装备`、`消耗品`** 三个无障碍页签（支持方向键切换），分别承接心法/武技配置、三槽位装备穿戴卸下与属性预览、消耗品服用/材料炼丹/材料储备。
  - **主动历练（打怪）系统**：新增 `src/modules/exploration/`（6+ 契约文件齐全）与 `src/data/module/exploration/index.ts`（4 大秘境共 16 只怪物，完整覆盖 **炼气前期** 到 **元婴大圆满**）。战报播放结束后在 `battleContinue` → `exploration.settle_pending` 中经注入 RNG 结算：**少量修为**（享功法倍率）、**概率材料**、**概率装备**、**极低概率功法/武技（1.5%～3%）**；支持战报中途存档读档续接与快速结算开关。
  - **装配与存档**：`BattleRuntime` 聚合 `techniques` + `inventory` 的装备词条与护盾；`localSave.ts` 与 `user_schema.json` 纳入 `inventory`、`exploration`；修复 `src/app/BattleRuntime.test.ts` 既有 TS2322 类型标注错误。
- **Tests / Validation**：
  - 新增 `src/modules/inventory/Module.test.ts`（7 项）与 `src/modules/exploration/Module.test.ts`（6 项）。
  - 在 `src/ui/App.test.tsx` 同步季度断言并新增行囊三标签页操作与主动历练打怪 UI 集成测试。
  - 同步受「月→季」与「境界/延寿扩展」影响的既有测试与新季度固定种子金标（seed `314159`：1216 Tick / 76 年 / 2755 事件 / 修为 5962 / SHA-256 `238c72338b9395521f1c83c39009d06a3a7ce534b025491429cf653627a5bc38` / 寿终 `{ count: 1, lastTriggeredSeason: 304 }`）。
  - 全量验证结果见本次交付汇报（最终一轮 `npm run verify && npm run build` 实测通过）。
- **Remaining Issues**：
  - 旧月度/年度存档格式不做兼容转换（开发期规则）。
  - 当前尚未在真实浏览器进行手动视觉与移动端真机交互走查（已由 jsdom 组件测试与生产构建覆盖）。
  - 高阶怪物与装备/丹药数值为首版可跑通曲线，后续可结合万局模拟做平衡精调。
