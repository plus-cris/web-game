# 角色模块

`modules/character` 是角色 id、年龄和先天命格的唯一 Owner，同时拥有角色派生属性的聚合规则。跨模块统一导入 `index.ts`。

- `Command.ts`：`characterInitialize` 接收投胎命格，只允许开局初始化一次。
- `Events.ts`：不发布事件；死亡事实由 Life Owner 发布。
- `Query.ts`：快照、年龄、先天命格及 `characterAttributesQuery`。属性查询显式接收 `{ stage, phase }`，使用 Owner 内的先天属性和构造时注入的配置派生结果。
- `StateSchema.ts`：仅持久化 id、age、innate。境界与聚合结果不保存。
- `Module.ts`：实现公开协议，通过 `ModuleBus` 订阅 Clock 的 `time.advanced` 更新年龄。初始化和恢复输入被复制并冻结，查询不能泄露可写状态。
- `Profile.ts` / `StatsSchema.ts`：角色资料和属性配置的唯一类型定义。

可调配置位于 `src/data/module/character/index.ts`，可通过 `new CharacterModule({ stats })` 注入。聚合保持 sourceId 码点排序、固定属性键序、先求和后下限截断，以及既有配置错误语义；不消费 RNG。

迁移期间，`queryCharacterAttributes({ attributes, cultivation }, config?)` 是旧引擎适配使用的公开纯查询。`systems/character` 两个旧入口、`engine` 旧类型路径及旧配置路径仅转发至新模块，不重复实现规则。修炼模块完成迁移后，调用方应通过其 Owner Public Query 取得境界并传入角色查询，不能直接读取其内部 State。

`restore` 与 `getState` 保留装配兼容；业务使用 Command / Query。旧全局 reducer 的移除属于整体架构迁移切片 5，本次未改动其时间与年龄结算链。
