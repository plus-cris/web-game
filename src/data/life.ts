import type { LifeConfig } from "../systems/life/life.types.ts"

/**
 * v0.5 生命内容表：首期只有固定寿命。
 *
 * 寿命数值口径：凡人无境界加成的默认寿命。
 * 该值经 createInitialState 写入 GameState.player.life.lifespan，
 * 引擎运行期不再回读本表（AGENTS.md §3c：逻辑不写死数值、状态驱动）。
 */
export const LIFE_CONFIG = {
  lifespan: 80,
} satisfies LifeConfig

export type LifeTable = typeof LIFE_CONFIG
