import { useMemo, useState } from "react"
import { issueCommand } from "../../core/index.ts"
import type { Command } from "../../core/index.ts"
import { formatStatModifier } from "../../app/presentation.ts"
import type {
  BattleElement,
  BattlePassive,
  BattleStats,
} from "../../modules/battle/index.ts"
import {
  FORGING_CURRENCIES,
  PAGODA_BOSS_BEAST_UNLOCKS,
  pagodaChallenge,
  PAGODA_STAGES,
  pagodaSweep,
  queryPagodaConfig,
  queryPagodaLoadout,
} from "../../modules/pagoda/index.ts"
import type {
  PagodaBossTier,
  PagodaFloorDefinition,
  PagodaStage,
  PagodaState,
} from "../../modules/pagoda/index.ts"
import { Icon } from "./Scenery.tsx"

export interface PagodaPanelProps {
  readonly state: PagodaState | null
  readonly currentSeason: number
  readonly blocked?: boolean
  readonly blockerReason?: string | null
  readonly onDispatch: <TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ) => void
}

type PagodaFilter = "nearby" | "finale" | "major" | "boss" | PagodaStage | "all"

const MILESTONE_FLOORS = [40, 100, 200, 300] as const

const ELEMENT_RESIST_FIELDS: readonly {
  readonly element: BattleElement
  readonly key: keyof BattleStats
}[] = [
  { element: "木", key: "woodResist" },
  { element: "火", key: "fireResist" },
  { element: "土", key: "earthResist" },
  { element: "金", key: "metalResist" },
  { element: "水", key: "waterResist" },
]

function getElementWeaknesses(
  stats: BattleStats,
): readonly { readonly element: BattleElement; readonly value: number }[] {
  return ELEMENT_RESIST_FIELDS
    .map(({ element, key }) => ({ element, value: stats[key] }))
    .filter((entry) => entry.value < 0)
    .sort((a, b) => a.value - b.value)
}

function getBossTierLabel(tier: PagodaBossTier): string | null {
  switch (tier) {
    case "normal":
      return null
    case "mini_boss":
      return "小首领"
    case "major_boss":
      return "大首领"
    case "finale_boss":
      return "百层终局"
  }
}

function getBossTierBadgeClass(tier: PagodaBossTier): string {
  switch (tier) {
    case "mini_boss":
      return "pagoda-tier-badge tier-mini"
    case "major_boss":
      return "pagoda-tier-badge tier-major"
    case "finale_boss":
      return "pagoda-tier-badge tier-finale"
    case "normal":
      return "pagoda-tier-badge"
  }
}

function getHeroTierClass(tier: PagodaBossTier): string {
  switch (tier) {
    case "mini_boss":
      return " is-mini-boss"
    case "major_boss":
      return " is-major-boss"
    case "finale_boss":
      return " is-finale-boss"
    case "normal":
      return ""
  }
}

function getFloorCardTierClass(tier: PagodaBossTier): string {
  switch (tier) {
    case "mini_boss":
      return "pagoda-floor-boss pagoda-floor-mini"
    case "major_boss":
      return "pagoda-floor-boss pagoda-floor-major"
    case "finale_boss":
      return "pagoda-floor-boss pagoda-floor-finale"
    case "normal":
      return ""
  }
}

