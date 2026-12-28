import { useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { issueCommand } from "../../core/index.ts"
import type { Command } from "../../core/index.ts"
import { formatStatModifier } from "../../app/presentation.ts"
import { queryCultivationConfig } from "../../modules/cultivation/index.ts"
import {
  SECT_RANKS,
  querySectConfig,
  querySectMissions,
  querySectScriptures,
  querySectTreasury,
  sectBuyTreasury,
  sectExecuteMission,
  sectJoin,
  sectLearnScripture,
  sectLeave,
  sectPromote,
  sectSettlePending,
} from "../../modules/sect/index.ts"
import type {
  SectDefinition,
  SectElementKey,
  SectMissionDefinition,
  SectMissionKind,
  SectScriptureKind,
  SectState,
  SectTreasuryCategory,
} from "../../modules/sect/index.ts"

export interface SectPanelProps {
  readonly state: SectState | null
  readonly currentSeason?: number
  readonly realmIndex?: number
  readonly reputation?: number
  readonly affinity?: Readonly<Partial<Record<SectElementKey, number>>>
  readonly spiritStones?: number
  readonly itemCounts?: Readonly<Record<string, number>>
  readonly blocked?: boolean
  readonly knownTechniqueIds?: readonly string[]
  readonly knownArtIds?: readonly string[]
  readonly onDispatch: <TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ) => void
}

type SectTabId = "missions" | "treasury" | "scriptures"
type UnjoinedFilterId = "all" | "joinable" | "righteous" | "other"
type MissionFilterId = "all" | "ready" | SectMissionKind
type TreasuryFilterId = "all" | "affordable" | "currency" | "beast_token" | "equipment" | "alchemy"
type ScriptureFilterId = "all" | "unlearned" | SectScriptureKind

interface RequirementCheck {
  readonly key: string
  readonly label: string
  readonly met: boolean
}

const SECT_TABS: readonly { readonly id: SectTabId; readonly label: string }[] = [
  { id: "missions", label: "宗门任务" },
  { id: "treasury", label: "宗门宝库" },
  { id: "scriptures", label: "藏经阁" },
]

const SHORT_RANK_LABELS: readonly string[] = ["外门", "内门", "真传", "执事", "护法", "太上"]

const UNJOINED_FILTERS: readonly { readonly id: UnjoinedFilterId; readonly label: string }[] = [
  { id: "all", label: "全部八宗" },
  { id: "joinable", label: "当前可入" },
  { id: "righteous", label: "正道" },
  { id: "other", label: "中立·魔道" },
]

const MISSION_FILTERS: readonly { readonly id: MissionFilterId; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "ready", label: "当前可做" },
  { id: "patrol", label: "巡山" },
  { id: "alchemy", label: "丹材" },
  { id: "donation", label: "捐献" },
  { id: "bounty", label: "悬赏" },
]

const TREASURY_FILTERS: readonly { readonly id: TreasuryFilterId; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "affordable", label: "可兑换" },
  { id: "currency", label: "锻造灵材" },
  { id: "beast_token", label: "灵兽契约" },
  { id: "equipment", label: "镇派至宝" },
  { id: "alchemy", label: "丹材" },
]

const SCRIPTURE_FILTERS: readonly { readonly id: ScriptureFilterId; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "unlearned", label: "未参悟" },
  { id: "technique", label: "心法" },
  { id: "art", label: "武技" },
]

const MISSION_KIND_LABELS: Readonly<Record<SectMissionKind, string>> = {
  patrol: "巡山值守",
  alchemy: "丹材上交",
  donation: "灵石捐献",
  bounty: "悬赏讨伐",
}

const TREASURY_CATEGORY_LABELS: Readonly<Record<SectTreasuryCategory, string>> = {
  currency: "锻造灵材",
  material: "天地灵材",
  consumable: "丹药",
  equipment: "镇派至宝",
  beast_token: "灵兽契约",
}

