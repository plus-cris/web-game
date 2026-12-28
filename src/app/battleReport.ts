import type {
  BattleFact,
  BattleReport,
  BattleTurnSnapshot,
  FighterTurnBuffSnapshot,
} from "../modules/battle/index.ts"
import { formatStatModifier } from "./presentation.ts"

const n = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, ""))

/** 只展示已经发生的事实，不查最终面板、不消费随机。 */
export function formatBattleFact(fact: BattleFact, names: Readonly<Record<string, string>> = {}): string {
  const actor = names[fact.actor] ?? fact.actor
  const target = "target" in fact ? (names[fact.target] ?? fact.target) : ""
  switch (fact.type) {
    case "action": return `【${actor}·行动${fact.number}】战斗时间 ${n(fact.time)}`
    case "move": return `${actor} → ${target}：${fact.move}（${{ prepare: "开始蓄力", wait: "继续蓄力", release: "释放" }[fact.phase]}）`
    case "hit": return `${actor} → ${target}：${fact.hit ? (fact.critical ? "命中·暴击" : "命中") : "未命中"}`
    case "buff": return `${target}：${fact.buff}${fact.change === "expire" ? "结束" : ` ${fact.stacks}层`}`
    case "interrupt": return `${actor} → ${target}：${fact.cancelled ? "打断蓄力" : "没有蓄力可打断"}`
    case "resource": return `${actor} ${fact.reason}：气血 ${n(fact.before.hp)}→${n(fact.after.hp)}，真气 ${n(fact.before.qi)}→${n(fact.after.qi)}，护盾 ${n(fact.before.shield)}→${n(fact.after.shield)}`
    case "shield": return `${actor} 护盾发动（${fact.sources.join("、")}），当前护盾 ${n(fact.actual)}`
    case "damage": {
      const elemPrefix = fact.element ? `${fact.element}属性` : ""
      return `${actor} → ${target} 第${fact.segment}段${elemPrefix}${fact.damageType === "physical" ? "物理" : "法术"}伤害 ${fact.damage}：盾吸收 ${n(fact.absorbed)}，气血损失 ${n(fact.hpLost)}，剩余气血 ${n(fact.after.hp)}${fact.overkill > 0 ? `，溢出 ${n(fact.overkill)}` : ""}`
    }
    case "passive_damage": return `${actor} 被动「${fact.passive}」→ ${target} 固定${fact.element}属性伤害 ${fact.damage}：盾吸收 ${n(fact.absorbed)}，气血损失 ${n(fact.hpLost)}，剩余气血 ${n(fact.after.hp)}${fact.overkill > 0 ? `，溢出 ${n(fact.overkill)}` : ""}`
    case "death": return `${actor} 死亡`
  }
}

export interface BattleTurnView {
  readonly turn: number
  readonly label: string
  readonly actorId: string | null
  readonly actorSide: "opening" | "player" | "enemy"
  /** 明显文字：简洁易读的回合概要（例如「玩家回合 释放「青锋三叠」 命中青风妖狼 造成28点物理伤害(2段)」） */
  readonly summary: string
  /** 不明显文字：回合具体信息（回气/耗气/治疗/盾吸收/当前跑条/已有Buff具体效果） */
  readonly detail: string
  readonly snapshot: BattleTurnSnapshot | null
}

/** 格式化生效中的 Buff 及其具体属性修正。 */
export function formatBuffEffects(buffs: readonly FighterTurnBuffSnapshot[]): string {
  if (buffs.length === 0) return ""
  return buffs
    .map((buff) => {
      const stacks = buff.stacks > 1 ? `×${buff.stacks}` : ""
      const remain = buff.world ? "常驻" : `剩${buff.remaining}回合`
      const mods = buff.modifiers.map(formatStatModifier).join("/")
      return `${buff.name}${stacks}(${remain}${mods ? `：${mods}` : ""})`
    })
    .join("；")
}

