# 模块迁移过程归档

> 本文保留 2026-09-04 至 09-08 的迁移过程，以及 09-15 收口前的状态快照。文中的待办、旧路径和阶段限制只表示记录时的情况，不能作为当前架构或待开发任务。唯一当前状态源为 [DEVELOPMENT_STATUS.md](../DEVELOPMENT_STATUS.md)。

# 开发状态

> 本文件是项目唯一任务状态源。每次实际代码修改后必须同步更新。
> 状态标记：`Completed` / `Partial` / `Blocked`。

---

## 项目概览

- 纯前端文字修仙 Roguelike / 人生模拟器（v0.15 已交付，v0.16 规划中）。
- 确定性核心：当前代码 `1 tick = 1 年`（`time.year += 1`），同 seed + 同命令序列 ⇒ 同局面（mulberry32 RNG 单流消耗）。此前本文件的 `4 tick = 1 月` 与实现不符，本次仅纠正文档，不更改时间数值口径。
- 规则源层级：`AGENTS.md` > 版本规格（docs/development/specs/）> 本文件 > 历史记忆。

---

## In Progress

### 架构与文档收口（Partial，2026-09-15）

- 范围：Resources / Techniques / RNG 规则与契约归位、配置统一、旧 reducer / 转导出清理、通用边界门禁和架构 / 测试文档。
- 保持游戏数值、Tick、DSL、事件键序和 RNG 消耗；只移除内部旧路径与旧命令别名，不承诺旧入口兼容。
- 验证：迁移前 936 tests 已实跑通过；正在记录金标 / 万局基线，迁移后重新完整验证。


### 新 LifeEvents 完整装配与修炼工作区（Completed，2026-09-08）

- **Domain / Owner**：app 负责组合公开 Query 与命令路由；LifeEvents 唯一持有事件历史，Flags 新模块唯一持有剧情标记；Resources / Techniques / Cultivation 各自结算自身 State，Character 负责年龄与死亡。自动状态、速度与导航仅是 UI 会话状态。
- **Implemented**：新 Runtime 完整装配全部默认事件池与依赖，扩展公开事件、快照及恢复；前端、Simulator、demo 使用同一 Runtime。删除旧 `engine/GameEngine.ts` 和整个 `systems/life-events`，无旧事件入口或双轨执行；原事件回归迁入新模块。`RuntimeGame` 仅适配统计数据形状。补齐资源 / 功法恢复复制冻结与 Flags Owner，架构门禁禁止重新导入旧入口。
- **UI**：Dock 改为修炼 / 行囊 / 历练，移除手动推进按钮和旧中央页签。修炼中栏主要展示人生事件，提供自动 / 二倍速；下方并列突破、功法配置。行囊显示真实资源及已学功法，右栏显示当前修行概览。默认暂停，自动每秒提交 1 Tick，二倍速每半秒提交 1 Tick；暂停、寿终、异常、重开 / 卸载清理计时器，切页保留会话状态。状态栏显示真实资源与修为，突破和已学功法主修切换已接入 Owner 命令。
- **Contract / Breaking Change**：restore 必填 resources / techniques / cultivation / flags / eventHistory；不兼容原不完整 Runtime 存档。坏修炼配置 / 非法修炼状态在构造或恢复阶段拒绝，不再先进入旧引擎再拒绝命令。新增 `flags.set/unset/state`、`techniques.activate` 与 `technique.activated`；主修切换零 Tick / 零 RNG。额外中断谓词不能覆盖死亡强制截断。既有池顺序、条件 / Outcome 顺序、DSL、数值、1 Tick = 1 年及合法命令随机消耗保持原口径。
- **Tests / Validation**：新增完整 Runtime 金标、跨 Owner 同 Tick 连锁、完整恢复续跑、批量 / 逐年等价、资源 / 功法 / Flags 隔离、自动 / 倍速 / 清理 / 死亡停止、Dock 导航和前端事件展示回归。`npm run verify` 全部通过：类型检查、**936 tests / 89 文件**、架构、200 局完整人生 / 2000 局角色生成及 diff；生产构建通过。Vitest 使用 2 个 worker，避免大量 CPU 密集模拟争用导致原有 5 秒门禁超时，未调整测试超时或断言。浏览器实测自动 / 二倍速 / 暂停、Dock 与键盘导航、行囊数据、实际突破、主修显示和日志筛选；第 76 年寿终自动停表并禁用操作，桌面布局及 320 / 390px 无横向溢出，控制台无警告 / 错误。
- **Regression**：新 Runtime 直接实跑金标 eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76、修为 1528 不变；200 局 aggregate 修为 sum 274647 不变。
- **Remaining Issues**：本次装配和工作区范围完成。主动历练地点尚未实现；旧类型 / 数据转导出、测试使用的全局 reducer 等整体目录清理仍属后续工作，不存在生产旧 LifeEvents 执行路径。下方早期记录中的“Runtime 尚未装配 / UI 未开放”是历史状态，以本条为准。


### 中央玩法区与悬浮状态槽（Completed，2026-09-08）

