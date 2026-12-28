# 测试与验证

> 对应当前模块架构。实际执行结果记录在 [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md)，Simulator 参数详解见 [SIMULATOR.md](SIMULATOR.md)。未执行的命令不能写为通过。

## 日常门禁

```bash
npm run verify
npm run build
```

`verify` 依次执行 TypeScript 类型检查、全量 Vitest、架构检查、模拟双目标和 Git diff 格式检查。构建是单独步骤。Vitest 配置固定 2 个 worker，防止多个 CPU 密集模拟相互争用；不得通过跳过测试、删除断言或提高超时掩盖回归。

受限环境中若 `tsx` CLI 因创建本地 IPC 管道而报 `EPERM`，可使用同一入口的 Node loader 执行剩余检查，不需要修改检查逻辑：

```bash
node --import tsx src/verify-architecture.ts
node --import tsx src/verify-simulation.ts
npm run verify:diff
```

上述入口全部成功才能声明对应检查通过；应分别记录 `npm run verify` 的中断原因与替代命令结果。

## 测试层次

| 位置 | 验证内容 |
| --- | --- |
| `core/**/*.test.ts` | FIFO、Query 禁写、Tick 时间和中断、重入、只读隔离、通知错误、释放 |
| `modules/<module>/*.test.ts` | Owner 命令 / 查询、恢复、输入隔离、配置校验、纯规则边界与随机消费 |
| `app/*.test.ts` | 完整装配、跨 Owner 顺序、事件键序、恢复续跑、前端同款 Runtime 金标 |
| `app/StateOwnership.test.ts` | 原 reducer 回归迁移：命令写入、无二次结算、输入隔离、伪造事件不能写状态 |
| `app/ContentQueries.test.ts` | 跨域公开内容查询、默认配置冻结、默认与注入配置等价 |
| `ui/**/*.test.tsx` / `ui/session/*.test.ts` | 视图、导航、会话与定时器清理、死亡停止、异常处理 |
| `simulator/**/*.test.ts` | 场景确定性、统计、金标、数值守恒、检查器及 CLI 参数 / 退出码 |
| `data/*.test.ts` | 生产配置数值与领域引用关系 |
| `tooling/architectureRules.test.ts` | 通用模块边界、导入变体、目录约束及环境约束 |

原 `engine` / `systems` 下的测试已迁到模块或 app。保留数值、顺序、隔离与错误路径断言，删除对应旧执行器；测试中不能再运行另一套游戏规则来生成期望值。

## 定向验证

```bash
npx vitest run src/modules/resources src/modules/techniques src/modules/rng
npx vitest run src/app/StateOwnership.test.ts src/app/LifeEventsRuntime.test.ts
npx vitest run src/tooling/architectureRules.test.ts
```

纯规则测试使用注入 RNG 与小型配置，不直接调用 `Math.random()`。固定结果采用 `stubRng`；验证同流和恢复使用 RNG 公开实现。所有游戏时间通过 Tick 表达；UI 自动推进使用假计时器测试计时行为。

`testing/createInitialState.ts` 委托真实 Owner 初始化；`ownerHarness.ts` 为集成测试接线；`lifeEventHarness.ts` 为纯事件调度器提供端口，效果经生产 app 命令路由进入真实 Owner。它们只支持构造与观测，不是 Simulator 或生产替代入口。

## 确定性与平衡复核

```bash
node --import tsx src/validate-simulation.ts golden
node --import tsx src/validate-simulation.ts balance --runs 10000 --seed technique-v015
```

日常模拟门禁包含 `full-life` 200 局与 `character-genesis` 2000 局。万局平衡是架构迁移和数值迭代的额外验收，不包含在 `verify` 的默认规模中。

月度规则每年执行 12 次事件结算。完整门禁的确定性测试在 `beforeAll` 准备第一批结果，再在测试中运行第二批并逐字节比较摘要，同时验证 JSON 往返；每批仍各执行 200 / 2000 局，各受 120 秒上限约束（含新增的逐行动战斗）。Battle 首版实跑超过旧 5 秒准备时限，因此调整执行预算；两批独立运行，断言与局数不变。

以下为 2026-09-15 年度事件的历史实测基线；2026-09-24 月度事件改动后不再作为当前平衡期望：

| 指标 | 基线 |
| --- | --- |
| 默认 golden 单局事件 SHA-256 | `408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d` |
| 单局 eventCount / 寿元 / 最终修为 | 452 / 76 / 1528 |
| golden 200 局累计修为 sum | 274647 |
| 万局寿元 sum / avg | 800142 / 80.0142 |
| 万局最终境界：炼气大圆满 / 后期 / 中期 / 初期 | 6405 / 3286 / 293 / 16 |
| 万局最终修为 sum / 大境界成功突破总数 | 13699469 / 10000 |
| 万局资源守恒违规数 | 0 |

同初始状态、seed、命令序列应得到相同事件、最终状态与 RNG。不能只检查最终状态而忽略事件对象字段键序，序列化后事件 hash 必须保持。若未来主动修改规则或数值，应说明预期变化并重新建立基线，不能静默更新断言。

## 界面验证

界面行为变化除组件回归与生产构建外，还需浏览器验证实际操作、控制台及响应式布局。月度事件验证包括首月结算、纪月筛选、暂停不追加日志，以及年末先增龄再结算；浏览器实测与自动化测试结果分开记录。

## 月度事件基线（2026-09-24）

固定 seed 314159、不主动突破、推进至寿终：3648 Tick / 76 年，公开事件 5751 条，SHA-256 `1222c44ce62100016e2cdef1d15f48897e5d1586313e85f15b088f21b2ae1ae8`，最终修为 19137，资源为气血 55 / 灵石 0 / 声望 100 / 真气 0，主修赤炎吐纳法。终局历史为 `count: 1, lastTriggeredMonth: 912`。

此基线反映用户明确要求的月度事件（含月度冷却），单次收益不缩放；不要求沿用年度事件的 hash / 修为。集成测试继续固定整个事件流，并另行验证月内零结算、月末恰好一次、跨年年龄顺序、冷却跨年与恢复、逐 Tick 和批量推进等价及寿终截断。

## Battle 月度基线（2026-11-05）

固定 seed 314159、不主动突破，战报全部经生产续接接口结束：3648 Tick / 76 年、8166 条公开事件、最终修为 18823，资源气血 100 / 灵石 7 / 声望 100 / 真气 40。SHA-256 为 `2f5d4a2ec55aa1a504bc329104408e8976de06fc7c05d91279e7ec3e2bc6c0a7`。新增遭遇池与独立百分比恢复池改变了随机流和资源，旧“真气永远为 0”及固定气血上限断言改为现行规则；保留整流 hash、状态 / RNG 相等、事件字段、顺序和守恒检查。

定向回归：`npx vitest run src/modules/battle src/modules/techniques/BattleEquipment.test.ts src/modules/resources/WorldProtection.test.ts src/app/BattleRuntime.test.ts src/ui/session/BattleSession.test.ts`。完整验证实测见开发状态。
