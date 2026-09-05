/**
 * Reincarnation Module 拥有并发布的公开事件：无。
 *
 * 旧事件流中不存在 reincarnation.* 事件——投胎发生在开局
 * （genesis 编排），其结果经 character.initialize 落地，不进入
 * 事件流（新增事件会改变事件流哈希，违反逐字节不变约束）。
 */
export type ReincarnationEvent = never
