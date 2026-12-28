import type { Effect } from "./Effect.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { MAX_REALM_INDEX } from "./realmDistribution.ts"

const CANONICAL_FORGING_CURRENCIES = new Set<string>([
  "点灵石",
  "天工玉",
  "洗练砂",
  "崇高灵粹",
  "锁词符",
  "淬灵晶",
])

/** 收集事件的全部 Effect（直接 effects 或全部 Outcome 分支） */
function effectsOf(event: LifeEventPoolDefinition["events"][number]): readonly Effect[] {
  const direct = event.outcomes === undefined ? event.effects : event.outcomes.flatMap((outcome) => outcome.effects)
  const collect = (effects: readonly Effect[]): Effect[] =>
    effects.flatMap((effect) =>
      effect.type === "battle.encounter"
        ? [effect, ...collect(effect.victory), ...collect(effect.draw ?? [])]
        : [effect],
    )
  return collect(direct)
}

/**
 * 校验 LifeEvent 自动结果分支的运行时内容约束。
 * 返回顺序严格跟随 pool → event → outcome 的声明顺序，便于一次修完全部错误。
 *
 * v0.14：cultivation.add 的 amount 是修为结算的基础值，必须为正安全
 * 整数（settleCultivationGain 同口径，配置层提前拦截）。
 * v0.15：technique.learn 的 techniqueId 必须为非空字符串；是否存在于
 * 功法表不在此校验（测试可注入自定义池），未知 ID 由
 * deriveGlobalModifiers 查表快速失败。
 */
