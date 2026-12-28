# Techniques 功法模块

Techniques 唯一持有 `knownTechniqueIds` 与 `activeTechniqueId`，状态定义位于 `StateSchema.ts`。`Config.ts` 定义功法 ID、品级、定义及内容表类型；默认表位于 `data/module/techniques/index.ts`。倍率结算归 Cultivation，不能在本模块重复保存或实现。

| API | 语义 |
| --- | --- |
| `techniquesInitialize` | 初始化为空持有状态 |
| `techniquesLearn` | 首次获得功法加入 known；无主修时自动设为主修，发布 `technique.learned`；重复学习不重复插入 |
| `techniquesActivate` | 配置已学功法；同一主修重复配置零事件；终局时拒绝 |
| `techniquesStateQuery` | 返回冻结的持有状态 |
| `queryTechniqueTable` | 返回深冻结的默认内容表，供跨模块纯派生查询使用 |
| `validateTechniqueTable` | 校验定义、品级、五行、BPS、ID 与主灵根映射 |

恢复检查已学 ID 列表的形状、重复与主修成员关系，复制并冻结列表；失败不替换已有状态。保持现有未知 ID 语义：学习命令不查配置全集，倍率派生遇到未知主修 ID 时拒绝，而不是静默提供默认倍率。

学习和主修切换都不消费 RNG、不推进 Tick；实际写入后发布事实。默认配置深冻结，注入配置由模块构造期复制。跨域只能从 `index.ts` 访问，旧 engine/techniques 与 systems/techniques 入口已移除。