- **Domain / Owner**：UI 展示与临时页签状态；游戏持久 State 和会话契约保持现状，世界数据直接读取既有只读快照，年份操作继续由 `GameSession.advanceYear` 提交。
- **Implemented**：移除中央山水介绍与页首装饰标题，直接展示修行 / 功法 / 历练页签；修行页提供真实「度过一年」操作及尚未开放的修炼、突破、自动推进入口。人生记录移至右栏。世界背景与灵气环境移至顶部悬浮栏，下排增加气血 / 真气 / 修为三色槽。保留左栏八字下拉、底部 Dock 与两侧留白；支持页签方向键 / Home / End 和响应式布局。
- **Contract / Scope**：无 Public Contract、Command / Event、RNG、Tick、Save Schema、DSL 或数值规则变更。当前 Runtime 尚无 Resources / Cultivation 快照，三个槽显示「— / —、待开放」，不使用默认配置冒充角色当前值，不虚构真气上限。功法与历练页签仅供查看未开放状态。
- **Tests / Validation**：新增 2 项 UI 回归，验证顶部世界投影、缺失槽语义、右栏记录位置、玩法切换 / 键盘焦点零结算及中央操作单次推进。定向 24 tests、类型检查、全量 **915 tests / 86 文件**及生产构建通过；架构、模拟双目标和 diff 通过（沙箱 tsx IPC `EPERM` 后在常规环境完成剩余门禁）。浏览器实测页签切换、键盘切换、中央推进、Dock 定位；320 / 390 / 768px 无横向溢出，桌面三栏与悬浮槽布局正常，检查时无控制台警告 / 错误。
- **Remaining Issues**：本次 UI 布局完成；资源槽实时数值、修炼 / 功法 / 历练玩法仍依赖后续 Runtime 装配，尚未接入。

### 左栏八字下拉详情（Completed，2026-09-08）

- **Domain / Owner**：UI 展开态为组件临时状态；Character 继续持有八字，Rebirth 提供十神纯派生查询，app 组装只读展示投影。
- **Implemented**：八字默认收起显示四柱概览，点击或键盘 Enter / Space 展开，按参考图提供年 / 月 / 日 / 时四列及干神 / 天干 / 地支三行；干支按五行着色并附五行文字，日柱显示「日主」。展开内容向下排布，推进年份保留展开态，窄屏无横向溢出。
- **Contract / Scope**：新增公开纯查询 `getStemRelation` / `StemRelation`，复用既有天干顺序、五行与生克规则；不新增持久 State、Command、Event，不改变 RNG、Tick、存档、DSL 或数值结算。
- **Tests / Validation**：新增 5 项测试，覆盖阴阳日主十神、全部日干关系、参考图四柱投影、UI 默认折叠 / 开合 / 零事件与快照不变 / 推进后展开态。定向 18 tests、全量 **913 tests / 86 文件**、类型检查及构建通过。架构、模拟双目标与 diff 通过（沙箱 tsx IPC `EPERM` 后在常规环境执行剩余门禁）。浏览器实测鼠标与键盘开合、1024px 窄栏和 390px 手机无横向溢出，并检查实际配色与排版。
- **Remaining Issues**：本次范围完成；游戏未记录公历生日 / 节气或性别，因此不填入参考图的出生节气日期，日柱不显示「男主」。

### 前端三栏 UI 第一版（Completed，2026-09-07）

- **Domain / Owner**：`ui` 展示层；界面通过既有 `GameSession` 读取只读快照并提交用户动作。仅新增临时导航状态，持久 State 仍归原模块。
- **Implemented**：桌面左侧命格 / 属性、中间山水道途 / 人生记录、右侧世界 / 修行三栏；主体最大 1280px，两侧留白；顶部固定悬浮状态栏，底部悬浮 Dock 提供四区块锚点导航和推进一年。统一宣纸与墨绿视觉、原生 SVG 山水和图标、开局页；平板双栏、手机单栏，支持键盘焦点和跳至主要内容。五行亲和条改为本命相对长度，保留真实数值，修复超过 100 全部画满的问题。
- **Contract / Scope**：未修改 Public Contract、Command / Event、RNG、Tick、Save Schema、DSL 或游戏规则；推进继续调用生产会话 API。修炼 / 功法 / 际遇 / 寿终结算仍依赖后续 Runtime 装配，界面明确标记未开放，突破及自动推进保持禁用。
- **Tests / Validation**：新增 3 项 UI 回归（导航零事件 / 零结算且不重建会话、日志筛选保留完整历史、亲和超过 100 的相对图形）。类型检查、全量 **908 tests / 85 文件**通过；架构、双目标模拟（200 局完整人生 + 2000 局角色生成）、diff 和生产构建全部通过。沙箱 `verify` 在 tsx IPC `EPERM` 处中断，剩余门禁在常规环境实跑通过。浏览器实测开局、推进、导航、筛选和重新开始；320 / 390 / 768 / 1440px 无横向溢出，检查时无控制台警告或错误。
- **Remaining Issues**：本次 UI 布局范围完成；尚未开放的玩法继续沿用现有运行时限制，未增加模拟数据或虚构可用操作。

### World 世界模块重构（Completed，2026-09-07）