const AFFINITY_LABELS: Readonly<Record<SectElementKey, string>> = {
  wood: "木",
  fire: "火",
  earth: "土",
  metal: "金",
  water: "水",
}

function formatRealmLabel(realmIndex: number): string {
  const node = queryCultivationConfig().nodes[realmIndex]
  if (!node) return `阶位 ${realmIndex}`
  return node.phase ? `${node.stage}${node.phase}` : node.stage
}

function buildEntryChecks(
  sect: SectDefinition,
  realmIndex: number | undefined,
  reputation: number | undefined,
  affinity: Readonly<Partial<Record<SectElementKey, number>>> | undefined,
): { readonly checks: readonly RequirementCheck[]; readonly firstUnmet: string | null } {
  const checks: RequirementCheck[] = []
  let firstUnmet: string | null = null

  const minRealmLabel = formatRealmLabel(sect.entry.minRealmIndex)
  if (realmIndex !== undefined) {
    const met = realmIndex >= sect.entry.minRealmIndex
    if (!met && firstUnmet === null) firstUnmet = `需达 ${minRealmLabel}`
    checks.push({
      key: "realm",
      label: met
        ? `✓ 境界 ${formatRealmLabel(realmIndex)} ≥ ${minRealmLabel}`
        : `✗ 境界 ${formatRealmLabel(realmIndex)} / 需 ${minRealmLabel}`,
      met,
    })
  } else {
    checks.push({ key: "realm", label: `✓ 境界 ≥ ${minRealmLabel}`, met: true })
  }

  const rep = reputation ?? 0
  if (sect.entry.minReputation !== undefined) {
    const met = rep >= sect.entry.minReputation
    if (!met && firstUnmet === null) firstUnmet = `声望需 ≥ ${sect.entry.minReputation}`
    checks.push({
      key: "minRep",
      label: met
        ? `✓ 声望 ${rep} ≥ ${sect.entry.minReputation}`
        : `✗ 声望 ${rep} / 需 ≥ ${sect.entry.minReputation}`,
      met,
    })
  }
  if (sect.entry.maxReputation !== undefined) {
    const met = rep <= sect.entry.maxReputation
    if (!met && firstUnmet === null) firstUnmet = `声望需 ≤ ${sect.entry.maxReputation}`
    checks.push({
      key: "maxRep",
      label: met
        ? `✓ 声望 ${rep} ≤ ${sect.entry.maxReputation}`
        : `✗ 声望 ${rep} / 需 ≤ ${sect.entry.maxReputation}`,
      met,
    })
  }

  if (sect.entry.minAffinity) {
    for (const [key, minVal] of Object.entries(sect.entry.minAffinity) as [SectElementKey, number | undefined][]) {
      if (minVal === undefined) continue
      const labelPrefix = `${AFFINITY_LABELS[key]}亲和`
      if (affinity === undefined) {
        checks.push({ key: `aff-${key}`, label: `✓ ${labelPrefix} ≥ ${minVal}`, met: true })
        continue
      }
      const cur = affinity[key] ?? 0
      const met = cur >= minVal
      if (!met && firstUnmet === null) firstUnmet = `${labelPrefix}需 ≥ ${minVal}`
      checks.push({
        key: `aff-${key}`,
        label: met
          ? `✓ ${labelPrefix} ${cur} ≥ ${minVal}`
          : `✗ ${labelPrefix} ${cur} / 需 ${minVal}`,
        met,
      })
    }
  }

  return { checks, firstUnmet }
}

interface MissionStatus {
  readonly cooling: boolean
  readonly readyAt: number
  readonly rankLocked: boolean
  readonly resourceShortReason: string | null
  readonly costChip: { readonly label: string; readonly variant: "met" | "unmet" | "neutral" }
  readonly canExecute: boolean
}