function formatRunBar(snapshot: BattleTurnSnapshot): string {
  const max = Math.max(1, snapshot.distanceMax)
  const pPct = Math.min(100, Math.round((snapshot.player.distance / max) * 100))
  const ePct = Math.min(100, Math.round((snapshot.enemy.distance / max) * 100))
  return `跑条 ${snapshot.player.name} ${pPct}% · ${snapshot.enemy.name} ${ePct}%（战时 ${n(snapshot.time)}）`
}

function describeBuffSnapshotPair(snapshot: BattleTurnSnapshot): string[] {
  const parts: string[] = []
  const pBuffs = formatBuffEffects(snapshot.player.buffs)
  const eBuffs = formatBuffEffects(snapshot.enemy.buffs)
  if (pBuffs) parts.push(`${snapshot.player.name}Buff：${pBuffs}`)
  if (eBuffs) parts.push(`${snapshot.enemy.name}Buff：${eBuffs}`)
  return parts
}

function buildOpeningTurn(
  report: BattleReport,
  turnFacts: readonly BattleFact[],
  snapshot: BattleTurnSnapshot | null,
): BattleTurnView {
  const names = report.participants
  const playerName = names.player ?? "玩家"
  const enemyName = Object.entries(names).find(([id]) => id !== "player")?.[1] ?? "敌方"
  const shieldNotes: string[] = []
  let hasOpeningShield = false
  for (const fact of turnFacts) {
    if (fact.type === "shield") {
      hasOpeningShield = true
      const actor = names[fact.actor] ?? fact.actor
      shieldNotes.push(`${actor}开场护盾「${fact.sources.join("、")}」+${n(fact.actual)}`)
    }
  }
  const summary = `战斗开始 · ${playerName} 对阵 ${enemyName}${hasOpeningShield ? "，开场护盾发动" : ""}`
  const detailParts: string[] = [...shieldNotes]
  if (snapshot) {
    detailParts.push(formatRunBar(snapshot))
    detailParts.push(...describeBuffSnapshotPair(snapshot))
  } else {
    detailParts.push("初始跑条 0% / 0%")
  }
  return {
    turn: 0,
    label: "开场",
    actorId: null,
    actorSide: "opening",
    summary,
    detail: detailParts.join(" ｜ "),
    snapshot,
  }
}

