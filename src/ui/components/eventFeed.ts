import { ATTRIBUTE_LABELS } from "../../app/presentation.ts"
import { queryLifeEventPools } from "../../modules/life-events/index.ts"
import type {
  Condition,
  Effect,
  LifeEventDefinition,
  LifeEventPoolDefinition,
} from "../../modules/life-events/index.ts"
import type { LogEntry, LogEntryKind } from "../session/GameSession.ts"

export interface EventFeedRow {
  readonly key: number
  readonly primaryKind: LogEntryKind
  readonly kinds: readonly LogEntryKind[]
  /** 明显展示的事件描述（单行核心文案，例如「平淡度日，无事发生」「潜心修炼，修为少量增加」） */
  readonly summary: string
  /** 悬停提示用的完整剧情描述 */
  readonly tooltip: string
  /** 不明显的 debug 级别分支与数值详情（例如「潜心修炼 条件意志≥10 定力稳固分支 修为+16 真气+5」），无详情时为 null */
  readonly debugDetail: string | null
}

type ResourceKey = "气血" | "真气" | "灵石" | "声望"

interface ParsedFacts {
  expDelta: number
  readonly resources: Map<ResourceKey, number>
  readonly learnedTechniques: string[]
  readonly acquiredItems: { readonly itemId: string; readonly amount: number }[]
  readonly equippedItems: string[]
  readonly setFlags: string[]
  readonly unsetFlags: string[]
  hasBattle: boolean
  outcomeId: string | null
  advancedRealm: string | null
  breakthroughFailed: string | null
}

function emptyFacts(): ParsedFacts {
  return {
    expDelta: 0,
    resources: new Map<ResourceKey, number>(),
    learnedTechniques: [],
    acquiredItems: [],
    equippedItems: [],
    setFlags: [],
    unsetFlags: [],
    hasBattle: false,
    outcomeId: null,
    advancedRealm: null,
    breakthroughFailed: null,
  }
}

const formatSigned = (value: number): string => {
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "")
  return value >= 0 ? `+${rounded}` : rounded
}

/** 将结构化 Condition 格式化为紧凑的 debug 条件文字（覆盖全部联合变体）。 */
export function formatConditionBrief(condition: Condition): string {
  switch (condition.type) {
    case "age.at_least": return `年龄≥${condition.value}`
    case "life.alive": return "在世"
    case "life.lifespan_reached": return "寿元将尽"
    case "cultivation.at_least": return `修为≥${condition.value}`
    case "flag.exists": return `有「${condition.key}」`
    case "flag.not_exists": return `无「${condition.key}」`
    case "event.occurred":
      return condition.minCount && condition.minCount > 1
        ? `曾遇「${condition.eventId}」≥${condition.minCount}`
        : `曾遇「${condition.eventId}」`
    case "event.not_occurred": return `未遇「${condition.eventId}」`
    case "attribute.at_least": return `${ATTRIBUTE_LABELS[condition.attribute]}≥${condition.value}`
    case "resource.at_least": return `${condition.resource}≥${condition.value}`
    case "resource.at_most": return `${condition.resource}≤${condition.value}`
    case "innate.main_root_is": return `主灵根=${condition.element}`
    case "technique.active": return "已修心法"
    case "technique.none": return "无主修"
    case "realm.at_least": return `境界≥${condition.stage}${condition.phase ?? ""}`
    case "realm.at_most": return `境界≤${condition.stage}${condition.phase ?? ""}`
    case "breakthrough.ready": return condition.kind === "phase" ? "小境界修为已满" : "大境界修为已满"
    case "life.remaining_years_under": return `剩余寿元<${condition.years}年`
    case "sect.joined": return "已入宗门"
    case "sect.none": return "散修无宗"
    case "sect.is": return `宗门=${condition.sectId}`
    case "pagoda.at_least": return `试炼塔≥${condition.floor}层`
    default: {
      const exhaustive: never = condition
      return String(exhaustive)
    }
  }
}

