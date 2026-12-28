/**
 * 生命子系统内容配置（v0.12 重构）。
 *
 * 初始寿元不再是固定值，而是由先天体质参与结算：
 *
 *   initialLifespan = baseLifespan
 *     + rng.int(randomOffsetMin, randomOffsetMax)
 *     + innate.attributes.constitution × constitutionFactor
 *
 * 生产数值见 data/module/rebirth/life.ts（LIFE_CONFIG）。结算发生在 Rebirth 的角色生成流程，结果交给 Character 保存；
 * 旧生产快照仍使用
 * GameState.player.life.naturalLifespan / lifespanLimit——运行期
 * 条件 / 事件 / System 一律读状态，不回读本表。
 *
 * 未来境界延寿只修改 lifespanLimit（naturalLifespan 终身不变），
 * 属于内容迭代，不在引擎任务里虚构。
 */
export interface LifeConfig {
  /** 寿元基数（年）。必须为正有限整数 */
  baseLifespan: number
  /** 随机偏移下界（年），含本值 */
  randomOffsetMin: number
  /** 随机偏移上界（年），含本值；须满足 min <= max */
  randomOffsetMax: number
  /** 先天体质 → 寿元换算系数（年/点）。有限整数（0 表示体质不影响寿元） */
  constitutionFactor: number
  /** 开局随机初始年龄下界（岁），缺省为 0；须为非负有限整数 */
  initialAgeMin?: number
  /** 开局随机初始年龄上界（岁），缺省为 0；须为非负有限整数且 >= initialAgeMin */
  initialAgeMax?: number
}