- **Domain / Owner**：`systems/world` 的生成与校验规则、`engine/world` 的状态及内容契约迁入 `modules/world`；World 唯一拥有灵气浓度 / 世界背景两个 ID。RNG 经公开命令消费，修炼加成仍由 Cultivation 派生。
- **Implemented**：完成 Module / StateSchema / Command / Events / Query / index 范式，接入 `GameModule` / `ModuleBus`；配置唯一来源迁至 `data/module/world`。生成、restore 与旧 GameState 初始化共用 World 状态规则，复制冻结状态；构造期配置复制、校验与冻结，默认表和 ID 常量冻结。补齐运行期存档 / 配置校验、总权重溢出拒绝、生成重入与恢复重入保护。生产、Simulator 和相邻模块改用公开出口；旧系统 / 类型 / 数据路径仅保留薄转导出。架构门禁锁定 World 依赖边界。
- **Contract / Breaking Change**：保持 `world.generate` / `world.state`、两个存档字段、字段键序与零公开事件；RNG 固定先浓度后背景，恰好 2×next，Tick、DSL、默认数值不变。重复生成零额外随机消费；restore 不重新抽取且允许恢复当前零权重档位。输入 / 输出引用写入不再受支持，坏配置在构造或抽取前拒绝，未知配置 ID 与总权重溢出也被拒绝。随机源消费后抛错不提供 RNG 回滚。
- **Tests / Validation**：新增 9 项 Owner 回归与 1 项架构边界测试；定向 60 tests 通过；类型检查及全量 **882 tests / 82 文件全绿**。`npm run verify` 的架构入口受沙箱 tsx 本地 IPC `EPERM` 限制，随后在常规环境实跑剩余 `verify:architecture`、`verify:simulation`、`verify:diff` 全部通过；双目标分别验证 200 局完整人生与 2000 局角色生成。
- **Regression**：迁移前后实跑 golden，eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 不变。万局 balance（`--runs 10000 --seed technique-v015`）寿元 sum 800142 / avg 80.0142、境界 6405 / 3286 / 293 / 16、修为 sum 13699469、突破 sum 10000、资源守恒违规 0，均与记录基线一致。
- **Remaining Issues**：World 范围完成；整体 Runtime 玩法装配和旧引擎删除仍属整体迁移后续切片，旧生产金标不等于完整新 Runtime 验收。接入契约见 `src/modules/world/README.md`。

### Rebirth / Character / LifeEvents 职责合并（Completed，2026-09-07）

- **Domain / Owner**：按最新设计删除独立 Life 和 Genesis。Rebirth 生成命格、属性、初始寿元并经 Character Command 保存新角色；Character 唯一持有生命状态及死亡记录；LifeEvents 查询并判断生命条件，直接调用 `character.die`；世界仍归 World，由 app 在角色生成后装配。
- **Implemented**：删除 `modules/life`、`modules/genesis`、`systems/life`、`systems/genesis`；寿元计算、校验、类型和配置迁至 Rebirth / `data/module/rebirth`。新增 `rebirth.create_character`、`character.die`、`character.life`、`character.endgame_blocker`。旧生产开局适配迁至 `app/createNewGame.ts` / `generateGameSetup.ts`，Simulator / demo 更新引用并复用同一角色生成流程。死亡类型、初始化、事实落地和终局描述统一归 Character，旧 reducer / 引擎委托公开规则。
- **Contract / Breaking Change**：移除原 `life.*` 与 `genesis.new_game` API，不保留兼容模块。Character 初始化必填已结算寿元；快照含 `life`，恢复检查生命状态并隔离输入。Runtime 删除顶层 `life` 快照及恢复字段，统一为 `player.character.life` / `restore.character.life`。`character.die` 只接受 cause / atYear，身份和年龄由 Owner 捕获。RNG 顺序保持命格 4×next → 属性 5×int → 寿元 1×int → 世界 2×next；公开事件键序、Tick、DSL、默认数值及旧完整 GameState 字段不变。
- **Tests / Validation**：已迁移旧 Life / Genesis 回归，并补充真实 Rebirth → Character → LifeEvents → Clock 闭环、拒绝零随机、死亡即时截断、输入/查询冻结和恢复校验；定向 80 tests 全绿；最终 `npm run verify` 常规环境实跑通过：**872 tests / 81 文件全绿**，含 typecheck、architecture、双目标 simulation gate 和 diff check。首次沙箱运行类型检查与全部测试通过，后续 tsx 架构入口因本地 IPC 管道 EPERM 受限，常规环境原命令重跑通过。
- **Regression**：最终 golden eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 与迁移前实测一致；万局（`--runs 10000 --seed technique-v015`）寿元 sum 800142 / avg 80.0142、境界 6405 / 3286 / 293 / 16、修为 sum 13699469、突破 sum 10000、资源守恒违规 0，均与基线一致。
- **Remaining Issues**：本次职责迁移及合并已完成。整体迁移仍为 Partial；`createGameRuntime` 尚未装配 LifeEvents / Resources / Techniques / Cultivation / Flags，完整玩法仍走旧生产引擎。新模块的生命闭环已在真实 Bus 装配测试验证，不能以旧链金标替代完整 Runtime 验收。

### Cultivation 修炼模块重构（Completed，2026-09-06）

