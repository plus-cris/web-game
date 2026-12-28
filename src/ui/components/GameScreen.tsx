import { BattleReportModal, BattleSummaryPanel } from "./LogPanel.tsx"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import type { ConfigModalTab, GameSession, SessionView } from "../session/GameSession.ts"
import { Icon } from "./Scenery.tsx"
import { BaziDetails } from "./BaziDetails.tsx"
import { GameplayPanel, InventoryPanel, ExplorationPanel } from "./GameplayPanel.tsx"
import { CharacterSheetPanel } from "./CharacterSheetPanel.tsx"
import { ForgingPanel } from "./ForgingPanel.tsx"
import { SectPanel } from "./SectPanel.tsx"
import { SanctuaryPanel } from "./SanctuaryPanel.tsx"
import { PagodaPanel } from "./PagodaPanel.tsx"
import { LoadoutConfigModal } from "./LoadoutConfigModal.tsx"
import { StatusBar } from "./StatusBar.tsx"
import { elapsedSeasons } from "../../core/index.ts"
import type { Command } from "../../core/index.ts"
import { queryCultivationConfig } from "../../modules/cultivation/index.ts"
import { createEmptyForgingState, queryForgingLoadout } from "../../modules/forging/index.ts"
import { createEmptyInventoryState, queryInventoryTable } from "../../modules/inventory/index.ts"
import { queryPagodaConfig } from "../../modules/pagoda/index.ts"
import {
  querySanctuaryConfig,
  SANCTUARY_FACILITY_IDS,
  SANCTUARY_FACILITY_MAX_LEVEL,
} from "../../modules/sanctuary/index.ts"
import { querySectConfig } from "../../modules/sect/index.ts"
import type { SectElementKey } from "../../modules/sect/index.ts"
import { queryMartialArts, queryTechniqueActiveStatus, queryTechniqueTable } from "../../modules/techniques/index.ts"
import type { IconName } from "./Scenery.tsx"
import {
  AFFINITY_LABELS, AFFINITY_ORDER, ATTRIBUTE_LABELS, ATTRIBUTE_ORDER,
  formatMainRoot, formatTalent,
} from "../../app/presentation.ts"

const DESTINATIONS = [
  { id: "practice", label: "修炼", icon: "lotus" },
  { id: "character", label: "人物", icon: "person" },
  { id: "inventory", label: "行囊", icon: "bag" },
  { id: "exploration", label: "历练", icon: "mountain" },
  { id: "forging", label: "炼器", icon: "hammer" },
  { id: "sect", label: "宗门", icon: "sect" },
  { id: "sanctuary", label: "洞府", icon: "sanctuary" },
  { id: "pagoda", label: "试炼塔", icon: "pagoda" },
] as const satisfies readonly { id: string; label: string; icon: IconName }[]

type DestinationId = (typeof DESTINATIONS)[number]["id"]

interface DockDotInfo {
  readonly warn?: boolean
  readonly hint: string
}

interface AdvisorItem {
  readonly id: string
  readonly label: string
  readonly warn?: boolean
  readonly onClick: () => void
}

const OVERVIEW_LINK_STYLE = {
  background: "none",
  border: 0,
  padding: 0,
  font: "inherit",
  color: "inherit",
  cursor: "pointer",
  textDecoration: "underline dotted",
  textUnderlineOffset: "3px",
  textAlign: "right" as const,
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable
}

