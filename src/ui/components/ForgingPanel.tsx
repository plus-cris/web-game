import { useMemo, useState } from "react"
import { issueCommand } from "../../core/index.ts"
import type { Command } from "../../core/index.ts"
import { formatStatModifier } from "../../app/presentation.ts"
import type { BattleElement } from "../../modules/battle/index.ts"
import {
  EQUIPMENT_SLOT_LABELS,
  EQUIPMENT_SLOTS,
  queryInventoryTable,
} from "../../modules/inventory/index.ts"
import type {
  EquipmentItemDefinition,
  EquipmentSlot,
  InventoryState,
  InventoryTableConfig,
} from "../../modules/inventory/index.ts"
import {
  AFFIX_TIER_LABELS,
  FORGING_CURRENCY_IDS,
  forgingCraft,
  forgingSalvageDuplicate,
  forgingToggleLock,
  MAX_TEMPER_LEVEL,
  queryAffixModifiers,
  queryForgingConfig,
  RARITY_SLOT_LIMITS,
  TEMPER_BONUS_PER_LEVEL,
} from "../../modules/forging/index.ts"
import type {
  DisplayEquipmentRarity,
  ForgingCurrencyId,
  ForgingLoadoutResult,
  ForgingState,
  RolledAffix,
} from "../../modules/forging/index.ts"

export interface ForgingPanelProps {
  readonly state: ForgingState
  readonly inventoryState: InventoryState
  readonly inventoryTable?: InventoryTableConfig
  readonly loadoutSummary: ForgingLoadoutResult
  readonly disabled: boolean
  readonly onDispatch: <TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ) => void
}

type ForgingFilterId = "all" | "equipped" | EquipmentSlot

const RESONANCE_ELEMENTS: readonly BattleElement[] = ["木", "火", "土", "金", "水"]

const FORGING_FILTERS: readonly { readonly id: ForgingFilterId; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "equipped", label: "已穿戴" },
  ...EQUIPMENT_SLOTS.map((slot) => ({ id: slot, label: EQUIPMENT_SLOT_LABELS[slot] })),
]

function formatYieldMap(yields: Readonly<Partial<Record<ForgingCurrencyId, number>>>): string {
  const parts: string[] = []
  for (const id of FORGING_CURRENCY_IDS) {
    const qty = yields[id]
    if (qty && qty > 0) parts.push(`${id}×${qty}`)
  }
  return parts.length > 0 ? parts.join(" · ") : "无"
}

function formatSingleRange(min: number, max: number): string {
  const isDecimal = !Number.isInteger(min) || !Number.isInteger(max)
  const fmt = (v: number) => (isDecimal ? `${Math.round(v * 1000) / 10}%` : `${v}`)
  return `[${fmt(min)} ~ ${fmt(max)}]`
}

function formatRarityLabel(rarity: DisplayEquipmentRarity, temperLevel: number): string {
  return temperLevel > 0 ? `${rarity} +${temperLevel}` : rarity
}

function computePerfectionPct(value: number, min: number, max: number): number {
  if (max <= min) return 100
  const raw = ((value - min) / (max - min)) * 100
  return Math.min(100, Math.max(0, Math.round(raw)))
}

function perfectionFillClass(pct: number): string {
  if (pct >= 85) return "fill-gold"
  if (pct >= 50) return "fill-jade"
  if (pct >= 25) return "fill-azure"
  return "fill-cinnabar"
}

