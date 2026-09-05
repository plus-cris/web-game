/**
 * Reincarnation Module：Stateless（显式声明）。
 *
 * 投胎是纯生成器——每次调用经 RNG 公开命令消耗随机流并返回
 * 全新先天命格，自身不持有任何持久 State（命格由 character
 * Module 落地为其 State Slice）。依任务规则不制造无意义状态。
 */
export type ReincarnationState = never