function evaluateMissionStatus(
  mission: SectMissionDefinition,
  rankIndex: number,
  currentSeason: number,
  missionCooldowns: Readonly<Record<string, number>>,
  spiritStones: number | undefined,
  itemCounts: Readonly<Record<string, number>> | undefined,
): MissionStatus {
  const readyAt = missionCooldowns[mission.id] ?? 0
  const cooling = readyAt > currentSeason
  const rankLocked = rankIndex < mission.minRankIndex
  let resourceShortReason: string | null = null
  let costChip: { readonly label: string; readonly variant: "met" | "unmet" | "neutral" }

  if (mission.kind === "alchemy") {
    const reqId = mission.requiredItemId ?? "未知丹材"
    const reqCount = mission.requiredItemCount ?? 1
    if (itemCounts !== undefined && mission.requiredItemId) {
      const owned = itemCounts[mission.requiredItemId] ?? 0
      const enough = owned >= reqCount
      if (!enough) resourceShortReason = "材料不足"
      costChip = {
        label: `${enough ? "✓" : "✗"} ${reqId} ${owned}/${reqCount}`,
        variant: enough ? "met" : "unmet",
      }
    } else {
      costChip = { label: `消耗：${reqId}×${reqCount}`, variant: "neutral" }
    }
  } else if (mission.kind === "donation") {
    const reqStones = mission.requiredStones ?? 0
    if (spiritStones !== undefined) {
      const enough = spiritStones >= reqStones
      if (!enough) resourceShortReason = "灵石不足"
      costChip = {
        label: `${enough ? "✓" : "✗"} 灵石 ${spiritStones}/${reqStones}`,
        variant: enough ? "met" : "unmet",
      }
    } else {
      costChip = { label: `消耗：灵石 ${reqStones}`, variant: "neutral" }
    }
  } else if (mission.kind === "bounty") {
    costChip = { label: `守关：${mission.enemyId ?? "未知"}`, variant: "neutral" }
  } else {
    costChip = { label: "✓ 无物资消耗", variant: "met" }
  }

  return {
    cooling,
    readyAt,
    rankLocked,
    resourceShortReason,
    costChip,
    canExecute: !cooling && !rankLocked && resourceShortReason === null,
  }
}