function eventDefinesEquipEffect(def: LifeEventDefinition | undefined): boolean {
  if (!def) return false
  const hasEquip = (effects: readonly Effect[]): boolean =>
    effects.some((eff) =>
      eff.type === "inventory.equip_item"
      || (eff.type === "battle.encounter" && (hasEquip(eff.victory) || hasEquip(eff.draw ?? []))),
    )
  if (def.outcomes) {
    return def.outcomes.some((outcome) => hasEquip(outcome.effects))
  }
  return hasEquip(def.effects)
}

const EXP_PATTERN = /^修为 \+(\d+(?:\.\d+)?)$/
const RESOURCE_PATTERN = /^(气血|真气|灵石|声望) ([+-]\d+(?:\.\d+)?)/
const LEARN_PATTERN = /^习得(.+?)(?:，成为主修功法)?$/
const ITEM_PATTERN = /^获得(.+?) ×(\d+)/
const EQUIP_PATTERN = /^穿戴装备：(.+)$/
const FLAG_SET_PATTERN = /^记下因果：(.+)$/
const FLAG_UNSET_PATTERN = /^了却因果：(.+)$/
const OUTCOME_SEPARATOR = "："
const CONSUMABLE_PATTERN = /^使用(.+?)（剩余 \d+）$/
const BREAKTHROUGH_PATTERN = /^尝试突破至(.+)$/
const EXPLORATION_START_PATTERN = /^前往历练，挑战(.+?)（/

const LIFE_EVENT_CHILD_KINDS = new Set<LogEntryKind>([
  "life_event.outcome_resolved",
  "cultivation.gained",
  "resource.changed",
  "technique.learned",
  "inventory.item_acquired",
  "flag.set",
  "flag.unset",
  "battle.resolved",
  "cultivation.breakthrough_attempted",
  "cultivation.phase_advanced",
  "cultivation.stage_advanced",
  "cultivation.breakthrough_failed",
])

function absorbFact(facts: ParsedFacts, entry: LogEntry): void {
  switch (entry.kind) {
    case "cultivation.gained": {
      const match = EXP_PATTERN.exec(entry.text)
      if (match) facts.expDelta += Number(match[1])
      return
    }
    case "resource.changed": {
      const match = RESOURCE_PATTERN.exec(entry.text)
      if (match) {
        const resource = match[1] as ResourceKey
        const delta = Number(match[2])
        facts.resources.set(resource, (facts.resources.get(resource) ?? 0) + delta)
      }
      return
    }
    case "technique.learned": {
      const match = LEARN_PATTERN.exec(entry.text)
      if (match?.[1]) facts.learnedTechniques.push(match[1])
      return
    }
    case "inventory.item_acquired": {
      const match = ITEM_PATTERN.exec(entry.text)
      if (match?.[1] && match[2]) {
        facts.acquiredItems.push({ itemId: match[1], amount: Number(match[2]) })
      }
      return
    }
    case "inventory.equipment_changed": {
      const match = EQUIP_PATTERN.exec(entry.text)
      if (match?.[1]) facts.equippedItems.push(match[1])
      return
    }
    case "flag.set": {
      const match = FLAG_SET_PATTERN.exec(entry.text)
      if (match?.[1]) facts.setFlags.push(match[1])
      return
    }
    case "flag.unset": {
      const match = FLAG_UNSET_PATTERN.exec(entry.text)
      if (match?.[1]) facts.unsetFlags.push(match[1])
      return
    }
    case "battle.resolved": {
      facts.hasBattle = true
      return
    }
    case "cultivation.phase_advanced":
    case "cultivation.stage_advanced": {
      facts.advancedRealm = entry.text
      return
    }
    case "cultivation.breakthrough_failed": {
      facts.breakthroughFailed = entry.text
      return
    }
    default:
      return
  }
}