export function validateLifeEventPools(
  pools: readonly LifeEventPoolDefinition[],
  enemyIds?: ReadonlySet<string>,
): string[] {
  const errors: string[] = []

  for (const pool of pools) {
    const gaussian = pool.selection.realmGaussian
    if (gaussian !== undefined) {
      if (!Number.isFinite(gaussian.sigma) || gaussian.sigma <= 0) {
        errors.push(`pool "${pool.id}": realmGaussian.sigma 必须为正有限数，收到 ${gaussian.sigma}`)
      }
      if (gaussian.maxBelow !== undefined && (!Number.isFinite(gaussian.maxBelow) || gaussian.maxBelow < 0)) {
        errors.push(`pool "${pool.id}": realmGaussian.maxBelow 必须为非负有限数，收到 ${gaussian.maxBelow}`)
      }
      if (gaussian.maxAbove !== undefined && (!Number.isFinite(gaussian.maxAbove) || gaussian.maxAbove < 0)) {
        errors.push(`pool "${pool.id}": realmGaussian.maxAbove 必须为非负有限数，收到 ${gaussian.maxAbove}`)
      }
    }

    for (const event of pool.events) {
      const prefix = `pool "${pool.id}" event "${event.id}"`

      if (
        event.realmIndex !== undefined &&
        (!Number.isSafeInteger(event.realmIndex) || event.realmIndex < 0 || event.realmIndex > MAX_REALM_INDEX)
      ) {
        errors.push(`${prefix}: realmIndex 必须为 0..${MAX_REALM_INDEX} 的整数，收到 ${event.realmIndex}`)
      }
      if (event.priority !== undefined && (typeof event.priority !== "number" || !Number.isFinite(event.priority))) {
        errors.push(`${prefix}: priority 必须为有限数，收到 ${String(event.priority)}`)
      }
      if (event.description !== undefined && (typeof event.description !== "string" || event.description.trim().length === 0)) {
        errors.push(`${prefix}: description 若提供则必须为非空字符串`)
      }
      if (event.chainSchedule !== undefined && (typeof event.chainSchedule !== "string" || event.chainSchedule.trim().length === 0)) {
        errors.push(`${prefix}: chainSchedule 若提供则必须为非空字符串`)
      }

      for (const condition of event.conditions) {
        if ((condition.type === "realm.at_least" || condition.type === "realm.at_most") && !condition.stage) {
          errors.push(`${prefix}: ${condition.type} 的 stage 必须为非空字符串`)
        }
        if (condition.type === "life.remaining_years_under" && (!Number.isFinite(condition.years) || condition.years <= 0)) {
          errors.push(`${prefix}: life.remaining_years_under 的 years 必须为正数，收到 ${condition.years}`)
        }
        if (condition.type === "sect.is" && (typeof condition.sectId !== "string" || condition.sectId.trim().length === 0)) {
          errors.push(`${prefix}: sect.is 的 sectId 必须为非空字符串`)
        }
        if (condition.type === "pagoda.at_least" && (!Number.isSafeInteger(condition.floor) || condition.floor < 0)) {
          errors.push(`${prefix}: pagoda.at_least 的 floor 必须为非负安全整数，收到 ${condition.floor}`)
        }
      }
      if (event.lifespanUrgency !== undefined) {
        const u = event.lifespanUrgency
        if (
          !Number.isSafeInteger(u.windowSeasons) || u.windowSeasons <= 1
          || !Number.isSafeInteger(u.guaranteedAtOrBelowSeasons) || u.guaranteedAtOrBelowSeasons < 1
          || u.guaranteedAtOrBelowSeasons >= u.windowSeasons
          || !Number.isFinite(u.maxWeightMultiplier) || u.maxWeightMultiplier < 1
        ) {
          errors.push(`${prefix}: lifespanUrgency 参数非法`)
        }
      }

      for (const effect of effectsOf(event)) {
        if (effect.type === "battle.encounter" && !effect.enemyId) errors.push(`${prefix}: 敌人模板不能为空`)
        if (effect.type === "battle.encounter" && effect.enemyId && enemyIds && !enemyIds.has(effect.enemyId)) {
          errors.push(`${prefix}: 未知遭遇敌人：${effect.enemyId}`)
        }
        if (
          effect.type === "inventory.add_item" &&
          (typeof effect.itemId !== "string" || effect.itemId === "" || !Number.isSafeInteger(effect.amount) || effect.amount <= 0)
        ) {
          errors.push(`${prefix}: inventory.add_item 参数非法（itemId=${String(effect.itemId)}, amount=${effect.amount}）`)
        }
        if (
          effect.type === "inventory.equip_item" &&
          (typeof effect.itemId !== "string" || effect.itemId === "")
        ) {
          errors.push(`${prefix}: inventory.equip_item 参数非法（itemId=${String(effect.itemId)}）`)
        }
        if (effect.type === "resource.restore_percent" && (!Number.isFinite(effect.ratio) || effect.ratio < 0)) errors.push(`${prefix}: 恢复比例非法`)
        if (
          effect.type === "cultivation.add" &&
          (!Number.isSafeInteger(effect.amount) || effect.amount <= 0)
        ) {
          errors.push(
            `${prefix}: cultivation.add 的 amount 必须为正安全整数，收到 ${effect.amount}`,
          )
        }
        if (
          effect.type === "technique.learn" &&
          (typeof effect.techniqueId !== "string" || effect.techniqueId === "")
        ) {
          errors.push(
            `${prefix}: technique.learn 的 techniqueId 必须为非空字符串，收到 ${String(effect.techniqueId)}`,
          )
        }
        if (
          effect.type === "forging.add_currency" &&
          (!CANONICAL_FORGING_CURRENCIES.has(effect.currencyId) || !Number.isSafeInteger(effect.amount) || effect.amount <= 0)
        ) {
          errors.push(
            `${prefix}: forging.add_currency 参数非法（currencyId=${String(effect.currencyId)}, amount=${effect.amount}）`,
          )
        }
        if (
          effect.type === "sect.add_contribution" &&
          (!Number.isSafeInteger(effect.amount) || effect.amount <= 0)
        ) {
          errors.push(
            `${prefix}: sect.add_contribution 的 amount 必须为正安全整数，收到 ${effect.amount}`,
          )
        }
        if (
          effect.type === "sanctuary.unlock_beast" &&
          (typeof effect.beastId !== "string" || effect.beastId.trim().length === 0)
        ) {
          errors.push(
            `${prefix}: sanctuary.unlock_beast 的 beastId 必须为非空字符串，收到 ${String(effect.beastId)}`,
          )
        }
      }

      if (event.outcomes === undefined) {
        continue
      }
      if (event.outcomes.length === 0) {
        errors.push(`${prefix}: outcomes 必须非空`)
      }

      const seenIds = new Set<string>()
      for (const outcome of event.outcomes) {
        if (seenIds.has(outcome.id)) {
          errors.push(`${prefix}: Outcome ID "${outcome.id}" 重复`)
        } else {
          seenIds.add(outcome.id)
        }
      }

      if (event.outcomeResolution === "phase_breakthrough_appraisal") {
        if (event.outcomes.length !== 4) {
          errors.push(`${prefix}: 小境界突破鉴定必须恰好配置 4 个分支，实际 ${event.outcomes.length} 个`)
        }
        continue
      }

      for (let index = 0; index < event.outcomes.length - 1; index++) {
        const outcome = event.outcomes[index]
        if (outcome !== undefined && outcome.conditions.length === 0) {
          errors.push(
            `${prefix}: 非 fallback Outcome "${outcome.id}" 的 conditions 不得为空`,
          )
        }
      }

      const fallbacks = event.outcomes.filter((outcome) => outcome.conditions.length === 0)
      if (fallbacks.length !== 1) {
        errors.push(
          `${prefix}: 必须且只能有一个无条件 fallback，实际 ${fallbacks.length} 个`,
        )
        continue
      }

      const fallback = fallbacks[0]
      const lastOutcome = event.outcomes[event.outcomes.length - 1]
      if (fallback !== lastOutcome) {
        errors.push(`${prefix}: fallback "${fallback?.id ?? ""}" 必须位于 outcomes 最后一项`)
      }
    }
  }

  return errors
}