/** 锻造工坊面板：纯受控展示与命令派发组件，不耦合 GameSession。 */
export function ForgingPanel({
  state,
  inventoryState,
  inventoryTable,
  loadoutSummary,
  disabled,
  onDispatch,
}: ForgingPanelProps) {
  const table = inventoryTable ?? queryInventoryTable()
  const config = queryForgingConfig()
  const counts = inventoryState.counts
  const equipped = inventoryState.equipped
  const equippedSet = useMemo(
    () => new Set(Object.values(equipped).filter((id): id is string => id !== null)),
    [equipped],
  )

  const ownedEquipments = useMemo(
    () =>
      table.items.filter(
        (item): item is EquipmentItemDefinition =>
          item.category === "equipment" && (counts[item.id] ?? 0) > 0,
      ),
    [table, counts],
  )

  const [filter, setFilter] = useState<ForgingFilterId>("all")
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const filterCounts = useMemo(() => {
    const result: Record<ForgingFilterId, number> = {
      all: ownedEquipments.length,
      equipped: 0,
      weapon: 0,
      armor: 0,
      accessory: 0,
    }
    for (const item of ownedEquipments) {
      result[item.slot] += 1
      if (equippedSet.has(item.id)) result.equipped += 1
    }
    return result
  }, [ownedEquipments, equippedSet])

  const filteredEquipments = useMemo(() => {
    switch (filter) {
      case "all":
        return ownedEquipments
      case "equipped":
        return ownedEquipments.filter((item) => equippedSet.has(item.id))
      case "weapon":
      case "armor":
      case "accessory":
        return ownedEquipments.filter((item) => item.slot === filter)
    }
  }, [ownedEquipments, filter, equippedSet])

  const spareSummary = useMemo(() => {
    const items: { readonly baseItemId: string; readonly count: number }[] = []
    const totalYields: Partial<Record<ForgingCurrencyId, number>> = {}
    let totalCount = 0
    for (const item of ownedEquipments) {
      const owned = counts[item.id] ?? 0
      const spare = Math.max(0, owned - (equippedSet.has(item.id) ? 1 : 0))
      if (spare <= 0) continue
      items.push({ baseItemId: item.id, count: spare })
      totalCount += spare
      const unitYield = config.salvageYields[item.realmTier]
      for (const id of FORGING_CURRENCY_IDS) {
        const gain = (unitYield[id] ?? 0) * spare
        if (gain > 0) totalYields[id] = (totalYields[id] ?? 0) + gain
      }
    }
    return { items, totalCount, totalYields }
  }, [ownedEquipments, counts, equippedSet, config.salvageYields])

  const resonanceTrackers = useMemo(() => {
    const elementTotals: Record<BattleElement, number> = {
      木: 0,
      火: 0,
      土: 0,
      金: 0,
      水: 0,
    }
    let ancientCount = 0
    for (const summary of loadoutSummary.slotSummaries) {
      if (summary.rarity === "古宝") ancientCount += 1
      for (const el of RESONANCE_ELEMENTS) {
        elementTotals[el] += summary.elementCounts[el] ?? 0
      }
    }
    const elementEntries = RESONANCE_ELEMENTS.map((el) => {
      const def = config.resonances.find((r) => r.kind === "element" && r.element === el)
      const required = def?.requiredCount ?? 3
      const current = elementTotals[el]
      return {
        element: el,
        label: def?.name ?? `${el}行共鸣`,
        current,
        required,
        active: current >= required,
        description: def?.description ?? `穿戴 ${el} 行词缀或异质兵器达到 ${required} 条后激活`,
      }
    })
    const ancientDef = config.resonances.find(
      (r) => r.kind === "rarity" && r.requiredRarity === "古宝",
    )
    const ancientRequired = ancientDef?.requiredCount ?? 3
    return {
      elements: elementEntries,
      ancient: {
        label: ancientDef?.name ?? "古宝共鸣",
        current: ancientCount,
        required: ancientRequired,
        active: ancientCount >= ancientRequired,
        description: ancientDef?.description ?? `三槽位均升华至古宝后激活`,
      },
    }
  }, [loadoutSummary.slotSummaries, config.resonances])

  const defaultCandidateId =
    filter === "all" || filter === "equipped"
      ? (equipped.weapon ?? equipped.armor ?? equipped.accessory ?? filteredEquipments[0]?.id ?? null)
      : (filteredEquipments.find((item) => equippedSet.has(item.id))?.id ?? filteredEquipments[0]?.id ?? null)

  const effectiveSelectedId =
    selectedId && filteredEquipments.some((item) => item.id === selectedId)
      ? selectedId
      : (defaultCandidateId && filteredEquipments.some((item) => item.id === defaultCandidateId)
          ? defaultCandidateId
          : (filteredEquipments[0]?.id ?? null))

  const selectedItem = effectiveSelectedId
    ? (ownedEquipments.find((item) => item.id === effectiveSelectedId) ?? null)
    : null
  const selectedImprint = selectedItem ? (state.imprints[selectedItem.id] ?? null) : null
  const selectedRarity: DisplayEquipmentRarity = selectedImprint ? selectedImprint.rarity : "凡器"
  const selectedTemper = selectedImprint?.temperLevel ?? 0
  const selectedOwnedCount = selectedItem ? (counts[selectedItem.id] ?? 0) : 0
  const selectedIsEquipped = selectedItem ? equippedSet.has(selectedItem.id) : false
  const selectedSpareCount = Math.max(0, selectedOwnedCount - (selectedIsEquipped ? 1 : 0))
  const selectedLimits = selectedImprint ? RARITY_SLOT_LIMITS[selectedImprint.rarity] : null

  const canAddAffix = Boolean(
    selectedImprint &&
      selectedLimits &&
      (selectedImprint.prefixes.length < selectedLimits.maxPrefixes ||
        selectedImprint.suffixes.length < selectedLimits.maxSuffixes),
  )
  const promoteCost =
    selectedImprint?.rarity === "灵器" ? 1 : selectedImprint?.rarity === "宝器" ? 2 : null
  const temperCost = selectedImprint && selectedImprint.temperLevel < MAX_TEMPER_LEVEL
    ? selectedImprint.temperLevel + 1
    : null
  const temperPctLabel = Math.round(selectedTemper * TEMPER_BONUS_PER_LEVEL * 100)

  const handleBatchSalvage = () => {
    for (const entry of spareSummary.items) {
      onDispatch(
        issueCommand(forgingSalvageDuplicate, {
          baseItemId: entry.baseItemId,
          count: entry.count,
        }),
      )
    }
  }

  const renderAffixList = (title: string, affixes: readonly RolledAffix[], maxCount: number) => {
    if (!selectedItem || !selectedImprint) return null
    return (
      <div className="forging-affix-group">
        <h3>
          {title}（{affixes.length} / {maxCount}）
        </h3>
        {affixes.length === 0 ? (
          <p className="muted">暂无{title}词条</p>
        ) : (
          <ul className="item-card-list">
            {affixes.map((affix) => {
              const isLocked = selectedImprint.lockedAffixUid === affix.uid
              const scaledMods = queryAffixModifiers(affix, selectedImprint.temperLevel)
              const lockCostReady = (state.currencies.锁词符 ?? 0) >= 1
              const primaryPct = computePerfectionPct(affix.value, affix.min, affix.max)
              const hasSecondary =
                affix.secondaryValue !== undefined &&
                affix.secondaryMin !== undefined &&
                affix.secondaryMax !== undefined
              const secondaryPct = hasSecondary
                ? computePerfectionPct(affix.secondaryValue!, affix.secondaryMin!, affix.secondaryMax!)
                : null
              return (
                <li
                  key={affix.uid}
                  className={`item-card ${isLocked ? "is-equipped" : ""}`}
                >
                  <div className="item-card-header">
                    <div className="item-title">
                      <strong>{affix.name}</strong>
                      <span className={`tier-badge tier-${affix.tier}`}>
                        T{affix.tier} {AFFIX_TIER_LABELS[affix.tier]}
                      </span>
                      {affix.element ? (
                        <span className={`elem-badge elem-${affix.element}`}>{affix.element}行</span>
                      ) : null}
                      {isLocked ? <span className="status-chip">已锁</span> : null}
                    </div>
                    <button
                      type="button"
                      className={isLocked ? "ghost-button compact-button" : "primary-button compact-button"}
                      disabled={disabled || (!isLocked && !lockCostReady)}
                      onClick={() =>
                        onDispatch(
                          issueCommand(forgingToggleLock, {
                            baseItemId: selectedItem.id,
                            affixUid: isLocked ? null : affix.uid,
                          }),
                        )
                      }
                    >
                      {isLocked ? "解锁" : "锁词 (锁词符×1)"}
                    </button>
                  </div>
                  <p className="item-meta">
                    {scaledMods.map((mod, index) => (
                      <span key={`${mod.stat}-${index}`}>
                        {index > 0 ? " / " : ""}
                        <span className={mod.value < 0 ? "stat-val-neg" : mod.value > 0 ? "stat-val-pos" : undefined}>
                          {formatStatModifier(mod)}
                        </span>
                      </span>
                    ))}
                    {" · "}范围 {formatSingleRange(affix.min, affix.max)}
                    {hasSecondary ? ` / ${formatSingleRange(affix.secondaryMin!, affix.secondaryMax!)}` : ""}
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "6px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
                      <span className="muted">主掷值完美度</span>
                      <span className={primaryPct >= 85 ? "stat-val-pos" : undefined}>{primaryPct}%</span>
                    </div>
                    <div
                      className="ui-progress-track"
                      role="progressbar"
                      aria-label={`${affix.name}主掷值完美度`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={primaryPct}
                    >
                      <div
                        className={`ui-progress-fill ${perfectionFillClass(primaryPct)}`}
                        style={{ width: `${primaryPct}%` }}
                      />
                    </div>
                    {secondaryPct !== null ? (
                      <>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
                          <span className="muted">副掷值完美度</span>
                          <span className={affix.secondaryValue !== undefined && affix.secondaryValue < 0 ? "stat-val-neg" : undefined}>
                            {secondaryPct}%
                          </span>
                        </div>
                        <div
                          className="ui-progress-track"
                          role="progressbar"
                          aria-label={`${affix.name}副掷值完美度`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={secondaryPct}
                        >
                          <div
                            className={`ui-progress-fill ${perfectionFillClass(secondaryPct)}`}
                            style={{ width: `${secondaryPct}%` }}
                          />
                        </div>
                      </>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    )
  }

  return (
    <section className="panel forging-panel ui-scroll-panel" aria-label="器炉锻造">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">百炼成器</p>
          <h1>锻造</h1>
        </div>
        <span className="section-number">
          锻造 {state.totalForges} · 拆解 {state.totalSalvages}
        </span>
      </div>

      <dl className="inventory-resources" aria-label="锻造通货">
        {FORGING_CURRENCY_IDS.map((id) => (
          <div key={id}>
            <dt>{id}</dt>
            <dd>{state.currencies[id] ?? 0}</dd>
          </div>
        ))}
      </dl>

      <section className="forging-resonances" aria-label="当前穿戴共鸣">
        <div className="item-card-header" style={{ width: "100%" }}>
          <h2>穿戴共鸣</h2>
          <div className="item-title">
            {loadoutSummary.resonanceLabels.length > 0 ? (
              loadoutSummary.resonanceLabels.map((label) => (
                <span key={label} className="status-chip">
                  {label}
                </span>
              ))
            ) : (
              <span className="muted">尚未激活共鸣（同五行词缀≥3，或三槽皆为古宝）</span>
            )}
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))",
            gap: "8px",
            width: "100%",
          }}
          aria-label="共鸣进度追踪"
        >
          {resonanceTrackers.elements.map((entry) => {
            const pct = Math.min(100, Math.round((entry.current / Math.max(1, entry.required)) * 100))
            return (
              <div key={entry.element} title={entry.description} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "4px" }}>
                  <span className={`elem-badge elem-${entry.element}`}>{entry.element}</span>
                  <span className={entry.active ? "req-chip is-met" : "meta-chip"}>
                    {entry.current}/{entry.required}
                  </span>
                </div>
                <div
                  className="ui-progress-track"
                  role="progressbar"
                  aria-label={`${entry.element}行共鸣进度`}
                  aria-valuemin={0}
                  aria-valuemax={entry.required}
                  aria-valuenow={Math.min(entry.current, entry.required)}
                >
                  <div
                    className={`ui-progress-fill ${entry.active ? "fill-jade" : "fill-azure"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )
          })}
          {(() => {
            const ancient = resonanceTrackers.ancient
            const pct = Math.min(100, Math.round((ancient.current / Math.max(1, ancient.required)) * 100))
            return (
              <div title={ancient.description} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "4px" }}>
                  <span className="rarity-badge rarity-古宝">古宝</span>
                  <span className={ancient.active ? "req-chip is-met" : "meta-chip"}>
                    {ancient.current}/{ancient.required}
                  </span>
                </div>
                <div
                  className="ui-progress-track"
                  role="progressbar"
                  aria-label="古宝共鸣进度"
                  aria-valuemin={0}
                  aria-valuemax={ancient.required}
                  aria-valuenow={Math.min(ancient.current, ancient.required)}
                >
                  <div
                    className={`ui-progress-fill ${ancient.active ? "fill-gold" : "fill-cinnabar"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )
          })()}
        </div>

        <div className="item-meta" style={{ display: "flex", flexWrap: "wrap", gap: "6px", width: "100%" }}>
          {loadoutSummary.slotSummaries.map((summary) => {
            const slotRarity: DisplayEquipmentRarity = summary.rarity ?? "凡器"
            return (
              <span key={summary.slot} className="meta-chip" style={{ gap: "4px" }}>
                {EQUIPMENT_SLOT_LABELS[summary.slot]}：
                {summary.baseItemId ? (
                  <>
                    <span>{summary.baseItemId}</span>
                    <span className={`rarity-badge rarity-${slotRarity}`}>
                      {formatRarityLabel(slotRarity, summary.temperLevel)}
                    </span>
                  </>
                ) : (
                  "空置"
                )}
              </span>
            )
          })}
        </div>
      </section>

      {ownedEquipments.length === 0 ? (
        <p className="muted">行囊中暂无可锻造装备，请先前往历练获取底材。</p>
      ) : (
        <>
          <div className="ui-filter-bar" aria-label="装备筛选与批量拆解">
            <div className="ui-filter-group" role="group" aria-label="槽位筛选">
              {FORGING_FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={filter === item.id}
                  className={`ui-filter-pill ${filter === item.id ? "is-active" : ""}`}
                  onClick={() => setFilter(item.id)}
                >
                  {item.label}（{filterCounts[item.id]}）
                </button>
              ))}
            </div>
            <button
              type="button"
              className="ghost-button compact-button"
              disabled={disabled || spareSummary.totalCount === 0}
              title={
                spareSummary.totalCount > 0
                  ? `保留已穿戴的 1 件，拆解全部富余 ×${spareSummary.totalCount}，预计获得：${formatYieldMap(spareSummary.totalYields)}`
                  : "当前无可拆解的富余装备（穿戴中的装备始终保留 1 件）"
              }
              onClick={handleBatchSalvage}
            >
              一键拆解全部富余（×{spareSummary.totalCount}）
            </button>
          </div>

          {filteredEquipments.length === 0 ? (
            <p className="muted">当前筛选条件下暂无装备底材。</p>
          ) : (
            <div className="forging-body">
              <div className="forging-selector" role="list" aria-label="选择装备底材">
                {filteredEquipments.map((item) => {
                  const imprint = state.imprints[item.id] ?? null
                  const rarity: DisplayEquipmentRarity = imprint ? imprint.rarity : "凡器"
                  const isSelected = selectedItem?.id === item.id
                  const isEquipped = equippedSet.has(item.id)
                  const owned = counts[item.id] ?? 0
                  const spare = Math.max(0, owned - (isEquipped ? 1 : 0))
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`loadout-slot-card ${isSelected ? "is-equipped" : ""}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <div className="loadout-slot-top">
                        <span className="meta-chip">{EQUIPMENT_SLOT_LABELS[item.slot]}</span>
                        <span className={`rarity-badge rarity-${rarity}`}>
                          {formatRarityLabel(rarity, imprint?.temperLevel ?? 0)}
                        </span>
                        {item.originTag ? (
                          <span className={`origin-badge origin-${item.originTag}`}>
                            {item.originTag}
                          </span>
                        ) : null}
                        {isEquipped ? <span className="status-chip">已穿</span> : null}
                      </div>
                      <strong className="loadout-slot-name">{item.name}</strong>
                      <small className="loadout-slot-sub">
                        持有 ×{owned} · {item.realmTier}阶{spare > 0 ? ` · 富余 ×${spare}` : ""}
                      </small>
                    </button>
                  )
                })}
              </div>

              {selectedItem ? (
                <div className="forging-workbench" aria-label="锻造操作台">
                  <div className="item-card-header">
                    <div className="item-title">
                      <h2>{selectedItem.name}</h2>
                      <span className="meta-chip">{EQUIPMENT_SLOT_LABELS[selectedItem.slot]}</span>
                      <span className={`rarity-badge rarity-${selectedRarity}`}>
                        {formatRarityLabel(selectedRarity, selectedTemper)}
                      </span>
                      {selectedItem.originTag ? (
                        <span className={`origin-badge origin-${selectedItem.originTag}`}>
                          {selectedItem.originTag}
                        </span>
                      ) : null}
                      <span className="meta-chip">{selectedItem.realmTier}阶</span>
                      {selectedItem.weaponElement ? (
                        <span className={`elem-badge elem-${selectedItem.weaponElement}`}>
                          异质·{selectedItem.weaponElement}
                        </span>
                      ) : null}
                    </div>
                    <div className="item-title">
                      <span className="muted">
                        持有 ×{selectedOwnedCount}（可拆解 ×{selectedSpareCount}）
                      </span>
                      <button
                        type="button"
                        className="ghost-button compact-button"
                        disabled={disabled || selectedSpareCount < 1}
                        onClick={() =>
                          onDispatch(
                            issueCommand(forgingSalvageDuplicate, { baseItemId: selectedItem.id, count: 1 }),
                          )
                        }
                      >
                        拆解富余×1（{formatYieldMap(config.salvageYields[selectedItem.realmTier])}）
                      </button>
                    </div>
                  </div>

                  <p className="item-desc">{selectedItem.description}</p>
                  {selectedItem.modifiers.length > 0 ? (
                    <p className="item-meta">
                      底材基础：{selectedItem.modifiers.map(formatStatModifier).join(" · ")}
                    </p>
                  ) : null}

                  <div className="ui-bench-zone" role="group" aria-label="阶位晋升">
                    <div className="item-card-header">
                      <strong>① 阶位晋升</strong>
                      <span className="muted">点灵（凡器→灵器 1前1后）· 升华（灵器→宝器→古宝 3前3后）</span>
                    </div>
                    <div className="compact-action-row">
                      <button
                        type="button"
                        className="primary-button compact-button"
                        disabled={disabled || selectedImprint !== null || (state.currencies.点灵石 ?? 0) < 1}
                        onClick={() =>
                          onDispatch(issueCommand(forgingCraft, { baseItemId: selectedItem.id, action: "点灵" }))
                        }
                      >
                        点灵（点灵石×1）
                      </button>
                      <button
                        type="button"
                        className="primary-button compact-button"
                        disabled={disabled || promoteCost === null || (state.currencies.天工玉 ?? 0) < promoteCost}
                        onClick={() =>
                          onDispatch(issueCommand(forgingCraft, { baseItemId: selectedItem.id, action: "升华" }))
                        }
                      >
                        升华{promoteCost !== null ? `（天工玉×${promoteCost}）` : "（已满）"}
                      </button>
                    </div>
                  </div>

                  <div className="ui-bench-zone" role="group" aria-label="词条塑形">
                    <div className="item-card-header">
                      <strong>② 词条塑形</strong>
                      <span className="muted">添词（补满空槽）· 重铸（重随未锁词条，锁定词条保留）</span>
                    </div>
                    <div className="compact-action-row">
                      <button
                        type="button"
                        className="ghost-button compact-button"
                        disabled={disabled || !canAddAffix || (state.currencies.崇高灵粹 ?? 0) < 1}
                        onClick={() =>
                          onDispatch(issueCommand(forgingCraft, { baseItemId: selectedItem.id, action: "添词" }))
                        }
                      >
                        添词（崇高灵粹×1）
                      </button>
                      <button
                        type="button"
                        className="ghost-button compact-button"
                        disabled={disabled || selectedImprint === null || (state.currencies.洗练砂 ?? 0) < 1}
                        onClick={() =>
                          onDispatch(issueCommand(forgingCraft, { baseItemId: selectedItem.id, action: "重铸" }))
                        }
                      >
                        重铸（洗练砂×1）
                      </button>
                    </div>
                  </div>

                  <div className="ui-bench-zone" role="group" aria-label="数值精铸">
                    <div className="item-card-header">
                      <strong>③ 数值精铸</strong>
                      <span className="muted">
                        神圣洗值（重掷段内数值）· 淬炼（+1～+{MAX_TEMPER_LEVEL}，每级词条 +3%
                        {selectedTemper > 0 ? `，当前 +${temperPctLabel}%` : ""}）
                      </span>
                    </div>
                    <div className="compact-action-row">
                      <button
                        type="button"
                        className="ghost-button compact-button"
                        disabled={disabled || selectedImprint === null || (state.currencies.崇高灵粹 ?? 0) < 1}
                        onClick={() =>
                          onDispatch(issueCommand(forgingCraft, { baseItemId: selectedItem.id, action: "神圣洗值" }))
                        }
                      >
                        神圣洗值（崇高灵粹×1）
                      </button>
                      <button
                        type="button"
                        className="ghost-button compact-button"
                        disabled={disabled || temperCost === null || (state.currencies.淬灵晶 ?? 0) < temperCost}
                        onClick={() =>
                          onDispatch(issueCommand(forgingCraft, { baseItemId: selectedItem.id, action: "淬炼" }))
                        }
                      >
                        淬炼{temperCost !== null ? `（淬灵晶×${temperCost}）` : `（+${MAX_TEMPER_LEVEL}满级）`}
                      </button>
                    </div>
                  </div>

                  {selectedImprint && selectedLimits ? (
                    <div className="forging-affixes">
                      {renderAffixList("前缀", selectedImprint.prefixes, selectedLimits.maxPrefixes)}
                      {renderAffixList("后缀", selectedImprint.suffixes, selectedLimits.maxSuffixes)}
                    </div>
                  ) : (
                    <p className="muted">此底材仍为凡器，点灵后将随机铭刻 1 前缀与 1 后缀。</p>
                  )}
                </div>
              ) : null}
            </div>
          )}
        </>
      )}
    </section>
  )
}