- **Domain / Owner**：`systems/cultivation` 的突破、效率、倍率派生与校验，以及 `engine/cultivation` 的修为结算迁入 `modules/cultivation`；Cultivation 唯一拥有 stage / phase / exp。外部状态经注入 Public Query 读取，RNG 经 RNG Owner 命令消费。
- **Implemented**：完整 Module / StateSchema / Command / Events / Query / index 范式；配置唯一来源为 `data/module/cultivation`。新增初始化、修为增益、突破命令与状态、倍率查询；状态及配置复制冻结，恢复校验、累计溢出检查、终局门控与结算重入保护。旧路径保留薄转导出，旧 reducer 委托同一 `applyCultivationEvent`，Simulator 继续复用生产规则。
- **Contract / Compatibility**：`cultivation.initialize` 按配置入口初始化；`cultivation.add` 接收 baseAmount，查询最新倍率后恰好结算一次；`cultivation.breakthrough` 无参数，每次至多推进一阶。终局突破拒绝、终局增益效果忽略。事件形状及键序、合法输入数值、默认随机消费序、Tick、Save 字段、DSL 均不变；新 Owner 快照不能经引用修改。旧完整 GameState 策略经泛型兼容，新 Owner 策略使用修炼只读投影。
- **Tests / Validation**：新增 11 项 Owner 回归，覆盖初始化、拒绝原引用、大小境界 RNG、失败 / 顶点、恢复与配置隔离、动态主修倍率、事件落地顺序、终局、溢出、重入和配置冻结。最终 `npm run verify` 在常规环境实跑通过：**866 tests / 80 文件全绿**，含 typecheck、architecture、双目标 simulation gate 与 diff check。沙箱原有 tsx `uv_os_get_passwd ENOMEM` 导致 4 项 CLI 测试失败，常规环境保留原断言重跑通过。
- **Regression**：golden eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 不变；万局 balance（`--runs 10000 --seed technique-v015`）寿元 sum 800142 / avg 80.0142、境界 6405 / 3286 / 293 / 16、修为 sum 13699469、突破 sum 10000、资源守恒违规 0，均与基线一致。
- **Remaining Issues**：本模块范围完成。功法数据契约暂由 `engine/techniques/index.ts` 公开出口提供；Techniques / Flags Owner、完整 Runtime 玩法装配及旧全局 reducer 删除仍属整体迁移后续切片。未宣称新 Runtime 已覆盖整局玩法。接入说明见 `src/modules/cultivation/README.md`。

### Rebirth 命格生成模块重构（Completed，2026-09-06）

- **Domain / Owner**：将 `systems/reincarnation` 的八字、五行、亲和、天赋和属性生成规则迁入 `modules/rebirth`。Rebirth 无持久状态；命格由 Character 保存，随机流由 RNG 拥有。新模块只依赖 Core / Character / RNG 公开入口。
- **Implemented**：完整 Module / StateSchema / Command / Events / Query / index 范式；配置唯一来源迁至 `data/module/rebirth`。Runtime 与 Genesis 使用 `RebirthModule` / `rebirth.reincarnate`，旧生产 Genesis 与 Simulator 的八字查询使用新公开入口；BusRandomSource 接受 ModuleBus 协议。旧 systems、modules/reincarnation 与数据入口保留薄兼容转导出，无重复规则。
- **Contract / Compatibility**：新命令 `rebirth.reincarnate`，无参数，返回 `RebirthResult`；旧命令 `reincarnation.reincarnate` 继续委托同一实现。显式声明无 State / Event / 总线 Query，提供公开纯派生查询及注入 RNG 的生成 API。保持四次 next → 五次 int 的消费顺序、返回字段键序，无 Tick、Save Schema、DSL 或数值变更。
- **Tests / Validation**：新增 4 项回归，锁定迁移前 seed=314159 的完整 JSON 与 RNG 终态 -695462708、随机调用序、新旧命令交替同流且零事件、Character Owner 隔离。定向 86 tests 全绿；`npm run verify` 在常规执行环境实跑通过：**855 tests / 79 文件全绿**，含 typecheck、architecture、双目标 simulation gate 和 diff check。沙箱 tsx 有既有 `uv_os_get_passwd ENOMEM` 限制。
- **Regression**：通过 `node --experimental-transform-types src/validate-simulation.ts golden` 与 `balance --runs 10000 --seed technique-v015` 实跑：golden eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 不变；万局寿元 sum 800142 / avg 80.0142，境界 6405 / 3286 / 293 / 16，修为 sum 13699469，突破 sum 10000，资源守恒违规 0，均与基线一致。
- **Remaining Issues**：本模块范围完成；旧路径待整体切片 5 清理，完整 Runtime 玩法接线仍属整体迁移范围。新旧模块类别名不可同时注册。接口说明见 `src/modules/rebirth/README.md`。

### LifeEvents 人生事件模块重构（Completed，2026-09-06）

- **Domain / Owner**：`systems/life-events` 的规则迁入 `modules/life-events`，LifeEvents 唯一拥有事件历史；外部条件投影与效果结算分别经注入的 Public Query / Command，RNG 经 RNG Owner 命令。模块不依赖旧 Engine、System 或其他模块内部文件。
- **Implemented**：完整 Module / StateSchema / Command / Events / Query / index 范式；调度、Outcome、条件 DSL、属性检定、内容校验统一归模块，事件表迁入 `data/module/life-events`。历史复制冻结、restore 校验、死亡后零消耗与结算重入保护。旧路径仅保留兼容转导出及 GameState 适配；旧 reducer 的历史分支委托同一落地规则，Simulator 与新模块复用唯一调度实现。
- **Contract / Compatibility**：新增 `life_events.resolve_tick`、`life_events.state`；事实事件名称、字段键序、存档字段、内容数值、Tick 与 RNG 口径不变。默认订阅 `time.advanced`，需在 Character 后注册；手动编排可关闭订阅。历史类型现在只读，快照冻结；直接改历史引用不再受支持。跨 Owner 效果必须通过同步 Command 落地，不能依赖嵌套 Event 队列。
- **Tests / Validation**：新增 10 项模块回归，覆盖最新状态顺序结算、Outcome 读取本次历史、整局逐 Tick 事件 / 状态 / RNG 对照、终局截断、restore 隔离 / 冷却 / 限次、配置复制 / 校验、时钟订阅和重入。`npm run verify` 实跑通过：**851 tests / 78 文件全绿**，含 typecheck、architecture、双目标 simulation gate 与 diff check。沙箱下 4 项 CLI 子进程测试因 tsx `uv_os_get_passwd ENOMEM` 失败，常规环境原断言重跑全通过。
- **Regression**：golden eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 完全一致；万局 balance（`--runs 10000 --seed technique-v015`）寿元 sum 800142 / avg 80.0142，境界 6405 / 3286 / 293 / 16，修为 sum 13699469，突破 sum 10000，资源守恒违规 0，均无漂移。
- **Remaining Issues**：本模块范围完成；Cultivation / Flags Owner 尚未就绪，完整 `createGameRuntime` 接线及旧 EffectResolver / 全局 reducer 删除继续留整体切片 4–5。本次不宣称新 Runtime 已覆盖完整玩法。注入契约、同步结算要求与兼容范围见 `src/modules/life-events/README.md`。

