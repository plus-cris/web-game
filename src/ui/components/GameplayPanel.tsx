import { useId, useMemo, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import type { BattleElement, BattleMove, BattlePassive, ShieldSource } from "../../modules/battle/index.ts"
import { queryTechniqueActiveStatus, queryMartialArts, queryTechniqueTable } from "../../modules/techniques/index.ts"
import {
  EQUIPMENT_ORIGIN_TAGS,
  EQUIPMENT_SLOTS,
  EQUIPMENT_SLOT_LABELS,
  queryInventoryTable,
} from "../../modules/inventory/index.ts"
import type {
  ConsumableItemDefinition,
  EquipmentItemDefinition,
  EquipmentOriginTag,
  EquipmentSlot,
  MaterialItemDefinition,
} from "../../modules/inventory/index.ts"
import {
  AFFIX_TIER_LABELS,
  queryAffixModifiers,
} from "../../modules/forging/index.ts"
import type {
  DisplayEquipmentRarity,
  ForgedEquipmentImprint,
} from "../../modules/forging/index.ts"
import {
  EXPLORATION_MONSTER_TIERS,
  queryExplorationConfig,
} from "../../modules/exploration/index.ts"
import type {
  CurrencyDropEntry,
  ExplorationMonsterTier,
} from "../../modules/exploration/index.ts"
import { queryPagodaConfig } from "../../modules/pagoda/index.ts"
import { formatStatModifier } from "../../app/presentation.ts"
import type { GameSession, SessionView } from "../session/GameSession.ts"
import { LogPanel } from "./LogPanel.tsx"
import { Icon } from "./Scenery.tsx"

const FIVE_ELEMENTS: readonly BattleElement[] = ["木", "火", "土", "金", "水"]

const ELEMENT_STAT_KEYS: readonly {
  readonly element: BattleElement
  readonly boostKey: "woodBoost" | "fireBoost" | "earthBoost" | "metalBoost" | "waterBoost"
  readonly resistKey: "woodResist" | "fireResist" | "earthResist" | "metalResist" | "waterResist"
}[] = [
  { element: "木", boostKey: "woodBoost", resistKey: "woodResist" },
  { element: "火", boostKey: "fireBoost", resistKey: "fireResist" },
  { element: "土", boostKey: "earthBoost", resistKey: "earthResist" },
  { element: "金", boostKey: "metalBoost", resistKey: "metalResist" },
  { element: "水", boostKey: "waterBoost", resistKey: "waterResist" },
]

function clampPercent(current: number, max: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(max) || max <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((current / max) * 100)))
}

function formatShieldList(shields: readonly ShieldSource[]): string {
  return shields.map((s) => `${s.id}(${s.amount}+${Math.round((s.maxHpRatio ?? 0) * 100)}%气血)`).join("、")
}

function formatEquipmentImplicit(item: EquipmentItemDefinition): string | null {
  const parts: string[] = []
  if (item.implicitModifiers?.length) {
    parts.push(...item.implicitModifiers.map(formatStatModifier))
  }
  if (item.implicitShields?.length) {
    parts.push(`护盾：${formatShieldList(item.implicitShields)}`)
  }
  if (parts.length === 0) return null
  return parts.join(" · ")
}

function formatArtEffects(art: BattleMove): string {
  const parts: string[] = [`耗气 ${art.qiCost}`, `冷却 ${art.cooldown}`]
  if (art.charge > 0) parts.push(`蓄力 ${art.charge}`)
  if (art.segments.length > 0) {
    const types = new Set(art.segments.map((s) => (s.type === "physical" ? "物理" : "法术")))
    const typeLabel = types.size === 2 ? "物法混伤" : [...types][0]!
    const totalMult = art.segments.reduce((sum, s) => sum + s.multiplier, 0)
    parts.push(`${art.segments.length}段${typeLabel}(×${totalMult.toFixed(2)})`)
  }
  for (const eff of art.selfEffects) {
    if (eff.type === "heal") parts.push(`回血 ${eff.flat}+${Math.round(eff.maxHpRatio * 100)}%`)
    else if (eff.type === "shield") parts.push(`护盾「${eff.source.id}」`)
    else parts.push(`自增益「${eff.buff.name}」`)
  }
  for (const eff of art.enemyEffects) {
    if (eff.type === "interrupt") parts.push(`打断 ${Math.round(eff.chance * 100)}%`)
    else parts.push(`减益「${eff.buff.name}」`)
  }
  return parts.join(" · ")
}

function formatRarityBadgeText(rarity: DisplayEquipmentRarity, temperLevel: number): string {
  return temperLevel > 0 ? `${rarity} +${temperLevel}` : rarity
}

const KNOWN_ORIGIN_CLASSES = new Set<string>(EQUIPMENT_ORIGIN_TAGS)

function resolveOriginBadgeClass(tag: string): string {
  if (KNOWN_ORIGIN_CLASSES.has(tag)) return `origin-badge origin-${tag}`
  if (tag.includes("东瀛") || tag.includes("百鬼")) return "origin-badge origin-东瀛神话"
  if (tag.includes("西方") || tag.includes("北欧") || tag.includes("希腊") || tag.includes("凯尔特")) {
    return "origin-badge origin-西方神话"
  }
  if (tag.includes("山海") || tag.includes("洪荒") || tag.includes("华夏")) {
    return "origin-badge origin-华夏神话"
  }
  if (tag.includes("秦") || tag.includes("古蜀") || tag.includes("历史") || tag.includes("敦煌")) {
    return "origin-badge origin-历史名器"
  }
  if (tag.includes("修真")) return "origin-badge origin-修真奇珍"
  return "origin-badge origin-generic"
}

function getMonsterTierLabel(tier: ExplorationMonsterTier): string {
  switch (tier) {
    case "normal":
      return "普通妖兽"
    case "elite":
      return "精英异种"
    case "mythic_boss":
      return "神话领主"
  }
}

function formatBattlePassiveBrief(passive: BattlePassive): string {
  switch (passive.trigger) {
    case "on_opponent_action": {
      const notes: string[] = []
      if (passive.scaleWithTargetResist) notes.push("受属抗缩放")
      if (passive.unshieldedMultiplier !== undefined) notes.push(`无盾×${passive.unshieldedMultiplier}`)
      const suffix = notes.length > 0 ? `；${notes.join("，")}` : ""
      return `${passive.name}：对手每次行动受 ${passive.fixedDamage} 点${passive.element}伤${suffix}`
    }
    case "on_self_action": {
      if (passive.description) return `${passive.name}：${passive.description}`
      const conds: string[] = []
      if (passive.hpBelowRatio !== undefined) conds.push(`气血≤${Math.round(passive.hpBelowRatio * 100)}%`)
      if (passive.everyActions !== undefined && passive.everyActions > 1) conds.push(`每${passive.everyActions}动`)
      if (passive.maxTriggers !== undefined) conds.push(`限${passive.maxTriggers}次`)
      const effects: string[] = []
      if (passive.selfHealRatio !== undefined && passive.selfHealRatio > 0) {
        effects.push(`回春${Math.round(passive.selfHealRatio * 100)}%`)
      }
      if (passive.selfShield) effects.push("护盾")
      if (passive.selfBuff) effects.push(`增益「${passive.selfBuff.name}」`)
      return `${passive.name}：${conds.join("，") || "自身行动"} → ${effects.join("、") || "触发被动"}`
    }
  }
}

function formatCurrencyDropPreview(drops: readonly CurrencyDropEntry[]): string {
  return drops
    .map((entry) => {
      const pct = Math.round(entry.chance * 100)
      const range = entry.min === entry.max ? `${entry.min}` : `${entry.min}-${entry.max}`
      return `${entry.currencyId} ${pct}%(${range})`
    })
    .join(" · ")
}

function formatLootCurrencies(currencies: Readonly<Record<string, number>> | undefined): string {
  if (!currencies) return ""
  return Object.entries(currencies)
    .filter(([, amount]) => amount > 0)
    .map(([id, amount]) => `${id}×${amount}`)
    .join("、")
}

interface DropSourceInfo {
  readonly kind: "exploration" | "pagoda"
  readonly label: string
  readonly isSignature: boolean
  readonly searchText: string
}

