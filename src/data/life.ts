import type { LifeConfig } from "../systems/life/life.types.ts"

/**
 * v0.12 生命内容表：初始寿元参数（基数 + 随机偏移 + 体质加成）。
 *
 * 数值口径：凡人无境界加成的默认寿元 = 70 ± 5 + 先天体质×1。
 * 当前先天体质范围约 -3～23，故初始寿元理论范围约 62～98，
 * 体质均值约 10 ⇒ 平均初始寿元接近 80（与 v0.5 固定 80 口径衔接）。
 * 结算由 systems/life/calculateInitialLifespan 完成，经 createNewGame
 * 写入 GameState.player.life；引擎运行期不再回读本表。
 */
export const LIFE_CONFIG = {
  baseLifespan: 70,
  randomOffsetMin: -5,
  randomOffsetMax: 5,
  constitutionFactor: 1,
} satisfies LifeConfig

export type LifeTable = typeof LIFE_CONFIG
