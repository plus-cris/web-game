# 角色模块

`modules/character` 唯一拥有角色 id、年龄、先天命格和生命状态，并提供派生属性查询。跨模块统一导入 `index.ts`。

- `characterInitialize`：接收 `{ innate, naturalLifespan }`，一次性保存新角色。初始寿元由 Rebirth 生成；重复初始化拒绝。
- `characterDie`：接收 `{ cause, atYear }`，从自身状态捕获角色 id 和当前年龄，保存死亡记录后发布 `character.died`。不会自行判断寿尽；触发规则归 LifeEvents。
- `characterSnapshotQuery`：返回 `{ id, age, innate, life }`，未初始化为 null。
- `characterLifeQuery` / `characterEndgameBlockerQuery`：提供生命状态及终局封锁描述。生命状态只有 Character 一份持久来源。
- `characterAttributesQuery`：显式接收境界上下文，派生属性不持久化。

Character 订阅 Clock 每 48 Tick 跨年发布的 `time.advanced` 增长整岁年龄，必须先于 LifeEvents 注册。初始化和恢复复制、冻结对象树；死亡状态及记录同样冻结。恢复校验生命状态与死亡记录，失败不替换原状态。Character 不消费 RNG、不判断死亡条件、不修改其他 Owner 状态。

属性配置位于 `data/module/character`；初始寿元配置位于 `data/module/rebirth`。独立 Life 模块已删除，原 `life.*` 命令和查询不再注册。

Runtime 已完整装配本模块。`app/GameState.ts` 的统计投影复用本模块的类型，不持有另一份生命规则或 reducer。`applyCharacterDeath` 仅是 Character 的 Slice 纯函数；运行期跨模块死亡请求统一走 `characterDie`。
