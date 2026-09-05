/**
 * Reincarnation Module 只读查询：无。
 *
 * 模块 Stateless——没有任何可查询的持久事实；生成行为走
 * reincarnation.reincarnate 命令（有 RNG 消耗，不是查询）。
 * 以 never 明确表达「不支持查询」，不虚构无意义接口。
 */
export type ReincarnationQuery = never
