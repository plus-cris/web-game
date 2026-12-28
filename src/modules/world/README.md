# World 世界模块

World 是世界事实的唯一 Owner。持久状态只有 `qiConcentrationId` 与 `backgroundId`；修炼加成由 Cultivation 根据世界事实和配置派生，不重复保存。

外部只从 `modules/world/index.ts` 导入。目录包含 Module、StateSchema、Command、Events、Query、index 六个基本文件；Config 定义内容表契约，生成和校验规则也由本模块维护。默认数值唯一来源是 `data/module/world/index.ts`。

| API | 契约 |
| --- | --- |
| `worldGenerate` / `world.generate` | 无参数；返回并持有冻结的 WorldState。先灵气浓度、后世界背景，固定消耗 2 次 RNG `next`；已有状态时拒绝，零额外随机消耗。 |
| `worldStateQuery` / `world.state` | 无参数；返回冻结的当前事实；未初始化时抛 RangeError。不写状态、不消费 RNG。 |
| `WorldModule.restore` | 装配层恢复入口，接受 unknown；校验两个 ID 后复制冻结。失败保留原状态；不随机、不要求对应档位仍有正权重。 |
| `WorldModule.getState` | 装配层读取冻结快照，未初始化返回 null。 |
| `generateWorld` | 注入 RandomSource 的公开生成规则，Runtime 开局和 Simulator 共同复用。 |
| `createWorldState` | 从运行期输入校验、复制并冻结世界事实；恢复与测试初始化均委托此规则。 |
| `validateWorldTables` | 接受 unknown，返回中文错误列表；验证两表完整性、合法 ID、权重、有限总权重与整数 BPS。 |

装配时先注册 RNG，再注册 World；app 在 Rebirth 创建角色之后派发 `worldGenerate`，保持整条命运随机流顺序。构造时复制、验证并冻结注入配置；修改原配置只影响后续新建模块。默认数据和 ID 常量也冻结。

World 不发布事件，以 `WorldEvent = never` 声明。生成结果字段顺序、默认数值、存档字段及 Tick 口径保持不变。旧 systems / engine / 平铺数据路径及其转导出已删除。

本次有意收紧边界：状态不可经引用修改，非法存档被拒绝，非法配置在构造或抽取前失败；未知配置 ID 和权重总和溢出也被拒绝。生成过程中拒绝重入生成或恢复。随机源若在消费后抛错，World 不落地部分结果，但不回滚 RNG Owner 已完成的消费。

World 已接入完整 Runtime。`queryWorldTables()` 是默认世界配置的公开纯查询，返回深冻结的唯一内容表，Cultivation 通过它获得参数，不直接访问 World 的数据目录。
