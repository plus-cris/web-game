import { useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { issueCommand } from "../../core/index.ts"
import type { Command } from "../../core/index.ts"
import type { BattleElement, BattleMove, ShieldSource, StatModifier } from "../../modules/battle/index.ts"
import {
  BATTLE_ELEMENT_LIST,
  computeBeastLoadout,
  computeNatalLoadout,
  computeSeasonalYield,
  NATAL_TREASURE_MAX_RANK,
  NATAL_TREASURE_RANK_LABELS,
  querySanctuaryConfig,
  SANCTUARY_FACILITY_IDS,
  SANCTUARY_FACILITY_MAX_LEVEL,
  sanctuaryCondenseNatal,
  sanctuaryDeployBeast,
  sanctuaryFeedBeast,
  sanctuaryTemperNatal,
  sanctuaryUnlockBeast,
  sanctuaryUpgradeFacility,
  SPIRIT_BEAST_MAX_LEVEL,
  SPIRIT_BEAST_STAGE_LABELS,
} from "../../modules/sanctuary/index.ts"
import type {
  NatalTreasureForm,
  SanctuaryFacilityLevelDefinition,
  SanctuaryResourceCost,
  SanctuarySeasonalCurrencyYield,
  SanctuarySeasonalItemYield,
  SanctuaryState,
} from "../../modules/sanctuary/index.ts"
import { formatStatModifier } from "../../app/presentation.ts"

export interface SanctuaryPanelProps {
  readonly state: SanctuaryState | null
  readonly realmIndex: number
  readonly stones: number
  readonly itemCounts: Readonly<Record<string, number>>
  readonly disabled?: boolean
  readonly onDispatch: <TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ) => void
}

type SanctuaryTabId = "facilities" | "beasts" | "natal"
type BeastOwnedFilter = "all" | "owned"
type NatalPreviewRank = 1 | 5 | 9

const SANCTUARY_TABS: readonly { readonly id: SanctuaryTabId; readonly label: string }[] = [
  { id: "facilities", label: "洞府设施" },
  { id: "beasts", label: "灵兽园" },
  { id: "natal", label: "本命法宝" },
]

const NATAL_PREVIEW_RANKS: readonly { readonly rank: NatalPreviewRank; readonly label: string }[] = [
  { rank: 1, label: "预览 1阶初凝" },
  { rank: 5, label: "预览 5阶化神·神通解锁" },
  { rank: 9, label: "预览 9阶先天道宝" },
]

const BEAST_STAGE_SHORT_LABELS: readonly string[] = ["幼生", "成长", "成熟", "化神真灵"]
const BEAST_STAGE_RANGES: readonly string[] = ["1-3", "4-6", "7-9", "10-12"]
const HARVEST_CYCLE_SEASONS = 4

function canAfford(
  cost: SanctuaryResourceCost,
  stones: number,
  itemCounts: Readonly<Record<string, number>>,
): boolean {
  if (stones < cost.stones) return false
  for (const mat of cost.materials) {
    if ((itemCounts[mat.itemId] ?? 0) < mat.count) return false
  }
  return true
}

function getElementFillClass(element: BattleElement): string {
  switch (element) {
    case "木":
      return "fill-jade"
    case "火":
      return "fill-cinnabar"
    case "土":
    case "金":
      return "fill-gold"
    case "水":
      return "fill-azure"
  }
}

function formatShields(shields: readonly ShieldSource[]): string {
  if (shields.length === 0) return "无"
  return shields
    .map((s) => `${s.id}（${s.amount}+${Math.round((s.maxHpRatio ?? 0) * 100)}%气血）`)
    .join("、")
}

function formatModifiers(modifiers: readonly StatModifier[]): string {
  if (modifiers.length === 0) return "无"
  return modifiers.map(formatStatModifier).join(" · ")
}

function formatItems(items: readonly SanctuarySeasonalItemYield[]): string {
  if (items.length === 0) return "无"
  return items.map((i) => `${i.itemId}×${i.count}`).join("、")
}

function formatCurrencies(currencies: readonly SanctuarySeasonalCurrencyYield[]): string {
  if (currencies.length === 0) return "无"
  return currencies.map((c) => `${c.currency}×${c.count}`).join("、")
}