function buildQualitativePhrases(facts: ParsedFacts): string[] {
  const phrases: string[] = []
  if (facts.advancedRealm) phrases.push(facts.advancedRealm)
  else if (facts.breakthroughFailed) phrases.push(facts.breakthroughFailed)
  if (facts.hasBattle) phrases.push("遭遇战斗")
  for (const tech of facts.learnedTechniques) {
    phrases.push(`习得《${tech}》`)
  }
  for (const item of facts.acquiredItems) {
    phrases.push(item.amount > 1 ? `获得「${item.itemId}」` : `获得「${item.itemId}」`)
  }
  if (facts.acquiredItems.length === 0 && facts.equippedItems.length > 0) {
    for (const eq of facts.equippedItems) phrases.push(`获赐「${eq}」`)
  }
  if (facts.expDelta > 0) {
    if (facts.expDelta < 20) phrases.push("修为少量增加")
    else if (facts.expDelta < 60) phrases.push("修为有所精进")
    else phrases.push("修为大幅提升")
  }
  const hpDelta = facts.resources.get("气血") ?? 0
  if (hpDelta > 0) phrases.push("气血回复")
  else if (hpDelta < 0) phrases.push(Math.abs(hpDelta) >= 25 ? "气血重创" : "气血略损")

  const qiDelta = facts.resources.get("真气") ?? 0
  if (qiDelta > 0) phrases.push("真气充盈")
  else if (qiDelta < 0) phrases.push("真气消耗")

  const stoneDelta = facts.resources.get("灵石") ?? 0
  if (stoneDelta > 0) phrases.push(stoneDelta >= 30 ? "获益灵石" : "略得灵石")
  else if (stoneDelta < 0) phrases.push("耗费灵石")

  const repDelta = facts.resources.get("声望") ?? 0
  if (repDelta > 0) phrases.push("声望渐涨")
  else if (repDelta < 0) phrases.push("声望受损")

  if (phrases.length === 0) {
    if (facts.setFlags.length > 0) phrases.push("结下因果")
    else if (facts.unsetFlags.length > 0) phrases.push("了却因果")
  }
  return phrases
}

function buildDebugEffectTokens(facts: ParsedFacts): string[] {
  const tokens: string[] = []
  if (facts.advancedRealm) tokens.push(facts.advancedRealm)
  if (facts.breakthroughFailed) tokens.push(facts.breakthroughFailed)
  if (facts.hasBattle) tokens.push("触发战斗")
  for (const tech of facts.learnedTechniques) tokens.push(`习得${tech}`)
  for (const item of facts.acquiredItems) tokens.push(`获得${item.itemId}×${item.amount}`)
  for (const eq of facts.equippedItems) tokens.push(`穿戴${eq}`)
  if (facts.expDelta !== 0) tokens.push(`修为${formatSigned(facts.expDelta)}`)
  for (const key of ["气血", "真气", "灵石", "声望"] as const) {
    const delta = facts.resources.get(key)
    if (delta !== undefined && delta !== 0) tokens.push(`${key}${formatSigned(delta)}`)
  }
  for (const flag of facts.setFlags) tokens.push(`因果+${flag}`)
  for (const flag of facts.unsetFlags) tokens.push(`因果-${flag}`)
  return tokens
}

