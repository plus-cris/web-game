import { useId, useMemo, useState } from "react"
import type { StatDetailEntry } from "../../app/characterDetails.ts"
import { formatStatModifier } from "../../app/presentation.ts"
import type { BattleElement } from "../../modules/battle/index.ts"
import { queryAffixModifiers } from "../../modules/forging/index.ts"
import type { ForgedEquipmentImprint } from "../../modules/forging/index.ts"
import { queryInventoryTable } from "../../modules/inventory/index.ts"
import type { EquipmentItemDefinition, EquipmentOriginTag } from "../../modules/inventory/index.ts"
import { queryMartialArts, queryTechniqueActiveStatus, queryTechniqueTable } from "../../modules/techniques/index.ts"
import type { ConfigModalTab, GameSession, SessionView } from "../session/GameSession.ts"

const STAT_ELEMENT_MAP: Readonly<Record<string, BattleElement>> = {
  woodBoost: "木",
  fireBoost: "火",
  earthBoost: "土",
  metalBoost: "金",
  waterBoost: "水",
  woodResist: "木",
  fireResist: "火",
  earthResist: "土",
  metalResist: "金",
  waterResist: "水",
  "affinity.wood": "木",
  "affinity.fire": "火",
  "affinity.earth": "土",
  "affinity.metal": "金",
  "affinity.water": "水",
}

const SIGNED_HIGHLIGHT_KEYS = new Set<string>([
  "woodBoost", "fireBoost", "earthBoost", "metalBoost", "waterBoost",
  "woodResist", "fireResist", "earthResist", "metalResist", "waterResist",
  "qiRecoveryFlat", "qiRecoveryEfficiency", "qiRecoveryPercent", "cultivationSpeed",
])

function resolveStatValueClass(detail: StatDetailEntry): string | undefined {
  if (!SIGNED_HIGHLIGHT_KEYS.has(detail.key)) return undefined
  const num = Number.parseFloat(detail.displayValue)
  if (!Number.isFinite(num) || num === 0) return undefined
  return num < 0 ? "stat-val-neg" : "stat-val-pos"
}

function summarizeImprint(imprint: ForgedEquipmentImprint | null, item: EquipmentItemDefinition | null | undefined): string {
  if (!item) return "点击打开配置弹窗"
  if (imprint) {
    const affixes = [...imprint.prefixes, ...imprint.suffixes]
    const parts: string[] = []
    if (affixes.length > 0) {
      const text = affixes
        .flatMap((a) => queryAffixModifiers(a, imprint.temperLevel).map(formatStatModifier))
        .join("、")
      parts.push(`词缀：${text}`)
    }
    if (item.implicitLabel) parts.push(`固有·${item.implicitLabel}`)
    return parts.join(" · ") || "已铭刻锻造词缀"
  }
  return item.implicitLabel ? `固有·${item.implicitLabel}` : "点击打开配置弹窗"
}