function formatBattlePassive(passive: BattlePassive): string {
  switch (passive.trigger) {
    case "on_opponent_action": {
      const notes: string[] = []
      if (passive.scaleWithTargetResist) notes.push("受属抗减免/加深")
      if (passive.unshieldedMultiplier !== undefined) {
        notes.push(`无护盾伤害×${passive.unshieldedMultiplier}`)
      }
      const suffix = notes.length > 0 ? `；${notes.join("，")}` : ""
      return `${passive.name}（对手每次行动固定 ${passive.fixedDamage} 点${passive.element}伤${suffix}）`
    }
    case "on_self_action": {
      if (passive.description) {
        return `${passive.name}（${passive.description}）`
      }
      const conds: string[] = []
      if (passive.hpBelowRatio !== undefined) {
        conds.push(`气血≤${Math.round(passive.hpBelowRatio * 100)}%`)
      }
      if (passive.everyActions !== undefined && passive.everyActions > 1) {
        conds.push(`每${passive.everyActions}次行动`)
      } else if (conds.length === 0) {
        conds.push("每次自身行动")
      }
      if (passive.maxTriggers !== undefined) {
        conds.push(`限${passive.maxTriggers}次`)
      }
      const effects: string[] = []
      if (passive.selfHealRatio !== undefined && passive.selfHealRatio > 0) {
        effects.push(`回春${Math.round(passive.selfHealRatio * 100)}%气血`)
      }
      if (passive.selfShield) {
        effects.push("展开护盾")
      }
      if (passive.selfBuff) {
        effects.push(`获得「${passive.selfBuff.name}」`)
      }
      const body = effects.length > 0 ? effects.join("、") : "触发被动"
      return `${passive.name}（${conds.join("，")}：${body}）`
    }
  }
}

function formatCurrencies(currencies: Readonly<Record<string, number>>): string {
  const rank = new Map<string, number>(FORGING_CURRENCIES.map((id, idx) => [id, idx]))
  const entries = Object.entries(currencies)
    .filter(([, amount]) => amount > 0)
    .sort(([a], [b]) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999) || a.localeCompare(b))
  if (entries.length === 0) return "无"
  return entries.map(([id, amount]) => `${id} ×${amount}`).join("、")
}

function formatFloorItems(floor: PagodaFloorDefinition): string {
  if (floor.firstClearRewards.items.length === 0) return "无"
  return floor.firstClearRewards.items.map((item) => `${item.itemId} ×${item.amount}`).join("、")
}

function estimateSweepTotal(
  floors: readonly PagodaFloorDefinition[],
  highestClearedFloor: number,
): { readonly stones: number; readonly exp: number; readonly currencies: Readonly<Record<string, number>> } {
  let stones = 0
  let exp = 0
  const currencies: Record<string, number> = {}
  for (const floor of floors) {
    if (floor.floor > highestClearedFloor) continue
    stones += floor.sweepYield.stones
    exp += floor.sweepYield.exp
    for (const [id, amount] of Object.entries(floor.sweepYield.currencies)) {
      if (amount > 0) currencies[id] = (currencies[id] ?? 0) + amount
    }
  }
  return { stones, exp, currencies }
}

function computeStageRangeLabel(
  floors: readonly PagodaFloorDefinition[],
  stage: PagodaStage,
): string {
  let minFloor = Number.POSITIVE_INFINITY
  let maxFloor = 0
  for (const floor of floors) {
    if (floor.stage !== stage) continue
    if (floor.floor < minFloor) minFloor = floor.floor
    if (floor.floor > maxFloor) maxFloor = floor.floor
  }
  if (maxFloor === 0) return ""
  return `${minFloor}-${maxFloor}`
}

function renderBossTierBadge(tier: PagodaBossTier) {
  const label = getBossTierLabel(tier)
  if (!label) return null
  return <span className={getBossTierBadgeClass(tier)}>{label}</span>
}

function renderMechanicGuidance(floor: PagodaFloorDefinition) {
  if (!floor.mechanicTitle && !floor.tacticalHint) return null
  const boxClass = floor.bossTier === "finale_boss"
    ? "pagoda-mechanic-box tier-finale"
    : "pagoda-mechanic-box"
  return (
    <div className={boxClass}>
      {floor.mechanicTitle ? (
        <div className="pagoda-mechanic-title">
          <strong>机制特征：</strong>{floor.mechanicTitle}
        </div>
      ) : null}
      {floor.tacticalHint ? (
        <div className="pagoda-mechanic-hint">
          <strong>破局构筑指引：</strong>{floor.tacticalHint}
        </div>
      ) : null}
    </div>
  )
}

