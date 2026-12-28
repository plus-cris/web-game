# 项目架构

> 依据 2026-09-15 的代码重建。开发规则以根目录 `AGENTS.md` 为准，当前任务状态见 [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md)，验证方法见 [TESTING.md](TESTING.md)。

## 目录与依赖

```text
src/
  core/                 通用 Command / Event / Query、Bus、Clock、Runtime
  modules/<module>/     游戏领域规则及各自的持久状态
  data/module/<module>/ 可调内容的唯一来源
  app/                  生产装配、公开事件与快照组合、Simulator 投影
  ui/                   React 展示、GameSession、自动推进的会话计时器
  simulator/            生产规则调用、样本聚合、金标和平衡检查
  testing/              测试工厂与真实 Owner 的测试装配
  tooling/              架构检查
```

```mermaid
flowchart TD
  UI[UI / GameSession] --> App[app / GameRuntime]
  Sim[Simulator] --> App
  Sim --> Generation[Rebirth / World 公开生成 API]
  App --> Core[Core Runtime / Bus / Clock]
  App --> Modules[10 个游戏模块]
  Modules --> Core
  Modules --> Data[data/module 本模块配置]
  Modules --> Public[其他模块 index.ts 中的 Command / Event / Query]
```

`src/engine`、`src/systems`、旧 `modules/reincarnation` / `life` / `genesis` 及平铺生产数据入口已移除。Core 也不保留 `bus/CoreBus.ts` / `runtime/Runtime.ts` 转导出入口。

每个业务模块及 Core 的 bus / clock / runtime 组件至少包含 `Module.ts`、`StateSchema.ts`、`Command.ts`、`Events.ts`、`Query.ts`、`index.ts`。跨业务模块只依赖 `index.ts`；Core 外部只依赖 `core/index.ts`。模块直接读取自己的配置入口，跨域内容通过公开纯查询读取。数据文件可以在自己的目录内拆分，但外部只读取 `data/module/<module>/index.ts`。

## 状态归属

| Owner | 唯一持久状态 | 主要命令 / 查询 |
| --- | --- | --- |
| Clock | `ticks`；年季由查询派生 | `core.advance_ticks`、`clock.current_year`、`clock.current_time` |
| RNG | mulberry32 内部整数 `state` | `rng.next/int/chance/seed`、`rng.state` |
| Character | id、年龄、先天命格、生命状态（含突破延寿后的 `lifespanLimit`）和死亡记录 | `character.initialize/die/extend_lifespan`、`snapshot/age/innate/life/attributes/endgame_blocker` 查询 |
| World | 灵气浓度与世界背景 ID | `world.generate`、`world.state` |
| Resources | 气血、灵石、声望、真气当前值 | `resources.initialize/apply_change`、`resources.state/value` |
| Techniques | 已学功法 ID、主修 ID、已学/装配武技 ID、主动增益与冷却 | `techniques.initialize/learn/activate/equip/equip_arts/learn_art/use_active`、`techniques.state/loadout` |
| Inventory | 装备、消耗品、材料数量与三槽位（武器/防具/饰品）穿戴状态 | `inventory.initialize/add_item/equip/unequip/use_consumable/craft_recipe`、`inventory.state/loadout` |
| Exploration | 主动历练统计、待结算战报 `pending` 与最近战果 | `exploration.initialize/challenge/settle_pending`、`exploration.state` |
| Cultivation | stage、phase、累计 exp（凡人 → 炼气 → 筑基 → 金丹 → 元婴） | `cultivation.initialize/add/breakthrough`、`state/modifiers` 查询 |
| LifeEvents | 事件发生次数及最近触发累计季数 | `life_events.resolve_tick`、`life_events.state` |
| Flags | 剧情标记 | `flags.set/unset`、`flags.state` |
| Rebirth | 无持久状态 | `rebirth.reincarnate/create_character`，八字、五行、亲和等纯查询 |

Bus 注册表、Runtime 生命周期、UI 页签、速度、暂停状态和显示日志不属于游戏持久状态。派生属性、修炼倍率、内容展示名称不重复写入存档。

Owner 在命令内部同步修改自己的 State，然后发布事实；不允许外部发布伪造事实来写入资源、功法等状态。其他模块以 Query 获取最新只读状态，以 Command 请求修改。构造、注册、恢复和释放属于 app 装配生命周期；测试可以直接装配 Owner，但生产代码不能依赖 `testing`。

## 开局与运行

`app/createGameRuntime.ts` 是统一生产入口。注册 RNG → Character → World → Rebirth，再由 `assembleGameplay` 装配 Resources、Techniques、Flags、Cultivation、LifeEvents，最后注册 Clock 并创建 Runtime。新局由 Rebirth 创建角色，随后 World 生成世界；恢复则跳过生成命令。

随机消费顺序保持：四次 `next` 生成四柱 → 五次 `int` 生成属性 → 一次 `int` 生成寿元 → 两次 `next` 生成世界。`SeededRandom` 的算法位于 RNG 模块；在局模块使用 `BusRandomSource`，独立生成场景可以创建 RNG 模块公开提供的随机源并注入生产生成函数。