function StatHoverItem({
  detail,
  debugMode,
  alignRight,
  placeAbove,
}: {
  readonly detail: StatDetailEntry
  readonly debugMode: boolean
  readonly alignRight?: boolean
  readonly placeAbove?: boolean
}) {
  const [open, setOpen] = useState(false)
  const tooltipId = useId()
  const elem = STAT_ELEMENT_MAP[detail.key]
  const valClass = resolveStatValueClass(detail)
  return (
    <div
      className="stat-hover-item"
      tabIndex={0}
      aria-describedby={open ? tooltipId : undefined}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <dt>
        {elem ? (
          <span className={`elem-badge elem-${elem}`}>{detail.label}</span>
        ) : detail.label}
      </dt>
      <dd className={valClass}>{detail.displayValue}</dd>
      {open ? (
        <div
          id={tooltipId}
          role="tooltip"
          className={`stat-tooltip${alignRight ? " align-right" : ""}${placeAbove ? " place-above" : ""}`}
        >
          <div className="stat-tooltip-head">
            <strong>{detail.label}</strong>
            <span className={valClass}>{detail.displayValue}</span>
          </div>
          <p className="stat-tooltip-desc">{detail.description}</p>
          {debugMode ? (
            <div className="stat-tooltip-formula" data-debug-formula="true">
              <p><span>公式</span>{detail.formula}</p>
              <p><span>计算</span>{detail.calculation}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function LoadoutSlotCard({
  label,
  value,
  rarity,
  temperLevel,
  originTag,
  badge,
  sub,
  disabled,
  onConfigure,
  extraAction,
}: {
  readonly label: string
  readonly value: string
  readonly rarity?: "凡器" | "灵器" | "宝器" | "古宝" | null
  readonly temperLevel?: number
  readonly originTag?: EquipmentOriginTag | null
  readonly badge?: string | null
  readonly sub: string
  readonly disabled: boolean
  readonly onConfigure: () => void
  readonly extraAction?: { readonly label: string; readonly disabled: boolean; readonly onClick: () => void }
}) {
  return (
    <div className="loadout-slot-card">
      <div className="loadout-slot-top">
        <span className="meta-chip">{label}</span>
        {rarity ? (
          <span className={`rarity-badge rarity-${rarity}`}>
            {rarity}{temperLevel && temperLevel > 0 ? ` +${temperLevel}` : ""}
          </span>
        ) : null}
        {originTag ? (
          <span className={`origin-badge origin-${originTag}`}>{originTag}</span>
        ) : null}
        {badge ? <span className="meta-chip archetype-chip">{badge}</span> : null}
      </div>
      <strong className="loadout-slot-name" title={value}>{value}</strong>
      <small className="loadout-slot-sub" title={sub}>{sub}</small>
      <div className="loadout-slot-actions">
        <button type="button" className="ghost-button compact-button" disabled={disabled} onClick={onConfigure}>
          配置{label}
        </button>
        {extraAction ? (
          <button
            type="button"
            className="primary-button compact-button"
            disabled={extraAction.disabled}
            onClick={extraAction.onClick}
          >
            {extraAction.label}
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** 人物面板：紧凑一屏展示全部当前人物属性（悬停看介绍，Debug看公式）与 5 槽弹窗配置入口。 */
export function CharacterSheetPanel({ session, view }: { readonly session: GameSession; readonly view: SessionView }) {
  const [statQuery, setStatQuery] = useState("")
  const details = view.characterDetails
  const snapshot = view.snapshot

  const groups = useMemo(() => {
    if (!details) return []
    const allGroups: readonly { readonly id: string; readonly title: string; readonly items: readonly StatDetailEntry[]; readonly alignRight?: boolean; readonly placeAbove?: boolean }[] = [
      {
        id: "resources",
        title: "资源与道途",
        items: [
          details.resourceDetails.hp,
          details.resourceDetails.qi,
          details.worldShieldDetail,
          details.resourceDetails.exp,
          details.cultivationEfficiencyDetail,
          details.lifespanDetail,
          details.resourceDetails.spiritStone,
          details.resourceDetails.reputation,
        ],
      },
      {
        id: "offense",
        title: "攻击属性",
        items: [
          details.battleDetails.physicalAttack,
          details.battleDetails.magicalAttack,
          details.battleDetails.physicalPenetration,
          details.battleDetails.magicalPenetration,
        ],
      },
      {
        id: "defense",
        title: "防御与生存",
        alignRight: true,
        items: [
          details.battleDetails.physicalDefense,
          details.battleDetails.magicalDefense,
          details.defenseMitigationDetail,
          details.battleDetails.maxHp,
          details.battleDetails.shieldPower,
        ],
      },
      {
        id: "elemental",
        title: "五行强化与抗性",
        items: [
          details.elementalDamageDetail,
          details.battleDetails.woodBoost,
          details.battleDetails.fireBoost,
          details.battleDetails.earthBoost,
          details.battleDetails.metalBoost,
          details.battleDetails.waterBoost,
          details.battleDetails.woodResist,
          details.battleDetails.fireResist,
          details.battleDetails.earthResist,
          details.battleDetails.metalResist,
          details.battleDetails.waterResist,
        ],
      },
      {
        id: "speed-crit",
        title: "速度与暴击",
        placeAbove: true,
        items: [
          details.battleDetails.speed,
          details.battleDetails.hit,
          details.hitFormulaDetail,
          details.battleDetails.evasion,
          details.battleDetails.critical,
          details.critRateDetail,
          details.battleDetails.criticalDamage,
        ],
      },
      {
        id: "qi-cultivation",
        title: "真气与修炼",
        alignRight: true,
        placeAbove: true,
        items: [
          details.battleDetails.maxQi,
          details.actionQiRecDetail,
          details.battleDetails.qiRecovery,
          details.battleDetails.qiRecoveryFlat,
          details.battleDetails.qiRecoveryEfficiency,
          details.battleDetails.qiRecoveryPercent,
          details.battleDetails.cultivationSpeed,
        ],
      },
      {
        id: "innate",
        title: "先天命格与亲和",
        alignRight: true,
        placeAbove: true,
        items: [
          details.mainRootDetail,
          details.talentDetail,
          ...details.innateAttributeDetails,
          ...details.affinityDetails,
        ],
      },
    ]
    const q = statQuery.trim().toLowerCase()
    if (!q) return allGroups
    return allGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q)
            || item.description.toLowerCase().includes(q)
            || item.displayValue.toLowerCase().includes(q),
        ),
      }))
      .filter((group) => group.items.length > 0)
  }, [details, statQuery])

  if (!details || !snapshot) return null

  const blocked = view.endgameBlocker !== null || !!snapshot.battle?.report
  const invTable = queryInventoryTable()
  const itemById = new Map(invTable.items.map((item) => [item.id, item]))
  const equipped = snapshot.inventory?.equipped ?? { weapon: null, armor: null, accessory: null }
  const imprints = snapshot.forging?.imprints ?? {}
  const techniques = snapshot.techniques
  const techTable = queryTechniqueTable()
  const techById = new Map(techTable.techniques.map((t) => [t.id, t]))
  const artTable = queryMartialArts()
  const artById = new Map(artTable.map((a) => [a.id, a]))
  const activeStatus = queryTechniqueActiveStatus(techniques, snapshot.time.ticks)

  const weaponRaw = equipped.weapon ? itemById.get(equipped.weapon) : null
  const armorRaw = equipped.armor ? itemById.get(equipped.armor) : null
  const accessoryRaw = equipped.accessory ? itemById.get(equipped.accessory) : null
  const weaponDef = weaponRaw?.category === "equipment" ? weaponRaw : null
  const armorDef = armorRaw?.category === "equipment" ? armorRaw : null
  const accessoryDef = accessoryRaw?.category === "equipment" ? accessoryRaw : null
  const weaponImprint = equipped.weapon ? (imprints[equipped.weapon] ?? null) : null
  const armorImprint = equipped.armor ? (imprints[equipped.armor] ?? null) : null
  const accessoryImprint = equipped.accessory ? (imprints[equipped.accessory] ?? null) : null

  const activeTechDef = techniques.activeTechniqueId ? techById.get(techniques.activeTechniqueId) : null
  const equippedArts = techniques.equippedArtIds ?? []
  const weaponType = weaponDef?.weaponType ?? null
  const weaponElement = weaponDef?.weaponElement ?? null
  const weaponBadge = weaponType ? (weaponElement ? `${weaponType}·${weaponElement}` : weaponType) : "凡品底材"
  const activeElement = activeTechDef?.element ?? null

  const openSlot = (tab: ConfigModalTab) => session.openConfigModal(tab)

  return (
    <section className="panel character-sheet-panel" aria-label="人物面板">
      <div className="sheet-header">
        <div>
          <p className="eyebrow">悬停属性查看介绍{view.debugMode ? "与计算公式（Debug已开启）" : ""}</p>
          <h1>
            {snapshot.player.character?.name ?? "无名修士"}
            <span>{snapshot.cultivation.stage}{snapshot.cultivation.phase} · {details.realmKey}</span>
          </h1>
        </div>
        <span className="section-number">{view.debugMode ? "Debug 公式模式" : "标准模式"}</span>
      </div>

      <div className="loadout-slot-strip" aria-label="装备与功法配置">
        <LoadoutSlotCard
          label="武器"
          value={weaponDef ? weaponDef.name : "空手未配"}
          rarity={weaponDef ? (weaponImprint?.rarity ?? "凡器") : null}
          temperLevel={weaponImprint?.temperLevel ?? 0}
          originTag={weaponDef?.originTag ?? null}
          badge={weaponBadge}
          sub={summarizeImprint(weaponImprint, weaponDef)}
          disabled={blocked}
          onConfigure={() => openSlot("weapon")}
        />
        <LoadoutSlotCard
          label="防具"
          value={armorDef ? armorDef.name : "布衣未配"}
          rarity={armorDef ? (armorImprint?.rarity ?? "凡器") : null}
          temperLevel={armorImprint?.temperLevel ?? 0}
          originTag={armorDef?.originTag ?? null}
          badge={armorDef ? (armorDef.baseArchetype ?? "凡品底材") : "空置"}
          sub={summarizeImprint(armorImprint, armorDef)}
          disabled={blocked}
          onConfigure={() => openSlot("armor")}
        />
        <LoadoutSlotCard
          label="饰品"
          value={accessoryDef ? accessoryDef.name : "尚未佩戴"}
          rarity={accessoryDef ? (accessoryImprint?.rarity ?? "凡器") : null}
          temperLevel={accessoryImprint?.temperLevel ?? 0}
          originTag={accessoryDef?.originTag ?? null}
          badge={accessoryDef ? (accessoryDef.baseArchetype ?? "凡品底材") : "空置"}
          sub={summarizeImprint(accessoryImprint, accessoryDef)}
          disabled={blocked}
          onConfigure={() => openSlot("accessory")}
        />
        <LoadoutSlotCard
          label="心法"
          value={activeTechDef ? activeTechDef.name : "未设主修"}
          badge={activeTechDef ? `${activeTechDef.grade}阶·${activeTechDef.element}` : "空置"}
          sub={activeTechDef ? (activeTechDef.specialty ?? `修炼+${Math.round(activeTechDef.cultivationSpeedBonusBps / 100)}%`) : `已学 ${techniques.knownTechniqueIds.length} 门`}
          disabled={blocked}
          onConfigure={() => openSlot("technique")}
          extraAction={activeTechDef?.activeSkill ? {
            label: activeStatus.cooldownTicks > 0 ? `冷却${activeStatus.cooldownTicks}` : "主动",
            disabled: blocked || !activeStatus.available,
            onClick: () => session.useTechniqueActive(),
          } : undefined}
        />
        <LoadoutSlotCard
          label="武技"
          value={equippedArts.length > 0 ? equippedArts.map((id) => artById.get(id)?.name ?? id).join("、") : "尚未装配"}
          badge={`${equippedArts.length}/${activeStatus.capacity}`}
          sub={`兵器：${weaponBadge} · 心法：${activeElement ? `${activeElement}行` : "未设"}`}
          disabled={blocked}
          onConfigure={() => openSlot("arts")}
        />
      </div>

      <dl className="deep-summary-strip" aria-label="深层道途摘要">
        <div><dt>宗门职阶</dt><dd>{details.deepSystemSummaries.sectLabel}</dd></div>
        <div><dt>试炼塔</dt><dd>{details.deepSystemSummaries.pagodaLabel}</dd></div>
        <div><dt>出战灵兽</dt><dd>{details.deepSystemSummaries.activeBeastLabel}</dd></div>
        <div><dt>本命法宝</dt><dd>{details.deepSystemSummaries.natalTreasureLabel}</dd></div>
        <div><dt>炼器共鸣</dt><dd>{details.deepSystemSummaries.forgingResonances.length > 0 ? details.deepSystemSummaries.forgingResonances.join("、") : "未激活"}</dd></div>
      </dl>

      <div className="ui-filter-bar">
        <span className="muted">属性速查（悬停看说明{view.debugMode ? "与公式" : ""}）</span>
        <input
          type="search"
          className="ui-search-input"
          aria-label="筛选属性"
          placeholder="搜索属性名，如：火属性 / 暴击 / 回气…"
          value={statQuery}
          onChange={(event) => setStatQuery(event.target.value)}
        />
      </div>

      <div className="char-stat-sections" aria-label="人物全部属性">
        {groups.length === 0 ? (
          <p className="muted">未找到匹配「{statQuery.trim()}」的属性。</p>
        ) : groups.map((group) => (
          <section key={group.id} className="char-stat-group" aria-label={group.title}>
            <h3>{group.title}</h3>
            <dl className="char-stat-grid">
              {group.items.map((detail) => (
                <StatHoverItem
                  key={detail.key}
                  detail={detail}
                  debugMode={view.debugMode}
                  alignRight={group.alignRight}
                  placeAbove={group.placeAbove}
                />
              ))}
            </dl>
          </section>
        ))}
      </div>
    </section>
  )
}
