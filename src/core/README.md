# Core 游戏引擎

Core 负责 Runtime 生命周期、Tick 推进和 Command / Event / Query 调度，为 UI 与 Simulator 提供统一入口。Core 不依赖 `modules`、旧 `engine`、`systems`、`data`、`app` 或 UI，不实现修炼、寿元、事件池和随机规则。

## 职责与状态

| 目录 | 职责 | 持久状态 Owner |
| --- | --- | --- |
| `contracts` | 定义类型安全的命令、事件、查询与 `ModuleBus` / `GameModule` 注册协议 | 无 |
| `bus` | 唯一 Handler 注册、同步命令和查询、FIFO 事件与审计 | 无，注册表与队列仅存在于进程内 |
| `clock` | 推进时间、发布 Tick 生命周期、通过注入查询执行门控与中断 | 仅 `ClockState.ticks` |
| `runtime` | 统一调用入口、隔离只读数据、结算后通知 UI、释放订阅 | 无，运行状态不进入存档 |

Bus、Clock、Runtime 均按 `Module.ts` / `StateSchema.ts` / `Command.ts` / `Events.ts` / `Query.ts` / `index.ts` 划分。旧 `bus/CoreBus.ts` 与 `runtime/Runtime.ts` 转导出已删除。新消费者使用 `src/core/index.ts`；Core 内跨组件使用各自 `index.ts`。

## 装配与模块调度

`src/app/createGameRuntime.ts` 是装配入口，按依赖顺序注册模块、恢复存档或执行开局命令，再向 UI 返回 Runtime 门面。它通过各 Owner 的公开 Query 组合快照、接线终局门控。构造与 restore 属于装配期操作；运行期间模块之间只使用 Command / Event / Query。

业务模块可实现 `GameModule.register(bus: ModuleBus)`，通过 `registerCommand` 和 `registerQuery` 注册自身 API，通过 `subscribe` 响应事实。每个命令、查询只允许一个 Handler；事件按注册顺序执行。先落地自身状态，再发布事实。依赖前一模块结果的订阅者必须后注册，Core 不推断业务依赖顺序。

Query 可以组合其他 Query。Bus 会阻止 Query 内派发命令、发布事件或修改注册，包括间接消费 RNG 命令；直接修改闭包中的 State 仍需各 Owner 的测试保证。

## 时间与确定性

当前 **4 Tick = 1 季，4 季 = 1 年（16 Tick = 1 年）**。Clock 只持久化非负整数 `ticks`；`clock.current_time` 派生 `year`、1～4 的 `season`、0～3 的 `tickOfSeason`。单位换算集中在公开 Calendar API，`clock.current_year` 继续提供完整年数。

正常顺序：`core.tick_started` → Clock 落地 ticks → 跨年时发布 `time.advanced` → 跨季时发布 `time.season_advanced` → 队列排空 → 中断检测 → `core.tick_completed`。中断发生时发布 `core.tick_interrupted` 并停止剩余 Tick；`completed` 订阅者引发的中断也会在下一 Tick 开始前生效。中断谓词应为只读、无副作用的查询。

顶层 publish 返回时队列已经排空；事件订阅者中的嵌套 publish 只入 FIFO 队尾，**不会立即运行其订阅者**。模块需要即时返回结果时使用 Command / Query，不能假定嵌套事件已经结算。

Clock 拒绝非正安全整数 amount 与溢出的目标 ticks，拒绝路径不写状态。restore 校验非负安全整数并复制、冻结状态。事件处理期间与推进期间禁止重入 Tick，避免生命周期交错。死亡与暂停等业务含义通过注入的 `blocked` / `interrupted` 提供，Clock 不识别这些规则。

## UI 调用

```ts
const runtime = createGameRuntime({ seed: 42 })
const unsubscribe = runtime.subscribeSnapshot((snapshot) => render(snapshot))
render(runtime.getSnapshot())

const outcome = runtime.advanceTicks(3)
// 具体模块公开命令和查询也统一走 runtime.dispatch / runtime.query。

unsubscribe()
runtime.dispose()
```

无人订阅原始通知时，Runtime 只整批复制公开游戏事件，避免细分 Tick 带来的大量协议通知复制；总线仍执行每个 Tick 的完整生命周期。有 `subscribeRaw` 订阅时保留全部通知。没有任何 UI 订阅时省去通知准备，返回结果仍包含事件和完整快照。

`RuntimeAPI` 提供 `dispatch`、`advanceTicks`、`query`、`getSnapshot`、`subscribe`、`subscribeRaw`、`subscribeSnapshot`、`getStatus` 和 `dispose`。Core 的 `advanceTicks` 返回标准 `DispatchOutcome`，实际 Tick 结果在 `result` 中；现有 app 门面保留展开的 `executedTicks` / `interrupted` 返回形状。

命令与查询输入先校验、复制，再交给模块，避免 Owner 保存调用方仍可修改的对象。快照、查询结果、命令结果与通知载荷在 UI 边界复制并递归冻结，不泄漏 Owner 状态引用。校验、复制与冻结由同一次遍历完成，保留共享引用、循环引用和稀疏数组；只冻结副本。数据契约限可克隆的原始值、普通对象和数组；不接受函数、Symbol、Map、Set 或类实例作为 UI 数据。`getSnapshot` 每次返回独立副本，不保证引用稳定；框架适配层可通过 `subscribeSnapshot` 缓存最新值。

**通知契约：** `subscribe` 和 `subscribeRaw` 现在观察经 Runtime 执行的命令，均在整条命令及嵌套事件落地后按原事件顺序交付；监听器读取的是命令结束状态。`subscribeSnapshot` 随后通知一次，包括拒绝命令及无事件命令。直接调用内部 Bus 不产生 Runtime UI 通知。内部即时事件响应继续使用 Bus，UI 不应持有 Bus。

通知期间可查询，不能重入命令或释放 Runtime；需要后续动作时在本次 dispatch 返回后执行。本轮通知使用注册快照，期间增删订阅影响下次 dispatch。监听器错误会在其余监听器执行完成后汇总为 `AggregateError`，此时命令已经完成，不能因 UI 错误自动重试命令。

Owner 异常原样向外传播；已落地的状态不回滚，Bus 清空剩余事件，Runtime 忙碌标记复位。失败命令不发送完成快照通知，调用方应重新查询状态并决定是否恢复存档。`dispose` 清理全部 UI 订阅并封锁后续调用，不修改游戏状态，重复释放和退订安全。

## 验证与迁移范围

Core 测试覆盖 FIFO、Query 副作用保护、时间溢出与重入、嵌套结算后中断、只读数据隔离、通知异常与生命周期。架构门禁检查 Core 不依赖游戏模块或外部运行环境，并将确定性检查覆盖到 `core` 与 `modules`。

2026-09-15：完整 app Runtime 已是 UI / Simulator 唯一执行入口，旧 engine / systems / 全局 reducer / 平铺配置及兼容转导出已清理。通用架构门禁覆盖所有模块的公开边界、依赖方向和契约文件。当前状态以 `docs/DEVELOPMENT_STATUS.md` 为准。
