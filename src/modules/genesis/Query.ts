/**
 * Genesis Module 只读查询：无。
 *
 * 编排器 Stateless——开局事实分别由 character / life / world 的
 * 查询暴露。以 never 明确表达「不支持查询」，不虚构无意义接口。
 */
export type GenesisQuery = never
