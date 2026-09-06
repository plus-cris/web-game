# Rebirth 命格生成模块

规则唯一来源为本目录；可调表位于 `src/data/module/rebirth`。模块实现 `GameModule`，只依赖 Core、Character 与 RNG 的公开入口。

`rebirthReincarnate` 对应 `rebirth.reincarnate`，无参数，返回 `RebirthResult`。每次依次消耗四次 `next`（年、月、日、时）及五次 `int`（体质、悟性、意志、魅力、气运）。允许重复生成；不发布事件、不推进时间、不持有存档状态。先天资料由 Genesis 调用 Character 的初始化命令保存。

`Query.ts` 提供无随机消耗的五行、八字、亲和与天赋派生查询。`reincarnate`、`generateBazi`、`generateAttributes` 是接受注入 `RandomSource` 的公开生成 API，供旧生产链与 Simulator 复用；总线调用由 RNG Owner 提供随机源。

注册顺序为 RNG → Rebirth → Genesis。旧 `modules/reincarnation`、`systems/reincarnation` 与数据路径仅作兼容转导出，旧 `reincarnation.reincarnate` 命令继续委托同一实现。新装配只注册一次 Rebirth，不同时注册旧类别名。没有存档字段、内容数值或事件格式变更；返回结果为独立对象，Character 接收时负责复制冻结。