/** 三栏界面只消费会话视图；导航属于临时 UI 状态，不写入游戏快照。 */
export function GameScreen(props: { readonly session: GameSession; readonly view: SessionView }) {
  const { session, view } = props
  const snapshot = view.snapshot
  const character = snapshot?.player.character ?? null
  const [activeSection, setActiveSection] = useState<DestinationId>("practice")
  const [hotkeyOpen, setHotkeyOpen] = useState(false)
  const prefix = useId()
  const tabs = useRef(new Map<string, HTMLButtonElement>())

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % DESTINATIONS.length; break
      case "ArrowLeft": next = (index + DESTINATIONS.length - 1) % DESTINATIONS.length; break
      case "Home": next = 0; break
      case "End": next = DESTINATIONS.length - 1; break
      default: return
    }
    const target = DESTINATIONS[next]
    if (!target) return
    event.preventDefault()
    setActiveSection(target.id)
    tabs.current.get(target.id)?.focus()
  }

  const equippedWeaponId = snapshot?.inventory?.equipped.weapon ?? null
  const invTable = queryInventoryTable()
  const itemById = useMemo(() => new Map(invTable.items.map((item) => [item.id, item])), [invTable.items])
  const equippedWeapon = equippedWeaponId ? itemById.get(equippedWeaponId) ?? null : null
  const weaponTypeLabel = equippedWeapon?.category === "equipment" && equippedWeapon.weaponType
    ? `【${equippedWeapon.weaponElement ? `${equippedWeapon.weaponType}·${equippedWeapon.weaponElement}` : equippedWeapon.weaponType}】`
    : ""
  const blocked = view.endgameBlocker !== null || !!snapshot?.battle?.report
  const blockerReason = view.endgameBlocker?.reason ?? (snapshot?.battle?.report ? "请先看完战报并继续" : null)
  const currentSeason = elapsedSeasons(snapshot?.time.ticks ?? 0)
  const realmIndex = snapshot
    ? Math.max(0, queryCultivationConfig().nodes.findIndex((n) => n.stage === snapshot.cultivation.stage && n.phase === snapshot.cultivation.phase))
    : 0
  const inventoryState = snapshot?.inventory ?? createEmptyInventoryState()
  const forgingState = snapshot?.forging ?? createEmptyForgingState()
  const forgingLoadout = queryForgingLoadout(forgingState, inventoryState.equipped)
  const deepSummaries = view.characterDetails?.deepSystemSummaries
  const dispatchCommand = <TType extends string, TPayload, TResult>(command: Command<TType, TPayload, TResult>) => {
    session.dispatch(command)
  }

  const togglePause = useCallback(() => {
    if (blocked || view.configModalOpen || view.battleModalOpen || view.error !== null) return
    session.setSpeed(view.speed === 0 ? 1 : 0)
  }, [blocked, session, view.battleModalOpen, view.configModalOpen, view.error, view.speed])

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === "Escape") {
        if (hotkeyOpen) {
          event.preventDefault()
          setHotkeyOpen(false)
        }
        return
      }
      if (isEditableTarget(event.target)) return
      if (event.key === "?") {
        event.preventDefault()
        setHotkeyOpen((prev) => !prev)
        return
      }
      if (event.key === " " || event.code === "Space") {
        if (event.target instanceof HTMLElement && event.target.tagName === "BUTTON") return
        if (hotkeyOpen || blocked || view.configModalOpen || view.battleModalOpen || view.error !== null) return
        event.preventDefault()
        togglePause()
        return
      }
      if (/^[1-8]$/.test(event.key) && !view.configModalOpen && !view.battleModalOpen) {
        const dest = DESTINATIONS[Number(event.key) - 1]
        if (!dest) return
        event.preventDefault()
        setActiveSection(dest.id)
        setHotkeyOpen(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [blocked, hotkeyOpen, togglePause, view.battleModalOpen, view.configModalOpen, view.error])

  const { dockDots, advisors } = useMemo(() => {
    const dots: Partial<Record<DestinationId, DockDotInfo>> = {}
    const tips: AdvisorItem[] = []
    if (!snapshot) return { dockDots: dots, advisors: tips }

    const counts = inventoryState.counts
    const equipped = inventoryState.equipped
    const techniques = snapshot.techniques
    const artTable = queryMartialArts()
    const activeTechStatus = queryTechniqueActiveStatus(techniques, snapshot.time.ticks)
    const activeTechElement = techniques.activeTechniqueId
      ? (queryTechniqueTable().techniques.find((entry) => entry.id === techniques.activeTechniqueId)?.element ?? null)
      : null

    // 低血量警示
    const maxHp = Math.max(1, view.characterDetails?.battleStats.maxHp ?? snapshot.resourceCaps?.气血.max ?? 100)
    const hpRatio = snapshot.resources.气血 / maxHp
    if (hpRatio < 0.35 && !blocked) {
      tips.push({
        id: "low-hp",
        label: `气血偏低（${Math.round(hpRatio * 100)}%），宜服丹调养`,
        warn: true,
        onClick: () => setActiveSection("inventory"),
      })
    }

    // 修炼：可突破
    if (view.breakthrough?.available) {
      dots.practice = { hint: "可尝试突破" }
      tips.push({
        id: "breakthrough",
        label: "修为已满，可尝试突破",
        onClick: () => setActiveSection("practice"),
      })
    }

    // 人物：空置槽位且有可装项
    let emptySlotTarget: ConfigModalTab | null = null
    const hasOwnedInSlot = (slot: "weapon" | "armor" | "accessory") =>
      invTable.items.some((item) => item.category === "equipment" && item.slot === slot && (counts[item.id] ?? 0) > 0)
    if (equipped.weapon === null && hasOwnedInSlot("weapon")) emptySlotTarget = "weapon"
    else if (equipped.armor === null && hasOwnedInSlot("armor")) emptySlotTarget = "armor"
    else if (equipped.accessory === null && hasOwnedInSlot("accessory")) emptySlotTarget = "accessory"
    else if (techniques.activeTechniqueId === null && techniques.knownTechniqueIds.length > 0) emptySlotTarget = "technique"
    else if ((techniques.equippedArtIds?.length ?? 0) < activeTechStatus.capacity) {
      const currentWeaponType = equippedWeapon?.category === "equipment" ? (equippedWeapon.weaponType ?? null) : null
      const equippedArtSet = new Set(techniques.equippedArtIds ?? [])
      const hasCompatibleArt = (techniques.knownArtIds ?? []).some((id) => {
        if (equippedArtSet.has(id)) return false
        const art = artTable.find((entry) => entry.id === id)
        if (!art) return false
        if (art.weaponType && currentWeaponType !== art.weaponType) return false
        if (art.element && activeTechElement !== art.element) return false
        return true
      })
      if (hasCompatibleArt) emptySlotTarget = "arts"
    }
    if (emptySlotTarget !== null) {
      dots.character = { hint: "存在空置槽位可配置" }
      if (!blocked) {
        const slotLabels: Readonly<Record<ConfigModalTab, string>> = {
          weapon: "兵器",
          armor: "防具",
          accessory: "饰品",
          technique: "主修心法",
          arts: "武技",
        }
        const target = emptySlotTarget
        tips.push({
          id: "empty-slot",
          label: `${slotLabels[target]}空置，点击配置`,
          onClick: () => session.openConfigModal(target),
        })
      }
    }

    // 行囊：有可炼制丹方
    const canCraftAny = invTable.recipes.some((recipe) =>
      recipe.ingredients.every((ing) => (counts[ing.itemId] ?? 0) >= ing.count),
    )
    if (canCraftAny) {
      dots.inventory = { hint: "有可炼制丹方" }
    }

    // 炼器：已穿戴装备中有未锻造凡器且点灵石 >= 1
    const hasUnforgedEquipped = (["weapon", "armor", "accessory"] as const).some((slot) => {
      const id = equipped[slot]
      return id !== null && !forgingState.imprints[id]
    })
    const canForgeDot = hasUnforgedEquipped && forgingState.currencies.点灵石 >= 1
    if (canForgeDot) {
      dots.forging = { hint: "凡器可点灵锻造" }
    }

    // 宗门：未入门但可拜入 / 已入门且满足晋升条件
    const sectConfig = querySectConfig()
    const sectState = snapshot.sect
    const rep = snapshot.resources.声望
    const affinity = character?.innate.affinity
    let sectJoinable = false
    let sectPromotable = false
    if (sectState && sectState.currentSectId === null) {
      sectJoinable = sectConfig.sects.some((sect) => {
        if (realmIndex < sect.entry.minRealmIndex) return false
        if (sect.entry.minReputation !== undefined && rep < sect.entry.minReputation) return false
        if (sect.entry.maxReputation !== undefined && rep > sect.entry.maxReputation) return false
        if (sect.entry.minAffinity) {
          for (const [key, minVal] of Object.entries(sect.entry.minAffinity) as [SectElementKey, number | undefined][]) {
            if (minVal !== undefined && (affinity?.[key] ?? 0) < minVal) return false
          }
        }
        return true
      })
      if (sectJoinable) {
        dots.sect = { hint: "可拜入宗门" }
        tips.push({ id: "sect-join", label: "符合条件，可拜入宗门", onClick: () => setActiveSection("sect") })
      }
    } else if (sectState && sectState.currentSectId !== null) {
      const currentSect = sectConfig.sects.find((s) => s.id === sectState.currentSectId)
      const nextRank = currentSect?.ranks[sectState.rankIndex + 1]
      if (
        nextRank
        && sectState.contribution >= nextRank.requiredContribution
        && realmIndex >= nextRank.requiredRealmIndex
      ) {
        sectPromotable = true
        dots.sect = { hint: "宗门可晋升职阶" }
        tips.push({ id: "sect-promote", label: `宗门可晋升「${nextRank.rankName}」`, onClick: () => setActiveSection("sect") })
      }
    }

    // 洞府：设施可升级 / 有灵兽但未出战
    const sanctuaryState = snapshot.sanctuary
    const sanctuaryConfig = querySanctuaryConfig()
    const stones = snapshot.resources.灵石
    let sanctuaryActionable = false
    let sanctuaryHint = ""
    if (sanctuaryState) {
      const affordableFacility = SANCTUARY_FACILITY_IDS.some((facilityId) => {
        const level = sanctuaryState.facilities[facilityId]
        if (level >= SANCTUARY_FACILITY_MAX_LEVEL) return false
        const def = sanctuaryConfig.facilities.find((f) => f.id === facilityId)
        const nextLevelDef = def?.levels[level]
        if (!nextLevelDef) return false
        if (stones < nextLevelDef.cost.stones) return false
        return nextLevelDef.cost.materials.every((m) => (counts[m.itemId] ?? 0) >= m.count)
      })
      const idleBeast = Object.keys(sanctuaryState.beasts).length > 0 && sanctuaryState.activeBeastId === null
      if (affordableFacility) {
        sanctuaryActionable = true
        sanctuaryHint = "洞府设施可升级"
      } else if (idleBeast) {
        sanctuaryActionable = true
        sanctuaryHint = "已有灵兽待出战"
      }
    }
    if (sanctuaryActionable) {
      dots.sanctuary = { hint: sanctuaryHint }
    }

    // 试炼塔：可扫荡
    const pagodaState = snapshot.pagoda
    const pagodaConfig = queryPagodaConfig()
    const highestCleared = pagodaState?.highestClearedFloor ?? 0
    const lastSweepSeason = pagodaState?.lastSweepSeason ?? null
    const cooldownRemaining = lastSweepSeason === null
      ? 0
      : Math.max(0, pagodaConfig.sweepCooldownSeasons - (currentSeason - lastSweepSeason))
    if (highestCleared >= 1 && cooldownRemaining === 0) {
      dots.pagoda = { hint: "试炼塔可扫荡" }
      tips.push({ id: "pagoda-sweep", label: "试炼塔扫荡冷却就绪", onClick: () => setActiveSection("pagoda") })
    }

    if (canForgeDot && tips.length < 3) {
      tips.push({ id: "forge", label: "凡器可点灵锻造", onClick: () => setActiveSection("forging") })
    }
    if (sanctuaryActionable && tips.length < 3) {
      tips.push({ id: "sanctuary", label: sanctuaryHint, onClick: () => setActiveSection("sanctuary") })
    }
    if (!sectJoinable && !sectPromotable && canCraftAny && tips.length < 3) {
      tips.push({ id: "alchemy", label: "行囊有可炼制丹方", onClick: () => setActiveSection("inventory") })
    }

    if (view.endgameBlocker !== null && !snapshot.battle?.report) {
      dots.practice = { hint: "此生已终 · 可再入轮回", warn: true }
    }

    return { dockDots: dots, advisors: tips.slice(0, 3) }
  }, [
    blocked,
    character?.innate.affinity,
    currentSeason,
    equippedWeapon,
    forgingState.currencies.点灵石,
    forgingState.imprints,
    invTable.items,
    invTable.recipes,
    inventoryState.counts,
    inventoryState.equipped,
    realmIndex,
    session,
    snapshot,
    view.breakthrough?.available,
    view.characterDetails?.battleStats.maxHp,
    view.endgameBlocker,
  ])

  return (
    <div className="game-shell">
      <a className="skip-link" href="#journey">跳至主要内容</a>
      <StatusBar
        view={view}
        onSave={() => session.save()}
        onRestart={() => session.backToStart()}
        onToggleDebug={(enabled) => session.setDebugMode(enabled)}
        onTogglePause={togglePause}
        onToggleShortcuts={() => setHotkeyOpen((open) => !open)}
      />

      <main className="game-main">
        {view.error !== null ? <div className="error-banner" role="alert">
          <span>{view.error}</span><button type="button" className="ghost-button" onClick={() => session.dismissError()}>知道了</button>
        </div> : null}

        <div className="three-columns">
          <aside className="left-column" aria-label="角色信息">
            {character !== null ? <CharacterPanel view={view} onOpenSheet={() => setActiveSection("character")} /> : null}
          </aside>
          <section className="center-column" id="journey" aria-label="玩法" tabIndex={-1}>
            {DESTINATIONS.map(({ id }) => <div key={id} role="tabpanel" id={`${prefix}-${id}-panel`} aria-labelledby={`${prefix}-${id}-tab`} hidden={activeSection !== id} tabIndex={0}>
              {id === "practice" ? <GameplayPanel session={session} view={view} />
                : id === "character" ? <CharacterSheetPanel session={session} view={view} />
                : id === "inventory" ? <InventoryPanel session={session} view={view} />
                : id === "exploration" ? <ExplorationPanel session={session} view={view} />
                : id === "forging" ? (
                  <ForgingPanel
                    state={forgingState}
                    inventoryState={inventoryState}
                    loadoutSummary={forgingLoadout}
                    disabled={blocked}
                    onDispatch={dispatchCommand}
                  />
                )
                : id === "sect" ? (
                  <SectPanel
                    state={snapshot?.sect ?? null}
                    currentSeason={currentSeason}
                    realmIndex={realmIndex}
                    reputation={snapshot?.resources.声望 ?? 0}
                    affinity={character?.innate.affinity}
                    spiritStones={snapshot?.resources.灵石 ?? 0}
                    itemCounts={inventoryState.counts}
                    blocked={blocked}
                    knownTechniqueIds={snapshot?.techniques.knownTechniqueIds ?? []}
                    knownArtIds={snapshot?.techniques.knownArtIds ?? []}
                    onDispatch={dispatchCommand}
                  />
                )
                : id === "sanctuary" ? (
                  <SanctuaryPanel
                    state={snapshot?.sanctuary ?? null}
                    realmIndex={realmIndex}
                    stones={snapshot?.resources.灵石 ?? 0}
                    itemCounts={inventoryState.counts}
                    disabled={blocked}
                    onDispatch={dispatchCommand}
                  />
                )
                : (
                  <PagodaPanel
                    state={snapshot?.pagoda ?? null}
                    currentSeason={currentSeason}
                    blocked={blocked}
                    blockerReason={blockerReason}
                    onDispatch={dispatchCommand}
                  />
                )}
            </div>)}
          </section>
          <aside className="right-column" aria-label="修行概览">
            <section className="panel overview-panel" aria-label="当前修行">
              <div className="panel-heading"><h2>当前修行</h2><span className="section-number">道途小记</span></div>
              <dl className="fact-list compact-facts">
                <div><dt>境界</dt><dd>{snapshot?.cultivation.stage}{snapshot?.cultivation.phase}</dd></div>
                <div><dt>累计修为</dt><dd>{snapshot?.cultivation.exp}</dd></div>
                <div><dt>修炼倍率</dt><dd>{view.characterDetails?.cultivationEfficiencyDetail.displayValue ?? "100%"}</dd></div>
                <div>
                  <dt>主修功法</dt>
                  <dd>
                    <button
                      type="button"
                      style={OVERVIEW_LINK_STYLE}
                      disabled={blocked}
                      title="点击配置主修心法"
                      onClick={() => session.openConfigModal("technique")}
                    >
                      {snapshot?.techniques.activeTechniqueId ?? "尚未习得"}
                    </button>
                  </dd>
                </div>
                <div>
                  <dt>当前兵器</dt>
                  <dd>
                    <button
                      type="button"
                      style={OVERVIEW_LINK_STYLE}
                      disabled={blocked}
                      title="点击配置当前兵器"
                      onClick={() => session.openConfigModal("weapon")}
                    >
                      {equippedWeapon ? `${equippedWeapon.name}${weaponTypeLabel}` : "空手"}
                    </button>
                  </dd>
                </div>
                <div><dt>灵石 / 声望</dt><dd>{snapshot?.resources.灵石} / {snapshot?.resources.声望}</dd></div>
                <div>
                  <dt>宗门</dt>
                  <dd>
                    <button
                      type="button"
                      style={OVERVIEW_LINK_STYLE}
                      title="前往宗门"
                      onClick={() => setActiveSection("sect")}
                    >
                      {deepSummaries?.sectLabel ?? "散修"}
                    </button>
                  </dd>
                </div>
                <div>
                  <dt>试炼塔</dt>
                  <dd>
                    <button
                      type="button"
                      style={OVERVIEW_LINK_STYLE}
                      title="前往试炼塔"
                      onClick={() => setActiveSection("pagoda")}
                    >
                      {deepSummaries?.pagodaLabel ?? "第 0 层"}
                    </button>
                  </dd>
                </div>
                <div>
                  <dt>灵兽 / 法宝</dt>
                  <dd>
                    <button
                      type="button"
                      style={OVERVIEW_LINK_STYLE}
                      title="前往洞府"
                      onClick={() => setActiveSection("sanctuary")}
                    >
                      {deepSummaries ? `${deepSummaries.activeBeastLabel} / ${deepSummaries.natalTreasureLabel}` : "未出战 / 未凝练"}
                    </button>
                  </dd>
                </div>
                {deepSummaries && deepSummaries.forgingResonances.length > 0 ? (
                  <div>
                    <dt>炼器共鸣</dt>
                    <dd>
                      <button
                        type="button"
                        style={OVERVIEW_LINK_STYLE}
                        title="前往炼器"
                        onClick={() => setActiveSection("forging")}
                      >
                        {deepSummaries.forgingResonances.join("、")}
                      </button>
                    </dd>
                  </div>
                ) : null}
              </dl>
              {advisors.length > 0 ? (
                <div className="advisor-list" aria-label="道途指引">
                  {advisors.map((tip) => (
                    <button
                      key={tip.id}
                      type="button"
                      className={`advisor-chip${tip.warn ? " is-warn" : ""}`}
                      onClick={tip.onClick}
                    >
                      {tip.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </section>
            <BattleSummaryPanel session={session} view={view} />
          </aside>
        </div>
      </main>

      <nav className="bottom-dock" aria-label="底部导航">
        <span className="dock-brand-note">一世一浮沉 · 初卷</span>
        <div className="dock-links" role="tablist" aria-label="玩法分类">{DESTINATIONS.map(({ id, label, icon }, index) => {
          const dot = dockDots[id]
          const shortcutKey = index + 1
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${prefix}-${id}-tab`}
              aria-controls={`${prefix}-${id}-panel`}
              aria-selected={activeSection === id}
              tabIndex={activeSection === id ? 0 : -1}
              title={dot ? `${label} [${shortcutKey}] · ${dot.hint}` : `${label} [${shortcutKey}]`}
              ref={element => { if (element) tabs.current.set(id, element); else tabs.current.delete(id) }}
              onClick={() => setActiveSection(id)}
              onKeyDown={event => navigate(event, index)}
            >
              <Icon name={icon} /><span>{label}</span>
              {dot ? <i className={dot.warn ? "dock-dot dock-dot-warn" : "dock-dot"} aria-hidden="true" /> : null}
            </button>
          )
        })}</div>
        <span className="dock-hint">
          {view.configModalOpen
            ? "配置中 · 已暂停"
            : view.battleModalOpen
              ? "战报中 · 已暂停"
              : (
                <>
                  悬停人物属性看公式 · <kbd className="kbd-hint">?</kbd> 快捷键
                </>
              )}
        </span>
      </nav>
      {hotkeyOpen ? (
        <div
          className="hotkey-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setHotkeyOpen(false)
          }}
        >
          <section className="panel hotkey-popover" role="dialog" aria-modal="true" aria-label="快捷键与操作指南">
            <div className="panel-heading">
              <h2>快捷键与操作指南</h2>
              <button type="button" className="ghost-button compact-button" onClick={() => setHotkeyOpen(false)}>
                关闭
              </button>
            </div>
            <dl className="hotkey-list">
              <div><dt><kbd className="kbd-hint">Space</kbd></dt><dd>暂停 / 恢复时间推进（非弹窗状态）</dd></div>
              <div><dt><kbd className="kbd-hint">1</kbd> – <kbd className="kbd-hint">8</kbd></dt><dd>快速切换底部 8 大功能页签</dd></div>
              <div><dt><kbd className="kbd-hint">←</kbd> / <kbd className="kbd-hint">→</kbd></dt><dd>在战报弹窗中切换上一 / 下一回合</dd></div>
              <div><dt><kbd className="kbd-hint">Space</kbd>（推演中）</dt><dd>在战报推演弹窗中显示全部招式</dd></div>
              <div><dt><kbd className="kbd-hint">?</kbd></dt><dd>打开或关闭本快捷键指南</dd></div>
              <div><dt><kbd className="kbd-hint">Esc</kbd></dt><dd>关闭当前弹窗或快捷键指南</dd></div>
            </dl>
          </section>
        </div>
      ) : null}
      <LoadoutConfigModal session={session} view={view} />
      <BattleReportModal session={session} view={view} />
    </div>
  )
}

function CharacterPanel(props: { readonly view: SessionView; readonly onOpenSheet: () => void }) {
  const character = props.view.snapshot?.player.character
  if (character === null || character === undefined) return null
  const { innate, life } = character
  // 仅用于图形相对长度，亲和原值不变，也不假定游戏数值上限为 100。
  const affinityScale = Math.max(1, ...AFFINITY_ORDER.map((key) => innate.affinity[key]))
  return (
    <section className="panel character-panel" id="character" aria-labelledby="character-title" tabIndex={-1}>
      <div className="panel-heading"><h2 id="character-title">命格</h2><span className="section-number">壹 / 本我</span></div>
      <div className="character-identity">
        <div className="root-emblem">{innate.mainRootElement}<span>灵根</span></div>
        <p>{character.name ? <strong>{character.name}</strong> : "此身入尘世"}<small>{character.name ? "命由天定，道由己生" : "命由天定"}</small></p>
      </div>
      <BaziDetails bazi={innate.bazi} />
      <dl className="fact-list compact-facts">
        <div><dt>主灵根</dt><dd>{formatMainRoot(innate.mainRootElement)}</dd></div>
        <div><dt>命格品级</dt><dd>{formatTalent(innate.innateTalent)}</dd></div>
        <div><dt>寿元</dt><dd>{life.lifespanLimit > life.naturalLifespan ? `${life.lifespanLimit} 年（先天 ${life.naturalLifespan}）` : `${life.naturalLifespan} 年`}</dd></div>
      </dl>
      <h3>五行亲和<small>相对值</small></h3>
      <ul className="affinity-list">
        {AFFINITY_ORDER.map((key) => (
          <li key={key}>
            <span className="affinity-label">{AFFINITY_LABELS[key]}</span>
            <span className="affinity-bar" role="meter" aria-label={`${AFFINITY_LABELS[key]}行亲和`} aria-valuemin={0} aria-valuemax={affinityScale} aria-valuenow={innate.affinity[key]}>
              <span
                className={`affinity-fill affinity-${key}`}
                style={{ width: `${Math.max(0, innate.affinity[key]) / affinityScale * 100}%` }}
              />
            </span>
            <span className="affinity-value">{character.innate.affinity[key]}</span>
          </li>
        ))}
      </ul>
      <h3>先天五维</h3>
      <ul className="attribute-list compact-attr-list">
        {ATTRIBUTE_ORDER.map((key) => (
          <li key={key}>
            <span>{ATTRIBUTE_LABELS[key]}</span>
            <strong>{innate.attributes[key]}</strong>
          </li>
        ))}
      </ul>
      <button type="button" className="ghost-button compact-button sheet-shortcut-btn" onClick={props.onOpenSheet}>
        查看全属性与配置
      </button>
    </section>
  )
}

