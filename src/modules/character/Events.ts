/**
 * Character Module 拥有并发布的公开事件：无。
 *
 * - age 变化是本模块内部状态迁移（由订阅 time.advanced 驱动），
 *   旧架构也未为 age 单独发事件——若新增公开事件会改变事件流
 *   哈希，违反「纯架构重构、事件顺序逐字节不变」约束；
 * - character.died 虽以 character 命名，但其落地目标是 player.life
 *   切片，归 life Module 拥有（事件类型字符串保持 "character.died"
 *   不变，保证事件流兼容）。
 *
 * 以 never 明确表达「不发布事件」。
 */
export type CharacterEvent = never