当前 **4 Tick = 1 季，16 Tick = 1 年**。Clock 每 Tick 更新累计计数，跨年时发布 `time.advanced`（from/to 为完整年数），随后在跨季时发布 `time.season_advanced`（from/to 为累计季数）；Character 必须先于 LifeEvents 注册，从而让事件条件读取当年年龄。终局池先于其他池结算，LifeEvents 命中死亡条件后调用 `character.die`，Character 保存死亡事实。LifeEvents 截断本季的后续效果、draw 和池，Clock 截断剩余 Tick。

`LifeEffectCommand.ts` 只将非死亡 Effect 路由到各 Owner 命令，不实现资源截断、修为倍率、主修选择或状态修改。`Resolution.ts` 与条件、调度器是人生事件的唯一规则实现。多个效果顺序执行，后续效果与抽取读取前一个命令已经落地的状态。

## 事件与异常

Bus 同步派发 Command / Query，Event 按 FIFO 处理。顶层 publish 返回前队列排空；订阅者中的嵌套 publish 只入队，不能依赖其订阅者立即执行。需要即时结算结果的跨域操作必须使用 Command。

Query 可组合 Query，但 Bus 禁止 Query 内派发命令、发布事件或修改注册。快照隔离和 Owner 测试共同防止通过返回引用修改状态；静态门禁不替代运行时所有权验证。

Runtime 的公开事件、原始事件与快照通知在整条命令完成后交付。UI 监听器失败时继续通知其他监听器，随后抛出汇总异常；命令已结算，不能自动重试。Owner 或订阅者异常不提供事务回滚，已发生的 RNG 消费与状态变更保留；Bus 丢弃未处理队列，调用方停止自动推进并重新读取局面。

`PublicGameEvent` 由 Owner 的事实类型和 Core 协议 payload 组合；Simulator 的 `DomainEvent` 直接使用这个联合。没有全局 `applyEvent` 或另一套 EffectResolver。

## 快照、恢复与 Simulator

`GameSnapshot` 组合 `time`、`player.character`、`world`、`rng`、`resources`、`techniques`、`inventory`、`exploration`、`cultivation`、`flags`、`eventHistory`。恢复输入 `GameRuntimeRestoreState` 必须提供完整的各 Owner Slice，时间使用累计 `ticks`，历史使用 `lastTriggeredSeason`（累计季数），保留季内进度；快照中的年季只是查询结果；新局 `seed` 与恢复 `restore` 互斥。

Runtime 对输入与输出做复制隔离，对查询结果、快照和通知载荷递归冻结。模块在恢复时检查自身约束，不重新抽取随机值。当前开发期不兼容旧路径、旧命令别名或原不完整存档。

`RuntimeGame` 是 Simulator 的命令与状态形状适配器，只调用同一个 `GameRuntime`。`app/GameState.ts` 是统计投影类型，`gameStateProjection.ts` 只组合已有 Slice；没有跨 Owner reducer。`testing/createInitialState.ts` 通过真实 Owner 初始化，再生成测试输入，生产代码不可导入它。

完整人生策略是每年推进后尝试一次突破，寿终后停止；角色生成场景复用 Rebirth / World 的公开生成函数。聚合器与验证器只读生产结果，不能复制结算规则。

## 架构门禁

`tooling/architectureRules.ts` 使用 TypeScript AST 检查静态导入、转导出、动态导入、import 类型表达式及 require。门禁覆盖所有业务模块，不使用逐模块白名单；同时检查六个必需文件、旧目录禁入、配置目录与入口、Core 中立、模块依赖方向、生产代码不得依赖测试、确定性与禁止网络请求等规则。

代码组织变更需要通过类型检查、Owner / Runtime 回归、架构门禁、模拟双目标及构建；保持数值的重构还需对照事件金标和万局统计。

前端速度仅控制提交 Tick 的间隔：暂停 / 正常（1000ms）/ 2 倍（500ms）/ 4 倍（250ms）。开局暂停；异常、寿终、重开和释放会话时清理计时器。日常、修炼、奇遇、终局池每季结算一次，冷却按季，单次奖励数值不缩放。年龄和寿元仍按年；每年有 4 次事件机会。

## Battle 接线

LifeEvents 遭遇池持有条件、概率、敌人模板引用和奖励；`app/BattleRuntime.ts` 经公开命令启动 Battle，同步结算后由 Resources 落地资源，Character 落地玩家死亡。Battle 保存战报与播放位置，LifeEvents 保存续接游标和剩余 Tick，Resources 保存独立战外护盾，Techniques 保存装备、主动世界增益和冷却。

战报冻结月份和事件，`battle.continue` 关闭战报并续接原流程。UI 播放不消费 RNG；Simulator 用同一续接接口立即显示全部。详细默认值和验证边界见 [首版实现](design/battle-v1-implementation.md)。
