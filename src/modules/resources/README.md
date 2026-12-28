# Resources 资源模块

Resources 唯一持有气血、灵石、声望、真气的当前值。契约、上下限结算和配置校验均在本目录；默认内容唯一来源为 `data/module/resources/index.ts`。外部导入 `modules/resources/index.ts`。

| API | 语义 |
| --- | --- |
| `resourcesInitialize` | 根据配置写入初值；重复初始化拒绝 |
| `resourcesApplyChange` | 接收角色 ID、资源 ID 与申请增量；调用 `settleResourceChange` 截断并保存 after，然后发布 `resource.changed` |
| `resourcesStateQuery` / `resourcesValueQuery` | 查询全部资源或一个资源的当前值，不结算 |
| `restore` / `getState` | 装配层恢复和读取；恢复检查有限数与边界、复制冻结，失败不替换原状态 |

零实际增量也发布完整结算事实，字段顺序保持 characterId、resource、before、requestedDelta、appliedDelta、after。合法有限小数增量保持既有行为；配置参数的整数规则由校验函数维护。无上限资源溢出到非有限数时拒绝落地。

本模块不消费 RNG、不推进 Tick、不修改其他 Owner。外部发布 `resource.changed` 不会改变本模块状态，写入必须经命令。配置在构造期复制、校验；状态查询返回冻结 Slice。事件监听器可观察本次已经落地的值。

`Module.test.ts` 覆盖命令、边界、恢复与引用隔离，`settleResourceChange.test.ts` / `validateResourcesConfig.test.ts` 覆盖纯规则；跨 Owner 和完整事件链见 `app` 测试。旧 engine/resources 与平铺数据路径已删除。