function buildLifeEventRow(
  trigger: LogEntry,
  children: readonly LogEntry[],
  eventMap: ReadonlyMap<string, LifeEventDefinition>,
): EventFeedRow {
  const eventId = trigger.text
  const def = eventMap.get(eventId)
  const facts = emptyFacts()
  const kinds: LogEntryKind[] = [trigger.kind]

  for (const child of children) {
    kinds.push(child.kind)
    if (child.kind === "life_event.outcome_resolved") {
      const prefix = `${eventId}${OUTCOME_SEPARATOR}`
      if (child.text.startsWith(prefix)) {
        facts.outcomeId = child.text.slice(prefix.length)
      }
      continue
    }
    absorbFact(facts, child)
  }

  const phrases = buildQualitativePhrases(facts)
  const summary = phrases.length === 0
    ? (eventId === "平淡的一天" ? "平淡度日，无事发生" : `${eventId}，无事发生`)
    : `${eventId}，${phrases.join("，")}`

  const tooltip = def?.description ? `${def.description}（${summary}）` : summary

  const matchedOutcome = facts.outcomeId && def?.outcomes
    ? def.outcomes.find((outcome) => outcome.id === facts.outcomeId)
    : undefined
  const activeConditions = matchedOutcome && matchedOutcome.conditions.length > 0
    ? matchedOutcome.conditions
    : (def?.conditions ?? [])
  const conditionText = activeConditions.length > 0
    ? `条件${activeConditions.map(formatConditionBrief).join("+")}`
    : "条件无"
  const branchText = facts.outcomeId ? `${facts.outcomeId}分支` : "直出"
  const effectTokens = buildDebugEffectTokens(facts)
  const detailParts = [
    eventId,
    conditionText,
    branchText,
    ...(effectTokens.length > 0 ? effectTokens : ["无数值变化"]),
  ]

  return {
    key: trigger.seq,
    primaryKind: trigger.kind,
    kinds: [...new Set(kinds)],
    summary,
    tooltip,
    debugDetail: detailParts.join(" "),
  }
}

function buildConsumableRow(entry: LogEntry, children: readonly LogEntry[]): EventFeedRow {
  const itemName = CONSUMABLE_PATTERN.exec(entry.text)?.[1] ?? entry.text
  const facts = emptyFacts()
  const kinds: LogEntryKind[] = [entry.kind]
  for (const child of children) {
    kinds.push(child.kind)
    absorbFact(facts, child)
  }
  const phrases = buildQualitativePhrases(facts)
  const summary = phrases.length > 0 ? `服用「${itemName}」，${phrases.join("，")}` : entry.text
  const tokens = buildDebugEffectTokens(facts)
  return {
    key: entry.seq,
    primaryKind: entry.kind,
    kinds: [...new Set(kinds)],
    summary,
    tooltip: entry.text,
    debugDetail: tokens.length > 0 ? `${entry.text} ${tokens.join(" ")}` : null,
  }
}

function buildBreakthroughRow(entry: LogEntry, children: readonly LogEntry[]): EventFeedRow {
  const target = BREAKTHROUGH_PATTERN.exec(entry.text)?.[1] ?? ""
  const kinds: LogEntryKind[] = [entry.kind]
  const details: string[] = [entry.text]
  let summary = entry.text
  for (const child of children) {
    kinds.push(child.kind)
    details.push(child.text)
    if (child.kind === "cultivation.phase_advanced" || child.kind === "cultivation.stage_advanced") {
      summary = `突破成功，${child.text}`
    } else if (child.kind === "cultivation.breakthrough_failed") {
      summary = target ? `突破${target}未果` : "突破未果"
    }
  }
  return {
    key: entry.seq,
    primaryKind: entry.kind,
    kinds: [...new Set(kinds)],
    summary,
    tooltip: details.join(" · "),
    debugDetail: details.length > 1 ? details.join(" ") : null,
  }
}

function buildExplorationRow(entry: LogEntry, children: readonly LogEntry[]): EventFeedRow {
  const monster = EXPLORATION_START_PATTERN.exec(entry.text)?.[1] ?? "妖兽"
  const kinds: LogEntryKind[] = [entry.kind]
  const details: string[] = [entry.text]
  let summary = `历练挑战${monster}`
  const facts = emptyFacts()
  for (const child of children) {
    kinds.push(child.kind)
    if (child.kind === "exploration.completed") {
      if (child.text.includes("战败")) summary = `历练战败于${monster}`
      else if (child.text.includes("平局")) summary = `历练平局于${monster}`
      else summary = `击败${monster}`
      details.push(child.text)
    } else {
      absorbFact(facts, child)
    }
  }
  const phrases = buildQualitativePhrases(facts).filter((p) => p !== "遭遇战斗")
  if (phrases.length > 0 && summary.startsWith("击败")) {
    summary = `${summary}，${phrases.join("，")}`
  }
  const tokens = buildDebugEffectTokens(facts).filter((t) => t !== "触发战斗")
  return {
    key: entry.seq,
    primaryKind: entry.kind,
    kinds: [...new Set(kinds)],
    summary,
    tooltip: details.join(" · "),
    debugDetail: [...details.slice(0, 1), ...tokens].join(" ") || null,
  }
}

