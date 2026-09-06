# LifeEvents

`index.ts` 是公开入口。`Module.ts` 实现 `GameModule`，唯一持有
`EventHistoryState.occurrences`；历史字段和内容 DSL 与旧存档兼容。
配置唯一来源为 `src/data/module/life-events/index.ts`，构造时可注入事件池。

- Command：`lifeEventsResolveTick` 结算当前 Tick，不推进时间，返回 `terminated`。
- Query：`lifeEventsStateQuery` 返回冻结的历史；含随机的资格判定不作为 Query 暴露。
- Event：`lifeEventTriggered` 在历史落地后发布；`lifeEventOutcomeResolved` 仅记录分支事实。
- 恢复：`restore` 校验、复制并冻结历史，不消耗 RNG；默认新局为空历史。

装配时注入 `context` Query 和 `effectCommand` 命令构造器。
前者通过各 Owner Public Query 组合 `LifeEventExternalContext`，每次判定重新读取；
后者构造目标领域或编排模块的公开命令，返回布尔值表示死亡是否已经落地。
装配桥只能路由请求和组合返回值，修为倍率、资源截断、主修判定仍由目标 Owner 实现。
禁止通过延迟事件订阅落地效果：Bus 的嵌套事件排队机制不能保证下一次 draw 之前交付。
历史由 LifeEvents 自行组合，不接受外部快照覆盖。

默认订阅 `time.advanced`，必须在 Character 注册后注册，RNG 命令也须先注册。
手动编排时设置 `subscribeToTicks: false`，每 Tick 只调用一次结算命令。
同一 Tick 重复主动命令会再次结算；本模块不持久化额外的防重 Tick 字段。
死亡后的命令零消耗返回；结算禁止重入。Owner 异常不提供跨模块回滚，
与 Core 现有异常契约一致。

`Resolution.ts`、Scheduler 与条件求值是新模块和旧生产入口共用的唯一规则实现。
原 `systems/life-events` 仅保留类型转导出与 GameState 适配；旧 `applyEvent`
委托公开历史落地函数，不再重复历史规则。效果 DSL 类型归本模块，旧
`engine/effects/EffectResolver.ts` 暂作为旧 Owner 翻译桥保留。

本次不补建 Cultivation / Flags，也不改变尚未覆盖完整玩法的 `createGameRuntime`。
完整 Runtime 接线仍须这些 Owner 就绪；本模块已有独立 Bus 测试以及与旧生产链
逐 Tick 的事件、状态、RNG 对照测试，旧 Simulator 已复用迁入的规则。
