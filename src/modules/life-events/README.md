# LifeEvents

`index.ts` 是公开入口。`Module.ts` 实现 `GameModule`，唯一持有
`EventHistoryState.occurrences`；`lastTriggeredMonth` 明确记录开局以来的完整月数，`cooldown` 单位为月。
配置唯一来源为 `src/data/module/life-events/index.ts`，构造时可注入事件池。

- Command：`lifeEventsResolveTick` 结算当前月度事件周期，不推进时间，返回 `terminated`。
- Query：`lifeEventsStateQuery` 返回冻结的历史；含随机的资格判定不作为 Query 暴露。
- Event：`lifeEventTriggered` 在历史落地后发布；`lifeEventOutcomeResolved` 仅记录分支事实。
- 恢复：`restore` 校验、复制并冻结历史，不消耗 RNG；默认新局为空历史。

装配时注入 `context` Query 和 `effectCommand` 命令构造器。
前者通过各 Owner Public Query 组合 `LifeEventExternalContext`，每次判定重新读取；
后者只处理非死亡效果，构造目标 Owner 的公开命令。`character.die` 效果固定直接调用 Character 的同名 Command，年份取当前上下文，角色 id 和年龄由 Character 捕获；不经过通用效果适配。
装配桥只能路由请求和组合返回值，修为倍率、资源截断、主修判定仍由目标 Owner 实现。
禁止通过延迟事件订阅落地效果：Bus 的嵌套事件排队机制不能保证下一次 draw 之前交付。
历史由 LifeEvents 自行组合，不接受外部快照覆盖。

默认订阅每月一次的 `time.month_advanced`，必须在 Character 注册后注册，RNG 命令也须先注册。
手动编排时设置 `subscribeToTicks: false`，每个月度结算周期只调用一次结算命令。
同一周期重复主动命令会再次结算；本模块不持久化额外的防重 Tick 字段。
死亡后的命令零消耗返回；结算禁止重入。Owner 异常不提供跨模块回滚，
与 Core 现有异常契约一致。

`Resolution.ts`、Scheduler 与条件求值是唯一规则实现。旧引擎、系统目录、全局 reducer 与 EffectResolver 已删除，
原测试迁入本模块；纯规则测试通过 `testing/lifeEventHarness.ts` 接入真实效果 Owner。

Character 是生命状态唯一 Owner；寿尽判断保留在终局事件池，死亡 Command 同步落地后立即截断剩余效果、池及 Tick。`CharacterLife.test.ts` 覆盖 Rebirth → Character → LifeEvents → Clock 的真实模块闭环。

生产入口 `app/createGameRuntime.ts` 经 `assembleGameplay.ts` 装配 Resources、
Techniques、Cultivation、Flags 和 LifeEvents；跨年时 Clock 先发布 `time.advanced` 更新 Character 年龄，再发布月度通知；
每个 `time.month_advanced` 只触发一次结算，避免跨年双算。快照 / restore 必须包含全部玩法 Slice，恢复不抽取。
UI 和 Simulator 都执行这一 Runtime；旧 `engine/GameEngine.ts` 已删除，
`app/RuntimeGame.ts` 仅适配模拟器的命令/快照形状，不另行执行游戏规则。

UI 支持暂停 / 正常 / 2 倍 / 4 倍速；每次计时提交一个 Tick（四分之一月）。每满 4 Tick 自动结算一次月度事件，冷却按月；年龄与寿元单位仍为年。
单次奖励不缩放，年度抽取机会与累计收益随频率增加。旧 `lastTriggeredAt` 年份历史不兼容。
暂停、死亡、命令异常和会话销毁停止计时器；变速不额外结算。

`Module.test.ts` 也通过真实 Owner 命令验证整局顺序，不再使用全局 reducer 作为测试执行器。单效果回归经 `app/LifeEffectCommand.ts` 路由；该文件只组合命令，不实现领域结算。