/** 将原始事件日志流聚合成严格单行展示的事件条目。 */
export function buildEventFeed(
  log: readonly LogEntry[],
  pools: readonly LifeEventPoolDefinition[] = queryLifeEventPools(),
): EventFeedRow[] {
  const eventMap = new Map<string, LifeEventDefinition>()
  for (const pool of pools) {
    for (const event of pool.events) {
      eventMap.set(event.id, event)
    }
  }

  const rows: EventFeedRow[] = []
  let index = 0
  while (index < log.length) {
    const current = log[index]!
    if (current.kind === "life_event.triggered") {
      const def = eventMap.get(current.text)
      const allowsEquip = eventDefinesEquipEffect(def)
      const children: LogEntry[] = []
      let next = index + 1
      while (next < log.length) {
        const candidate = log[next]!
        if (candidate.kind === "life_event.outcome_resolved") {
          if (candidate.text.startsWith(`${current.text}${OUTCOME_SEPARATOR}`)) {
            children.push(candidate)
            next++
            continue
          }
          break
        }
        if (LIFE_EVENT_CHILD_KINDS.has(candidate.kind) || (allowsEquip && candidate.kind === "inventory.equipment_changed")) {
          children.push(candidate)
          next++
          continue
        }
        break
      }
      rows.push(buildLifeEventRow(current, children, eventMap))
      index = next
      continue
    }

    if (current.kind === "inventory.consumable_used") {
      const children: LogEntry[] = []
      let next = index + 1
      while (next < log.length) {
        const candidate = log[next]!
        if (candidate.kind === "resource.changed" || candidate.kind === "cultivation.gained") {
          children.push(candidate)
          next++
          continue
        }
        break
      }
      rows.push(buildConsumableRow(current, children))
      index = next
      continue
    }

    if (current.kind === "cultivation.breakthrough_attempted") {
      const children: LogEntry[] = []
      let next = index + 1
      while (next < log.length) {
        const candidate = log[next]!
        if (
          candidate.kind === "cultivation.phase_advanced"
          || candidate.kind === "cultivation.stage_advanced"
          || candidate.kind === "cultivation.breakthrough_failed"
          || candidate.kind === "battle.resolved"
          || candidate.kind === "flag.set"
        ) {
          children.push(candidate)
          next++
          continue
        }
        break
      }
      rows.push(buildBreakthroughRow(current, children))
      index = next
      continue
    }

    if (current.kind === "exploration.started") {
      const children: LogEntry[] = []
      let next = index + 1
      while (next < log.length) {
        const candidate = log[next]!
        if (
          candidate.kind === "battle.resolved"
          || candidate.kind === "exploration.completed"
          || candidate.kind === "cultivation.gained"
          || candidate.kind === "inventory.item_acquired"
          || candidate.kind === "technique.learned"
          || candidate.kind === "resource.changed"
        ) {
          children.push(candidate)
          next++
          continue
        }
        break
      }
      rows.push(buildExplorationRow(current, children))
      index = next
      continue
    }

    rows.push({
      key: current.seq,
      primaryKind: current.kind,
      kinds: [current.kind],
      summary: current.text,
      tooltip: current.text,
      debugDetail: null,
    })
    index++
  }

  return rows
}