function renderPassiveList(passives: readonly BattlePassive[]) {
  if (passives.length === 0) return null
  return (
    <div className="pagoda-passive-block">
      <span className="pagoda-passive-label">首领被动（{passives.length}）：</span>
      <ul className="pagoda-passive-list">
        {passives.map((passive) => (
          <li key={passive.id} className="pagoda-passive-line">
            {formatBattlePassive(passive)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * 三百重试炼塔与二十五阶道号面板（完全解耦，仅通过 onDispatch 派发 Owner 命令）。
 * 试炼塔采用元神出窍满状态模拟战斗，战败神识归窍、不伤肉身寿元、绝不触发终局身陨。
 */
export function PagodaPanel(props: PagodaPanelProps) {
  const { state, currentSeason, blocked = false, blockerReason = null, onDispatch } = props
  const config = queryPagodaConfig()
  const highestCleared = state?.highestClearedFloor ?? 0
  const hasPending = state?.pending !== null && state?.pending !== undefined
  const isDisabled = state === null || blocked || hasPending

  const [selectedFilter, setSelectedFilter] = useState<PagodaFilter>("nearby")
  const [showTitles, setShowTitles] = useState(false)

  const loadout = useMemo(
    () => queryPagodaLoadout(highestCleared, config),
    [config, highestCleared],
  )
  const filterCounts = useMemo(() => {
    let finale = 0
    let majorAndFinale = 0
    let boss = 0
    for (const floor of config.floors) {
      if (floor.isBoss) boss += 1
      if (floor.bossTier === "finale_boss") {
        finale += 1
        majorAndFinale += 1
      } else if (floor.bossTier === "major_boss") {
        majorAndFinale += 1
      }
    }
    return { finale, majorAndFinale, boss }
  }, [config.floors])
  const stageRanges = useMemo(
    () =>
      PAGODA_STAGES.map((stage) => ({
        stage,
        rangeLabel: computeStageRangeLabel(config.floors, stage),
      })),
    [config.floors],
  )
  const nearbyRange = useMemo(() => {
    const start = Math.max(1, highestCleared - 4)
    const end = Math.min(config.totalFloors, Math.max(20, highestCleared + 20))
    return { start, end }
  }, [config.totalFloors, highestCleared])

  const visibleFloors = useMemo(() => {
    switch (selectedFilter) {
      case "nearby":
        return config.floors.filter(
          (floor) => floor.floor >= nearbyRange.start && floor.floor <= nearbyRange.end,
        )
      case "finale":
        return config.floors.filter((floor) => floor.bossTier === "finale_boss")
      case "major":
        return config.floors.filter(
          (floor) => floor.bossTier === "major_boss" || floor.bossTier === "finale_boss",
        )
      case "boss":
        return config.floors.filter((floor) => floor.isBoss)
      case "all":
        return config.floors
      default:
        return config.floors.filter((floor) => floor.stage === selectedFilter)
    }
  }, [config.floors, nearbyRange, selectedFilter])

  const sweepPreview = useMemo(
    () => estimateSweepTotal(config.floors, highestCleared),
    [config.floors, highestCleared],
  )

  const lastSweepSeason = state?.lastSweepSeason ?? null
  const cooldownRemaining =
    lastSweepSeason === null
      ? 0
      : Math.max(0, config.sweepCooldownSeasons - (currentSeason - lastSweepSeason))
  const canSweep = !isDisabled && highestCleared >= 1 && cooldownRemaining === 0

  const nextFloor = highestCleared < config.totalFloors ? highestCleared + 1 : null
  const isAllCleared = nextFloor === null
  const spotlightFloor =
    config.floors.find((floor) => floor.floor === (nextFloor ?? config.totalFloors)) ??
    config.floors[0] ??
    null
  const spotlightPassives = spotlightFloor?.guardian.passives ?? []
  const spotlightWeaknesses = spotlightFloor
    ? getElementWeaknesses(spotlightFloor.guardian.stats)
    : []

  const clearedMilestones = MILESTONE_FLOORS.filter((floorNum) => highestCleared >= floorNum).length
  const firstTitleFloor = config.titles[0]?.requiredFloor ?? 5
  const activeTitleText = loadout.activeTitle
    ? `${loadout.activeTitle.name}（${loadout.activeTitle.requiredFloor}层）`
    : `尚未获封（通关第 ${firstTitleFloor} 层解锁）`

  return (
    <section className="panel pagoda-panel ui-scroll-panel" aria-label="试炼塔">
      <div className="panel-heading">
        <h2>三百重试炼塔</h2>
        <span className="section-number">元神出窍 · 模拟试炼 · 战败不陨</span>
      </div>

      <p className="muted pagoda-intro">
        元神出窍投影演武，哪怕模拟阵亡亦神识归窍、不伤肉身寿元、绝不触发终局身陨；每 5 层小首领、20 层大首领、100 层终局首领，首通可获灵石、修为、锻造灵材、法宝丹药及稀有灵兽契机。
      </p>

      {blockerReason ? (
        <p className="field-error pagoda-note-err">当前受限：{blockerReason}</p>
      ) : null}
      {hasPending ? (
        <p className="compact-meta pagoda-note-err">尚有未结算的元神模拟战报，请先完成战报结算。</p>
      ) : null}

      {spotlightFloor ? (
        <article
          className={`ui-hero-card${getHeroTierClass(spotlightFloor.bossTier)}`}
          aria-label={isAllCleared ? "绝巅镇守" : "下一目标层"}
        >
          <div className="loadout-slot-top">
            <strong>
              {isAllCleared ? "绝巅圆满 · " : "下一目标 · "}第 {spotlightFloor.floor} 层 ·{" "}
              {spotlightFloor.guardianName}
            </strong>
            <span className="meta-chip">{spotlightFloor.stageLabel}</span>
            {spotlightFloor.guardian.element ? (
              <span className={`elem-badge elem-${spotlightFloor.guardian.element}`}>
                {spotlightFloor.guardian.element}行
              </span>
            ) : null}
            {renderBossTierBadge(spotlightFloor.bossTier)}
            {spotlightFloor.firstClearRewards.unlockBeastId ? (
              <span className="req-chip is-met">
                首通灵兽：{spotlightFloor.firstClearRewards.unlockBeastId}
              </span>
            ) : null}
          </div>

          <p className="compact-meta muted">{spotlightFloor.description}</p>

          {spotlightWeaknesses.length > 0 ? (
            <div className="ui-filter-group" aria-label="守卫弱点">
              {spotlightWeaknesses.map((weakness) => (
                <span key={weakness.element} className="ui-weakness-chip">
                  弱{weakness.element} {weakness.value}
                </span>
              ))}
            </div>
          ) : null}

          {renderMechanicGuidance(spotlightFloor)}
          {renderPassiveList(spotlightPassives)}

          <div className="pagoda-stats-row">
            <span>气血 {spotlightFloor.guardian.stats.maxHp}</span>
            <span>物攻 {spotlightFloor.guardian.stats.physicalAttack}</span>
            <span>法攻 {spotlightFloor.guardian.stats.magicalAttack}</span>
            <span>物防 {spotlightFloor.guardian.stats.physicalDefense}</span>
            <span>法防 {spotlightFloor.guardian.stats.magicalDefense}</span>
            <span>速度 {spotlightFloor.guardian.stats.speed}</span>
          </div>

          <div className="pagoda-reward-line">
            {isAllCleared
              ? `重战/扫荡：灵石 ${spotlightFloor.sweepYield.stones} · 修为 ${spotlightFloor.sweepYield.exp} · 灵材 ${formatCurrencies(spotlightFloor.sweepYield.currencies)}`
              : `首通奖励：灵石 ${spotlightFloor.firstClearRewards.stones} · 修为 ${spotlightFloor.firstClearRewards.exp} · 灵材 ${formatCurrencies(spotlightFloor.firstClearRewards.currencies)} · 物品 ${formatFloorItems(spotlightFloor)}`}
          </div>

          <div className="pagoda-actions-row">
            <button
              type="button"
              className="primary-button compact-button"
              disabled={isDisabled}
              onClick={() =>
                onDispatch(issueCommand(pagodaChallenge, { floor: spotlightFloor.floor }))
              }
            >
              {isAllCleared
                ? `重战第 ${spotlightFloor.floor} 层`
                : `挑战第 ${spotlightFloor.floor} 层`}
              <Icon name="arrow" />
            </button>
            <button
              type="button"
              className="ghost-button compact-button"
              disabled={!canSweep}
              onClick={() => onDispatch(issueCommand(pagodaSweep, undefined))}
            >
              {cooldownRemaining > 0
                ? `扫荡冷却（剩 ${cooldownRemaining} 季）`
                : highestCleared < 1
                  ? "一键扫荡（需先通关）"
                  : `一键扫荡 1～${highestCleared} 层`}
            </button>
            <button
              type="button"
              className="ghost-button compact-button"
              onClick={() => setShowTitles((prev) => !prev)}
            >
              {showTitles
                ? "收起道号谱"
                : `道号谱（${loadout.unlockedTitles.length}/${config.titles.length}）`}
            </button>
          </div>
        </article>
      ) : null}

      <div className="pagoda-progress-card">
        <div className="loadout-slot-top">
          <strong>闯塔进度：{highestCleared} / {config.totalFloors} 层</strong>
          <div className="ui-level-pips" aria-label={`四大秘境首领里程碑 ${clearedMilestones}/4`}>
            {MILESTONE_FLOORS.map((floorNum) => (
              <span
                key={floorNum}
                className={`pip${highestCleared >= floorNum ? " is-filled" : ""}`}
                aria-hidden="true"
              />
            ))}
          </div>
          <span className="meta-chip">{activeTitleText}</span>
        </div>

        <progress
          className="ui-progress-track"
          aria-label="试炼塔通关进度"
          value={highestCleared}
          max={config.totalFloors}
        />

        <div className="pagoda-milestones" aria-label="稀有灵兽里程碑">
          {MILESTONE_FLOORS.map((floorNum) => {
            const beastId = PAGODA_BOSS_BEAST_UNLOCKS[floorNum] ?? ""
            const unlocked = highestCleared >= floorNum
            const floorDef = config.floors.find((f) => f.floor === floorNum)
            const element = floorDef?.guardian.element
            return (
              <div
                key={floorNum}
                className={`pagoda-milestone${unlocked ? " is-unlocked" : ""}`}
              >
                <span className={`req-chip ${unlocked ? "is-met" : "is-unmet"}`}>
                  {unlocked ? "已收服" : `${floorNum}层`}
                </span>
                {element ? (
                  <span className={`elem-badge elem-${element}`}>{element}</span>
                ) : null}
                <span>
                  {floorNum}层 {beastId}
                </span>
              </div>
            )
          })}
        </div>

        <dl className="fact-list compact-facts">
          <div>
            <dt>累计挑战</dt>
            <dd>{state?.totalChallenges ?? 0} 次</dd>
          </div>
          <div>
            <dt>扫荡收益预览</dt>
            <dd>
              {highestCleared > 0
                ? `灵石 ${sweepPreview.stones} · 修为 ${sweepPreview.exp} · ${formatCurrencies(sweepPreview.currencies)}`
                : "通关第 1 层后开启"}
            </dd>
          </div>
          {loadout.activeTitle ? (
            <div>
              <dt>道号加成</dt>
              <dd className="stat-val-pos">
                {loadout.activeTitle.modifiers.map(formatStatModifier).join(" · ")}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>

      {state?.lastResult ? (
        <div
          className={`pagoda-result-banner outcome-${state.lastResult.outcome}`}
        >
          <strong>
            最近战果：第 {state.lastResult.floor} 层 · {state.lastResult.guardianName}（
            {state.lastResult.outcome === "victory"
              ? state.lastResult.isFirstClear
                ? "首通告捷"
                : "重战得胜"
              : state.lastResult.outcome === "draw"
                ? "势均力敌"
                : "元神模拟阵亡"}
            ）
          </strong>
          {state.lastResult.outcome === "victory" ? (
            <div className="muted">
              灵石 +{state.lastResult.stonesGained} · 修为 +{state.lastResult.expGained} · 灵材：
              {formatCurrencies(state.lastResult.currencies)}
              {state.lastResult.items.length > 0
                ? ` · 获物：${state.lastResult.items.map((item) => `${item.itemId}×${item.amount}`).join("、")}`
                : ""}
              {state.lastResult.unlockedBeastId
                ? ` · 解锁稀有灵兽「${state.lastResult.unlockedBeastId}」`
                : ""}
              {state.lastResult.unlockedTitleId
                ? ` · 获封道号「${state.lastResult.unlockedTitleId}」`
                : ""}
            </div>
          ) : (
            <div className="muted">
              元神出窍投影演武，哪怕模拟阵亡亦神识归窍、不伤肉身寿元、绝不触发终局身陨；整备功法、抗性与护盾后可再战。
            </div>
          )}
        </div>
      ) : null}

      {showTitles ? (
        <div>
          <h3>{config.titles.length} 阶永久道号</h3>
          <div className="pagoda-titles-grid">
            {config.titles.map((title) => {
              const unlocked = highestCleared >= title.requiredFloor
              const isActive = loadout.activeTitle?.id === title.id
              return (
                <article
                  key={title.id}
                  className={`pagoda-title-card${isActive ? " is-active" : unlocked ? " is-unlocked" : " is-locked"}`}
                >
                  <div className="loadout-slot-top">
                    <strong>{title.name}</strong>
                    <span className={`req-chip ${unlocked ? "is-met" : "is-unmet"}`}>
                      {isActive ? "当前生效" : unlocked ? "已解锁" : `${title.requiredFloor}层`}
                    </span>
                  </div>
                  <p className="compact-meta muted">{title.description}</p>
                  <div className="pagoda-reward-line">
                    {title.modifiers.map(formatStatModifier).join(" · ")}
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      ) : null}

      <div className="ui-filter-bar" role="group" aria-label="试炼塔楼层筛选">
        <div className="ui-filter-group">
          <button
            type="button"
            className={`ui-filter-pill${selectedFilter === "nearby" ? " is-active" : ""}`}
            aria-pressed={selectedFilter === "nearby"}
            onClick={() => setSelectedFilter("nearby")}
          >
            当前进度
          </button>
          <button
            type="button"
            className={`ui-filter-pill${selectedFilter === "finale" ? " is-active" : ""}`}
            aria-pressed={selectedFilter === "finale"}
            onClick={() => setSelectedFilter("finale")}
          >
            百层终局({filterCounts.finale})
          </button>
          <button
            type="button"
            className={`ui-filter-pill${selectedFilter === "major" ? " is-active" : ""}`}
            aria-pressed={selectedFilter === "major"}
            onClick={() => setSelectedFilter("major")}
          >
            大首领({filterCounts.majorAndFinale})
          </button>
          <button
            type="button"
            className={`ui-filter-pill${selectedFilter === "boss" ? " is-active" : ""}`}
            aria-pressed={selectedFilter === "boss"}
            onClick={() => setSelectedFilter("boss")}
          >
            全部首领({filterCounts.boss})
          </button>
          {stageRanges.map(({ stage, rangeLabel }) => (
            <button
              key={stage}
              type="button"
              className={`ui-filter-pill${selectedFilter === stage ? " is-active" : ""}`}
              aria-pressed={selectedFilter === stage}
              onClick={() => setSelectedFilter(stage)}
            >
              {stage}境({rangeLabel})
            </button>
          ))}
          <button
            type="button"
            className={`ui-filter-pill${selectedFilter === "all" ? " is-active" : ""}`}
            aria-pressed={selectedFilter === "all"}
            onClick={() => setSelectedFilter("all")}
          >
            全部 {config.totalFloors} 层
          </button>
        </div>
        <span className="pagoda-filter-meta">
          {selectedFilter === "nearby"
            ? `展示第 ${nearbyRange.start}～${nearbyRange.end} 层（共 ${visibleFloors.length} 层）`
            : `共 ${visibleFloors.length} 层`}
        </span>
      </div>

      <div className="pagoda-floor-list">
        {visibleFloors.map((floor) => {
          const cleared = floor.floor <= highestCleared
          const unlockable = floor.floor === highestCleared + 1
          const locked = floor.floor > highestCleared + 1
          const passives = floor.guardian.passives ?? []
          const weaknesses = getElementWeaknesses(floor.guardian.stats)
          const cardClassName = [
            "pagoda-floor-card",
            getFloorCardTierClass(floor.bossTier),
            locked ? "pagoda-floor-locked" : "",
          ]
            .filter(Boolean)
            .join(" ")
          return (
            <article key={floor.floor} className={cardClassName}>
              <div className="loadout-slot-top">
                <div className="ui-filter-group">
                  <strong>
                    第 {floor.floor} 层 · {floor.guardianName}
                  </strong>
                  <span className="section-number">{floor.stageLabel}</span>
                  {floor.guardian.element ? (
                    <span className={`elem-badge elem-${floor.guardian.element}`}>
                      {floor.guardian.element}行
                    </span>
                  ) : null}
                  {weaknesses.map((weakness) => (
                    <span key={weakness.element} className="ui-weakness-chip">
                      弱{weakness.element} {weakness.value}
                    </span>
                  ))}
                  {renderBossTierBadge(floor.bossTier)}
                  {floor.firstClearRewards.unlockBeastId ? (
                    <span className="req-chip is-met">
                      首通灵兽：{floor.firstClearRewards.unlockBeastId}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className={
                    unlockable ? "primary-button compact-button" : "ghost-button compact-button"
                  }
                  disabled={isDisabled || locked}
                  onClick={() => onDispatch(issueCommand(pagodaChallenge, { floor: floor.floor }))}
                >
                  {cleared ? "重战" : unlockable ? "挑战" : "未解锁"}
                </button>
              </div>

              <p className="compact-meta muted">{floor.description}</p>

              {renderMechanicGuidance(floor)}

              <div className="pagoda-stats-row">
                <span>气血 {floor.guardian.stats.maxHp}</span>
                <span>物攻 {floor.guardian.stats.physicalAttack}</span>
                <span>法攻 {floor.guardian.stats.magicalAttack}</span>
                <span>物防 {floor.guardian.stats.physicalDefense}</span>
                <span>法防 {floor.guardian.stats.magicalDefense}</span>
                <span>速度 {floor.guardian.stats.speed}</span>
              </div>

              {renderPassiveList(passives)}

              <div className="pagoda-reward-line">
                首通：灵石 {floor.firstClearRewards.stones} · 修为 {floor.firstClearRewards.exp} ·
                灵材 {formatCurrencies(floor.firstClearRewards.currencies)} · 物品{" "}
                {formatFloorItems(floor)}
              </div>
              <div className="compact-meta muted">
                重战/扫荡：灵石 {floor.sweepYield.stones} · 修为 {floor.sweepYield.exp} · 灵材{" "}
                {formatCurrencies(floor.sweepYield.currencies)}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