function formatMoveSummary(move: BattleMove): string {
  const parts: string[] = [move.name]
  if (move.element) parts.push(`【${move.element}】`)
  parts.push(`耗气 ${move.qiCost}`, `冷却 ${move.cooldown}`)
  if (move.charge > 0) parts.push(`蓄力 ${move.charge}`)
  if (move.segments.length > 0) {
    const mult = move.segments.reduce((sum, s) => sum + s.multiplier, 0)
    parts.push(`${move.segments.length}段(×${mult.toFixed(2)})`)
  }
  if (move.styleTag) parts.push(move.styleTag)
  return parts.join(" · ")
}

function renderCostChips(
  cost: SanctuaryResourceCost,
  stones: number,
  itemCounts: Readonly<Record<string, number>>,
) {
  if (cost.stones <= 0 && cost.materials.length === 0) {
    return <span className="req-chip is-met">无消耗</span>
  }
  return (
    <div className="ui-filter-group">
      {cost.stones > 0 ? (
        <span className={`req-chip ${stones >= cost.stones ? "is-met" : "is-unmet"}`}>
          灵石 {stones}/{cost.stones}
        </span>
      ) : null}
      {cost.materials.map((mat) => {
        const owned = itemCounts[mat.itemId] ?? 0
        const met = owned >= mat.count
        return (
          <span key={mat.itemId} className={`req-chip ${met ? "is-met" : "is-unmet"}`}>
            {mat.itemId} {owned}/{mat.count}
          </span>
        )
      })}
    </div>
  )
}

function renderFacilityStats(
  currentDef: SanctuaryFacilityLevelDefinition | null,
  nextDef: SanctuaryFacilityLevelDefinition | null,
) {
  if (currentDef && nextDef) {
    const hasShields = currentDef.shields.length > 0 || nextDef.shields.length > 0
    const hasExp = currentDef.seasonalExp > 0 || nextDef.seasonalExp > 0
    const hasItems = currentDef.annualItems.length > 0 || nextDef.annualItems.length > 0
    const hasCurrencies = currentDef.annualCurrencies.length > 0 || nextDef.annualCurrencies.length > 0
    return (
      <dl className="fact-list compact-facts">
        <div>
          <dt>阶段进阶</dt>
          <dd>
            {currentDef.title} → <strong>{nextDef.title}</strong>
          </dd>
        </div>
        <div>
          <dt>常驻增益</dt>
          <dd>
            {formatModifiers(currentDef.modifiers)} → <span className="stat-val-pos">{formatModifiers(nextDef.modifiers)}</span>
          </dd>
        </div>
        {hasShields ? (
          <div>
            <dt>阵法护盾</dt>
            <dd>
              {formatShields(currentDef.shields)} → <span className="stat-val-pos">{formatShields(nextDef.shields)}</span>
            </dd>
          </div>
        ) : null}
        {hasExp ? (
          <div>
            <dt>每季修为</dt>
            <dd>
              +{currentDef.seasonalExp} → <span className="stat-val-pos">+{nextDef.seasonalExp}</span>
            </dd>
          </div>
        ) : null}
        {hasItems ? (
          <div>
            <dt>四季灵收</dt>
            <dd>
              {formatItems(currentDef.annualItems)} → <span className="stat-val-pos">{formatItems(nextDef.annualItems)}</span>
            </dd>
          </div>
        ) : null}
        {hasCurrencies ? (
          <div>
            <dt>四季丹器</dt>
            <dd>
              {formatCurrencies(currentDef.annualCurrencies)} → <span className="stat-val-pos">{formatCurrencies(nextDef.annualCurrencies)}</span>
            </dd>
          </div>
        ) : null}
      </dl>
    )
  }

  if (!currentDef && nextDef) {
    return (
      <dl className="fact-list compact-facts">
        <div>
          <dt>阶段进阶</dt>
          <dd>
            未建造 → <strong>{nextDef.title}</strong>
          </dd>
        </div>
        <div>
          <dt>建造增益</dt>
          <dd className="stat-val-pos">{formatModifiers(nextDef.modifiers)}</dd>
        </div>
        {nextDef.shields.length > 0 ? (
          <div>
            <dt>阵法护盾</dt>
            <dd className="stat-val-pos">{formatShields(nextDef.shields)}</dd>
          </div>
        ) : null}
        {nextDef.seasonalExp > 0 ? (
          <div>
            <dt>每季修为</dt>
            <dd className="stat-val-pos">+{nextDef.seasonalExp}</dd>
          </div>
        ) : null}
        {nextDef.annualItems.length > 0 ? (
          <div>
            <dt>四季灵收</dt>
            <dd className="stat-val-pos">{formatItems(nextDef.annualItems)}</dd>
          </div>
        ) : null}
        {nextDef.annualCurrencies.length > 0 ? (
          <div>
            <dt>四季丹器</dt>
            <dd className="stat-val-pos">{formatCurrencies(nextDef.annualCurrencies)}</dd>
          </div>
        ) : null}
      </dl>
    )
  }

  if (!currentDef) return null
  return (
    <dl className="fact-list compact-facts">
      <div>
        <dt>当前阶段</dt>
        <dd>{currentDef.title}</dd>
      </div>
      <div>
        <dt>常驻增益</dt>
        <dd>{formatModifiers(currentDef.modifiers)}</dd>
      </div>
      {currentDef.shields.length > 0 ? (
        <div>
          <dt>阵法护盾</dt>
          <dd>{formatShields(currentDef.shields)}</dd>
        </div>
      ) : null}
      {currentDef.seasonalExp > 0 ? (
        <div>
          <dt>每季修为</dt>
          <dd>+{currentDef.seasonalExp}</dd>
        </div>
      ) : null}
      {currentDef.annualItems.length > 0 ? (
        <div>
          <dt>四季灵收</dt>
          <dd>{formatItems(currentDef.annualItems)}</dd>
        </div>
      ) : null}
      {currentDef.annualCurrencies.length > 0 ? (
        <div>
          <dt>四季丹器</dt>
          <dd>{formatCurrencies(currentDef.annualCurrencies)}</dd>
        </div>
      ) : null}
    </dl>
  )
}

