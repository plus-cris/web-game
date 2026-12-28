# RNG 随机源模块

RNG 是在局随机流的唯一 Owner，持久 Slice 为 `{ state: number }`。mulberry32 算法、RandomSource、加权选择、状态构造及 Module 均在本目录，不依赖旧 engine/rng。

`rngNext`、`rngInt`、`rngChance` 同步返回结果并推进 Owner 状态；`rngSeed` 重置随机流；`rngStateQuery` 返回当前整数状态。RNG 不发布游戏事件、不推进时间，也不修改其他 Owner。

`BusRandomSource` 接受 `ModuleBus`，将纯规则函数对 RandomSource 的调用路由到 RNG 的公开命令。`SeededRandom` 是公开的独立注入实现，供角色生成模拟场景和纯规则测试使用；在局业务模块应使用总线桥，不能另外创建一条游戏随机流。

种子按 32 位有符号整数归一。`next`、`int`、`chance` 的合法输入随机消费保持原算法，概率为 0 或 1 也消费一次随机数。`weightedPick` 的顺序和抽取规则由既有回归锁定。恢复使用已有 state，不重新生成世界或命格；已消费 RNG 不提供事务回滚。

`Module.test.ts` 覆盖同流命令、状态恢复与查询；`SeededRandom.test.ts` / `weightedPick.test.ts` 覆盖算法和选择规则；完整随机消费顺序由 Rebirth、World、LifeEvents、Cultivation 和 Runtime 金标共同验证。
