/**
 * World Module 拥有并发布的公开事件：无。
 *
 * 旧事件流中不存在 world.* 事件——世界抽取发生在开局（genesis 编排），
 * 其结果直接进入存档状态；若新增公开事件会改变事件流哈希，违反
 * 「纯架构重构、事件顺序逐字节不变」约束。
 *
 * 以 never 明确表达「不发布事件」。
 */
export type WorldEvent = never