function buildActionTurn(
  turn: number,
  actorId: string | null,
  report: BattleReport,
  turnFacts: readonly BattleFact[],
  snapshot: BattleTurnSnapshot | null,
): BattleTurnView {
  const names = report.participants
  const actorName = actorId ? (names[actorId] ?? actorId) : "未知"
  const enemyId = Object.keys(names).find((id) => id !== actorId)
  const fallbackTarget = enemyId ? (names[enemyId] ?? enemyId) : "目标"

  let moveName: string | null = null
  let movePhase: "prepare" | "wait" | "release" | null = null
  let targetName = fallbackTarget
  let hitFact: Extract<BattleFact, { type: "hit" }> | null = null
  let totalDamage = 0
  let totalAbsorbed = 0
  let totalHpLost = 0
  let totalOverkill = 0
  let damageCount = 0
  const damageTypes = new Set<"physical" | "magical">()
  const damageElements = new Set<string>()
  let interruptedTarget: string | null = null
  let killedTarget: string | null = null
  let healAmount = 0
  let passiveHealAmount = 0
  let qiRecovered = 0
  let qiSpent = 0
  let shieldGained = 0
  const shieldNames: string[] = []
  const appliedBuffs: string[] = []
  const expiredBuffs: string[] = []
  const shieldEvents: string[] = []
  const passiveHits: Extract<BattleFact, { type: "passive_damage" }>[] = []

  for (const fact of turnFacts) {
    switch (fact.type) {
      case "move": {
        moveName = fact.move
        movePhase = fact.phase
        targetName = names[fact.target] ?? fact.target
        break
      }
      case "hit": {
        hitFact = fact
        targetName = names[fact.target] ?? fact.target
        break
      }
      case "damage": {
        damageCount++
        damageTypes.add(fact.damageType)
        if (fact.element) damageElements.add(fact.element)
        totalDamage += fact.damage
        totalAbsorbed += fact.absorbed
        totalHpLost += fact.hpLost
        totalOverkill += fact.overkill
        targetName = names[fact.target] ?? fact.target
        break
      }
      case "passive_damage": {
        passiveHits.push(fact)
        break
      }
      case "interrupt": {
        if (fact.cancelled) interruptedTarget = names[fact.target] ?? fact.target
        break
      }
      case "death": {
        killedTarget = names[fact.actor] ?? fact.actor
        break
      }
      case "shield": {
        shieldGained += fact.actual
        shieldNames.push(...fact.sources)
        break
      }
      case "buff": {
        const who = names[fact.target] ?? fact.target
        if (fact.change === "expire") {
          expiredBuffs.push(`${who}「${fact.buff}」结束`)
        } else {
          appliedBuffs.push(`${who}获「${fact.buff}」${fact.stacks > 1 ? `(${fact.stacks}层)` : ""}`)
        }
        break
      }
      case "resource": {
        if (fact.reason === "行动回气") {
          qiRecovered += fact.after.qi - fact.before.qi
        } else if (fact.reason === "招式消耗") {
          qiSpent += fact.before.qi - fact.after.qi
        } else if (fact.reason === "治疗" || fact.reason === "被动回春") {
          const gained = fact.after.hp - fact.before.hp
          healAmount += gained
          if (fact.reason === "被动回春" && gained > 0) passiveHealAmount += gained
        } else if (fact.reason === "护盾击破" || fact.reason === "护盾到期") {
          shieldEvents.push(`${names[fact.actor] ?? fact.actor}${fact.reason}`)
        }
        break
      }
      case "action":
        break
    }
  }

  // —— 1. 明显回合概要 ——
  const summaryParts: string[] = [`${actorName}回合`]
  if (moveName && movePhase === "prepare") {
    summaryParts.push(`开始蓄力「${moveName}」`)
  } else if (moveName && movePhase === "wait") {
    summaryParts.push(`继续蓄力「${moveName}」`)
  } else if (moveName && movePhase === "release") {
    summaryParts.push(`释放「${moveName}」`)
    if (hitFact) {
      if (hitFact.hit) {
        const critText = hitFact.critical ? "（暴击）" : ""
        const baseTypeText = damageTypes.size === 2 ? "物法" : damageTypes.has("magical") ? "法术" : "物理"
        const elementText = damageElements.size === 1 ? `${[...damageElements][0]}属性` : damageElements.size > 1 ? "多属性" : ""
        const typeText = `${elementText}${baseTypeText}`
        if (damageCount > 0) {
          summaryParts.push(`命中${targetName}${critText}`)
          summaryParts.push(`造成${n(totalDamage)}点${typeText}伤害${damageCount > 1 ? `(${damageCount}段)` : ""}`)
        } else {
          summaryParts.push(`命中${targetName}${critText}`)
        }
      } else {
        summaryParts.push(`未命中${targetName}`)
      }
    } else {
      const selfSummaries: string[] = []
      if (healAmount > 0) selfSummaries.push(`回复${n(healAmount)}点气血`)
      if (shieldGained > 0) selfSummaries.push(`展开护盾${n(shieldGained)}`)
      if (appliedBuffs.length > 0 && selfSummaries.length === 0) selfSummaries.push(`施加增益`)
      if (selfSummaries.length > 0) summaryParts.push(selfSummaries.join("，"))
    }
  } else if (turnFacts.length > 0) {
    summaryParts.push("蓄势调息")
  } else {
    summaryParts.push("行动中…")
  }

  const extraTags: string[] = []
  if (interruptedTarget) extraTags.push(`打断${interruptedTarget}蓄力`)
  if (hitFact !== null && passiveHealAmount > 0) extraTags.push(`回春+${n(passiveHealAmount)}气血`)
  for (const hit of passiveHits) {
    extraTags.push(`承受「${hit.passive}」${n(hit.damage)}点固定${hit.element}属性伤害`)
  }
  if (killedTarget) extraTags.push(`击倒${killedTarget}`)
  const summary = extraTags.length > 0
    ? `${summaryParts.join(" ")}，${extraTags.join("，")}`
    : summaryParts.join(" ")

  // —— 2. 不明显回合具体信息 ——
  const detailParts: string[] = []
  if (qiRecovered > 0) detailParts.push(`回气+${n(qiRecovered)}`)
  if (qiSpent > 0) detailParts.push(`耗气-${n(qiSpent)}`)
  if (healAmount > 0) detailParts.push(`治疗+${n(healAmount)}气血`)
  if (shieldGained > 0) detailParts.push(`护盾「${shieldNames.join("、")}」→${n(shieldGained)}`)
  if (damageCount > 0 && (totalAbsorbed > 0 || totalOverkill > 0)) {
    const dmgDetail = `盾吸收${n(totalAbsorbed)} · 实损${n(totalHpLost)}血${totalOverkill > 0 ? ` · 溢出${n(totalOverkill)}` : ""}`
    detailParts.push(dmgDetail)
  }
  if (shieldEvents.length > 0) detailParts.push(shieldEvents.join("、"))
  for (const hit of passiveHits) {
    detailParts.push(`被动「${hit.passive}」固定${hit.element}伤${n(hit.damage)}(盾吸${n(hit.absorbed)}·实损${n(hit.hpLost)}血${hit.overkill > 0 ? `·溢出${n(hit.overkill)}` : ""})`)
  }
  if (appliedBuffs.length > 0) detailParts.push(appliedBuffs.join("、"))
  if (expiredBuffs.length > 0) detailParts.push(expiredBuffs.join("、"))
  if (snapshot) {
    detailParts.push(formatRunBar(snapshot))
    detailParts.push(...describeBuffSnapshotPair(snapshot))
  }

  return {
    turn,
    label: `第 ${turn} 回合`,
    actorId,
    actorSide: actorId === "player" ? "player" : "enemy",
    summary,
    detail: detailParts.join(" ｜ "),
    snapshot,
  }
}

