# Rebirth 新角色生成模块

Rebirth 吸收旧 Genesis 的角色创建流程及旧 Life 的寿元生成规则。无持久游戏状态，只依赖 Core、Character、RNG 的公开入口；配置唯一来源为 `data/module/rebirth`。

`rebirthCreateCharacter`（`rebirth.create_character`）无参数，生成命格、先天属性、初始寿元，经 `characterInitialize` 保存新角色，返回 `{ character, initialLifespan }`。重复开局先检查 Character，拒绝路径零状态变更、零 RNG 消耗。配置在构造时校验、复制并冻结。

随机消费顺序固定为四次 next（四柱）、五次 int（先天属性）、一次 int（寿元）。默认寿元公式仍为 `70 + rng.int(-5, 5) + constitution`。角色创建不推进 Tick、不发布事件、不生成世界。

装配顺序：注册 RNG、Character、Rebirth；调用 `rebirthCreateCharacter` 后由 app 调用 `worldGenerate`，保持世界两次 next 紧随角色生成。独立 Genesis 和 Life 模块及原命令已删除。

`generateCharacter(rng, life?)` 是新角色生成的公共纯流程，供模块命令与 Simulator 复用。`app/generateGameSetup.ts` 只组合 Rebirth 与 World 的结果，`app/createNewGame.ts` 经同一 Runtime 开局并投影统计状态。

`rebirthReincarnate` 是仅生成命格的低层命令，不初始化角色、不生成寿元。原四次 next、五次 int 的契约不变。`Query.ts` 提供五行、八字、亲和与天赋的纯派生查询。

`getStemRelation(dayStem, targetStem): StemRelation` 由公开入口导出，按日干与目标天干的阴阳五行关系返回十神名称。仅供资料查询，不消费 RNG、不修改 State、不参与数值结算。UI 的日柱位置由 app 展示投影标注为「日主」，其他柱使用本查询；同干在其他柱仍返回「比肩」。

Character 保存角色及生命状态，LifeEvents 判定生命条件并调用 Character 死亡命令。Runtime 快照统一从 `player.character.life` 读取生命状态，恢复输入的生命数据也并入 `character.life`。

旧 `reincarnation.reincarnate` 命令、`ReincarnationResult` 类型别名与旧模块目录已删除。公开 `queryElements` / `queryAffinityScore` 供其他模块读取五行全集与亲和映射，不允许跨域直接导入 Rebirth 的数据表。