function buildCompendiumSourceIndex(): ReadonlyMap<string, readonly DropSourceInfo[]> {
  const map = new Map<string, DropSourceInfo[]>()
  const addSource = (id: string, info: DropSourceInfo) => {
    const existing = map.get(id)
    if (existing) {
      if (!existing.some((item) => item.label === info.label)) {
        existing.push(info)
      }
    } else {
      map.set(id, [info])
    }
  }

  const exploration = queryExplorationConfig()
  const zoneNameById = new Map(exploration.zones.map((zone) => [zone.id, zone.name]))
  for (const monster of exploration.monsters) {
    const zoneName = zoneNameById.get(monster.zoneId) ?? monster.zoneId
    const sigSet = new Set(monster.signatureDrops ?? [])
    const tierSuffix = monster.tier === "mythic_boss" ? "〔领主〕" : monster.tier === "elite" ? "〔精英〕" : ""
    for (const drop of monster.equipmentDrops.pool) {
      const isSignature = sigSet.has(drop.itemId)
      addSource(drop.itemId, {
        kind: "exploration",
        label: `${zoneName}·${monster.name}${tierSuffix}${isSignature ? " ★追梦" : ""}`,
        isSignature,
        searchText: `${zoneName} ${monster.name} ${monster.originTag ?? ""}`,
      })
    }
    for (const drop of monster.techniqueDrops.pool) {
      const isSignature = sigSet.has(drop.id)
      addSource(drop.id, {
        kind: "exploration",
        label: `${zoneName}·${monster.name}${tierSuffix}${isSignature ? " ★追梦" : ""}`,
        isSignature,
        searchText: `${zoneName} ${monster.name} ${monster.originTag ?? ""}`,
      })
    }
  }

  const pagoda = queryPagodaConfig()
  for (const floor of pagoda.floors) {
    for (const reward of floor.firstClearRewards.items) {
      addSource(reward.itemId, {
        kind: "pagoda",
        label: `试炼塔 F${floor.floor}·${floor.guardianName}（首通）`,
        isSignature: floor.bossTier === "finale_boss" || floor.bossTier === "major_boss",
        searchText: `试炼塔 第${floor.floor}层 ${floor.guardianName}`,
      })
    }
  }

  for (const list of map.values()) {
    list.sort((a, b) => {
      const score = (s: DropSourceInfo) => (s.isSignature ? 0 : 1) * 2 + (s.kind === "pagoda" ? 0 : 1)
      return score(a) - score(b) || a.label.localeCompare(b.label)
    })
  }
  return map
}

type CompendiumCategory = "all" | "equipment" | "technique" | "art"

const COMPENDIUM_CATEGORIES: readonly { readonly id: CompendiumCategory; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "equipment", label: "神兵底材" },
  { id: "technique", label: "心法神功" },
  { id: "art", label: "绝学武技" },
]

function CompendiumSourcesRow({ sources }: { readonly sources: readonly DropSourceInfo[] }) {
  if (sources.length === 0) return null
  const preview = sources.slice(0, 4)
  const extraCount = sources.length - preview.length
  return (
    <div className="compendium-sources" title={sources.map((s) => s.label).join("；")}>
      <span className="compendium-sources-label">掉落来源：</span>
      {preview.map((src) => (
        <span
          key={src.label}
          className={`source-chip${src.kind === "pagoda" ? " is-pagoda" : src.isSignature ? " is-signature" : ""}`}
        >
          {src.label}
        </span>
      ))}
      {extraCount > 0 ? <span className="meta-chip">等 {sources.length} 处</span> : null}
    </div>
  )
}

