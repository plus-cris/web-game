# Cultivation 修炼模块

Cultivation 唯一拥有 `stage / phase / exp`。境界曲线与效率参数位于
`src/data/module/cultivation`；突破、修为结算、效率和倍率派生均在此模块实现。
倍率不持久化。跨域仅使用公开入口；World 校验和功法数据契约通过各自公开出口提供。
功法 Owner 尚未迁移，其公开数据契约暂位于 `engine/techniques/index.ts`。

## 接入

从 `index.ts` 导入 `CultivationModule`，向构造参数 `context` 注入公开 Query。
装配方每次通过 Character、World、Life 和功法 Owner 的公开查询提供
`CultivationExternalContext`，包含角色 ID、亲和、当前主修、世界及终局 blocker。
RNG Module 必须在命令执行前注册。随后调用 `cultivation.initialize`，或使用
`restore` 恢复存档；恢复不消耗随机。初始化使用配置的入口节点。

| API | 语义 |
| --- | --- |
| `cultivation.initialize` | 一次初始化；重复调用抛错 |
| `cultivation.add` | 接收 `baseAmount`，查询最新倍率，结算一次并同步落地 |
| `cultivation.breakthrough` | 无参数，至多推进一个节点，累计修为不扣除 |
| `cultivation.state` | 冻结的持久状态快照 |
| `cultivation.modifiers` | 只读派生倍率，不消耗 RNG |

增益与突破返回事实数组；事件类型、payload 字段与顺序保持旧口径。
增益发布 `cultivation.gained`；突破发布 attempted 后接 advanced 或 failed，
拒绝发布 `command.rejected`。同境界突破零随机，默认跨境界策略恰好一次 chance，
由注入 RNG Owner 消费同一随机流。终局突破拒绝；终局增益效果忽略，返回空数组。
订阅者不能重入本模块命令或恢复存档；事件订阅读取对应事实已落地的状态。
嵌套 Bus 事件会排队，因此调用方必须经同步 Command 请求结算。

## 兼容范围

旧 systems / engine / data 入口仅转导出或适配，旧 reducer 委托
`applyCultivationEvent`。Simulator 继续复用这些生产规则，没有第二份公式。
旧策略的完整 GameState 上下文通过泛型兼容；新 Owner 策略只读取自身修炼投影。
新 Owner 的存档和查询快照不可经引用修改，非法存档和累计修为溢出会抛错。
合法输入的数值、RNG、Tick、存档字段和 DSL 均不改变。

完整 Runtime 的玩法接线及旧全局 reducer 删除属于整体迁移后续切片；本模块不提前
创建功法或 Flags Owner。golden / balance 验证现有生产链规则，模块测试独立验证新 Owner。
