/**
 * Genesis Module 拥有并发布的公开事件：无。
 *
 * 旧事件流中不存在 genesis.* 事件——开局编排的结果由各 Owner
 * Module 落地（character/life/world），不进入事件流（新增事件会
 * 改变事件流哈希，违反逐字节不变约束）。
 */
export type GenesisEvent = never