function CompendiumTab({
  counts,
  equipped,
  imprintIds,
  knownTechniqueIds,
  knownArtIds,
}: {
  readonly counts: Readonly<Record<string, number>>
  readonly equipped: Readonly<Record<EquipmentSlot, string | null>>
  readonly imprintIds: ReadonlySet<string>
  readonly knownTechniqueIds: ReadonlySet<string>
  readonly knownArtIds: ReadonlySet<string>
}) {
  const [category, setCategory] = useState<CompendiumCategory>("all")
  const [originFilter, setOriginFilter] = useState<"all" | EquipmentOriginTag>("all")
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [query, setQuery] = useState("")

  const invTable = queryInventoryTable()
  const techTable = queryTechniqueTable()
  const artTable = queryMartialArts()
  const sourceIndex = useMemo(() => buildCompendiumSourceIndex(), [])

  const equipments = useMemo(
    () =>
      invTable.items.filter(
        (item): item is EquipmentItemDefinition => item.category === "equipment",
      ),
    [invTable.items],
  )
  const ownedEquipSet = useMemo(() => {
    const set = new Set<string>()
    for (const item of equipments) {
      if ((counts[item.id] ?? 0) > 0 || equipped[item.slot] === item.id || imprintIds.has(item.id)) {
        set.add(item.id)
      }
    }
    return set
  }, [equipments, counts, equipped, imprintIds])

  const ownedTechCount = useMemo(
    () => techTable.techniques.filter((t) => knownTechniqueIds.has(t.id)).length,
    [techTable.techniques, knownTechniqueIds],
  )
  const ownedArtCount = useMemo(
    () => artTable.filter((a) => knownArtIds.has(a.id)).length,
    [artTable, knownArtIds],
  )

  const trimmedQuery = query.trim().toLowerCase()

  const filteredEquipments = useMemo(() => {
    if (category !== "all" && category !== "equipment") return []
    return equipments.filter((item) => {
      if (originFilter !== "all" && item.originTag !== originFilter) return false
      const collected = ownedEquipSet.has(item.id)
      if (onlyMissing && collected) return false
      if (!trimmedQuery) return true
      const sources = sourceIndex.get(item.id) ?? []
      return (
        item.name.toLowerCase().includes(trimmedQuery)
        || item.id.toLowerCase().includes(trimmedQuery)
        || item.description.toLowerCase().includes(trimmedQuery)
        || (item.originTag ?? "").toLowerCase().includes(trimmedQuery)
        || (item.weaponType ?? "").toLowerCase().includes(trimmedQuery)
        || (item.baseArchetype ?? "").toLowerCase().includes(trimmedQuery)
        || sources.some((s) => s.searchText.toLowerCase().includes(trimmedQuery))
      )
    })
  }, [category, equipments, originFilter, onlyMissing, ownedEquipSet, trimmedQuery, sourceIndex])

  const filteredTechniques = useMemo(() => {
    if (category !== "all" && category !== "technique") return []
    if (originFilter !== "all") return []
    return techTable.techniques.filter((tech) => {
      const collected = knownTechniqueIds.has(tech.id)
      if (onlyMissing && collected) return false
      if (!trimmedQuery) return true
      const sources = sourceIndex.get(tech.id) ?? []
      return (
        tech.name.toLowerCase().includes(trimmedQuery)
        || tech.id.toLowerCase().includes(trimmedQuery)
        || (tech.description ?? "").toLowerCase().includes(trimmedQuery)
        || tech.element.toLowerCase().includes(trimmedQuery)
        || tech.grade.toLowerCase().includes(trimmedQuery)
        || (tech.specialty ?? "").toLowerCase().includes(trimmedQuery)
        || sources.some((s) => s.searchText.toLowerCase().includes(trimmedQuery))
      )
    })
  }, [category, originFilter, techTable.techniques, knownTechniqueIds, onlyMissing, trimmedQuery, sourceIndex])

  const filteredArts = useMemo(() => {
    if (category !== "all" && category !== "art") return []
    if (originFilter !== "all") return []
    return artTable.filter((art) => {
      const collected = knownArtIds.has(art.id)
      if (onlyMissing && collected) return false
      if (!trimmedQuery) return true
      const sources = sourceIndex.get(art.id) ?? []
      return (
        art.name.toLowerCase().includes(trimmedQuery)
        || art.id.toLowerCase().includes(trimmedQuery)
        || (art.description ?? "").toLowerCase().includes(trimmedQuery)
        || (art.element ?? "").toLowerCase().includes(trimmedQuery)
        || (art.weaponType ?? "").toLowerCase().includes(trimmedQuery)
        || (art.styleTag ?? "").toLowerCase().includes(trimmedQuery)
        || sources.some((s) => s.searchText.toLowerCase().includes(trimmedQuery))
      )
    })
  }, [category, originFilter, artTable, knownArtIds, onlyMissing, trimmedQuery, sourceIndex])

  const totalShown = filteredEquipments.length + filteredTechniques.length + filteredArts.length

  return (
    <div className="compendium-view" aria-label="万象藏宝图鉴">
      <div className="compendium-header">
        <h2>万象藏宝图鉴</h2>
        <span className="section-number">
          神兵底材 {ownedEquipSet.size}/{equipments.length} · 心法神功 {ownedTechCount}/{techTable.techniques.length} · 绝学武技 {ownedArtCount}/{artTable.length}
        </span>
      </div>

      <div className="compendium-stats-grid" aria-label="图鉴收集进度">
        <div className="compendium-stat-card">
          <div className="compendium-stat-top">
            <span>神兵底材</span>
            <strong>{ownedEquipSet.size}/{equipments.length}</strong>
          </div>
          <progress
            className="ui-progress-track"
            aria-label="神兵底材收集进度"
            value={ownedEquipSet.size}
            max={equipments.length}
          />
        </div>
        <div className="compendium-stat-card">
          <div className="compendium-stat-top">
            <span>心法神功</span>
            <strong>{ownedTechCount}/{techTable.techniques.length}</strong>
          </div>
          <progress
            className="ui-progress-track"
            aria-label="心法神功收集进度"
            value={ownedTechCount}
            max={techTable.techniques.length}
          />
        </div>
        <div className="compendium-stat-card">
          <div className="compendium-stat-top">
            <span>绝学武技</span>
            <strong>{ownedArtCount}/{artTable.length}</strong>
          </div>
          <progress
            className="ui-progress-track"
            aria-label="绝学武技收集进度"
            value={ownedArtCount}
            max={artTable.length}
          />
        </div>
      </div>

      <div className="compendium-filter-stack">
        <div className="ui-filter-bar" role="group" aria-label="图鉴分类与筛选">
          <div className="ui-filter-group">
            {COMPENDIUM_CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`ui-filter-pill${category === item.id ? " is-active" : ""}`}
                aria-pressed={category === item.id}
                onClick={() => setCategory(item.id)}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className={`ui-filter-pill${onlyMissing ? " is-active" : ""}`}
              aria-pressed={onlyMissing}
              onClick={() => setOnlyMissing((prev) => !prev)}
            >
              仅看未收集
            </button>
          </div>
          <input
            type="search"
            className="ui-search-input"
            aria-label="搜索图鉴"
            placeholder="搜索名器、神话、心法或掉落来源…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="ui-filter-bar" role="group" aria-label="图鉴谱系筛选">
          <div className="ui-filter-group">
            {(["all", ...EQUIPMENT_ORIGIN_TAGS] as const).map((tag) => (
              <button
                key={tag}
                type="button"
                className={`ui-filter-pill${originFilter === tag ? " is-active" : ""}`}
                aria-pressed={originFilter === tag}
                onClick={() => setOriginFilter(tag)}
              >
                {tag === "all" ? "全部谱系" : tag}
              </button>
            ))}
          </div>
          <span className="pagoda-filter-meta">匹配 {totalShown} 条</span>
        </div>
      </div>

      {originFilter !== "all" && (category === "technique" || category === "art") ? (
        <p className="muted">心法与武技不按装备神话谱系划分，请切回「全部谱系」查看。</p>
      ) : null}

      {totalShown === 0 ? (
        <p className="muted">当前筛选条件下暂无图鉴条目。</p>
      ) : (
        <ul className="compendium-list" aria-label="图鉴条目列表">
          {filteredEquipments.map((item) => {
            const collected = ownedEquipSet.has(item.id)
            const implicitText = formatEquipmentImplicit(item)
            const sources = sourceIndex.get(item.id) ?? []
            return (
              <li
                key={`eq-${item.id}`}
                className={`compendium-card ${collected ? "is-collected" : "is-missing"}`}
              >
                <div className="item-card-header">
                  <div className="item-title">
                    <strong>{item.name}</strong>
                    {item.originTag ? (
                      <span className={`origin-badge origin-${item.originTag}`}>{item.originTag}</span>
                    ) : null}
                    <span className="meta-chip">{EQUIPMENT_SLOT_LABELS[item.slot]}</span>
                    {item.weaponType ? (
                      <span className="meta-chip weapon-chip">
                        {item.weaponElement ? `${item.weaponType}·${item.weaponElement}` : item.weaponType}
                      </span>
                    ) : null}
                    <span className="meta-chip">掉落·{item.realmTier}</span>
                  </div>
                  <span className={`req-chip ${collected ? "is-met" : "is-unmet"}`}>
                    {collected ? "已收集" : "未收集"}
                  </span>
                </div>
                <p className="item-desc">{item.description}</p>
                {implicitText ? (
                  <p className="implicit-meta">固有【{item.implicitLabel ?? "底材"}】：{implicitText}</p>
                ) : null}
                <p className="item-meta">
                  基础：{item.modifiers.map(formatStatModifier).join(" · ")}
                  {item.shields?.length ? ` · 护盾：${formatShieldList(item.shields)}` : ""}
                </p>
                <CompendiumSourcesRow sources={sources} />
              </li>
            )
          })}

          {filteredTechniques.map((tech) => {
            const collected = knownTechniqueIds.has(tech.id)
            const sources = sourceIndex.get(tech.id) ?? []
            const isMythicCap = (tech.artCapacity ?? 0) >= 9
            return (
              <li
                key={`tech-${tech.id}`}
                className={`compendium-card ${collected ? "is-collected" : "is-missing"}`}
              >
                <div className="item-card-header">
                  <div className="item-title">
                    <strong>{tech.name}</strong>
                    <span className={`grade-badge grade-${tech.grade}`}>{tech.grade}</span>
                    <span className={`elem-badge elem-${tech.element}`}>{tech.element}行</span>
                    <span className={`meta-chip${isMythicCap ? " art-cap-mythic" : ""}`}>
                      {tech.artCapacity ?? 0}武技位
                    </span>
                    {tech.specialty ? <span className="meta-chip">{tech.specialty}</span> : null}
                  </div>
                  <span className={`req-chip ${collected ? "is-met" : "is-unmet"}`}>
                    {collected ? "已收集" : "未收集"}
                  </span>
                </div>
                <p className="item-desc">{tech.description}</p>
                <p className="item-meta">
                  修炼 +{Math.round(tech.cultivationSpeedBonusBps / 100)}% · 速度上限 {Math.round(tech.baseSpeedCapBps / 100)}%
                  {(tech.battleModifiers ?? []).length > 0 ? ` · ${tech.battleModifiers!.map(formatStatModifier).join(" / ")}` : ""}
                  {tech.passiveShields?.length ? ` · 被动盾：${formatShieldList(tech.passiveShields)}` : ""}
                  {tech.activeSkill ? ` · 主动「${tech.activeSkill.buff.name}」` : ""}
                </p>
                <CompendiumSourcesRow sources={sources} />
              </li>
            )
          })}

          {filteredArts.map((art) => {
            const collected = knownArtIds.has(art.id)
            const sources = sourceIndex.get(art.id) ?? []
            return (
              <li
                key={`art-${art.id}`}
                className={`compendium-card ${collected ? "is-collected" : "is-missing"}`}
              >
                <div className="item-card-header">
                  <div className="item-title">
                    <strong>{art.name}</strong>
                    {art.weaponType ? (
                      <span className="meta-chip weapon-chip">无属性 · {art.weaponType}</span>
                    ) : null}
                    {art.element ? (
                      <span className={`elem-badge elem-${art.element}`}>{art.element}属性</span>
                    ) : null}
                    {art.styleTag ? <span className="meta-chip">{art.styleTag}</span> : null}
                  </div>
                  <span className={`req-chip ${collected ? "is-met" : "is-unmet"}`}>
                    {collected ? "已收集" : "未收集"}
                  </span>
                </div>
                {art.description ? <p className="item-desc">{art.description}</p> : null}
                <p className="item-meta">{formatArtEffects(art)}</p>
                <CompendiumSourcesRow sources={sources} />
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function ForgedAffixSummary({ imprint }: { readonly imprint: ForgedEquipmentImprint | null }) {
  if (!imprint) return null
  const allAffixes = [...imprint.prefixes, ...imprint.suffixes]
  if (allAffixes.length === 0) return null
  return (
    <div className="implicit-meta" aria-label="锻造词缀">
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 6px", alignItems: "center" }}>
        {allAffixes.map((affix) => {
          const isLocked = imprint.lockedAffixUid === affix.uid
          const modText = queryAffixModifiers(affix, imprint.temperLevel).map(formatStatModifier).join(" / ")
          return (
            <span key={affix.uid} style={{ display: "inline-flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
              <span className={`tier-badge tier-${affix.tier}`}>T{affix.tier} {AFFIX_TIER_LABELS[affix.tier]}</span>
              {affix.element ? <span className={`elem-badge elem-${affix.element}`}>{affix.element}</span> : null}
              <span>{affix.position === "prefix" ? "前" : "后"}·{affix.name}（{modText}）{isLocked ? " 🔒" : ""}</span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

/** 修炼页以人生事件为主，突破和功法配置只提交 Owner 命令或打开配置弹窗（无下拉框）。 */
export function GameplayPanel({ session, view }: { readonly session: GameSession; readonly view: SessionView }) {
  const snapshot = view.snapshot
  const techniques = snapshot?.techniques
  const blocked = view.endgameBlocker !== null || !!snapshot?.battle?.report
  const active = techniques ? queryTechniqueActiveStatus(techniques, snapshot?.time.ticks ?? 0) : null
  const invTable = queryInventoryTable()
  const equippedWeaponId = snapshot?.inventory?.equipped.weapon ?? null
  const equippedWeapon = equippedWeaponId ? invTable.items.find((i) => i.id === equippedWeaponId) : null
  const currentWeaponType = equippedWeapon?.category === "equipment" ? (equippedWeapon.weaponType ?? null) : null
  const currentWeaponElement = equippedWeapon?.category === "equipment" ? (equippedWeapon.weaponElement ?? null) : null
  const currentWeaponBadge = currentWeaponType ? (currentWeaponElement ? `${currentWeaponType}·${currentWeaponElement}` : currentWeaponType) : "—"
  const artTable = queryMartialArts()
  const equippedArtNames = (techniques?.equippedArtIds ?? []).map((id) => artTable.find((a) => a.id === id)?.name ?? id)

  const exp = snapshot?.cultivation.exp ?? 0
  const requiredExp = view.breakthrough?.requiredExp ?? null
  const expPct = requiredExp !== null && requiredExp > 0 ? Math.round((exp / requiredExp) * 100) : null
  const expFillPct = expPct !== null ? Math.min(100, Math.max(0, expPct)) : 0
  const overflowPct = expPct !== null && expPct > 100 ? expPct - 100 : 0
  const breakthroughModeBadge = view.breakthrough?.kind === "phase"
    ? "小境界·事件自动冲关"
    : view.breakthrough?.kind === "stage"
      ? "大境界·雷劫化形决战"
      : "更上一境"
  const breakthroughFillClass = overflowPct > 0
    ? "fill-gold"
    : view.breakthrough?.kind === "stage" && expFillPct >= 100
      ? "fill-cinnabar"
      : "fill-jade"

  return (
    <div className="practice-layout">
      <LogPanel session={session} view={view} />
      <div className="cultivation-config">
        <section className="panel breakthrough-panel" aria-label="突破">
          <div className="section-icon">
            <Icon name="mountain" />
            <span className={view.breakthrough?.kind === "stage" ? "req-chip is-unmet" : "meta-chip"}>{breakthroughModeBadge}</span>
          </div>
          <h2>突破</h2>
          <p className="realm-name">
            {snapshot?.cultivation.stage}{snapshot?.cultivation.phase}{" "}
            <small className="muted">修为 {exp}{requiredExp ? ` / ${requiredExp}` : ""}</small>
          </p>
          {requiredExp !== null && requiredExp > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", margin: "6px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px", flexWrap: "wrap", fontSize: "11px" }}>
                <span className="muted">冲关修为进度：{expPct}%</span>
                {overflowPct > 0 ? (
                  <span className="req-chip is-met">超额 +{overflowPct}% 提高冲关分</span>
                ) : null}
              </div>
              <div
                className="ui-progress-track"
                role="progressbar"
                aria-label="突破修为进度"
                aria-valuemin={0}
                aria-valuemax={requiredExp}
                aria-valuenow={Math.min(exp, requiredExp)}
              >
                <div className={`ui-progress-fill ${breakthroughFillClass}`} style={{ width: `${expFillPct}%` }} />
              </div>
            </div>
          ) : null}
          {view.breakthrough?.next ? (
            <p className="compact-meta">下一境界 {view.breakthrough.next.stage}{view.breakthrough.next.phase}{view.breakthrough.kind === "stage" && view.breakthrough.tribulationEnemyId ? ` · 迎战「${view.breakthrough.tribulationEnemyId}」` : ""}</p>
          ) : null}
          <p className="muted compact-meta">{view.breakthrough?.reason ?? "已满足突破条件"}</p>
          <button type="button" className="primary-button compact-button" disabled={!view.breakthrough?.available} onClick={() => session.breakthrough()}>尝试突破<Icon name="arrow" /></button>
        </section>
        <section className="panel technique-panel" aria-label="功法配置">
          <div className="section-icon"><Icon name="book" /><span>弹窗配置 · 暂停事件</span></div>
          <h2>功法配置</h2>
          <dl className="fact-list compact-facts">
            <div><dt>主修心法</dt><dd>{techniques?.activeTechniqueId ?? "尚未配置"}（已学 {techniques?.knownTechniqueIds.length ?? 0}）</dd></div>
            <div><dt>当前兵器</dt><dd>{equippedWeapon ? `${equippedWeapon.name}【${currentWeaponBadge}】` : "空手"}</dd></div>
            <div><dt>已装武技</dt><dd>{equippedArtNames.length > 0 ? `${equippedArtNames.join("、")} (${equippedArtNames.length}/${active?.capacity ?? 0})` : `0/${active?.capacity ?? 0}`}</dd></div>
            {view.characterDetails ? (
              <>
                <div><dt>宗门 / 试炼塔</dt><dd>{view.characterDetails.deepSystemSummaries.sectLabel} · {view.characterDetails.deepSystemSummaries.pagodaLabel}</dd></div>
                <div><dt>灵兽 / 法宝</dt><dd>{view.characterDetails.deepSystemSummaries.activeBeastLabel} · {view.characterDetails.deepSystemSummaries.natalTreasureLabel}</dd></div>
              </>
            ) : null}
          </dl>
          {active && active.cooldownTicks > 0 ? <p className="muted compact-meta">主动冷却 {active.cooldownTicks} Tick · 增益剩 {active.remainingTicks} Tick</p> : null}
          <div className="compact-action-row">
            <button type="button" className="primary-button compact-button" disabled={blocked} onClick={() => session.openConfigModal("technique")}>配置功法与武技</button>
            <button type="button" className="ghost-button compact-button" disabled={blocked} onClick={() => session.openConfigModal("weapon")}>配置武器装备</button>
            {techniques?.activeTechniqueId ? (
              <button type="button" className="ghost-button compact-button" disabled={blocked || !active?.available} onClick={() => session.useTechniqueActive()}>释放主动</button>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  )
}

type InventoryTabId = "techniques" | "equipment" | "consumables" | "compendium"
type TechElementFilter = "全部" | BattleElement
type ArtFilterMode = "all" | "equippable" | "unattributed" | "attributed"
type EquipmentSlotFilter = "all" | EquipmentSlot
type RecipeFilterMode = "all" | "craftable"

const INVENTORY_TABS: readonly { readonly id: InventoryTabId; readonly label: string }[] = [
  { id: "techniques", label: "功法" },
  { id: "equipment", label: "装备" },
  { id: "consumables", label: "消耗品" },
  { id: "compendium", label: "图鉴" },
]

const ART_FILTERS: readonly { readonly id: ArtFilterMode; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "equippable", label: "仅看可装配" },
  { id: "unattributed", label: "无属性" },
  { id: "attributed", label: "有属性" },
]

const SLOT_FILTERS: readonly { readonly id: EquipmentSlotFilter; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "weapon", label: "武器" },
  { id: "armor", label: "防具" },
  { id: "accessory", label: "饰品" },
]

const RECIPE_FILTERS: readonly { readonly id: RecipeFilterMode; readonly label: string }[] = [
  { id: "all", label: "全部配方" },
  { id: "craftable", label: "仅看可炼制" },
]

/** 行囊分为功法、装备、消耗品与万象藏宝图鉴四个标签页；功法读取 Techniques，其余读取 Inventory 与 Forging 铭刻。 */
export function InventoryPanel({ session, view }: { readonly session: GameSession; readonly view: SessionView }) {
  const [activeTab, setActiveTab] = useState<InventoryTabId>("techniques")
  const [techElementFilter, setTechElementFilter] = useState<TechElementFilter>("全部")
  const [artFilter, setArtFilter] = useState<ArtFilterMode>("all")
  const [slotFilter, setSlotFilter] = useState<EquipmentSlotFilter>("all")
  const [originFilter, setOriginFilter] = useState<"all" | EquipmentOriginTag>("all")
  const [recipeFilter, setRecipeFilter] = useState<RecipeFilterMode>("all")
  const prefix = useId()
  const tabRefs = useRef(new Map<InventoryTabId, HTMLButtonElement>())

  const snapshot = view.snapshot
  const blocked = view.endgameBlocker !== null || !!snapshot?.battle?.report
  const techniques = snapshot?.techniques
  const techTable = queryTechniqueTable()
  const techById = new Map(techTable.techniques.map((item) => [item.id, item]))
  const artTable = queryMartialArts()
  const artById = new Map(artTable.map((item) => [item.id, item]))
  const activeStatus = techniques ? queryTechniqueActiveStatus(techniques, snapshot?.time.ticks ?? 0) : null

  const inventory = snapshot?.inventory
  const forgingImprints = snapshot?.forging?.imprints ?? {}
  const counts = inventory?.counts ?? {}
  const equipped = inventory?.equipped ?? { weapon: null, armor: null, accessory: null }
  const invTable = queryInventoryTable()
  const itemById = new Map(invTable.items.map((item) => [item.id, item]))
  const currentWeaponItem = equipped.weapon ? itemById.get(equipped.weapon) : null
  const currentWeaponType = currentWeaponItem?.category === "equipment" ? (currentWeaponItem.weaponType ?? null) : null
  const currentWeaponElement = currentWeaponItem?.category === "equipment" ? (currentWeaponItem.weaponElement ?? null) : null
  const currentWeaponBadge = currentWeaponType ? (currentWeaponElement ? `${currentWeaponType}·${currentWeaponElement}` : currentWeaponType) : null
  const activeTechElement = (techniques?.activeTechniqueId ? techById.get(techniques.activeTechniqueId)?.element : null) ?? null

  const knownTechniqueIds = techniques?.knownTechniqueIds ?? []
  const filteredTechniqueIds = knownTechniqueIds.filter((id) => {
    if (techElementFilter === "全部") return true
    const def = techById.get(id)
    return def?.element === techElementFilter
  })

  const knownArtIds = techniques?.knownArtIds ?? []
  const equippedArtIds = techniques?.equippedArtIds ?? []
  const artCapacity = activeStatus?.capacity ?? 0
  const atArtCap = equippedArtIds.length >= artCapacity
  const filteredArtIds = knownArtIds.filter((id) => {
    const art = artById.get(id)
    if (artFilter === "unattributed") return !art?.element
    if (artFilter === "attributed") return !!art?.element
    if (artFilter === "equippable") {
      const isEquipped = equippedArtIds.includes(id)
      const weaponMismatch = !!art?.weaponType && currentWeaponType !== art.weaponType
      const elementMismatch = !!art?.element && activeTechElement !== art.element
      return !isEquipped && !atArtCap && !weaponMismatch && !elementMismatch
    }
    return true
  })

  const ownedEquipments = invTable.items.filter(
    (item): item is EquipmentItemDefinition => item.category === "equipment" && (counts[item.id] ?? 0) > 0,
  )
  const filteredEquipments = ownedEquipments.filter((item) => {
    if (slotFilter !== "all" && item.slot !== slotFilter) return false
    if (originFilter !== "all" && item.originTag !== originFilter) return false
    return true
  })

  const ownedConsumables = invTable.items.filter(
    (item): item is ConsumableItemDefinition => item.category === "consumable" && (counts[item.id] ?? 0) > 0,
  )
  const ownedMaterials = invTable.items.filter(
    (item): item is MaterialItemDefinition => item.category === "material" && (counts[item.id] ?? 0) > 0,
  )
  const filteredRecipes = invTable.recipes.filter((recipe) => {
    if (recipeFilter === "all") return true
    return recipe.ingredients.every((ing) => (counts[ing.itemId] ?? 0) >= ing.count)
  })

  const resources = snapshot?.resources
  const caps = snapshot?.resourceCaps

  function craftRecipeBatch(recipeId: string, times: number) {
    for (let i = 0; i < times; i += 1) {
      session.craftRecipe(recipeId)
      if (session.getView().error !== null) break
    }
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % INVENTORY_TABS.length; break
      case "ArrowLeft": next = (index + INVENTORY_TABS.length - 1) % INVENTORY_TABS.length; break
      case "Home": next = 0; break
      case "End": next = INVENTORY_TABS.length - 1; break
      default: return
    }
    const target = INVENTORY_TABS[next]
    if (!target) return
    event.preventDefault()
    setActiveTab(target.id)
    tabRefs.current.get(target.id)?.focus()
  }

  return (
    <section className="panel inventory-panel" aria-label="行囊物品">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">随身之物</p>
          <h1>行囊</h1>
        </div>
        <span className="section-number">四藏归匣</span>
      </div>

      <dl className="inventory-resources">
        <div><dt>气血</dt><dd>{resources?.气血 ?? 0}<small> / {caps?.气血.max ?? 100}</small></dd></div>
        <div><dt>真气</dt><dd>{resources?.真气 ?? 0}<small> / {caps?.真气.max ?? 30}</small></dd></div>
        <div><dt>灵石</dt><dd>{resources?.灵石 ?? 0}</dd></div>
        <div><dt>声望</dt><dd>{resources?.声望 ?? 0}</dd></div>
      </dl>

      <div className="inventory-tabs" role="tablist" aria-label="行囊分类">
        {INVENTORY_TABS.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${prefix}-${tab.id}-tab`}
            aria-controls={`${prefix}-${tab.id}-panel`}
            aria-selected={activeTab === tab.id}
            tabIndex={activeTab === tab.id ? 0 : -1}
            ref={(el) => { if (el) tabRefs.current.set(tab.id, el); else tabRefs.current.delete(tab.id) }}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`${prefix}-techniques-panel`}
        aria-labelledby={`${prefix}-techniques-tab`}
        hidden={activeTab !== "techniques"}
        tabIndex={0}
        className="inventory-tabpanel"
      >
        <h2>心法（天地玄黄凡五品 · 无境界限制）</h2>
        {knownTechniqueIds.length > 0 ? (
          <>
            <div className="ui-filter-bar" role="group" aria-label="心法五行筛选">
              <div className="ui-filter-group">
                {(["全部", ...FIVE_ELEMENTS] as const).map((el) => (
                  <button
                    key={el}
                    type="button"
                    className={`ui-filter-pill ${techElementFilter === el ? "is-active" : ""}`}
                    aria-pressed={techElementFilter === el}
                    onClick={() => setTechElementFilter(el)}
                  >
                    {el}
                  </button>
                ))}
              </div>
            </div>
            {filteredTechniqueIds.length > 0 ? (
              <ul className="item-card-list inventory-techniques">
                {filteredTechniqueIds.map((id) => {
                  const def = techById.get(id)
                  const isActive = techniques?.activeTechniqueId === id
                  return (
                    <li key={id} className={`item-card ${isActive ? "is-equipped" : ""}`}>
                      <div className="item-card-header">
                        <div className="item-title">
                          <Icon name="book" />
                          <strong>{def?.name ?? id}</strong>
                          {def ? <span className={`grade-badge grade-${def.grade}`}>{def.grade}</span> : null}
                          {def ? <span className={`elem-badge elem-${def.element}`}>{def.element}行</span> : null}
                          {def?.specialty ? <span className="meta-chip">{def.specialty}</span> : null}
                        </div>
                        {isActive ? <span className="status-chip">主修</span> : null}
                      </div>
                      {def?.description ? <p className="item-desc">{def.description}</p> : null}
                      {def ? (
                        <p className="item-meta">
                          修炼 +{Math.round(def.cultivationSpeedBonusBps / 100)}% · 速度上限 {Math.round(def.baseSpeedCapBps / 100)}% · 武技位 {def.artCapacity ?? 0}
                          {(def.battleModifiers ?? []).length > 0 ? ` · ${def.battleModifiers!.map(formatStatModifier).join(" / ")}` : ""}
                          {def.activeSkill ? ` · 主动「${def.activeSkill.buff.name}」` : ""}
                        </p>
                      ) : null}
                      <div className="item-actions">
                        {isActive ? (
                          <button type="button" className="ghost-button compact-button" disabled={blocked} onClick={() => session.unequipTechnique()}>卸下心法</button>
                        ) : (
                          <button type="button" className="primary-button compact-button" disabled={blocked} onClick={() => session.activateTechnique(id)}>设为主修</button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="muted">当前五行筛选下暂无已习得心法。</p>
            )}
          </>
        ) : (
          <p className="muted">尚未习得心法，静待传法机缘或历练掉落。</p>
        )}

        <h2>武技（已装配 {equippedArtIds.length}/{artCapacity} · 兵器：{currentWeaponType ? `${currentWeaponItem?.name}【${currentWeaponBadge}】` : "空手"} · 心法：{activeTechElement ? `${activeTechElement}行` : "未设"}）</h2>
        {!currentWeaponType ? (
          <p className="muted">尚未穿戴兵器：有属性武技可凭对应五行心法直接装配；无属性兵器武技需穿戴剑、刀、枪、锤、鞭、鼎或印后方可装配。</p>
        ) : null}
        {knownArtIds.length > 0 ? (
          <>
            <div className="ui-filter-bar" role="group" aria-label="武技筛选">
              <div className="ui-filter-group">
                {ART_FILTERS.map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    className={`ui-filter-pill ${artFilter === filter.id ? "is-active" : ""}`}
                    aria-pressed={artFilter === filter.id}
                    onClick={() => setArtFilter(filter.id)}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
            {filteredArtIds.length > 0 ? (
              <ul className="item-card-list">
                {filteredArtIds.map((id) => {
                  const art = artById.get(id)
                  const isEquipped = equippedArtIds.includes(id)
                  const weaponMismatch = !!art?.weaponType && currentWeaponType !== art.weaponType
                  const elementMismatch = !!art?.element && activeTechElement !== art.element
                  const mismatchHint = weaponMismatch
                    ? `需装备【${art?.weaponType}】`
                    : elementMismatch
                      ? `需主修【${art?.element}】心法`
                      : null
                  return (
                    <li key={id} className={`item-card ${isEquipped ? "is-equipped" : ""}`}>
                      <div className="item-card-header">
                        <div className="item-title">
                          <strong>{art?.name ?? id}</strong>
                          {art?.weaponType ? <span className="meta-chip weapon-chip">无属性 · {art.weaponType}</span> : null}
                          {art?.element ? <span className={`elem-badge elem-${art.element}`}>{art.element}属性</span> : null}
                          {art?.styleTag ? <span className="meta-chip">{art.styleTag}</span> : null}
                        </div>
                        {isEquipped ? <span className="status-chip">已装配</span> : null}
                      </div>
                      {art?.description ? <p className="item-desc">{art.description}</p> : null}
                      {art ? (
                        <p className="item-meta">
                          {formatArtEffects(art)}
                        </p>
                      ) : null}
                      <div className="item-actions">
                        {!isEquipped && mismatchHint ? (
                          <span className="weapon-mismatch">{mismatchHint}</span>
                        ) : null}
                        <button
                          type="button"
                          className={isEquipped ? "ghost-button compact-button" : "primary-button compact-button"}
                          disabled={blocked || (!isEquipped && (atArtCap || weaponMismatch || elementMismatch))}
                          onClick={() => session.equipArts(isEquipped ? equippedArtIds.filter((item) => item !== id) : [...equippedArtIds, id])}
                        >
                          {isEquipped ? "卸下武技" : "装配武技"}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="muted">
                {artFilter === "equippable" && atArtCap
                  ? "武技槽位已满，可先卸下已装武技或更换更高武技位的心法。"
                  : "当前筛选下暂无符合条件的武技。"}
              </p>
            )}
          </>
        ) : (
          <p className="muted">尚未掌握武技，可随演武入门或历练掉落获得。</p>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${prefix}-equipment-panel`}
        aria-labelledby={`${prefix}-equipment-tab`}
        hidden={activeTab !== "equipment"}
        tabIndex={0}
        className="inventory-tabpanel"
      >
        <h2>当前穿戴</h2>
        <div className="equip-slots">
          {EQUIPMENT_SLOTS.map((slot) => {
            const id = equipped[slot]
            const def = id ? itemById.get(id) : null
            const imprint = def && def.category === "equipment" ? (forgingImprints[def.id] ?? null) : null
            const displayRarity: DisplayEquipmentRarity = imprint ? imprint.rarity : "凡器"
            const temperLevel = imprint?.temperLevel ?? 0
            const implicitText = def && def.category === "equipment" ? formatEquipmentImplicit(def) : null
            return (
              <div key={slot} className="equip-slot-card">
                <div className="equip-slot-head">
                  <span className="meta-chip">{EQUIPMENT_SLOT_LABELS[slot]}</span>
                  {def && def.category === "equipment" ? (
                    <span className={`rarity-badge rarity-${displayRarity}`}>{formatRarityBadgeText(displayRarity, temperLevel)}</span>
                  ) : null}
                  {def && def.category === "equipment" && def.originTag ? (
                    <span className={`origin-badge origin-${def.originTag}`}>{def.originTag}</span>
                  ) : null}
                  {def && def.category === "equipment" && def.weaponType ? <span className="meta-chip weapon-chip">{def.weaponElement ? `${def.weaponType}·${def.weaponElement}` : def.weaponType}</span> : null}
                  {def && def.category === "equipment" && def.baseArchetype ? <span className="meta-chip archetype-chip">{def.baseArchetype}</span> : null}
                  {def && def.category === "equipment" ? <span className={`grade-badge grade-${def.grade}`}>{def.grade}</span> : null}
                </div>
                {def && def.category === "equipment" ? (
                  <>
                    <strong>{def.name}</strong>
                    {implicitText ? (
                      <p className="implicit-meta">固有【{def.implicitLabel ?? "底材"}】：{implicitText}</p>
                    ) : null}
                    <ForgedAffixSummary imprint={imprint} />
                    <p className="item-meta">基础：{def.modifiers.map(formatStatModifier).join(" · ")}{def.shields?.length ? ` · 护盾：${formatShieldList(def.shields)}` : ""}</p>
                    <button type="button" className="ghost-button compact-button" disabled={blocked} onClick={() => session.unequipItem(slot)}>卸下</button>
                  </>
                ) : (
                  <p className="muted slot-empty">空置</p>
                )}
              </div>
            )
          })}
        </div>

        <h2>行囊装备（底材均为凡品 · 穿戴无境界限制）</h2>
        {ownedEquipments.length > 0 ? (
          <>
            <div className="inventory-filter-stack">
              <div className="ui-filter-bar" role="group" aria-label="装备部位筛选">
                <div className="ui-filter-group">
                  {SLOT_FILTERS.map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      className={`ui-filter-pill ${slotFilter === filter.id ? "is-active" : ""}`}
                      aria-pressed={slotFilter === filter.id}
                      onClick={() => setSlotFilter(filter.id)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ui-filter-bar" role="group" aria-label="装备谱系筛选">
                <div className="ui-filter-group">
                  {(["all", ...EQUIPMENT_ORIGIN_TAGS] as const).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`ui-filter-pill ${originFilter === tag ? "is-active" : ""}`}
                      aria-pressed={originFilter === tag}
                      onClick={() => setOriginFilter(tag)}
                    >
                      {tag === "all" ? "全部谱系" : tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {filteredEquipments.length > 0 ? (
              <ul className="item-card-list">
                {filteredEquipments.map((item) => {
                  const isEquipped = equipped[item.slot] === item.id
                  const imprint = forgingImprints[item.id] ?? null
                  const displayRarity: DisplayEquipmentRarity = imprint ? imprint.rarity : "凡器"
                  const temperLevel = imprint?.temperLevel ?? 0
                  const implicitText = formatEquipmentImplicit(item)
                  return (
                    <li key={item.id} className={`item-card ${isEquipped ? "is-equipped" : ""}`}>
                      <div className="item-card-header">
                        <div className="item-title">
                          <strong>{item.name}</strong>
                          <span className={`rarity-badge rarity-${displayRarity}`}>{formatRarityBadgeText(displayRarity, temperLevel)}</span>
                          {item.originTag ? (
                            <span className={`origin-badge origin-${item.originTag}`}>{item.originTag}</span>
                          ) : null}
                          <span className={`grade-badge grade-${item.grade}`}>{item.grade}</span>
                          <span className="meta-chip">{EQUIPMENT_SLOT_LABELS[item.slot]}</span>
                          {item.weaponType ? <span className="meta-chip weapon-chip">{item.weaponElement ? `${item.weaponType}·${item.weaponElement}` : item.weaponType}</span> : null}
                          {item.baseArchetype ? <span className="meta-chip archetype-chip">{item.baseArchetype}</span> : null}
                          <span className="meta-chip">掉落·{item.realmTier}</span>
                        </div>
                        <span className="qty-badge">×{counts[item.id]}</span>
                      </div>
                      <p className="item-desc">{item.description}</p>
                      {implicitText ? (
                        <p className="implicit-meta">底材固有【{item.implicitLabel ?? "底材"}】：{implicitText}</p>
                      ) : null}
                      <ForgedAffixSummary imprint={imprint} />
                      <p className="item-meta">
                        基础：{item.modifiers.map(formatStatModifier).join(" · ")}
                        {item.shields?.length ? ` · 护盾：${formatShieldList(item.shields)}` : ""}
                      </p>
                      <div className="item-actions">
                        {isEquipped ? (
                          <button type="button" className="ghost-button compact-button" disabled={blocked} onClick={() => session.unequipItem(item.slot)}>卸下</button>
                        ) : (
                          <button type="button" className="primary-button compact-button" disabled={blocked} onClick={() => session.equipItem(item.id)}>穿戴</button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="muted">当前部位筛选下暂无行囊装备。</p>
            )}
          </>
        ) : (
          <p className="muted">行囊中暂无装备，前往「历练」讨伐妖兽可概率掉落。</p>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${prefix}-consumables-panel`}
        aria-labelledby={`${prefix}-consumables-tab`}
        hidden={activeTab !== "consumables"}
        tabIndex={0}
        className="inventory-tabpanel"
      >
        <h2>丹药与消耗品</h2>
        {ownedConsumables.length > 0 ? (
          <ul className="item-card-list">
            {ownedConsumables.map((item) => (
              <li key={item.id} className="item-card">
                <div className="item-card-header">
                  <div className="item-title">
                    <strong>{item.name}</strong>
                    <span className={`grade-badge grade-${item.grade}`}>{item.grade}</span>
                    <span className="meta-chip">{item.realmTier}</span>
                  </div>
                  <span className="qty-badge">×{counts[item.id]}</span>
                </div>
                <p className="item-desc">{item.description}</p>
                <div className="item-actions">
                  <button type="button" className="primary-button compact-button" disabled={blocked} onClick={() => session.useConsumable(item.id)}>使用</button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">暂无丹药，可用下方材料在炼丹炉中炼制。</p>
        )}

        <h2>炼丹炉</h2>
        <div className="ui-filter-bar" role="group" aria-label="丹方筛选">
          <div className="ui-filter-group">
            {RECIPE_FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                className={`ui-filter-pill ${recipeFilter === filter.id ? "is-active" : ""}`}
                aria-pressed={recipeFilter === filter.id}
                onClick={() => setRecipeFilter(filter.id)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>
        {filteredRecipes.length > 0 ? (
          <ul className="item-card-list">
            {filteredRecipes.map((recipe) => {
              const output = itemById.get(recipe.outputItemId)
              const maxCraftCount = recipe.ingredients.length === 0
                ? 0
                : Math.min(...recipe.ingredients.map((ing) => Math.floor((counts[ing.itemId] ?? 0) / ing.count)))
              const canCraft = maxCraftCount >= 1
              const canCraftFive = maxCraftCount >= 5
              return (
                <li key={recipe.id} className="item-card">
                  <div className="item-card-header">
                    <div className="item-title">
                      <strong>{recipe.name}</strong>
                      {output ? <span className={`grade-badge grade-${output.grade}`}>{output.grade}</span> : null}
                    </div>
                    {canCraft ? <span className="meta-chip">可炼 {maxCraftCount} 炉</span> : null}
                  </div>
                  <p className="item-desc">{recipe.description}</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }} aria-label="丹方材料需求">
                    {recipe.ingredients.map((ing) => {
                      const have = counts[ing.itemId] ?? 0
                      const met = have >= ing.count
                      return (
                        <span key={ing.itemId} className={`req-chip ${met ? "is-met" : "is-unmet"}`}>
                          {met ? "✓" : "✗"} {ing.itemId} {have}/{ing.count}
                        </span>
                      )
                    })}
                  </div>
                  <div className="item-actions">
                    <button
                      type="button"
                      className="ghost-button compact-button"
                      disabled={blocked || !canCraft}
                      onClick={() => session.craftRecipe(recipe.id)}
                    >
                      炼制
                    </button>
                    <button
                      type="button"
                      className="primary-button compact-button"
                      disabled={blocked || !canCraftFive}
                      onClick={() => craftRecipeBatch(recipe.id, 5)}
                    >
                      炼制 ×5
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="muted">当前材料尚不足以炼制任何丹方，可前往「历练」收集材料。</p>
        )}

        <h2>历练材料储备</h2>
        {ownedMaterials.length > 0 ? (
          <ul className="material-chip-list">
            {ownedMaterials.map((item) => (
              <li key={item.id} className="material-chip">
                <span>{item.name}</span>
                <span className={`grade-badge grade-${item.grade}`}>{item.grade}</span>
                <strong>×{counts[item.id]}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">暂未收集到历练材料。</p>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${prefix}-compendium-panel`}
        aria-labelledby={`${prefix}-compendium-tab`}
        hidden={activeTab !== "compendium"}
        tabIndex={0}
        className="inventory-tabpanel"
      >
        {activeTab === "compendium" ? (
          <CompendiumTab
            counts={counts}
            equipped={equipped}
            imprintIds={new Set(Object.keys(forgingImprints))}
            knownTechniqueIds={new Set(knownTechniqueIds)}
            knownArtIds={new Set(knownArtIds)}
          />
        ) : null}
      </div>
    </section>
  )
}

const REALM_ORDER: Readonly<Record<string, number>> = {
  凡人: 0,
  炼气: 1,
  筑基: 2,
  金丹: 3,
  元婴: 4,
}
const PHASE_ORDER: Readonly<Record<string, number>> = {
  初期: 1,
  中期: 2,
  后期: 3,
  大圆满: 4,
}

function monsterRiskLabel(
  playerStage: string,
  playerPhase: string | null,
  monsterStage: string,
  monsterPhase: string,
): { readonly label: string; readonly tone: "safe" | "even" | "danger" } {
  const playerScore = (REALM_ORDER[playerStage] ?? 0) * 10 + (playerPhase ? (PHASE_ORDER[playerPhase] ?? 0) : 0)
  const monsterScore = (REALM_ORDER[monsterStage] ?? 0) * 10 + (PHASE_ORDER[monsterPhase] ?? 0)
  const diff = monsterScore - playerScore
  if (diff <= -1) return { label: "把握较大", tone: "safe" }
  if (diff <= 1) return { label: "势均力敌", tone: "even" }
  return { label: "凶险极高", tone: "danger" }
}

/** 主动历练（打怪）：八大跨文化秘境，完整覆盖 64 只普通妖兽、精英异种与神话领主。 */
export function ExplorationPanel({ session, view }: { readonly session: GameSession; readonly view: SessionView }) {
  const config = queryExplorationConfig()
  const [zoneId, setZoneId] = useState<string>(config.zones[0]?.id ?? "清风灵脉")
  const [tierFilter, setTierFilter] = useState<"all" | ExplorationMonsterTier>("all")

  const snapshot = view.snapshot
  const blocked = view.endgameBlocker !== null || !!snapshot?.battle?.report || view.battleModalOpen
  const resources = snapshot?.resources
  const caps = snapshot?.resourceCaps
  const cultivation = snapshot?.cultivation
  const exploration = snapshot?.exploration
  const hp = resources?.气血 ?? 0
  const maxHp = caps?.气血.max ?? 100
  const qi = resources?.真气 ?? 0
  const maxQi = caps?.真气.max ?? 30
  const hpPct = clampPercent(hp, maxHp)
  const qiPct = clampPercent(qi, maxQi)
  const lowHp = maxHp > 0 && hp / maxHp < 0.35

  const playerStage = cultivation?.stage ?? "凡人"
  const matchingZone =
    config.zones.find((zone) => zone.stage === playerStage) ??
    (playerStage === "凡人" ? config.zones[0] : config.zones[config.zones.length - 1]) ??
    null

  const invCounts = snapshot?.inventory?.counts ?? {}
  const invEquipped = snapshot?.inventory?.equipped ?? { weapon: null, armor: null, accessory: null }
  const imprintIds = new Set(Object.keys(snapshot?.forging?.imprints ?? {}))
  const knownTechSet = new Set(snapshot?.techniques.knownTechniqueIds ?? [])
  const knownArtSet = new Set(snapshot?.techniques.knownArtIds ?? [])
  const isSignatureOwned = (id: string): boolean => {
    if ((invCounts[id] ?? 0) > 0) return true
    if (invEquipped.weapon === id || invEquipped.armor === id || invEquipped.accessory === id) return true
    if (imprintIds.has(id)) return true
    if (knownTechSet.has(id) || knownArtSet.has(id)) return true
    return false
  }

  const allZoneMonsters = config.monsters.filter((monster) => monster.zoneId === zoneId)
  const tierCounts: Record<ExplorationMonsterTier, number> = {
    normal: 0,
    elite: 0,
    mythic_boss: 0,
  }
  for (const monster of allZoneMonsters) {
    tierCounts[monster.tier ?? "normal"] += 1
  }
  const zoneMonsters = tierFilter === "all"
    ? allZoneMonsters
    : allZoneMonsters.filter((monster) => (monster.tier ?? "normal") === tierFilter)
  const lastResult = exploration?.lastResult
  const lastCurrencyText = formatLootCurrencies(lastResult?.currencies)

  return (
    <section className="panel exploration-panel" aria-label="外出历练">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">山河之间 · 斩妖问道</p>
          <h1>历练</h1>
        </div>
        <span className="section-number">胜场 {exploration?.victories ?? 0}/{exploration?.totalBattles ?? 0}</span>
      </div>

      <div className="exploration-toolbar">
        <div className="exploration-vitals" style={{ flex: 1, minWidth: "240px", alignItems: "center" }}>
          <span>当前境界 <strong>{cultivation?.stage}{cultivation?.phase}</strong></span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <span>气血 <strong>{hp}/{maxHp}</strong></span>
            <span className="ui-progress-track" style={{ width: "76px" }} aria-hidden="true">
              <span className={`ui-progress-fill ${lowHp ? "fill-cinnabar" : "fill-jade"}`} style={{ width: `${hpPct}%` }} />
            </span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <span>真气 <strong>{qi}/{maxQi}</strong></span>
            <span className="ui-progress-track" style={{ width: "68px" }} aria-hidden="true">
              <span className="ui-progress-fill fill-azure" style={{ width: `${qiPct}%` }} />
            </span>
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="ghost-button compact-button"
            disabled={!matchingZone || zoneId === matchingZone.id}
            onClick={() => { if (matchingZone) setZoneId(matchingZone.id) }}
          >
            定位当前境界秘境
          </button>
          <span className="muted">挑战将弹窗推演，期间事件暂停推进</span>
        </div>
      </div>

      {lowHp ? (
        <p className="exploration-warning" role="status">当前气血偏低（不足 35%），若战败气血归零将直接陨落，建议先静养或服丹。</p>
      ) : null}

      {lastResult ? (
        <div className={`last-loot-card outcome-${lastResult.outcome}`} aria-label="最近历练战果">
          <div className="item-card-header">
            <strong>最近战果：{lastResult.monsterName}（{lastResult.realmLabel}）</strong>
            <span className="status-chip">
              {{ victory: "获胜", defeat: "战败", draw: "平局" }[lastResult.outcome]}
            </span>
          </div>
          {lastResult.outcome === "victory" ? (
            <p className="item-meta">
              修为 +{lastResult.expGained}
              {lastResult.items.length > 0 ? ` · 战利品：${lastResult.items.map((item) => `${item.itemId}×${item.amount}`).join("、")}` : " · 本次未掉落物品"}
              {lastCurrencyText ? ` · 通货：${lastCurrencyText}` : ""}
              {lastResult.technique ? ` · 稀有掉落：${lastResult.technique.id}${lastResult.technique.alreadyKnown ? "（已掌握）" : ""}` : ""}
            </p>
          ) : (
            <p className="item-meta">本次未能击败对手，未获得战利品。</p>
          )}
        </div>
      ) : null}

      <div className="zone-switcher" role="group" aria-label="历练秘境">
        {config.zones.map((zone) => (
          <button
            key={zone.id}
            type="button"
            className={`ghost-button zone-button ${zoneId === zone.id ? "is-active" : ""}`}
            aria-pressed={zoneId === zone.id}
            onClick={() => setZoneId(zone.id)}
          >
            <strong>{zone.name}</strong>
            <small>{zone.stage}期</small>
          </button>
        ))}
      </div>

      <p className="muted zone-desc">{config.zones.find((zone) => zone.id === zoneId)?.description}</p>

      <div className="ui-filter-bar" role="group" aria-label="妖兽层级筛选">
        <div className="ui-filter-group">
          <button
            type="button"
            className={`ui-filter-pill${tierFilter === "all" ? " is-active" : ""}`}
            aria-pressed={tierFilter === "all"}
            onClick={() => setTierFilter("all")}
          >
            全部({allZoneMonsters.length})
          </button>
          {EXPLORATION_MONSTER_TIERS.map((tier) => (
            <button
              key={tier}
              type="button"
              className={`ui-filter-pill${tierFilter === tier ? " is-active" : ""}`}
              aria-pressed={tierFilter === tier}
              onClick={() => setTierFilter(tier)}
            >
              {getMonsterTierLabel(tier)}({tierCounts[tier]})
            </button>
          ))}
        </div>
      </div>

      <ul className="monster-grid" aria-label="秘境妖兽">
        {zoneMonsters.map((monster) => {
          const tier = monster.tier ?? "normal"
          const risk = monsterRiskLabel(playerStage, cultivation?.phase ?? null, monster.stage, monster.phase)
          const techChanceText = `${(monster.techniqueDrops.chance * 100).toFixed(1)}%`
          const monsterElement = monster.fighter.element
          const passives = monster.fighter.passives ?? []
          const currencyDrops = monster.currencyDrops ?? []
          const signatureDrops = monster.signatureDrops ?? []
          const boosts = ELEMENT_STAT_KEYS
            .map((entry) => ({ element: entry.element, value: monster.fighter.stats[entry.boostKey] }))
            .filter((entry) => entry.value > 0)
            .sort((a, b) => b.value - a.value)
          const weaknesses = ELEMENT_STAT_KEYS
            .map((entry) => ({ element: entry.element, value: monster.fighter.stats[entry.resistKey] }))
            .filter((entry) => entry.value < 0)
            .sort((a, b) => a.value - b.value)
          return (
            <li key={monster.id} className={`monster-card tier-${tier}`}>
              <div className="item-card-header">
                <div className="item-title">
                  <strong>{monster.name}</strong>
                  <span className={`monster-tier-badge tier-${tier}`}>{getMonsterTierLabel(tier)}</span>
                  <span className="realm-badge">{monster.realmLabel}</span>
                  {monster.originTag ? (
                    <span className={resolveOriginBadgeClass(monster.originTag)}>{monster.originTag}</span>
                  ) : null}
                  {monster.mechanicTag ? (
                    <span className="monster-mechanic-chip">{monster.mechanicTag}</span>
                  ) : null}
                  {monsterElement ? <span className={`elem-badge elem-${monsterElement}`}>{monsterElement}行</span> : null}
                </div>
                <span className={`risk-badge risk-${risk.tone}`}>{risk.label}</span>
              </div>
              <p className="item-desc">{monster.description}</p>
              {boosts.length > 0 || weaknesses.length > 0 ? (
                <div className="monster-elem-row" aria-label="妖兽五行强弱">
                  {boosts.map((entry) => (
                    <span key={`boost-${entry.element}`} className={`elem-badge elem-${entry.element}`}>
                      {entry.element}强+{entry.value}
                    </span>
                  ))}
                  {weaknesses.map((entry) => (
                    <span key={`weak-${entry.element}`} className="ui-weakness-chip">
                      弱{entry.element} {entry.value}
                    </span>
                  ))}
                </div>
              ) : null}
              {passives.length > 0 ? (
                <div className="monster-passive-block" aria-label="首领被动机制">
                  <span className="monster-passive-label">机制被动（{passives.length}）：</span>
                  <ul className="monster-passive-list">
                    {passives.map((passive) => (
                      <li key={passive.id}>{formatBattlePassiveBrief(passive)}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <dl className="monster-stats">
                <div><dt>气血</dt><dd>{monster.fighter.stats.maxHp}</dd></div>
                <div><dt>攻击</dt><dd>{Math.max(monster.fighter.stats.physicalAttack, monster.fighter.stats.magicalAttack)}</dd></div>
                <div><dt>防御</dt><dd>{Math.max(monster.fighter.stats.physicalDefense, monster.fighter.stats.magicalDefense)}</dd></div>
                <div><dt>速度</dt><dd>{monster.fighter.stats.speed}</dd></div>
              </dl>
              <p className="item-meta">
                掉落：修为 +{monster.expReward} · 材料 {monster.materialDrops.map((m) => m.itemId).join("/")} · 装备 {Math.round(monster.equipmentDrops.chance * 100)}% · 功法 {techChanceText}
                {currencyDrops.length > 0 ? ` · 通货：${formatCurrencyDropPreview(currencyDrops)}` : ""}
              </p>
              {signatureDrops.length > 0 ? (
                <div className="signature-drops-row" aria-label="追梦掉落">
                  <span className="signature-drops-label">★追梦：</span>
                  {signatureDrops.map((dropId) => {
                    const owned = isSignatureOwned(dropId)
                    return (
                      <span
                        key={dropId}
                        className={`sig-drop-chip ${owned ? "is-owned" : "is-target"}`}
                      >
                        {owned ? `✓ ${dropId}` : dropId}
                      </span>
                    )
                  })}
                </div>
              ) : null}
              <button
                type="button"
                className="primary-button compact-button challenge-button"
                disabled={blocked || hp <= 0}
                onClick={() => session.challengeMonster(monster.id)}
              >
                挑战
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
