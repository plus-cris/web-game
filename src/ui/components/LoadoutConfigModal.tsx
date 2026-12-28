import { useEffect, useState } from "react"
import { formatStatModifier } from "../../app/presentation.ts"
import { WEAPON_TYPES } from "../../modules/battle/index.ts"
import type { BattleElement, BattleMove, ShieldSource, WeaponType } from "../../modules/battle/index.ts"
import { AFFIX_TIER_LABELS, queryAffixModifiers } from "../../modules/forging/index.ts"
import type { ForgedEquipmentImprint } from "../../modules/forging/index.ts"
import { EQUIPMENT_ORIGIN_TAGS, EQUIPMENT_SLOT_LABELS, queryInventoryTable } from "../../modules/inventory/index.ts"
import type { EquipmentItemDefinition, EquipmentOriginTag, EquipmentSlot } from "../../modules/inventory/index.ts"
import { queryMartialArts, queryTechniqueActiveStatus, queryTechniqueTable } from "../../modules/techniques/index.ts"
import type { ConfigModalTab, GameSession, SessionView } from "../session/GameSession.ts"

const CONFIG_TABS: readonly { readonly id: ConfigModalTab; readonly label: string }[] = [
  { id: "weapon", label: "武器" },
  { id: "armor", label: "防具" },
  { id: "accessory", label: "饰品" },
  { id: "technique", label: "心法" },
  { id: "arts", label: "武技" },
]

const ELEMENT_FILTERS: readonly ("all" | BattleElement)[] = ["all", "木", "火", "土", "金", "水"]

type ArtFilter = "all" | "compatible" | "weapon" | "elemental"
const ART_FILTERS: readonly { readonly id: ArtFilter; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "compatible", label: "仅看当前可装" },
  { id: "weapon", label: "无属性兵器" },
  { id: "elemental", label: "五行法术" },
]

function renderRarityBadge(imprint: ForgedEquipmentImprint | null) {
  const rarity = imprint?.rarity ?? "凡器"
  const temper = imprint?.temperLevel ?? 0
  return (
    <span className={`rarity-badge rarity-${rarity}`}>
      {rarity}{temper > 0 ? ` +${temper}` : ""}
    </span>
  )
}

function renderImprintAffixes(imprint: ForgedEquipmentImprint | null) {
  if (!imprint) return null
  const affixes = [...imprint.prefixes, ...imprint.suffixes]
  if (affixes.length === 0) return null
  return (
    <div className="implicit-meta">
      锻造词缀：
      {affixes.map((affix, idx) => {
        const modText = queryAffixModifiers(affix, imprint.temperLevel).map(formatStatModifier).join("、")
        return (
          <span key={affix.uid}>
            {idx > 0 ? " · " : ""}
            <span className={`tier-badge tier-${affix.tier}`} title={AFFIX_TIER_LABELS[affix.tier]}>
              T{affix.tier}
            </span>{" "}
            {affix.element ? <span className={`elem-badge elem-${affix.element}`}>{affix.element}</span> : null}
            {affix.element ? " " : ""}
            {affix.name}（{modText}）
          </span>
        )
      })}
    </div>
  )
}

function formatShieldList(shields: readonly ShieldSource[]): string {
  return shields.map((s) => `${s.id}(${s.amount}+${Math.round((s.maxHpRatio ?? 0) * 100)}%气血)`).join("、")
}