/** 将战报事实按回合聚合成人类易读的单行视图，并关联对应回合的双方数值快照。 */
export function buildBattleTurns(
  report: BattleReport,
  visibleCount = report.facts.length,
): readonly BattleTurnView[] {
  const clamped = Math.max(0, Math.min(visibleCount, report.facts.length))
  if (report.snapshots && report.snapshots.length > 0) {
    const views: BattleTurnView[] = []
    for (const snap of report.snapshots) {
      if (snap.turn === 0) {
        const openingFacts = report.facts.slice(snap.factStartIndex, Math.min(clamped, snap.factEndIndex))
        views.push(buildOpeningTurn(report, openingFacts, snap))
        continue
      }
      if (snap.factStartIndex >= clamped) break
      const turnFacts = report.facts.slice(snap.factStartIndex, Math.min(clamped, snap.factEndIndex))
      views.push(buildActionTurn(snap.turn, snap.actorId, report, turnFacts, snap))
    }
    return views
  }

  // 兼容不含 snapshots 的旧数据：按 action 事实切分回合
  const visibleFacts = report.facts.slice(0, clamped)
  const views: BattleTurnView[] = []
  let currentActor: string | null = null
  let currentFacts: BattleFact[] = []
  let turnIndex = 0
  let seenAction = false

  for (const fact of visibleFacts) {
    if (fact.type === "action") {
      if (!seenAction) {
        views.push(buildOpeningTurn(report, currentFacts, null))
        seenAction = true
      } else {
        views.push(buildActionTurn(turnIndex, currentActor, report, currentFacts, null))
      }
      turnIndex++
      currentActor = fact.actor
      currentFacts = [fact]
    } else {
      currentFacts.push(fact)
    }
  }
  if (!seenAction) {
    views.push(buildOpeningTurn(report, currentFacts, null))
  } else {
    views.push(buildActionTurn(turnIndex, currentActor, report, currentFacts, null))
  }
  return views
}