/**
 * 洞府 / 灵兽 / 本命法宝 解耦面板。
 * 仅接收只读状态快照与通用 Command 派发回调，不直接耦合 GameSession。
 */
export function SanctuaryPanel({
  state,
  realmIndex,
  stones,
  itemCounts,
  disabled = false,
  onDispatch,
}: SanctuaryPanelProps) {
  const config = querySanctuaryConfig()
  const [activeTab, setActiveTab] = useState<SanctuaryTabId>("facilities")
  const [selectedForm, setSelectedForm] = useState<NatalTreasureForm>(config.natalForms[0]!.form)
  const [selectedElement, setSelectedElement] = useState<BattleElement>("金")
  const [previewRank, setPreviewRank] = useState<NatalPreviewRank>(1)
  const [beastOwnedFilter, setBeastOwnedFilter] = useState<BeastOwnedFilter>("all")
  const [beastElementFilter, setBeastElementFilter] = useState<BattleElement | "全部">("全部")
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const prefix = useId()

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const count = SANCTUARY_TABS.length
    let nextIndex: number | null = null
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % count
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + count) % count
    else if (event.key === "Home") nextIndex = 0
    else if (event.key === "End") nextIndex = count - 1
    if (nextIndex === null) return
    event.preventDefault()
    const nextTab = SANCTUARY_TABS[nextIndex]!
    setActiveTab(nextTab.id)
    tabRefs.current[nextIndex]?.focus()
  }

  if (state === null) {
    return (
      <section className="panel sanctuary-panel ui-scroll-panel" aria-label="洞府">
        <h2>洞府</h2>
        <p className="muted">洞府尚未开辟，待初始化后方可经营灵田、驯养灵兽与凝练本命法宝。</p>
      </section>
    )
  }

  const nextSeason = state.seasonsCounter + 1
  const nextYield = computeSeasonalYield(state.facilities, nextSeason, config)
  const seasonsInCycle = state.seasonsCounter % HARVEST_CYCLE_SEASONS
  const seasonsUntilAnnual = HARVEST_CYCLE_SEASONS - seasonsInCycle
  const annualSeasonNumber = (Math.floor(state.seasonsCounter / HARVEST_CYCLE_SEASONS) + 1) * HARVEST_CYCLE_SEASONS
  const annualYield = computeSeasonalYield(state.facilities, annualSeasonNumber, config)

  const activeBeast = state.activeBeastId ? state.beasts[state.activeBeastId] ?? null : null
  const activeBeastDef = activeBeast
    ? config.beasts.find((b) => b.id === activeBeast.beastId) ?? null
    : null
  const ownedBeastCount = Object.keys(state.beasts).length

  const realmEligible = realmIndex >= config.natalMinRealmIndex
  const natal = state.natalTreasure
  const natalLoadout = natal ? computeNatalLoadout(natal, config) : null
  const natalFormDef = natal
    ? config.natalForms.find((f) => f.form === natal.form) ?? null
    : null
  const natalNextCost =
    natal && natal.rank < NATAL_TREASURE_MAX_RANK
      ? config.natalTemperCosts[natal.rank - 1] ?? null
      : null

  const filteredBeasts = config.beasts
    .filter((beast) => {
      if (beastOwnedFilter === "owned" && !state.beasts[beast.id]) return false
      if (beastElementFilter !== "全部" && beast.element !== beastElementFilter) return false
      return true
    })
    .sort((a, b) => {
      const aActive = a.id === state.activeBeastId ? 0 : 1
      const bActive = b.id === state.activeBeastId ? 0 : 1
      return aActive - bActive
    })

  const selectedElementDef = config.natalElements.find((e) => e.element === selectedElement) ?? null

  return (
    <section className="panel sanctuary-panel ui-scroll-panel" aria-label="洞府">
      <div className="sanctuary-header">
        <div>
          <h2>洞府仙居</h2>
          <p className="compact-meta muted">
            灵石 {stones} · 已历经 {state.seasonsCounter} 季 · 出战灵兽：
            {activeBeastDef ? activeBeastDef.name : "无"} · 本命法宝：
            {natal ? `${natal.name}（${NATAL_TREASURE_RANK_LABELS[natal.rank - 1]}）` : "未凝练"}
          </p>
        </div>
      </div>

      <div className="ui-hero-card" aria-label="洞府四季灵收总览">
        <div className="loadout-slot-top">
          <strong>洞府四季灵收总览</strong>
          <div className="ui-level-pips" aria-label={`四季灵收周期 ${seasonsInCycle}/${HARVEST_CYCLE_SEASONS}`}>
            {Array.from({ length: HARVEST_CYCLE_SEASONS }, (_, idx) => (
              <span
                key={idx}
                className={`pip${idx < seasonsInCycle ? " is-filled" : ""}`}
                aria-hidden="true"
              />
            ))}
          </div>
          <span className="meta-chip">
            {nextSeason % HARVEST_CYCLE_SEASONS === 0
              ? "距四季岁收还差 1 季（下季发放） · 随时间推进自动入库"
              : `距四季岁收还差 ${seasonsUntilAnnual} 季 · 随时间推进自动入库`}
          </span>
        </div>
        <dl className="fact-list compact-facts">
          <div>
            <dt>下季产出（第 {nextSeason} 季）</dt>
            <dd>
              修为 +{nextYield.exp}
              {nextYield.items.length > 0 ? ` · 材料：${formatItems(nextYield.items)}` : ""}
              {nextYield.currencies.length > 0 ? ` · 锻造：${formatCurrencies(nextYield.currencies)}` : ""}
            </dd>
          </div>
          <div>
            <dt>四季岁收（第 {annualSeasonNumber} 季）</dt>
            <dd>
              修为 +{annualYield.exp}
              {annualYield.items.length > 0 ? ` · 材料：${formatItems(annualYield.items)}` : " · 材料：无"}
              {annualYield.currencies.length > 0
                ? ` · 锻造：${formatCurrencies(annualYield.currencies)}`
                : " · 锻造：无"}
            </dd>
          </div>
        </dl>
      </div>

      <div className="inventory-tabs" role="tablist" aria-label="洞府页签">
        {SANCTUARY_TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[index] = el
            }}
            id={`${prefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            tabIndex={activeTab === tab.id ? 0 : -1}
            aria-selected={activeTab === tab.id}
            aria-controls={`${prefix}-panel-${tab.id}`}
            className={`inventory-tab${activeTab === tab.id ? " active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "facilities" ? (
        <div
          id={`${prefix}-panel-facilities`}
          role="tabpanel"
          aria-labelledby={`${prefix}-tab-facilities`}
          className="sanctuary-grid"
        >
          {SANCTUARY_FACILITY_IDS.map((facilityId) => {
            const def = config.facilities.find((f) => f.id === facilityId)!
            const level = state.facilities[facilityId]
            const currentDef = level > 0 ? def.levels[level - 1] ?? null : null
            const nextDef = level < SANCTUARY_FACILITY_MAX_LEVEL ? def.levels[level] ?? null : null
            const affordable = nextDef ? canAfford(nextDef.cost, stones, itemCounts) : false
            return (
              <article key={facilityId} className="sanctuary-card">
                <div className="loadout-slot-top">
                  <strong>{def.name}</strong>
                  <div
                    className="ui-level-pips"
                    aria-label={`${def.name}等级 ${level}/${SANCTUARY_FACILITY_MAX_LEVEL}`}
                  >
                    {Array.from({ length: SANCTUARY_FACILITY_MAX_LEVEL }, (_, idx) => (
                      <span
                        key={idx}
                        className={`pip${idx < level ? " is-filled" : ""}`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <span className="meta-chip">{level} / {SANCTUARY_FACILITY_MAX_LEVEL} 级</span>
                  <span className="meta-chip archetype-chip">{def.roleTag}</span>
                </div>
                <p className="compact-meta muted">{def.description}</p>
                {renderFacilityStats(currentDef, nextDef)}
                {nextDef ? (
                  <div className="sanctuary-upgrade-box">
                    <p className="compact-meta">{nextDef.description}</p>
                    {renderCostChips(nextDef.cost, stones, itemCounts)}
                    <button
                      type="button"
                      className="primary-button compact-button"
                      disabled={disabled || !affordable}
                      onClick={() =>
                        onDispatch(issueCommand(sanctuaryUpgradeFacility, { facilityId }))
                      }
                    >
                      {level === 0 ? "建造" : "升级至"} {nextDef.level} 级
                    </button>
                  </div>
                ) : (
                  <p className="compact-meta muted">已达洞府至境（五级圆满）。</p>
                )}
              </article>
            )
          })}
        </div>
      ) : null}

      {activeTab === "beasts" ? (
        <div
          id={`${prefix}-panel-beasts`}
          role="tabpanel"
          aria-labelledby={`${prefix}-tab-beasts`}
        >
          <div className="ui-filter-bar">
            <div className="ui-filter-group" role="group" aria-label="灵兽拥有筛选">
              <button
                type="button"
                className={`ui-filter-pill${beastOwnedFilter === "all" ? " is-active" : ""}`}
                onClick={() => setBeastOwnedFilter("all")}
              >
                全部（{config.beasts.length}）
              </button>
              <button
                type="button"
                className={`ui-filter-pill${beastOwnedFilter === "owned" ? " is-active" : ""}`}
                onClick={() => setBeastOwnedFilter("owned")}
              >
                已收服（{ownedBeastCount}）
              </button>
            </div>
            <div className="ui-filter-group" role="group" aria-label="灵兽五行筛选">
              <button
                type="button"
                className={`ui-filter-pill${beastElementFilter === "全部" ? " is-active" : ""}`}
                onClick={() => setBeastElementFilter("全部")}
              >
                全部五行
              </button>
              {BATTLE_ELEMENT_LIST.map((el) => (
                <button
                  key={el}
                  type="button"
                  className={`ui-filter-pill${beastElementFilter === el ? " is-active" : ""}`}
                  onClick={() => setBeastElementFilter(el)}
                >
                  <span className={`elem-badge elem-${el}`}>{el}</span>
                </button>
              ))}
            </div>
          </div>

          {filteredBeasts.length === 0 ? (
            <p className="compact-meta muted">当前筛选条件下暂无灵兽。</p>
          ) : (
            <div className="sanctuary-grid">
              {filteredBeasts.map((beast) => {
                const owned = state.beasts[beast.id] ?? null
                const isActive = state.activeBeastId === beast.id
                const loadout = owned
                  ? computeBeastLoadout(owned, beast)
                  : computeBeastLoadout({ beastId: beast.id, level: 1, stageIndex: 0 }, beast)
                const feedCost =
                  owned && owned.level < SPIRIT_BEAST_MAX_LEVEL
                    ? beast.feedCosts[owned.level - 1] ?? null
                    : null
                const canTame = canAfford(beast.tameCost, stones, itemCounts)
                const canFeed = feedCost ? canAfford(feedCost, stones, itemCounts) : false
                const currentLevel = owned ? owned.level : 0
                const evolutionPct = Math.round((currentLevel / SPIRIT_BEAST_MAX_LEVEL) * 100)
                const activeStageIdx = owned ? owned.stageIndex : -1
                return (
                  <article
                    key={beast.id}
                    className={`sanctuary-card${isActive ? " selected" : ""}`}
                  >
                    <div className="loadout-slot-top">
                      <strong>{beast.name}</strong>
                      <span className={`elem-badge elem-${beast.element}`}>{beast.element}行</span>
                      <span className="meta-chip archetype-chip">{beast.archetypeTag}</span>
                      {owned ? (
                        <span className="meta-chip">
                          {SPIRIT_BEAST_STAGE_LABELS[owned.stageIndex]} · {owned.level}级
                        </span>
                      ) : null}
                      {isActive ? <span className="status-chip">出战中</span> : null}
                    </div>
                    <p className="compact-meta muted">{beast.description}</p>

                    <div className="sanctuary-upgrade-box">
                      <div className="loadout-slot-top">
                        <span className="compact-meta">进化阶位（12级四阶）</span>
                        <span className="compact-meta muted">
                          {owned ? `${owned.level} / ${SPIRIT_BEAST_MAX_LEVEL} 级` : "尚未收服"}
                        </span>
                      </div>
                      <div
                        className="ui-progress-track"
                        role="progressbar"
                        aria-label={`${beast.name}进化进度`}
                        aria-valuenow={currentLevel}
                        aria-valuemin={0}
                        aria-valuemax={SPIRIT_BEAST_MAX_LEVEL}
                      >
                        <div
                          className={`ui-progress-fill ${getElementFillClass(beast.element)}`}
                          style={{ width: `${evolutionPct}%` }}
                        />
                      </div>
                      <div className="ui-filter-group">
                        {BEAST_STAGE_SHORT_LABELS.map((stageLabel, stageIdx) => (
                          <span
                            key={stageLabel}
                            className={`meta-chip${stageIdx <= activeStageIdx ? " req-chip is-met" : ""}`}
                          >
                            {stageLabel}({BEAST_STAGE_RANGES[stageIdx]})
                          </span>
                        ))}
                      </div>
                    </div>

                    <dl className="fact-list compact-facts">
                      <div>
                        <dt>{owned ? "当前加成" : "初阶加成"}</dt>
                        <dd>{formatModifiers(loadout.modifiers)}</dd>
                      </div>
                      <div>
                        <dt>护主灵盾</dt>
                        <dd>{formatShields(loadout.shields)}</dd>
                      </div>
                      <div>
                        <dt>专属神通</dt>
                        <dd>{formatMoveSummary(beast.move)}</dd>
                      </div>
                    </dl>
                    {owned ? (
                      <div className="sanctuary-upgrade-box">
                        {feedCost ? renderCostChips(feedCost, stones, itemCounts) : null}
                        <div className="compact-action-row">
                          <button
                            type="button"
                            className={
                              isActive ? "ghost-button compact-button" : "primary-button compact-button"
                            }
                            disabled={disabled}
                            onClick={() =>
                              onDispatch(
                                issueCommand(sanctuaryDeployBeast, {
                                  beastId: isActive ? null : beast.id,
                                }),
                              )
                            }
                          >
                            {isActive ? "召回灵兽" : "设为出战"}
                          </button>
                          {feedCost ? (
                            <button
                              type="button"
                              className="ghost-button compact-button"
                              disabled={disabled || !canFeed}
                              onClick={() =>
                                onDispatch(issueCommand(sanctuaryFeedBeast, { beastId: beast.id }))
                              }
                            >
                              喂养升级（{owned.level}→{owned.level + 1}）
                            </button>
                          ) : (
                            <span className="compact-meta muted">已达真灵巅峰</span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="sanctuary-upgrade-box">
                        {renderCostChips(beast.tameCost, stones, itemCounts)}
                        <button
                          type="button"
                          className="primary-button compact-button"
                          disabled={disabled || !canTame}
                          onClick={() =>
                            onDispatch(issueCommand(sanctuaryUnlockBeast, { beastId: beast.id }))
                          }
                        >
                          收服灵兽
                        </button>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </div>
      ) : null}

      {activeTab === "natal" ? (
        <div
          id={`${prefix}-panel-natal`}
          role="tabpanel"
          aria-labelledby={`${prefix}-tab-natal`}
        >
          {natal && natalLoadout ? (
            <article className="sanctuary-card">
              <div className="loadout-slot-top">
                <strong>{natalLoadout.label}</strong>
                <span className={`elem-badge elem-${natal.element}`}>{natal.element}行</span>
                <span className="meta-chip archetype-chip">{natal.form}</span>
              </div>

              <div className="sanctuary-upgrade-box">
                <div className="loadout-slot-top">
                  <span className="compact-meta">九阶品阶进度</span>
                  <div
                    className="ui-level-pips"
                    aria-label={`本命法宝品阶 ${natal.rank}/${NATAL_TREASURE_MAX_RANK}`}
                  >
                    {Array.from({ length: NATAL_TREASURE_MAX_RANK }, (_, idx) => (
                      <span
                        key={idx}
                        className={`pip${idx < natal.rank ? " is-filled" : ""}`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <span className="meta-chip">
                    {natal.rank} / {NATAL_TREASURE_MAX_RANK} 阶（{NATAL_TREASURE_RANK_LABELS[natal.rank - 1]}）
                  </span>
                </div>
                <div
                  className="ui-progress-track"
                  role="progressbar"
                  aria-label="本命法宝淬炼进度"
                  aria-valuenow={natal.rank}
                  aria-valuemin={1}
                  aria-valuemax={NATAL_TREASURE_MAX_RANK}
                >
                  <div
                    className="ui-progress-fill fill-gold"
                    style={{ width: `${Math.round((natal.rank / NATAL_TREASURE_MAX_RANK) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="ui-hero-card">
                <div className="loadout-slot-top">
                  <strong>本命神通</strong>
                  <span
                    className={`req-chip ${natalLoadout.ultimateUnlocked ? "is-met" : "is-unmet"}`}
                  >
                    {natalLoadout.ultimateUnlocked
                      ? "已解锁（五阶化神）"
                      : `需淬炼至 ${config.natalUltimateMinRank} 阶（化神）`}
                  </span>
                </div>
                {natalLoadout.ultimateUnlocked && natalLoadout.moves[0] ? (
                  <>
                    <p className="compact-meta">
                      <strong>{formatMoveSummary(natalLoadout.moves[0])}</strong>
                    </p>
                    {natalLoadout.moves[0].description ? (
                      <p className="compact-meta muted">{natalLoadout.moves[0].description}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="compact-meta muted">
                    距五阶化神尚差 {Math.max(0, config.natalUltimateMinRank - natal.rank)} 阶
                    {natalFormDef ? ` · 届时解锁：${formatMoveSummary(natalFormDef.ultimateMove)}` : ""}
                  </p>
                )}
              </div>

              <dl className="fact-list compact-facts">
                <div>
                  <dt>本命加成</dt>
                  <dd>{formatModifiers(natalLoadout.modifiers)}</dd>
                </div>
                <div>
                  <dt>本命护盾</dt>
                  <dd>{formatShields(natalLoadout.shields)}</dd>
                </div>
              </dl>

              {natalNextCost ? (
                <div className="sanctuary-upgrade-box">
                  <p className="compact-meta">
                    淬炼至 {natal.rank + 1} 阶（{NATAL_TREASURE_RANK_LABELS[natal.rank]}）
                  </p>
                  {renderCostChips(natalNextCost, stones, itemCounts)}
                  <button
                    type="button"
                    className="primary-button compact-button"
                    disabled={disabled || !canAfford(natalNextCost, stones, itemCounts)}
                    onClick={() => onDispatch(issueCommand(sanctuaryTemperNatal, undefined))}
                  >
                    淬炼升阶
                  </button>
                </div>
              ) : (
                <p className="compact-meta muted">本命法宝已臻九阶先天道宝巅峰。</p>
              )}
            </article>
          ) : (
            <article className="sanctuary-card">
              <h3>凝练本命法宝</h3>
              <p className="compact-meta muted">
                器型与五行一经凝练不可更改，五阶（化神）解锁本命神通。可先切换阶位预览比较终局成长。
              </p>

              <div className="ui-filter-bar">
                <div className="ui-filter-group" role="group" aria-label="选择本命五行">
                  {config.natalElements.map((elDef) => (
                    <button
                      key={elDef.element}
                      type="button"
                      className={`ui-filter-pill${selectedElement === elDef.element ? " is-active" : ""}`}
                      onClick={() => setSelectedElement(elDef.element)}
                    >
                      <span className={`elem-badge elem-${elDef.element}`}>{elDef.element}</span>
                      <span>{elDef.prefix}</span>
                    </button>
                  ))}
                </div>
                <div className="ui-filter-group" role="group" aria-label="阶位成长预览">
                  {NATAL_PREVIEW_RANKS.map((option) => (
                    <button
                      key={option.rank}
                      type="button"
                      className={`ui-filter-pill${previewRank === option.rank ? " is-active" : ""}`}
                      onClick={() => setPreviewRank(option.rank)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sanctuary-grid">
                {config.natalForms.map((formDef) => {
                  const preview = computeNatalLoadout(
                    {
                      form: formDef.form,
                      element: selectedElement,
                      name: `${selectedElementDef?.prefix ?? ""}${formDef.form}`,
                      rank: previewRank,
                    },
                    config,
                  )
                  const selected = selectedForm === formDef.form
                  return (
                    <div
                      key={formDef.form}
                      className={`sanctuary-card${selected ? " selected" : ""}`}
                    >
                      <div className="loadout-slot-top">
                        <strong>{formDef.title}</strong>
                        <span className={`elem-badge elem-${selectedElement}`}>
                          {selectedElement}行
                        </span>
                        <span className="meta-chip archetype-chip">{formDef.styleTag}</span>
                      </div>
                      <p className="compact-meta muted">{formDef.description}</p>
                      <dl className="fact-list compact-facts">
                        <div>
                          <dt>{previewRank}阶加成</dt>
                          <dd>{formatModifiers(preview.modifiers)}</dd>
                        </div>
                        <div>
                          <dt>{previewRank}阶护盾</dt>
                          <dd>{formatShields(preview.shields)}</dd>
                        </div>
                        <div>
                          <dt>
                            {preview.ultimateUnlocked ? "本命神通（已解锁）" : "五阶神通（待解锁）"}
                          </dt>
                          <dd className={preview.ultimateUnlocked ? "stat-val-pos" : "muted"}>
                            {formatMoveSummary(preview.moves[0] ?? formDef.ultimateMove)}
                          </dd>
                        </div>
                      </dl>
                      <button
                        type="button"
                        className={`${selected ? "primary-button" : "ghost-button"} compact-button`}
                        onClick={() => setSelectedForm(formDef.form)}
                      >
                        {selected ? "已选定" : "选定此器型"}
                      </button>
                    </div>
                  )
                })}
              </div>

              <div className="sanctuary-upgrade-box">
                <div className="ui-filter-group">
                  <span className={`req-chip ${realmEligible ? "is-met" : "is-unmet"}`}>
                    境界：{realmEligible ? "已达筑基" : "需筑基期及以上"}
                  </span>
                </div>
                {renderCostChips(config.natalCondenseCost, stones, itemCounts)}
                <button
                  type="button"
                  className="primary-button compact-button"
                  disabled={
                    disabled ||
                    !realmEligible ||
                    !canAfford(config.natalCondenseCost, stones, itemCounts)
                  }
                  onClick={() =>
                    onDispatch(
                      issueCommand(sanctuaryCondenseNatal, {
                        form: selectedForm,
                        element: selectedElement,
                      }),
                    )
                  }
                >
                  凝练「{selectedElementDef?.prefix ?? ""}{selectedForm}」
                </button>
              </div>
            </article>
          )}
        </div>
      ) : null}
    </section>
  )
}