### Character 属性模块重构（Completed，2026-09-06）

- **Domain / Owner**：`systems/character` 属性规则并入 `modules/character`，Character 唯一拥有 id / age / innate 与属性聚合规则；境界仅作为查询上下文，派生属性不持久化。
- **Implemented**：迁移聚合、配置校验、角色资料与属性类型到 Character；新增 `character.attributes` 和公开纯查询，接入 `GameModule` / `ModuleBus`；配置唯一来源迁至 `data/module/character`。旧函数、类型和数据路径保留薄适配，旧测试继续覆盖相同规则。初始化 / restore 输入复制冻结，防止外部别名修改 Owner 状态。
- **Contract / Compatibility**：新增属性 Query 和构造期 stats 配置注入；快照现在深冻结，禁止经引用写状态。合法输入的聚合顺序、下限、事件和 RNG 口径不变，无 Save 字段或 DSL 变更。修炼 Owner 尚未迁移，境界暂由调用方显式传入。旧全局 reducer 保留至整体切片 5。
- **Tests / Validation**：新增 5 项公开查询与状态隔离回归，`npm run verify` 实跑通过：**841 tests / 77 文件全绿**，含 typecheck、architecture、双目标 simulation gate、diff check。安装锁文件依赖后，在常规执行环境通过验证（沙箱 tsx 读取系统用户信息失败）。修正既有 CLI 测试在 Windows 下直接 spawn npx 无法启动的问题，改用当前 Node + `--import tsx`，保留全部退出码与输出断言。Genesis 通过 Character Public Query 返回已接收的命格，保持原有引用一致性测试。
- **Regression**：`npm run simulate:golden` eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76 与基线一致；万局 balance（`--runs 10000 --seed technique-v015`）寿元 sum 800142 / avg 80.0142、境界 6405 / 3286 / 293 / 16、修为 sum 13699469、突破 sum 10000、资源守恒违规 0，均无漂移。
- **Remaining Issues**：本次角色模块范围已完成。旧兼容入口与全局 reducer 随整体切片 5 移除；新 Runtime 的完整玩法与修炼 Owner 接线仍属原计划后续切片，golden / balance 仍验证旧生产链。模块使用说明见 `src/modules/character/README.md`。

### Core 引擎边界重构（Completed，2026-09-05）