/** 八大修仙宗门独立面板：解耦于 GameSession，仅通过 onDispatch 派发 Sect 命令。 */
export function SectPanel({
  state,
  currentSeason = 0,
  realmIndex,
  reputation,
  affinity,
  spiritStones,
  itemCounts,
  blocked = false,
  knownTechniqueIds = [],
  knownArtIds = [],
  onDispatch,
}: SectPanelProps) {
  const [activeTab, setActiveTab] = useState<SectTabId>("missions")
  const [unjoinedFilter, setUnjoinedFilter] = useState<UnjoinedFilterId>("all")
  const [missionFilter, setMissionFilter] = useState<MissionFilterId>("all")
  const [treasuryFilter, setTreasuryFilter] = useState<TreasuryFilterId>("all")
  const [scriptureFilter, setScriptureFilter] = useState<ScriptureFilterId>("all")
  const prefix = useId()
  const tabRefs = useRef(new Map<SectTabId, HTMLButtonElement>())

  const config = querySectConfig()
  const knownTechSet = new Set(knownTechniqueIds)
  const knownArtSet = new Set(knownArtIds)

  const currentSect = state?.currentSectId
    ? config.sects.find((s) => s.id === state.currentSectId) ?? null
    : null
  const currentRank = currentSect && state ? currentSect.ranks[state.rankIndex] ?? null : null
  const nextRank = currentSect && state ? currentSect.ranks[state.rankIndex + 1] ?? null : null
  const hasPending = state?.pendingBattle !== null && state?.pendingBattle !== undefined
  const actionsDisabled = blocked || !state || hasPending

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % SECT_TABS.length; break
      case "ArrowLeft": next = (index - 1 + SECT_TABS.length) % SECT_TABS.length; break
      case "Home": next = 0; break
      case "End": next = SECT_TABS.length - 1; break
      default: return
    }
    const target = SECT_TABS[next]
    if (!target) return
    event.preventDefault()
    setActiveTab(target.id)
    tabRefs.current.get(target.id)?.focus()
  }

  if (!state || !currentSect || !currentRank) {
    const sectEntries = config.sects.map((sect) => ({
      sect,
      ...buildEntryChecks(sect, realmIndex, reputation, affinity),
    }))
    const filteredSects = sectEntries.filter(({ sect, firstUnmet }) => {
      switch (unjoinedFilter) {
        case "all":
          return true
        case "joinable":
          return firstUnmet === null
        case "righteous":
          return sect.alignment === "正道"
        case "other":
          return sect.alignment === "中立" || sect.alignment === "魔道"
      }
    })
    const countForUnjoined = (id: UnjoinedFilterId): number => {
      switch (id) {
        case "all":
          return sectEntries.length
        case "joinable":
          return sectEntries.filter((e) => e.firstUnmet === null).length
        case "righteous":
          return sectEntries.filter((e) => e.sect.alignment === "正道").length
        case "other":
          return sectEntries.filter((e) => e.sect.alignment === "中立" || e.sect.alignment === "魔道").length
      }
    }

    return (
      <section className="panel exploration-panel ui-scroll-panel" aria-label="八大宗门">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">仙门问道 · 各擅所长</p>
            <h1>宗门</h1>
          </div>
          <span className="section-number">八宗并立</span>
        </div>

        <p className="muted zone-desc">尚未拜入宗门。选择一脉契合自身灵根与道途的仙门拜入，领取季俸、修习镇派秘典、兑换天工灵材与灵兽契约。</p>

        <div className="ui-filter-bar" aria-label="宗门筛选">
          <div className="ui-filter-group" role="group" aria-label="按条件筛选宗门">
            {UNJOINED_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={unjoinedFilter === f.id}
                className={`ui-filter-pill ${unjoinedFilter === f.id ? "is-active" : ""}`}
                onClick={() => setUnjoinedFilter(f.id)}
              >
                {f.label}（{countForUnjoined(f.id)}）
              </button>
            ))}
          </div>
        </div>

        {filteredSects.length === 0 ? (
          <p className="muted">当前筛选条件下暂无符合条件的宗门。</p>
        ) : (
          <ul className="monster-grid" aria-label="宗门名录">
            {filteredSects.map(({ sect, checks, firstUnmet }) => (
              <li key={sect.id} className="monster-card">
                <div className="item-card-header">
                  <div className="item-title">
                    <strong>{sect.name}</strong>
                    <span className={`elem-badge elem-${sect.element}`}>{sect.element}行</span>
                    <span className="meta-chip">{sect.alignment}</span>
                  </div>
                  <span className="meta-chip">{sect.specialty}</span>
                </div>
                <p className="item-desc">「{sect.motto}」{sect.description}</p>
                <div className="compact-action-row" aria-label={`${sect.name}入门条件`}>
                  {checks.map((check) => (
                    <span
                      key={check.key}
                      className={`req-chip ${check.met ? "is-met" : "is-unmet"}`}
                    >
                      {check.label}
                    </span>
                  ))}
                </div>
                <p className="item-meta">
                  外门季俸：灵石 {sect.ranks[0]?.stipendStones ?? 0} · 贡献 {sect.ranks[0]?.stipendContribution ?? 0}
                </p>
                <div className="compact-action-row">
                  <button
                    type="button"
                    className="primary-button compact-button"
                    disabled={blocked || !state || firstUnmet !== null}
                    onClick={() => onDispatch(issueCommand(sectJoin, { sectId: sect.id }))}
                  >
                    {firstUnmet ? `暂不可入（${firstUnmet}）` : "拜入宗门"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }

  const missions = querySectMissions(currentSect.id, config)
  const treasury = querySectTreasury(currentSect.id, config)
  const scriptures = querySectScriptures(currentSect.id, config)

  const contribMet = nextRank === null || state.contribution >= nextRank.requiredContribution
  const realmMet = nextRank === null || realmIndex === undefined || realmIndex >= nextRank.requiredRealmIndex
  const canPromote = nextRank !== null && contribMet && realmMet
  const progressPct = nextRank
    ? Math.min(
        100,
        Math.round((state.contribution / Math.max(1, nextRank.requiredContribution)) * 100),
      )
    : 100

  const evaluatedMissions = missions.map((mission) => ({
    mission,
    status: evaluateMissionStatus(
      mission,
      state.rankIndex,
      currentSeason,
      state.missionCooldowns,
      spiritStones,
      itemCounts,
    ),
  }))
  const filteredMissions = evaluatedMissions.filter(({ mission, status }) => {
    switch (missionFilter) {
      case "all":
        return true
      case "ready":
        return status.canExecute
      case "patrol":
      case "alchemy":
      case "donation":
      case "bounty":
        return mission.kind === missionFilter
    }
  })

  const evaluatedTreasury = treasury.map((item) => {
    const rankLocked = state.rankIndex < item.minRankIndex
    const bought = Boolean(item.once && state.purchasedOnceIds.includes(item.id))
    const lackContrib = state.contribution < item.costContribution
    return {
      item,
      rankLocked,
      bought,
      lackContrib,
      affordable: !rankLocked && !bought && !lackContrib,
    }
  })
  const filteredTreasury = evaluatedTreasury.filter(({ item, affordable }) => {
    switch (treasuryFilter) {
      case "all":
        return true
      case "affordable":
        return affordable
      case "currency":
        return item.category === "currency"
      case "beast_token":
        return item.category === "beast_token"
      case "equipment":
        return item.category === "equipment"
      case "alchemy":
        return item.category === "material" || item.category === "consumable"
    }
  })

  const evaluatedScriptures = scriptures.map((scripture) => {
    const rankLocked = state.rankIndex < scripture.minRankIndex
    const known = scripture.kind === "technique"
      ? knownTechSet.has(scripture.targetId)
      : knownArtSet.has(scripture.targetId)
    const lackContrib = state.contribution < scripture.costContribution
    return { scripture, rankLocked, known, lackContrib }
  })
  const filteredScriptures = evaluatedScriptures.filter(({ scripture, known }) => {
    switch (scriptureFilter) {
      case "all":
        return true
      case "unlearned":
        return !known
      case "technique":
      case "art":
        return scripture.kind === scriptureFilter
    }
  })

  return (
    <section className="panel exploration-panel ui-scroll-panel" aria-label="宗门殿堂">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">
            <span className={`elem-badge elem-${currentSect.element}`}>{currentSect.element}行</span>
            {" "}
            {currentSect.alignment} · {currentSect.specialty}
          </p>
          <h1>{currentSect.name}</h1>
        </div>
        <span className="section-number">{currentRank.rankName}（{state.rankIndex + 1}/{SECT_RANKS.length}）</span>
      </div>

      <div className="exploration-toolbar">
        <div className="exploration-vitals">
          <span>宗门贡献 <strong>{state.contribution}</strong></span>
          <span>累计功勋 <strong>{state.totalEarnedContribution}</strong></span>
          <span>季俸 <strong>灵石 {currentRank.stipendStones} / 贡献 {currentRank.stipendContribution}</strong></span>
          {spiritStones !== undefined ? <span>灵石 <strong>{spiritStones}</strong></span> : null}
        </div>
        <div className="compact-action-row">
          <button
            type="button"
            className="primary-button compact-button"
            disabled={actionsDisabled || !canPromote}
            onClick={() => onDispatch(issueCommand(sectPromote, undefined))}
          >
            {nextRank ? (nextRank.trialGuardianId ? `挑战晋升·${nextRank.rankName}` : `晋升·${nextRank.rankName}`) : "已至巅峰"}
          </button>
          <button
            type="button"
            className="ghost-button compact-button"
            disabled={actionsDisabled}
            onClick={() => onDispatch(issueCommand(sectLeave, undefined))}
          >
            退出宗门
          </button>
        </div>
      </div>

      <div className="ui-bench-zone" aria-label="宗门职阶进度">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px",
          }}
          role="list"
          aria-label="六阶职阶序列"
        >
          {currentSect.ranks.map((rankDef, idx) => {
            const label = SHORT_RANK_LABELS[idx] ?? rankDef.rankName
            const isCurrent = idx === state.rankIndex
            const isDone = idx < state.rankIndex
            const chipClass = isCurrent
              ? "status-chip"
              : isDone
                ? "req-chip is-met"
                : "meta-chip"
            return (
              <span key={rankDef.rankName} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }} role="listitem">
                <span
                  className={chipClass}
                  aria-current={isCurrent ? "step" : undefined}
                  title={`${rankDef.rankName}（需贡献 ${rankDef.requiredContribution} · ${formatRealmLabel(rankDef.requiredRealmIndex)}${rankDef.trialGuardianId ? ` · 试炼「${rankDef.trialGuardianId}」` : ""}）`}
                >
                  {isDone ? "✓ " : isCurrent ? "● " : ""}
                  {label}
                  {rankDef.trialGuardianId ? "·战" : ""}
                </span>
                {idx < currentSect.ranks.length - 1 ? <span className="muted" aria-hidden="true">→</span> : null}
              </span>
            )
          })}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "8px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
            <span className="muted">
              {nextRank
                ? `晋升「${nextRank.rankName}」贡献进度：${state.contribution} / ${nextRank.requiredContribution}`
                : "已达宗门至高尊位：太上长老"}
            </span>
            <div className="item-title">
              {nextRank ? (
                <>
                  <span className={`req-chip ${contribMet ? "is-met" : "is-unmet"}`}>
                    {contribMet ? "✓" : "✗"} 贡献 {state.contribution}/{nextRank.requiredContribution}
                  </span>
                  <span className={`req-chip ${realmMet ? "is-met" : "is-unmet"}`}>
                    {realmMet ? "✓" : "✗"} 境界 {realmIndex !== undefined ? formatRealmLabel(realmIndex) : "达标"}
                    {realmMet ? " ≥ " : " / 需 "}
                    {formatRealmLabel(nextRank.requiredRealmIndex)}
                  </span>
                  {nextRank.trialGuardianId ? (
                    <span className="meta-chip">试炼守关：{nextRank.trialGuardianId}</span>
                  ) : null}
                </>
              ) : (
                <span className="req-chip is-met">✓ 职阶已满</span>
              )}
            </div>
          </div>
          <div
            className="ui-progress-track"
            role="progressbar"
            aria-label="晋升贡献进度"
            aria-valuemin={0}
            aria-valuemax={nextRank ? nextRank.requiredContribution : 100}
            aria-valuenow={nextRank ? Math.min(state.contribution, nextRank.requiredContribution) : 100}
          >
            <div
              className={`ui-progress-fill ${nextRank ? (contribMet ? "fill-jade" : "fill-azure") : "fill-gold"}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <p className="item-meta">
        职阶加成：{currentRank.modifiers.length > 0 ? currentRank.modifiers.map(formatStatModifier).join(" · ") : "无"}
        {currentRank.shields.length > 0
          ? ` · 护体护盾：${currentRank.shields.map((s) => `${s.id}(${s.amount}+${Math.round((s.maxHpRatio ?? 0) * 100)}%)`).join("、")}`
          : ""}
      </p>

      {hasPending && state.pendingBattle ? (
        <div className="last-loot-card" role="status">
          <div className="item-card-header">
            <strong>
              待结算{state.pendingBattle.kind === "promotion" ? "晋升试炼" : "宗门悬赏"}：{state.pendingBattle.enemyId}
            </strong>
            <span className="status-chip">
              {{ victory: "获胜", draw: "平局", defeat: "战败" }[state.pendingBattle.outcome]}
            </span>
          </div>
          <div className="compact-action-row">
            <button
              type="button"
              className="primary-button compact-button"
              disabled={blocked}
              onClick={() => onDispatch(issueCommand(sectSettlePending, undefined))}
            >
              结算战果
            </button>
          </div>
        </div>
      ) : null}

      <div className="zone-switcher" role="tablist" aria-label="宗门功能">
        {SECT_TABS.map((tab, index) => {
          const selected = activeTab === tab.id
          return (
            <button
              key={tab.id}
              ref={(el) => {
                if (el) tabRefs.current.set(tab.id, el)
                else tabRefs.current.delete(tab.id)
              }}
              id={`${prefix}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${prefix}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`ghost-button zone-button ${selected ? "is-active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              <strong>{tab.label}</strong>
            </button>
          )
        })}
      </div>

      {activeTab === "missions" ? (
        <div
          id={`${prefix}-panel-missions`}
          role="tabpanel"
          aria-labelledby={`${prefix}-tab-missions`}
        >
          <div className="ui-filter-bar" aria-label="任务筛选">
            <div className="ui-filter-group" role="group" aria-label="按类型筛选任务">
              {MISSION_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={missionFilter === f.id}
                  className={`ui-filter-pill ${missionFilter === f.id ? "is-active" : ""}`}
                  onClick={() => setMissionFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredMissions.length === 0 ? (
            <p className="muted">当前筛选条件下暂无宗门任务。</p>
          ) : (
            <ul className="monster-grid">
              {filteredMissions.map(({ mission, status }) => (
                <li key={mission.id} className="monster-card">
                  <div className="item-card-header">
                    <div className="item-title">
                      <strong>{mission.name}</strong>
                      <span className="realm-badge">{MISSION_KIND_LABELS[mission.kind]}</span>
                    </div>
                    <span className="meta-chip">{mission.sectId ? "本宗专属" : "通用"}</span>
                  </div>
                  <p className="item-desc">{mission.description}</p>
                  <div className="compact-action-row">
                    <span className={`req-chip ${status.rankLocked ? "is-unmet" : "is-met"}`}>
                      {status.rankLocked ? "✗" : "✓"} 需{SECT_RANKS[mission.minRankIndex]}
                    </span>
                    <span
                      className={
                        status.costChip.variant === "neutral"
                          ? "meta-chip"
                          : `req-chip ${status.costChip.variant === "met" ? "is-met" : "is-unmet"}`
                      }
                    >
                      {status.costChip.label}
                    </span>
                    <span className={`req-chip ${status.cooling ? "is-unmet" : "is-met"}`}>
                      {status.cooling ? `✗ 第${status.readyAt}季就绪` : `✓ 冷却 ${mission.cooldownSeasons} 季`}
                    </span>
                  </div>
                  <p className="item-meta">
                    奖励：贡献 +{mission.contributionReward} · 灵石 +{mission.stoneReward} · 修为 +{mission.expReward}
                  </p>
                  <button
                    type="button"
                    className="primary-button compact-button challenge-button"
                    disabled={actionsDisabled || !status.canExecute}
                    onClick={() => onDispatch(issueCommand(sectExecuteMission, { missionId: mission.id }))}
                  >
                    {status.cooling
                      ? `冷却中（第${status.readyAt}季）`
                      : status.rankLocked
                        ? `需${SECT_RANKS[mission.minRankIndex]}`
                        : status.resourceShortReason ?? "执行任务"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {activeTab === "treasury" ? (
        <div
          id={`${prefix}-panel-treasury`}
          role="tabpanel"
          aria-labelledby={`${prefix}-tab-treasury`}
        >
          <div className="ui-filter-bar" aria-label="宝库筛选">
            <div className="ui-filter-group" role="group" aria-label="按分类筛选宝库">
              {TREASURY_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={treasuryFilter === f.id}
                  className={`ui-filter-pill ${treasuryFilter === f.id ? "is-active" : ""}`}
                  onClick={() => setTreasuryFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTreasury.length === 0 ? (
            <p className="muted">当前筛选条件下暂无可兑换珍宝。</p>
          ) : (
            <ul className="monster-grid">
              {filteredTreasury.map(({ item, rankLocked, bought, lackContrib }) => (
                <li key={item.id} className="monster-card">
                  <div className="item-card-header">
                    <div className="item-title">
                      <strong>{item.name}</strong>
                      <span className="realm-badge">{TREASURY_CATEGORY_LABELS[item.category]}</span>
                    </div>
                    <span className="meta-chip">{item.once ? "唯一" : "可重复"}</span>
                  </div>
                  <p className="item-desc">{item.description}</p>
                  <div className="compact-action-row">
                    <span className={`req-chip ${rankLocked ? "is-unmet" : "is-met"}`}>
                      {rankLocked ? "✗" : "✓"} 需{SECT_RANKS[item.minRankIndex]}
                    </span>
                    <span className={`req-chip ${lackContrib ? "is-unmet" : "is-met"}`}>
                      {lackContrib ? "✗" : "✓"} 贡献 {state.contribution}/{item.costContribution}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="primary-button compact-button challenge-button"
                    disabled={actionsDisabled || rankLocked || bought || lackContrib}
                    onClick={() => onDispatch(issueCommand(sectBuyTreasury, { listingId: item.id }))}
                  >
                    {bought ? "已兑换" : rankLocked ? `需${SECT_RANKS[item.minRankIndex]}` : lackContrib ? "贡献不足" : "兑换"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {activeTab === "scriptures" ? (
        <div
          id={`${prefix}-panel-scriptures`}
          role="tabpanel"
          aria-labelledby={`${prefix}-tab-scriptures`}
        >
          <div className="ui-filter-bar" aria-label="藏经阁筛选">
            <div className="ui-filter-group" role="group" aria-label="按类型筛选典籍">
              {SCRIPTURE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={scriptureFilter === f.id}
                  className={`ui-filter-pill ${scriptureFilter === f.id ? "is-active" : ""}`}
                  onClick={() => setScriptureFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredScriptures.length === 0 ? (
            <p className="muted">当前筛选条件下暂无藏经阁典籍。</p>
          ) : (
            <ul className="monster-grid">
              {filteredScriptures.map(({ scripture, rankLocked, known, lackContrib }) => (
                <li key={scripture.id} className="monster-card">
                  <div className="item-card-header">
                    <div className="item-title">
                      <strong>{scripture.name}</strong>
                      <span className="realm-badge">{scripture.kind === "technique" ? "心法" : "武技"}</span>
                    </div>
                    <span className="meta-chip">{SECT_RANKS[scripture.minRankIndex]}</span>
                  </div>
                  <p className="item-desc">{scripture.description}</p>
                  <div className="compact-action-row">
                    <span className={`req-chip ${rankLocked ? "is-unmet" : "is-met"}`}>
                      {rankLocked ? "✗" : "✓"} 需{SECT_RANKS[scripture.minRankIndex]}
                    </span>
                    <span className={`req-chip ${lackContrib ? "is-unmet" : "is-met"}`}>
                      {lackContrib ? "✗" : "✓"} 贡献 {state.contribution}/{scripture.costContribution}
                    </span>
                    {known ? <span className="req-chip is-met">✓ 已参悟</span> : null}
                  </div>
                  <button
                    type="button"
                    className="primary-button compact-button challenge-button"
                    disabled={actionsDisabled || rankLocked || known || lackContrib}
                    onClick={() => onDispatch(issueCommand(sectLearnScripture, { listingId: scripture.id }))}
                  >
                    {known ? "已参悟" : rankLocked ? `需${SECT_RANKS[scripture.minRankIndex]}` : lackContrib ? "贡献不足" : "参悟"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  )
}
