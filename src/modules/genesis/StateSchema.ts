/**
 * Genesis Module：Stateless（显式声明）。
 *
 * 投胎编排器——只经总线派发各 Owner Module 的公开命令完成开局，
 * 自身不持有任何持久 State（各 Slice 由 Owner 落地）。依任务规则
 * 不制造无意义状态。
 */
export type GenesisState = never
