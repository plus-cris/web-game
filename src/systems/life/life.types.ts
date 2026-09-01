/**
 * 生命子系统内容配置（v0.5）。
 *
 * lifespan 是「这一局角色的固定寿命」：age 达到 lifespan 的年份触发
 * 寿终事件链（terminal pool → old_age_death → character.died）。
 * 运行期值存在 GameState.player.life.lifespan 中——条件 / 事件 /
 * System 一律读状态，不回读内容表，保证测试可注入小型配置。
 *
 * 后续扩展（境界寿命加成等）属于内容设计，不在引擎任务里虚构。
 */
export interface LifeConfig {
  /** 固定寿命（年）。必须为正有限整数 */
  lifespan: number
}