function formatEquipmentImplicit(item: EquipmentItemDefinition): string | null {
  const parts: string[] = []
  if (item.implicitModifiers?.length) parts.push(...item.implicitModifiers.map(formatStatModifier))
  if (item.implicitShields?.length) parts.push(`护盾：${formatShieldList(item.implicitShields)}`)
  return parts.length > 0 ? parts.join(" · ") : null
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

/** 人物配置弹窗：复用战报弹窗框架，卡片化配置武器/装备/心法/武技（无下拉框），打开期间暂停事件推进。 */
export function LoadoutConfigModal({ view, session }: { readonly view: SessionView; readonly session: GameSession }) {
  const [weaponFilter, setWeaponFilter] = useState<"all" | WeaponType>("all")
  const [originFilter, setOriginFilter] = useState<"all" | EquipmentOriginTag>("all")
  const [techElementFilter, setTechElementFilter] = useState<"all" | BattleElement>("all")
  const [artFilter, setArtFilter] = useState<ArtFilter>("all")
  const snapshot = view.snapshot
  const isOpen = view.configModalOpen && !!snapshot && !snapshot.battle?.report

  useEffect(() => {
    if (!isOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        session.closeConfigModal()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, session])

  if (!isOpen || !snapshot) return null

  const blocked = view.endgameBlocker !== null || !!snapshot.battle?.report
  const activeTab = view.configModalTab
  const invTable = queryInventoryTable()
  const itemById = new Map(invTable.items.map((item) => [item.id, item]))
  const counts = snapshot.inventory?.counts ?? {}
  const equipped = snapshot.inventory?.equipped ?? { weapon: null, armor: null, accessory: null }
  const imprints = snapshot.forging?.imprints ?? {}
  const equippedWeaponItem = equipped.weapon ? itemById.get(equipped.weapon) : null
  const currentWeaponType = equippedWeaponItem?.category === "equipment" ? (equippedWeaponItem.weaponType ?? null) : null
  const currentWeaponElement = equippedWeaponItem?.category === "equipment" ? (equippedWeaponItem.weaponElement ?? null) : null
  const currentWeaponBadge = currentWeaponType ? (currentWeaponElement ? `${currentWeaponType}·${currentWeaponElement}` : currentWeaponType) : null

  const techniques = snapshot.techniques
  const techTable = queryTechniqueTable()
  const techById = new Map(techTable.techniques.map((item) => [item.id, item]))
  const activeTechElement = (techniques.activeTechniqueId ? techById.get(techniques.activeTechniqueId)?.element : null) ?? null
  const artTable = queryMartialArts()
  const artById = new Map(artTable.map((item) => [item.id, item]))
  const activeStatus = queryTechniqueActiveStatus(techniques, snapshot.time.ticks)

  const renderSlotTab = (slot: EquipmentSlot) => {
    const equippedId = equipped[slot]
    const currentDef = equippedId ? itemById.get(equippedId) : null
    const currentImprint = equippedId ? (imprints[equippedId] ?? null) : null
    const ownedInSlot = invTable.items.filter(
      (item): item is EquipmentItemDefinition =>
        item.category === "equipment" && item.slot === slot && (counts[item.id] ?? 0) > 0,
    )
    const filteredInSlot = ownedInSlot.filter((item) => {
      if (slot === "weapon" && weaponFilter !== "all" && item.weaponType !== weaponFilter) return false
      if (originFilter !== "all" && item.originTag !== originFilter) return false
      return true
    })
    const currentImplicit = currentDef?.category === "equipment" ? formatEquipmentImplicit(currentDef) : null

    return (
      <div className="loadout-section">
        <div className="loadout-current-bar">
          <div>
            <span className="meta-chip">当前{EQUIPMENT_SLOT_LABELS[slot]}</span>{" "}
            {currentDef?.category === "equipment" ? (
              <>
                <strong>{currentDef.name}</strong>{" "}
                {renderRarityBadge(currentImprint)}
                {currentDef.originTag ? (
                  <>
                    {" "}
                    <span className={`origin-badge origin-${currentDef.originTag}`}>
                      {currentDef.originTag}
                    </span>
                  </>
                ) : null}
                {currentDef.weaponType ? (
                  <span className="meta-chip weapon-chip">
                    {" "}
                    {currentDef.weaponElement ? (
                      <>
                        {currentDef.weaponType}·<span className={`elem-badge elem-${currentDef.weaponElement}`}>{currentDef.weaponElement}</span>
                      </>
                    ) : currentDef.weaponType}
                  </span>
                ) : null}
                {currentDef.baseArchetype ? <span className="meta-chip archetype-chip"> {currentDef.baseArchetype}</span> : null}
                {renderImprintAffixes(currentImprint)}
                {currentImplicit ? <p className="implicit-meta">固有【{currentDef.implicitLabel ?? "底材"}】：{currentImplicit}</p> : null}
                <p className="item-meta">基础：{currentDef.modifiers.map(formatStatModifier).join(" · ")}{currentDef.shields?.length ? ` · 护盾：${formatShieldList(currentDef.shields)}` : ""}</p>
              </>
            ) : (
              <span className="muted">当前空置（底材均为凡品 · 穿戴无境界限制）</span>
            )}
          </div>
          {currentDef?.category === "equipment" ? (
            <button type="button" className="ghost-button compact-button" disabled={blocked} onClick={() => session.unequipItem(slot)}>
              卸下当前{EQUIPMENT_SLOT_LABELS[slot]}
            </button>
          ) : null}
        </div>
        {slot === "weapon" ? (
          <>
            <p className="muted loadout-hint">切换或卸下兵器时，不兼容的已装武技会自动卸下（已学记录保留）。</p>
            <div className="ui-filter-bar">
              <div className="ui-filter-group" role="group" aria-label="兵器类型筛选">
                {(["all", ...WEAPON_TYPES] as const).map((wType) => {
                  const active = weaponFilter === wType
                  return (
                    <button
                      key={wType}
                      type="button"
                      aria-pressed={active}
                      className={`ui-filter-pill${active ? " is-active" : ""}`}
                      onClick={() => setWeaponFilter(wType)}
                    >
                      {wType === "all" ? "全部" : wType}
                    </button>
                  )
                })}
              </div>
            </div>
          </>
        ) : (
          <p className="muted loadout-hint">全部装备底材均为凡品，穿戴无境界限制；「掉落·XX」仅表示秘境掉落阶位。</p>
        )}
        <div className="ui-filter-bar">
          <div className="ui-filter-group" role="group" aria-label="装备谱系筛选">
            {(["all", ...EQUIPMENT_ORIGIN_TAGS] as const).map((tag) => {
              const active = originFilter === tag
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  className={`ui-filter-pill${active ? " is-active" : ""}`}
                  onClick={() => setOriginFilter(tag)}
                >
                  {tag === "all" ? "全部谱系" : tag}
                </button>
              )
            })}
          </div>
        </div>
        {filteredInSlot.length > 0 ? (
          <ul className="loadout-card-grid">
            {filteredInSlot.map((item) => {
              const isEquipped = equippedId === item.id
              const imprint = imprints[item.id] ?? null
              const implicitText = formatEquipmentImplicit(item)
              return (
                <li key={item.id} className={`item-card ${isEquipped ? "is-equipped" : ""}`}>
                  <div className="item-card-header">
                    <div className="item-title">
                      <strong>{item.name}</strong>
                      {renderRarityBadge(imprint)}
                      {item.originTag ? (
                        <span className={`origin-badge origin-${item.originTag}`}>
                          {item.originTag}
                        </span>
                      ) : null}
                      {item.weaponType ? (
                        <span className="meta-chip weapon-chip">
                          {item.weaponElement ? (
                            <>
                              {item.weaponType}·<span className={`elem-badge elem-${item.weaponElement}`}>{item.weaponElement}</span>
                            </>
                          ) : item.weaponType}
                        </span>
                      ) : null}
                      {item.baseArchetype ? <span className="meta-chip archetype-chip">{item.baseArchetype}</span> : null}
                      <span className="meta-chip">掉落·{item.realmTier}</span>
                    </div>
                    <span className="qty-badge">×{counts[item.id]}</span>
                  </div>
                  <p className="item-desc">{item.description}</p>
                  {renderImprintAffixes(imprint)}
                  {implicitText ? (
                    <p className="implicit-meta">底材固有【{item.implicitLabel ?? "底材"}】：{implicitText}</p>
                  ) : null}
                  <p className="item-meta">
                    基础：{item.modifiers.map(formatStatModifier).join(" · ")}
                    {item.shields?.length ? ` · 护盾：${formatShieldList(item.shields)}` : ""}
                  </p>
                  <div className="item-actions">
                    {isEquipped ? (
                      <button type="button" className="ghost-button compact-button" disabled={blocked} onClick={() => session.unequipItem(slot)}>
                        卸下
                      </button>
                    ) : (
                      <button type="button" className="primary-button compact-button" disabled={blocked} onClick={() => session.equipItem(item.id)}>
                        穿戴
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : ownedInSlot.length > 0 ? (
          <p className="muted">当前筛选下暂无{EQUIPMENT_SLOT_LABELS[slot]}，点击「全部」查看全部持有装备。</p>
        ) : (
          <p className="muted">行囊中暂无{EQUIPMENT_SLOT_LABELS[slot]}底材，可前往「历练」讨伐妖兽或经奇遇获取。</p>
        )}
      </div>
    )
  }

  const renderTechniqueTab = () => {
    const activeTechDef = techniques.activeTechniqueId ? techById.get(techniques.activeTechniqueId) : null
    const filteredTechIds = techElementFilter === "all"
      ? techniques.knownTechniqueIds
      : techniques.knownTechniqueIds.filter((id) => techById.get(id)?.element === techElementFilter)
    return (
      <div className="loadout-section">
        <div className="loadout-current-bar">
          <div>
            <span className="meta-chip">当前主修心法</span>{" "}
            {activeTechDef ? (
              <>
                <strong>{activeTechDef.name}</strong>
                <span className={`grade-badge grade-${activeTechDef.grade}`}> {activeTechDef.grade}</span>{" "}
                <span className={`elem-badge elem-${activeTechDef.element}`}>{activeTechDef.element}行</span>
                <p className="item-meta">
                  修炼 +{Math.round(activeTechDef.cultivationSpeedBonusBps / 100)}% · 速度上限 {Math.round(activeTechDef.baseSpeedCapBps / 100)}% · 武技位 {activeTechDef.artCapacity ?? 0}
                  {activeStatus.cooldownTicks > 0 ? ` · 主动冷却 ${activeStatus.cooldownTicks} Tick` : ""}
                </p>
              </>
            ) : (
              <span className="muted">尚未设置主修心法（心法无境界限制）</span>
            )}
          </div>
          <div className="loadout-inline-actions">
            {activeTechDef?.activeSkill ? (
              <button type="button" className="primary-button compact-button" disabled={blocked || !activeStatus.available} onClick={() => session.useTechniqueActive()}>
                释放心法主动
              </button>
            ) : null}
            {activeTechDef ? (
              <button type="button" className="ghost-button compact-button" disabled={blocked} onClick={() => session.unequipTechnique()}>
                卸下心法
              </button>
            ) : null}
          </div>
        </div>
        {techniques.knownTechniqueIds.length > 0 ? (
          <div className="ui-filter-bar">
            <div className="ui-filter-group" role="group" aria-label="心法五行筛选">
              {ELEMENT_FILTERS.map((el) => {
                const active = techElementFilter === el
                return (
                  <button
                    key={el}
                    type="button"
                    aria-pressed={active}
                    className={`ui-filter-pill${active ? " is-active" : ""}`}
                    onClick={() => setTechElementFilter(el)}
                  >
                    {el === "all" ? "全部" : el}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
        {filteredTechIds.length > 0 ? (
          <ul className="loadout-card-grid">
            {filteredTechIds.map((id) => {
              const def = techById.get(id)
              const isActive = techniques.activeTechniqueId === id
              return (
                <li key={id} className={`item-card ${isActive ? "is-equipped" : ""}`}>
                  <div className="item-card-header">
                    <div className="item-title">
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
                      修炼 +{Math.round(def.cultivationSpeedBonusBps / 100)}% · 上限 {Math.round(def.baseSpeedCapBps / 100)}% · 武技位 {def.artCapacity ?? 0}
                      {(def.battleModifiers ?? []).length > 0 ? ` · ${def.battleModifiers!.map(formatStatModifier).join(" / ")}` : ""}
                    </p>
                  ) : null}
                  <div className="item-actions">
                    {isActive ? (
                      <button type="button" className="ghost-button compact-button" disabled={blocked} onClick={() => session.unequipTechnique()}>
                        卸下心法
                      </button>
                    ) : (
                      <button type="button" className="primary-button compact-button" disabled={blocked} onClick={() => session.activateTechnique(id)}>
                        设为主修
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : techniques.knownTechniqueIds.length > 0 ? (
          <p className="muted">当前五行筛选下暂无已学心法。</p>
        ) : (
          <p className="muted">尚未习得心法，静待传法机缘或历练掉落。</p>
        )}
      </div>
    )
  }

  const renderArtsTab = () => {
    const knownArts = techniques.knownArtIds ?? []
    const equippedArts = techniques.equippedArtIds ?? []
    const atCap = equippedArts.length >= activeStatus.capacity
    const filteredArts = knownArts.filter((id) => {
      const art = artById.get(id)
      if (!art) return artFilter === "all"
      if (artFilter === "weapon") return !!art.weaponType
      if (artFilter === "elemental") return !!art.element
      if (artFilter === "compatible") {
        const weaponOk = !art.weaponType || currentWeaponType === art.weaponType
        const elementOk = !art.element || activeTechElement === art.element
        return weaponOk && elementOk
      }
      return true
    })
    return (
      <div className="loadout-section">
        <div className="loadout-current-bar">
          <div>
            <span className="meta-chip">当前兵器</span>{" "}
            <strong>{currentWeaponType ? `${equippedWeaponItem?.name}【${currentWeaponBadge}】` : "空手"}</strong>{" "}
            <span className="meta-chip">主修五行</span>{" "}
            <strong>
              {activeTechElement ? <span className={`elem-badge elem-${activeTechElement}`}>{activeTechElement}行</span> : "未设主修"}
            </strong>
            <p className="item-meta">武技位：{equippedArts.length} / {activeStatus.capacity}（无属性武技须对应兵器，伤害随主修心法化五行；有属性武技不限兵器，须主修对应五行心法）</p>
          </div>
          {!currentWeaponType ? (
            <button type="button" className="ghost-button compact-button" onClick={() => session.setConfigModalTab("weapon")}>
              前往配置武器
            </button>
          ) : null}
        </div>
        {knownArts.length > 0 ? (
          <div className="ui-filter-bar">
            <div className="ui-filter-group" role="group" aria-label="武技筛选">
              {ART_FILTERS.map((item) => {
                const active = artFilter === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={`ui-filter-pill${active ? " is-active" : ""}`}
                    onClick={() => setArtFilter(item.id)}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
        {filteredArts.length > 0 ? (
          <ul className="loadout-card-grid">
            {filteredArts.map((id) => {
              const art = artById.get(id)
              const isEquipped = equippedArts.includes(id)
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
                  {art ? <p className="item-meta">{formatArtEffects(art)}</p> : null}
                  <div className="item-actions">
                    {!isEquipped && mismatchHint ? <span className="weapon-mismatch">{mismatchHint}</span> : null}
                    <button
                      type="button"
                      className={isEquipped ? "ghost-button compact-button" : "primary-button compact-button"}
                      disabled={blocked || (!isEquipped && (atCap || weaponMismatch || elementMismatch))}
                      onClick={() => session.equipArts(isEquipped ? equippedArts.filter((item) => item !== id) : [...equippedArts, id])}
                    >
                      {isEquipped ? "卸下武技" : "装配武技"}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : knownArts.length > 0 ? (
          <p className="muted">当前筛选下暂无武技。</p>
        ) : (
          <p className="muted">尚未掌握武技，可随演武入门或历练掉落获得。</p>
        )}
      </div>
    )
  }

  return (
    <div
      className="battle-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) session.closeConfigModal()
      }}
    >
      <section
        className="panel battle-modal loadout-modal"
        role="dialog"
        aria-modal="true"
        aria-label="人物配置"
      >
        <div className="log-header battle-modal-header">
          <div>
            <p className="eyebrow">人物配置中 · 事件暂停推进</p>
            <h2>人物配置（武器 / 装备 / 心法 / 武技）</h2>
          </div>
          <div className="battle-modal-header-right">
            <span className="battle-summary-badge is-playing">事件已暂停</span>
            <button type="button" className="primary-button compact-button" onClick={() => session.closeConfigModal()}>
              关闭配置
            </button>
          </div>
        </div>

        <div className="loadout-modal-tabs" role="tablist" aria-label="人物配置分类">
          {CONFIG_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`ghost-button compact-button ${activeTab === tab.id ? "is-active" : ""}`}
              onClick={() => session.setConfigModalTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="loadout-modal-body" role="tabpanel" aria-label={`${CONFIG_TABS.find((t) => t.id === activeTab)?.label ?? ""}配置`}>
          {activeTab === "weapon" || activeTab === "armor" || activeTab === "accessory"
            ? renderSlotTab(activeTab)
            : activeTab === "technique"
              ? renderTechniqueTab()
              : renderArtsTab()}
        </div>

        <div className="battle-modal-actions">
          <span className="muted battle-autoclose-hint">关闭弹窗后恢复原有速度自动推进</span>
          <button type="button" className="primary-button compact-button" onClick={() => session.closeConfigModal()}>
            完成配置
          </button>
        </div>
      </section>
    </div>
  )
}