- **Domain / Owner**：范围为 `src/core` 游戏引擎及必要的 app 接线、架构门禁。Core 只负责 Runtime、Tick、Command / Event / Query 调度；Clock 唯一拥有 `year`，Bus 与 Runtime 明确无持久游戏状态。业务模块完整迁移继续按下节计划推进。
- **Implemented**：新增 `core/index.ts` 与组件公开出口、`ModuleBus` / `GameModule` 协议；Bus、Clock、Runtime 均按 Module / StateSchema / Command / Events / Query / index 拆分，旧 CoreBus / Runtime 导入路径保留兼容。Runtime 统一提供 dispatch、advanceTicks、query、getSnapshot、事件与快照订阅、状态查询和 dispose。app 快照组合、中断查询改走 Owner Public Query。
- **边界保护**：Runtime 输入隔离，输出深拷贝并冻结；UI 事件在整条命令结算后交付，监听器异常汇总且不打断业务结算；禁止 Runtime / Tick 重入。Query 可嵌套只读查询，但不能经 Bus 执行写命令、发布事件或修改注册。Clock 校验存档、安全整数和时间溢出，复制冻结自身状态，并在 completed 订阅者引发中断后停止剩余 Tick。
- **Contract / Breaking Change**：旧方法和返回形状保持兼容，但 Runtime 的 subscribe / subscribeRaw 改为只观察经 Runtime 执行的命令、在整条命令落地后通知；UI 回调读取的是最终快照，不能重入命令。新增数据契约限制为可克隆的原始值、普通对象和数组。Owner 异常仍不提供状态回滚。没有 RNG、Save 字段、DSL、内容数值变更，合法命令的公开事件形状和顺序保持不变。
- **Tests**：新增 27 项回归 / 架构测试；最终 `npm run verify` 实跑通过，**836 tests / 76 文件全绿**，含 typecheck、architecture、双目标 simulation gate 与 diff check。
- **Validation**：`npm run simulate:golden` 实跑 eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`、eventCount 452、寿元 76，逐项一致。`npm run simulate:balance -- --runs 10000 --seed technique-v015` 实跑与记录基线一致：寿元 sum 800142 / avg 80.0142；寿尽 100%；境界 6405 / 3286 / 293 / 16；修为 sum 13699469；stageBreakthroughs sum 10000；资源守恒违规 0。
- **Remaining Issues**：本次 Core 范围已完成。整体模块迁移仍为 Partial；金标与万局统计仍使用旧生产链路，不能据此宣称新 Runtime 已覆盖完整玩法。UI 适配契约与边界说明见 `src/core/README.md`。

### 模块化事件架构重构（Partial，2026-09-04 启动）

目标：将项目重构为严格模块化事件架构。所有 Module 只经 Public API（Command / Event / Query）与 Core-Bus 通信；Core Engine 只负责 Tick 推进、中断、消息调度与 Runtime API，不含任何游戏规则。**纯架构重构：玩法、数值、事件顺序、RNG 消耗顺序、模拟结果全部不变。**

#### 重构基线（2026-09-04 实测，Regression 对照）

| 验证项 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `npm run typecheck` | ✅ 0 错误 |
| 测试套件 | `npm test` | ✅ 722 tests / 65 文件全绿 |
| 完整门禁 | `npm run verify` | ✅ 含 architecture + simulation gate + diff check |
| 金标单局 | `npm run simulate:golden` | ✅ seed=314159，eventHash `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d`，eventCount 452，寿元 76 |
| 万局平衡 | `npm run simulate:balance -- --runs 10000 --seed technique-v015` | ✅ naturalLifespan avg 80.0142（min 64 / max 96 / sum 800142）；deathCause 寿尽 100%；finalRealm 大圆满 6405 / 后期 3286 / 中期 293 / 初期 16；finalExp sum 13699469 avg 1369.9469；stageBreakthroughs sum 10000 |

⚠️ golden eventHash **未被任何测试硬编码锁定**（`SimulationValidation.test.ts` 只校验格式与两次运行一致），上述 hash 为重构对照的唯一记录，重构完成后必须逐字节复验。事件 hash 对 JSON.stringify 键插入序敏感——迁移中事件对象字面量的键序必须逐字保持。

#### State Ownership Matrix（目标态，2026-09-07 更新）

| State Slice | 现有写入点（旧架构） | 目标 Owner Module | 说明 |
| --- | --- | --- | --- |
| `time.year` | `applyEvent("time.advanced")` | `core/clock` | Tick 数值推进归 Core-Clock；推后续发公开 tick 事件 |
| `player.age` | `applyEvent("time.advanced")`（与 year 同一 reducer，跨 Owner 违规） | `character` | Character 订阅 tick 事件自行累加 age |
| `player.id` | `createInitialState` | `character` | 开局一次写入，终身只读 |
| `player.innate`（八字/属性/亲和/主灵根） | `createInitialState` 传入（reincarnate 生成） | `character` | 终身不变；生成及角色创建归 Rebirth |
| `player.cultivation`（stage/phase/exp） | `applyEvent("cultivation.gained" / "phase_advanced" / "stage_advanced")` | `cultivation` | 突破判定、修为结算、倍率派生全归 cultivation |
| `player.life`（status/naturalLifespan/lifespanLimit/death） | `applyEvent("character.died")` | `character` | 初始寿元由 Rebirth 生成；LifeEvents 判定条件并调用 Character 死亡 Command，Character 发布死亡事实及终局 Query |
| `player.acquired.resources` | `applyEvent("resource.changed")` | `resources` | 上下限截断规则归 resources |
| `player.acquired.techniques` | `applyEvent("technique.learned")` | `techniques` | 功法表校验、主修自动晋升规则归 techniques |
| `world`（灵气浓度/背景） | `createInitialState` 传入（generateWorld 抽取） | `world` | 整局不变；抽取 API 由 World 提供，app 在 Rebirth 之后调用 |
| `rng.state` | `GameEngine.dispatch` 首重建 / 尾写回 + `createNewGame` | `rng` | 唯一随机源 Owner；其余模块经 RNG Public API 取数 |
| `eventHistory.occurrences` | `applyEvent("life_event.triggered")` | `life-events` | cooldown / maxOccurrences 判定数据源 |
| `flags` | `applyEvent("flag.set" / "flag.unset")` | `flags` | 通用 key-value 黑板，独立小模块 |

无持久状态模块（Stateless，必须显式声明）：`rebirth`（命格、属性、寿元和新角色生成，吸收原 Genesis / Reincarnation）。独立 Life 已并入 Character。Core（bus/runtime/clock 除 tick 计数外）不拥有任何游戏规则状态。

#### 跨模块依赖违规清单（2026-09-04 历史审计，后续进度以专项记录为准）

1. `engine/applyEvent.ts`：14 个事件分支的全局 switch，直接修改 6 个领域的 State Slice——最大违规，重构后必须消灭。
2. `engine/GameEngine.ts`：直接 import 并调用 `TimeSystem` / `TickResolver` / `BreakthroughSystem` / `globalModifiers` / 各 `validate*`——引擎编排游戏规则，违反 Core 中立。
3. `systems/life-events/LifeEventResolver.ts` + `TickResolver.ts`：import `cultivation/globalModifiers`（跨域读派生规则）。
4. `engine/effects/EffectResolver.ts`：Effect→Event 翻译点，调用 cultivation / resources / techniques 结算函数并产出跨域事件——需拆解为向各 Owner 发 Command。
5. `engine/GameState.ts`：根状态定义耦合 data/resources、rng、world、techniques 的内部类型。
6. `systems/genesis/*`：编排 reincarnation + life + world + rng 四域（genesis 作为编排模块允许经 Public API 调用，但当前是 deep import）。
7. `simulator/*`：大量 deep import engine / systems / data 内部文件（FullLifeScenario、runLifeSimulation、SimulationValidation、cli 等），须改为仅经 Runtime Public API。
8. `data/*`（8 个生产文件）：import engine 各域 types——数据层应 import 各 module 公开类型，且按 `<module>` 分目录。
9. `demo.ts`：直接 import GameEngine + createNewGame + runLifeSimulation。

RNG 消费序（迁移必须逐点保持）：`createNewGame`（reincarnate 若干次 → `calculateInitialLifespan` 恰好 1×int → `generateWorld` 恰好 2×next）→ 每 tick（pool conditions → chance roll → selectOne 条件 + weightedPick → outcome 条件 → attribute check）→ stage 突破（默认策略恰好 1×next）。拒绝命令零消耗、死亡即断、Sequential Resolution 两条时序铁律。

#### 模块名单（依审计确定）

`core/`（contracts + bus + clock + runtime）、`modules/`：character、cultivation、life-events、resources、techniques、rebirth、world、rng、flags（共 9 个游戏 Module，reincarnation 仅保留旧命格入口）、`data/module/<module>/`、`app/createGameRuntime.ts`（Composition Root）、`simulator/`、`testing/`。

conditions / effects DSL（`engine/conditions` + `engine/effects`）归 life-events 内部（当前唯一消费者）；attributeCheck 经 rng Public API 取数。

#### 分切片迁移计划

截至 2026-09-07：Character、Rebirth、Cultivation、LifeEvents、World 的专项迁移及本次生命职责合并见上方记录；Techniques 尚未收口，Flags 尚未建立，Resources / RNG 仍有旧规则或类型依赖。下表切片 4 的长记录保留启动时历史，独立 Life / Genesis 设计和其中的待迁移名单已由最新专项及 Ownership Matrix 覆盖。切片 5–7 仍未整体完成。

| 切片 | 内容 | 状态 |
| --- | --- | --- |
| 1 | 架构盘点 + 本 Matrix + 计划入档；不改行为 | Completed（本文件） |
| 2 | Core-Bus：通用 Command/Event/Query 契约与实现 + 类型/顺序/错误/确定性测试；不迁移游戏规则 | Completed（`src/core/contracts/` + `src/core/bus/CoreBus.ts`，17 tests；同步非重入 FIFO：publish 返回点保证订阅者已落地、订阅者嵌套发布入队尾、错误传播时清空队列不重放） |
| 3 | Module 外壳与 Composition Root：`app/createGameRuntime.ts` 装配 + 首个完整闭环模块 `core/clock`（Tick 生命周期 / time.advanced / 中断谓词注入 / 存档 restore）+ Runtime 泛型（公开事件过滤 + 快照组合 kernel 注入）；其余 Module 按"建立即完整"原则并入切片 4 逐个创建（避免空壳往返重写，原因已记录） | Completed（`src/core/runtime/Runtime.ts` + `src/core/clock/` + `src/app/createGameRuntime.ts`；测试 722 → 762，全绿；CLI 子进程测试在全量并发下偶发超时为既有环境噪音，单跑通过且 stash 基线可复现） |
| 4 | 逐 Module 迁移（顺序：Clock → RNG → Character → World/Genesis/Reincarnation → Resources/Techniques → Cultivation → Life/LifeEvents/Flags），先 Contract 后 Implementation 后 Tests；每迁一个删除旧写入路径；每步跑 golden 对照 | Partial（测试 762 → 809）：Clock（切片 3）+ RNG（next/int/chance/seed 命令 + state 查询 + BusRandomSource 桥接）+ Character（initialize 命令 + snapshot/age/innate 查询 + age 订阅 time.advanced 自主落地）+ World（generate 命令恰好 2×next + state 查询 + 整局不变不变量）+ Reincarnation（Stateless：reincarnate 命令）+ Life（settle_initial_lifespan 恰好 1×int / initialize / die + character.died 事件（键序锁定）+ state/endgame_blocker 查询）+ Genesis（Stateless：new_game 编排，前置检查保证重复开局零 RNG 消耗；消耗序与旧链逐点一致锚点）+ Resources（构造期配置校验 + initialize 初值 + apply_change：Owner 内截断结算（复用 settleResourceChange）→ 落地 after → 发布 resource.changed 完整结算事实（键序锁定）+ state/value 查询；截断为 0 也发事件与旧口径一致）。Composition Root 已升级：装配全部已迁移模块、构造期 genesis 开局、快照组合 time/character/life/world/rng、终局封锁接线（clock blocked 门控 ← life.endgame_blocker 查询，封锁优先于 amount 校验与旧口径一致；带 code 拒绝事件键序 type,command,code,reason 与旧一致）、通用 dispatch/query 暴露。剩：Techniques → Cultivation → LifeEvents → Flags。旧写入路径待全部模块迁完后在切片 5 统一删除（新旧并行、golden 仍走旧链路） |
| 5 | 移除旧架构：全局 applyEvent switch、GameEngine 游戏编排、旧 deep import、data 平铺重组为 `data/<module>/` | Partial：GameEngine 与 systems/life-events 已删除，剩余测试 reducer / 旧类型和数据转导出待清理 |
| 6 | Simulator 与 demo 走生产 Runtime Public API；Runtime 暴露只读 Snapshot / Command Dispatch / Query / 事件订阅 | Completed：完整人生 / life / demo 经 RuntimeGame 适配访问新 Runtime，开局统一 Runtime；角色生成场景继续复用生产 Rebirth 生成 API |
| 7 | 重建 `docs/ARCHITECTURE.md`（按最终代码）、更新 `docs/TESTING.md`、本文件收口 Completed | Not Started |

#### 不变量（每个切片验收必须全部成立）

- golden eventHash 逐字节不变（`408895da…cbf98d`）；万局 balance 统计零漂移。
- 事件对象字面量键序逐字保持（JSON.stringify 语义）。
- RNG 消耗序列不变：同 Initial State + Seed + Command 序列 ⇒ 逐事件可复现。
- 拒绝 Command 零 RNG 消耗、零 State 变更（原引用返回）。
- `npm run typecheck` 0 错误；`npm test` 全绿（数量只增不减）；`npm run verify` 通过。
- 禁止 `any` / `as any` / `Math.random()` / `Date.now()`；不换包管理器；不 commit（除非主人明确要求）。

---

## Next Recommended Tasks

- v0.16 境界曲线扩展与平衡复核（规格已定：`docs/development/specs/v0.16-realm-expansion.md`），**前置依赖：本重构收口**。
- v0.17 方向二选一：丹药经济 / 心魔强突。

---

## Latest Development

- 2026-09-08：完成新 LifeEvents 全池装配，移除旧 GameEngine 与 systems/life-events，UI / Simulator 统一新 Runtime；Dock 改为修炼 / 行囊 / 历练，中栏事件与自动 / 二倍速，下方突破与功法配置。

- 2026-09-08：中央改为直接玩法区，右栏显示人生记录，顶部集中世界信息及气血 / 真气 / 修为槽；缺失数值明确标为待开放，915 tests、类型检查、构建与门禁通过。
- 2026-09-08：左栏八字改为可下拉展开的四柱表，显示干神、天干、地支和五行配色；十神统一由 Rebirth 公开纯查询派生，913 tests 全绿，构建及门禁通过。
- 2026-09-07：完成三栏 UI、两侧留白、顶部悬浮状态栏与底部 Dock，统一山水 / 宣纸 / 墨绿视觉及开局页；新增 3 项界面回归，全量 908 tests、类型检查、架构、模拟、diff、构建通过，桌面和移动端浏览器验证完成。
- 2026-09-07：完成 World 规则、类型与配置迁移，补齐 Owner 状态隔离、恢复校验与架构边界；882 tests 全绿，剩余门禁通过，golden 与万局统计无漂移。
- 2026-09-07：按新职责合并 Rebirth / Character / LifeEvents，删除 Life / Genesis 模块及旧 systems 目录，移入寿元生成和生命状态 Owner，更新 Runtime、生产适配、Simulator、测试与模块文档；完整门禁 872 tests 全绿，golden 和万局统计无漂移。
- 2026-09-06：完成 Cultivation 规则与配置迁移及独立 State Owner，新增 11 项回归；完整门禁 866 tests 全绿，golden 与万局统计无漂移。完整 Runtime 接线仍留整体迁移切片，见上方专项记录。
- 2026-09-06：完成 Rebirth 命格生成模块重构（原 Reincarnation），规则与配置物理迁移，接入 Runtime / Genesis 并保留旧入口兼容；855 tests 全绿，golden 与万局统计无漂移（见上方专项记录）。历史迁移计划中的 Reincarnation 现对应 Rebirth。
- 2026-09-06：完成 LifeEvents 模块规则迁移与 Owner API，新增 10 项回归；完整门禁 851 tests 全绿，golden 与万局统计无漂移。完整 Runtime 接线仍依赖 Cultivation / Flags（见上方专项记录）。
- 2026-09-06：完成 Character 属性模块重构，统一属性规则、公开查询、类型与配置来源，补充 Owner 状态隔离；完整门禁 841 tests 全绿，golden 与万局 balance 无漂移（见上方专项记录）。
- 2026-09-05：完成 Core 引擎边界重构（见上方专项记录）。将引擎约束纳入架构门禁，补齐 UI 运行入口、只读数据隔离、结算后通知与生命周期保护；未推进剩余业务模块或替换旧 Simulator 链路。
- 2026-09-04（下午）：切片 4 批量推进——Character / World / Reincarnation / Life / Genesis 五模块 + Composition Root 升级（见切片 4 行）。关键决策：①character.died 事件归 life Owner（落地目标 player.life；类型字符串不变）；②跨 Owner 拆分实装：Clock 只推 year 并发布 time.advanced，Character 订阅自主累加 age（订阅顺序契约：character 先于依赖当年年龄的模块注册）；③死亡触发仍归 terminal 事件池（life-events 迁移项），life 只接受并落地死亡事实——与旧引擎「引擎不自行判断 age>=lifespan」分工一致；④终局封锁三段式：life.endgame_blocker 查询（规则文本归 Owner）→ Composition Root 接线 → clock blocked 门控（封锁优先于 amount 校验）；⑤genesis 前置检查（character.snapshot 查询）保证重复开局零 RNG 消耗；⑥迁移期实现策略：模块 Handler 直接包装旧纯函数（generateWorld/reincarnate/calculateInitialLifespan）+ BusRandomSource 桥接 RNG——行为零漂移，物理搬移留切片 5。
- 2026-09-04：启动模块化事件架构重构。完成切片 1 架构盘点：全量 import 依赖图、State Ownership Matrix、RNG 消耗序、基线五项验证全部实测记录（见上表）。旧 `docs/ARCHITECTURE.md` / `DEVELOPMENT_STATUS.md` / `TESTING.md` 已被人工删除废弃，本文件为重建的唯一状态源；新 ARCHITECTURE.md 将在切片 7 按最终代码重建。
- 2026-09-03：v0.15 交付（587→603 tests）；文档治理三模板落地并统一状态源（43a4397）；v0.16 规划完成。历史细节见 git log 与版本规格。
