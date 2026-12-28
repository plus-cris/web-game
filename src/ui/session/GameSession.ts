import { SAVE_KEY, encodeSave, decodeSave, peekLocalSave } from "./localSave.ts"
import type { LocalSaveSummary } from "./localSave.ts"
import { generateTrueRandomName, generateTrueRandomSeed } from "./trueRandom.ts"
import { queryCharacterNamePool } from "../../modules/rebirth/index.ts"
import { battleReveal } from "../../modules/battle/index.ts"
import type { BattleReport } from "../../modules/battle/index.ts"
import { battleContinue, playerCharacterDetailsQuery } from "../../app/BattleRuntime.ts"
import type { PlayerCharacterDetails } from "../../app/characterDetails.ts"
import { techniquesEquip, techniquesEquipArts, techniquesUseActive, techniquesActivate } from "../../modules/techniques/index.ts"
import { inventoryCraftRecipe, inventoryEquip, inventoryUnequip, inventoryUseConsumable } from "../../modules/inventory/index.ts"
import type { EquipmentSlot } from "../../modules/inventory/index.ts"
import { explorationChallenge } from "../../modules/exploration/index.ts"
import { REPORT_PLAYBACK } from "../../data/module/battle/index.ts"
import type { BreakthroughPreview } from "../../modules/cultivation/index.ts"
import { cultivationBreakthrough, breakthroughPreviewQuery } from "../../modules/cultivation/index.ts"
import { issueCommand, TICKS_PER_YEAR, TICKS_PER_SEASON, calendarFromTicks, formatSeason } from "../../core/index.ts"
import type { Command } from "../../core/index.ts"
import { createGameRuntime } from "../../app/createGameRuntime.ts"
import type { GameRuntime, GameRuntimeRestoreState, GameSnapshot, PublicGameEvent } from "../../app/createGameRuntime.ts"
import { runQuery } from "../../core/index.ts"
import { characterEndgameBlockerQuery } from "../../modules/character/index.ts"
import type { CharacterEndgameBlocker } from "../../modules/character/index.ts"
import { resolvePagodaBossTier } from "../../modules/pagoda/index.ts"

/**
 * 游戏会话适配层（前端与 app Runtime 之间的唯一桥梁）。
 *
 * 职责：
 * - 创建 / 替换 Runtime（新局构造期已完成投胎与世界生成，这里绝不重复创建命令）；
 * - 缓存只读快照与终局查询结果（getView 返回缓存引用，供 useSyncExternalStore 使用）；
 * - 玩家日志只经 runtime.subscribe 单路径收集（不重复消费 dispatch 返回的 events）；
 * - 命令异常兜底：停止操作、回读快照、暴露可操作错误，不自动重试已结算命令；
 * - 退订、dispose 与重新开始时的旧会话清理。
 *
 * UI 组件不持有 Runtime / Bus，只面对本类的视图与动作方法。
 */

/** 玩家日志条目。session 类是会话元信息（开局记录），其余均来自公开事件流。 */
export type LogEntryKind = "session" | PublicGameEvent["type"]

export interface LogEntry {
  readonly seq: number
  readonly kind: LogEntryKind
  readonly text: string
}

export type PlaybackSpeed = 0 | 1 | 2 | 4

export type SessionPhase = "start" | "playing"

export type ConfigModalTab = "weapon" | "armor" | "accessory" | "technique" | "arts"

export interface SessionView {
  readonly breakthrough: BreakthroughPreview | null
  readonly characterDetails: PlayerCharacterDetails | null
  readonly lastBattle: BattleReport | null
  readonly battleModalOpen: boolean
  readonly configModalOpen: boolean
  readonly configModalTab: ConfigModalTab
  readonly debugMode: boolean
  readonly phase: SessionPhase
  /** 本局种子（用于复现），未开局为 null */
  readonly seed: number | null
  /** 是否存在可恢复的本地存档 */
  readonly hasSave: boolean
  /** 本地存档简要信息（无存档或损坏时为 null） */
  readonly saveSummary: LocalSaveSummary | null
  /** 进入投胎页面的原因：initial（首次/重开） | reincarnate（身故后再入轮回） */
  readonly rebirthReason: "initial" | "reincarnate"
  /** 每次进入投胎页递增，驱动前端重掷全新真随机种子与姓名 */
  readonly rebirthRevision: number
  /** 最新只读快照缓存（playing 阶段非空） */
  readonly snapshot: GameSnapshot | null
  /** Character 终局查询结果（null = 本局未结束） */
  readonly endgameBlocker: CharacterEndgameBlocker | null
  readonly log: readonly LogEntry[]
  /** 可操作错误信息（命令异常、监听器异常等），可关闭 */
  readonly error: string | null
  readonly automatic: boolean
  readonly saveNotice?: string
  readonly speed: PlaybackSpeed
}

export interface GameSessionDeps {
  readonly storage?: Pick<Storage, "getItem" | "setItem">
  readonly restoreRuntime?: (state: GameRuntimeRestoreState) => GameRuntime
  /** 测试可注入工厂以统计 Runtime 创建次数；默认走生产装配 */
  readonly createRuntime?: (seed: number, characterName?: string) => GameRuntime
  /** 投胎真随机种子生成源（默认 Web Crypto CSPRNG） */
  readonly generateSeed?: () => number
  /** 投胎真随机姓名生成源（默认 Web Crypto CSPRNG + 修仙姓名库） */
  readonly generateName?: () => string
}

export const LOG_KIND_LABELS: Readonly<Record<LogEntryKind, string>> = {
  session: "记录",
  "battle.resolved": "战斗",
  "life_event.triggered": "际遇",
  "life_event.outcome_resolved": "结果",
  "cultivation.gained": "修为",
  "resource.changed": "资源",
  "technique.learned": "功法",
  "technique.activated": "主修",
  "inventory.item_acquired": "行囊",
  "inventory.equipment_changed": "装备",
  "inventory.consumable_used": "丹药",
  "inventory.recipe_crafted": "炼丹",
  "inventory.item_consumed": "消耗",
  "exploration.started": "历练",
  "exploration.completed": "战果",
  "forging.currency_changed": "通货",
  "forging.equipment_forged": "炼器",
  "forging.equipment_salvaged": "拆解",
  "sect.joined": "拜宗",
  "sect.left": "离宗",
  "sect.promoted": "晋升",
  "sect.contribution_changed": "贡献",
  "sect.mission_completed": "宗务",
  "sect.treasury_purchased": "宝库",
  "sanctuary.facility_upgraded": "洞府",
  "sanctuary.beast_unlocked": "灵兽",
  "sanctuary.beast_evolved": "进化",
  "sanctuary.beast_deployed": "出战",
  "sanctuary.natal_condensed": "法宝",
  "sanctuary.natal_tempered": "淬宝",
  "sanctuary.periodic_yield": "洞产",
  "pagoda.challenge_started": "登塔",
  "pagoda.floor_cleared": "破塔",
  "pagoda.challenge_failed": "折戟",
  "pagoda.swept": "扫荡",
  "cultivation.breakthrough_attempted": "突破",
  "cultivation.phase_advanced": "进境",
  "cultivation.stage_advanced": "进境",
  "cultivation.breakthrough_failed": "突破",
  "flag.set": "因果",
  "flag.unset": "因果",
  "time.advanced": "纪年",
  "time.season_advanced": "纪季",
  "character.died": "讣告",
  "command.rejected": "拒绝",
}

/** 解析并校验种子输入：非空十进制整数（安全整数范围）；非法返回 null。 */
export function parseSeed(text: string): number | null {
  const trimmed = text.trim()
  if (!/^-?\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isSafeInteger(value) ? value : null
}

const INITIAL_VIEW: SessionView = {
  phase: "start",
  breakthrough: null,
  characterDetails: null,
  lastBattle: null,
  battleModalOpen: false,
  configModalOpen: false,
  configModalTab: "weapon",
  debugMode: true,
  seed: null,
  hasSave: false,
  saveSummary: null,
  rebirthReason: "initial",
  rebirthRevision: 0,
  snapshot: null,
  endgameBlocker: null,
  log: [],
  error: null,
  automatic: false,
  speed: 0,
}

export class GameSession {
  private readonly createRuntime: (seed: number, characterName?: string) => GameRuntime
  private readonly generateSeed: () => number
  private readonly generateName: () => string
  private readonly listeners = new Set<() => void>()
  private runtime: GameRuntime | null = null
  private unsubscribeRuntime: readonly (() => void)[] = []
  private view: SessionView = INITIAL_VIEW
  private logSeq = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private reportTimer: ReturnType<typeof setTimeout> | null = null
  private modalAutoCloseTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly deps: GameSessionDeps = {}) {
    this.createRuntime = deps.createRuntime ?? ((seed, characterName) => createGameRuntime({ seed, characterName }))
    this.generateSeed = deps.generateSeed ?? generateTrueRandomSeed
    this.generateName = deps.generateName ?? generateTrueRandomName
    const saveSummary = this.readSaveSummary()
    this.view = {
      ...INITIAL_VIEW,
      hasSave: saveSummary !== null,
      saveSummary,
    }
  }

  private resolveStorage(): Pick<Storage, "getItem" | "setItem"> | undefined {
    if (this.deps.storage) return this.deps.storage
    try {
      return typeof window !== "undefined" ? window.localStorage : undefined
    } catch {
      return undefined
    }
  }

  private readSaveSummary(): LocalSaveSummary | null {
    return peekLocalSave(this.resolveStorage())
  }

  /** 生成一枚真随机正整数种子（CSPRNG，不消耗游戏内 RNG）。 */
  rollSeed(): number {
    return this.generateSeed()
  }

  /** 生成一个真随机修仙姓名（CSPRNG，不消耗游戏内 RNG）。 */
  rollName(): string {
    return this.generateName()
  }

  /** useSyncExternalStore 的 getSnapshot：始终返回缓存引用，不重新组合。 */
  getView(): SessionView {
    return this.view
  }

  /** useSyncExternalStore 的 subscribe。 */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** 开始新人生。旧会话（Runtime、订阅）先完整清理，再创建新 Runtime。 */
  start(seed: number, characterName?: string): void {
    if (!Number.isSafeInteger(seed)) {
      throw new RangeError(`种子必须为安全整数，收到 ${seed}`)
    }
    const maxLen = queryCharacterNamePool().maxLength
    const trimmedName = characterName?.trim()
    if (characterName !== undefined && (trimmedName === undefined || trimmedName.length === 0 || trimmedName.length > maxLen)) {
      throw new RangeError(`角色姓名去除首尾空白后需为 1～${maxLen} 个字符`)
    }
    const openingText = trimmedName
      ? `${trimmedName}，新的人生开始（种子 ${seed}）`
      : `新的人生开始（种子 ${seed}）`
    const opening: LogEntry = { seq: 0, kind: "session", text: openingText }
    this.openRuntime(this.createRuntime(seed, trimmedName), seed, [opening])
  }

  private openRuntime(runtime: GameRuntime, seed: number, log: readonly LogEntry[]): void {
    const snapshot = runtime.getSnapshot()
    this.teardownRuntime()
    this.runtime = runtime
    this.logSeq = log.length
    this.unsubscribeRuntime = [
      runtime.subscribe(event => this.onGameEvent(event)),
      runtime.subscribeSnapshot(next => this.onSnapshot(next)),
    ]
    const saveSummary = this.readSaveSummary()
    this.view = {
      ...INITIAL_VIEW,
      phase: "playing",
      seed,
      hasSave: saveSummary !== null,
      saveSummary,
      rebirthRevision: this.view.rebirthRevision,
      debugMode: this.view.debugMode,
      log,
      lastBattle: snapshot.battle?.report ?? null,
      battleModalOpen: !!snapshot.battle?.report,
    }
    this.onSnapshot(snapshot)
  }

  save(): void {
    if (!this.runtime || this.view.seed === null) return
    try {
      const storage = this.resolveStorage()
      if (!storage) throw new Error("存储不可用")
      storage.setItem(SAVE_KEY, encodeSave(this.view.seed, this.runtime.getSnapshot(), this.view.log))
      const saveSummary = this.readSaveSummary()
      this.view = { ...this.view, hasSave: saveSummary !== null, saveSummary, saveNotice: "已保存到此设备" }
      this.notify()
    } catch (error) {
      this.onCommandFailure(new Error(`本地保存失败：${error instanceof Error ? error.message : "存储不可用"}`))
    }
  }

  resume(): void {
    if (this.view.phase !== "start") return
    try {
      const storage = this.resolveStorage()
      const raw = storage ? storage.getItem(SAVE_KEY) : null
      if (raw === null) throw new Error("此设备还没有存档")
      const saved = decodeSave(raw, LOG_KIND_LABELS)
      const runtime = this.deps.restoreRuntime?.(saved.state) ?? createGameRuntime({ restore: saved.state })
      this.openRuntime(runtime, saved.seed, saved.log)
    } catch (error) {
      this.view = { ...this.view, error: `无法继续：${error instanceof Error ? error.message : "存储不可用"}` }
      this.notify()
    }
  }

  /** 返回投胎转世页（放弃本局；旧 Runtime 立即释放，并重掷真随机）。 */
  backToStart(reason: "initial" | "reincarnate" = "initial"): void {
    this.teardownRuntime()
    const saveSummary = this.readSaveSummary()
    this.view = {
      ...INITIAL_VIEW,
      hasSave: saveSummary !== null,
      saveSummary,
      rebirthReason: reason,
      rebirthRevision: this.view.rebirthRevision + 1,
    }
    this.notify()
  }

  /** 身故后再入轮回：直接进入全新真随机投胎转世页。 */
  reincarnate(): void {
    this.backToStart("reincarnate")
  }

  /** 推进一年。事件经订阅进入日志；返回形状仅用于控制流判断。 */
  advanceYear(): void {
    this.advanceTicks(TICKS_PER_YEAR)
  }

  private advanceTicks(amount: number): void {
    const runtime = this.runtime
    if (runtime === null || this.view.phase !== "playing") return
    try {
      runtime.advanceTicks(amount)
    } catch (error) {
      this.onCommandFailure(error)
    }
  }

  /** 通用命令派发入口（供各玩法面板与运行时命令复用）。 */
  dispatch<TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ): void {
    const runtime = this.runtime
    if (runtime === null) return
    try {
      runtime.dispatch(command)
    } catch (error) {
      this.onCommandFailure(error)
    }
  }

  showAllBattle(): void { this.dispatch(issueCommand(battleReveal, { all: true })) }
  continueBattle(): void { this.dispatch(issueCommand(battleContinue, undefined)) }
  openBattleModal(): void {
    if (!(this.view.snapshot?.battle?.report ?? this.view.lastBattle)) return
    this.clearTimer()
    if (!this.view.battleModalOpen) {
      this.view = { ...this.view, battleModalOpen: true }
      this.notify()
    }
    if (!this.view.snapshot?.battle?.report) {
      this.scheduleModalAutoClose()
    }
  }
  touchBattleModal(): void {
    if (this.view.battleModalOpen && !this.view.snapshot?.battle?.report) {
      this.scheduleModalAutoClose()
    }
  }
  closeBattleModal(): void {
    if (this.view.snapshot?.battle?.report) return
    this.clearModalAutoCloseTimer()
    if (!this.view.battleModalOpen) return
    this.view = { ...this.view, battleModalOpen: false }
    if (this.view.automatic && this.view.endgameBlocker === null && this.view.error === null && !this.view.configModalOpen) {
      this.scheduleAdvance()
    }
    this.notify()
  }
  openConfigModal(tab: ConfigModalTab = "weapon"): void {
    if (this.view.phase !== "playing" || this.view.snapshot?.battle?.report) return
    this.clearTimer()
    this.view = { ...this.view, configModalOpen: true, configModalTab: tab }
    this.notify()
  }
  setConfigModalTab(tab: ConfigModalTab): void {
    if (!this.view.configModalOpen || this.view.configModalTab === tab) return
    this.view = { ...this.view, configModalTab: tab }
    this.notify()
  }
  closeConfigModal(): void {
    if (!this.view.configModalOpen) return
    this.view = { ...this.view, configModalOpen: false }
    if (
      this.view.automatic
      && this.view.endgameBlocker === null
      && this.view.error === null
      && !this.view.battleModalOpen
      && !this.view.snapshot?.battle?.report
    ) {
      this.scheduleAdvance()
    }
    this.notify()
  }
  setDebugMode(enabled: boolean): void {
    if (this.view.debugMode === enabled) return
    this.view = { ...this.view, debugMode: enabled }
    this.notify()
  }
  unequipTechnique(): void { this.dispatch(issueCommand(techniquesEquip, { id: null })) }
  equipArts(ids: readonly string[]): void { this.dispatch(issueCommand(techniquesEquipArts, { ids })) }
  useTechniqueActive(): void { this.dispatch(issueCommand(techniquesUseActive, undefined)) }

  breakthrough(): void { this.dispatch(issueCommand(cultivationBreakthrough, undefined)) }

  activateTechnique(techniqueId: string): void { this.dispatch(issueCommand(techniquesActivate, { techniqueId })) }

  equipItem(itemId: string): void { this.dispatch(issueCommand(inventoryEquip, { itemId })) }
  unequipItem(slot: EquipmentSlot): void { this.dispatch(issueCommand(inventoryUnequip, { slot })) }
  useConsumable(itemId: string): void { this.dispatch(issueCommand(inventoryUseConsumable, { itemId })) }
  craftRecipe(recipeId: string): void { this.dispatch(issueCommand(inventoryCraftRecipe, { recipeId })) }

  challengeMonster(monsterId: string): void {
    this.dispatch(issueCommand(explorationChallenge, { monsterId }))
  }

  /** 速度只控制真实等待时间；选中档位立即开始，0 为暂停。 */
  setSpeed(speed: PlaybackSpeed): void {
    if (this.view.phase !== "playing" || this.view.endgameBlocker !== null || this.view.error !== null) return
    if (this.view.speed === speed) return
    this.view = { ...this.view, speed, automatic: speed !== 0 }
    this.scheduleAdvance()
    this.notify()
  }

  private clearTimer(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  private clearModalAutoCloseTimer(): void {
    if (this.modalAutoCloseTimer !== null) clearTimeout(this.modalAutoCloseTimer)
    this.modalAutoCloseTimer = null
  }

  private scheduleModalAutoClose(): void {
    this.clearModalAutoCloseTimer()
    const runtime = this.runtime
    if (
      runtime === null
      || this.view.phase !== "playing"
      || !this.view.battleModalOpen
      || this.view.snapshot?.battle?.report
      || this.view.error !== null
    ) {
      return
    }
    this.modalAutoCloseTimer = setTimeout(() => {
      this.modalAutoCloseTimer = null
      if (runtime !== this.runtime || this.view.error !== null) return
      this.closeBattleModal()
    }, REPORT_PLAYBACK.autoCloseMilliseconds)
  }

  private scheduleAdvance(): void {
    this.clearTimer()
    const runtime = this.runtime
    if (
      this.view.speed === 0
      || runtime === null
      || this.view.snapshot?.battle?.report
      || this.view.battleModalOpen
      || this.view.configModalOpen
    ) return
    this.timer = setInterval(() => {
      if (this.runtime === runtime && this.view.automatic) this.advanceTicks(1)
    }, 1000 / this.view.speed)
  }

  dismissError(): void {
    if (this.view.error === null) return
    this.view = { ...this.view, error: null }
    this.notify()
  }

  /** 释放全部订阅与 Runtime。重复调用安全。 */
  dispose(): void {
    this.teardownRuntime()
    this.listeners.clear()
    this.view = INITIAL_VIEW
  }

  // ------------------------------------------------------------------ 内部

  private onGameEvent(event: PublicGameEvent): void {
    if (event.type === "battle.resolved") {
      this.clearTimer()
      this.clearModalAutoCloseTimer()
      this.view = { ...this.view, lastBattle: event.report, battleModalOpen: true, configModalOpen: false }
    }
    const entry = this.toLogEntry(event)
    // 事件通知先于快照通知到达；此处只追加日志，视图随快照通知统一刷新。
    this.view = { ...this.view, log: [...this.view.log, entry] }
  }

  private onSnapshot(snapshot: GameSnapshot): void {
    const endgameBlocker = this.queryEndgameBlocker()
    const wasReporting = !!this.view.snapshot?.battle?.report
    const battleModalOpen = snapshot.battle?.report ? true : this.view.battleModalOpen
    if (endgameBlocker !== null || snapshot.battle?.report || battleModalOpen || this.view.configModalOpen) this.clearTimer()
    const breakthrough = this.runtime?.query(runQuery(breakthroughPreviewQuery, undefined)) ?? null
    const characterDetails = (snapshot.player.character && snapshot.world && this.runtime)
      ? this.runtime.query(runQuery(playerCharacterDetailsQuery, undefined))
      : null
    this.view = {
      ...this.view,
      snapshot,
      endgameBlocker,
      breakthrough,
      characterDetails,
      battleModalOpen,
      automatic: endgameBlocker === null && this.view.automatic,
      speed: endgameBlocker === null ? this.view.speed : 0,
    }
    if (this.reportTimer !== null) clearTimeout(this.reportTimer)
    this.reportTimer = null
    if (snapshot.battle?.report) {
      this.clearModalAutoCloseTimer()
      const runtime = this.runtime
      this.reportTimer = setTimeout(() => {
        this.reportTimer = null
        if (runtime !== this.runtime || this.view.error !== null) return
        const state = this.view.snapshot?.battle
        if (!state?.report) return
        if (state.visible < state.report.facts.length) this.dispatch(issueCommand(battleReveal, {}))
        else this.continueBattle()
      }, REPORT_PLAYBACK.delayMilliseconds)
    } else if (battleModalOpen) {
      if (wasReporting || this.modalAutoCloseTimer === null) this.scheduleModalAutoClose()
    } else {
      this.clearModalAutoCloseTimer()
      if (wasReporting && this.view.automatic) this.scheduleAdvance()
    }
    this.notify()
  }

  /** 终局判定复用 Character 公开查询；通知期间允许查询（不产生副作用）。 */
  private queryEndgameBlocker(): CharacterEndgameBlocker | null {
    const runtime = this.runtime
    if (runtime === null) return null
    return runtime.query(runQuery(characterEndgameBlockerQuery, undefined))
  }

  private toLogEntry(event: PublicGameEvent): LogEntry {
    const seq = this.logSeq++
    switch (event.type) {
      case "battle.resolved": return { seq, kind: event.type, text: "遭遇战斗，正在播放战报" }
      case "life_event.triggered":
        return { seq, kind: event.type, text: event.eventId }
      case "life_event.outcome_resolved":
        return { seq, kind: event.type, text: `${event.eventId}：${event.outcomeId}` }
      case "cultivation.gained":
        return { seq, kind: event.type, text: `修为 +${event.amount}` }
      case "resource.changed":
        return { seq, kind: event.type, text: `${event.resource} ${event.appliedDelta >= 0 ? "+" : ""}${event.appliedDelta}（现有 ${event.after}）` }
      case "technique.activated":
        return { seq, kind: event.type, text: `主修功法调整为${event.techniqueId}` }
      case "technique.learned":
        return { seq, kind: event.type, text: `习得${event.techniqueId}${event.becameActive ? "，成为主修功法" : ""}` }
      case "inventory.item_acquired":
        return { seq, kind: event.type, text: `获得${event.itemId} ×${event.amount}（现有 ${event.total}）` }
      case "inventory.equipment_changed":
        return { seq, kind: event.type, text: event.itemId ? `穿戴装备：${event.itemId}` : `卸下装备：${event.previousItemId ?? ""}` }
      case "inventory.consumable_used":
        return { seq, kind: event.type, text: `使用${event.itemId}（剩余 ${event.remaining}）` }
      case "inventory.recipe_crafted":
        return { seq, kind: event.type, text: `炼成${event.outputItemId} ×${event.outputCount}（现有 ${event.total}）` }
      case "inventory.item_consumed":
        return { seq, kind: event.type, text: `消耗${event.itemId} ×${event.amount}（剩余 ${event.remaining}）` }
      case "forging.currency_changed":
        return { seq, kind: event.type, text: `${event.currencyId} ${event.delta >= 0 ? "+" : ""}${event.delta}（现有 ${event.total}）` }
      case "forging.equipment_forged":
        return { seq, kind: event.type, text: `${event.baseItemId} 执行「${event.action}」→ ${event.rarity}${event.temperLevel > 0 ? ` +${event.temperLevel}` : ""}` }
      case "forging.equipment_salvaged": {
        const gained = Object.entries(event.gained)
          .filter(([, value]) => (value ?? 0) > 0)
          .map(([id, value]) => `${id}×${value}`)
          .join("、")
        return { seq, kind: event.type, text: `拆解${event.baseItemId} ×${event.count}${gained ? `：得${gained}` : ""}` }
      }
      case "sect.joined":
        return { seq, kind: event.type, text: `拜入「${event.sectName}」，任${event.rankName}` }
      case "sect.left":
        return { seq, kind: event.type, text: `脱离「${event.previousSectId}」，重归散修` }
      case "sect.promoted":
        return { seq, kind: event.type, text: `晋升为「${event.sectId}」${event.rankName}` }
      case "sect.contribution_changed":
        return { seq, kind: event.type, text: `宗门贡献 ${event.delta >= 0 ? "+" : ""}${event.delta}（${event.reason}，现有 ${event.after}）` }
      case "sect.mission_completed":
        if (event.outcome !== "victory") {
          return { seq, kind: event.type, text: `宗门悬赏「${event.missionId}」${event.outcome === "defeat" ? "失利" : "平局"}` }
        }
        return { seq, kind: event.type, text: `完成宗务「${event.missionId}」：贡献+${event.contributionGained}、灵石+${event.stonesGained}、修为+${event.expGained}` }
      case "sect.treasury_purchased":
        return { seq, kind: event.type, text: `${event.category === "scripture" ? "参悟典籍" : "兑换珍宝"}「${event.targetId}」×${event.amount}（耗贡献 ${event.costContribution}）` }
      case "sanctuary.facility_upgraded":
        return { seq, kind: event.type, text: `洞府「${event.facilityId}」升至 ${event.level} 级` }
      case "sanctuary.beast_unlocked":
        return { seq, kind: event.type, text: `${event.free ? "结缘收服" : "驯服"}灵兽「${event.beastId}」` }
      case "sanctuary.beast_evolved":
        return { seq, kind: event.type, text: `灵兽「${event.beastId}」升至 ${event.level} 级，进阶为${event.stageLabel}` }
      case "sanctuary.beast_deployed":
        return { seq, kind: event.type, text: event.beastId ? `派遣灵兽「${event.beastId}」出战` : "收回出战灵兽" }
      case "sanctuary.natal_condensed":
        return { seq, kind: event.type, text: `凝练本命法宝「${event.name}」（${event.rank}阶）` }
      case "sanctuary.natal_tempered":
        return { seq, kind: event.type, text: `淬炼「${event.name}」至 ${event.rank} 阶${event.unlockedUltimate ? "，觉醒本命神通" : ""}` }
      case "sanctuary.periodic_yield": {
        const parts: string[] = []
        if (event.exp > 0) parts.push(`修为+${event.exp}`)
        if (event.items.length > 0) parts.push(event.items.map((item) => `${item.itemId}×${item.count}`).join("、"))
        if (event.currencies.length > 0) parts.push(event.currencies.map((curr) => `${curr.currency}×${curr.count}`).join("、"))
        return { seq, kind: event.type, text: `洞府第 ${event.season} 季收获：${parts.join("，")}` }
      }
      case "pagoda.challenge_started":
        return { seq, kind: event.type, text: `入塔挑战第 ${event.floor} 层「${event.guardianName}」${event.isFirstClear ? "（首通）" : "（重战）"}` }
      case "pagoda.floor_cleared": {
        const r = event.result
        const extras: string[] = [`灵石+${r.stonesGained}`, `修为+${r.expGained}`]
        if (r.unlockedTitleId) extras.push(`获道号「${r.unlockedTitleId}」`)
        if (r.unlockedBeastId) extras.push(`解锁灵兽「${r.unlockedBeastId}」`)
        const tier = resolvePagodaBossTier(r.floor)
        const milestoneTag = r.isFirstClear
          ? tier === "finale_boss"
            ? "【百层终局首通】"
            : tier === "major_boss"
              ? "【大首领首通】"
              : tier === "mini_boss"
                ? "【小首领首通】"
                : "【首通】"
          : ""
        return { seq, kind: event.type, text: `${milestoneTag}突破试炼塔第 ${r.floor} 层：${extras.join("，")}` }
      }
      case "pagoda.challenge_failed":
        return { seq, kind: event.type, text: `试炼塔第 ${event.result.floor} 层「${event.result.guardianName}」元神模拟${event.result.outcome === "defeat" ? "阵亡" : "平局"}（神识归窍，肉身无损）` }
      case "pagoda.swept":
        return { seq, kind: event.type, text: `扫荡试炼塔 1～${event.clearedFloors} 层：灵石+${event.stonesGained}、修为+${event.expGained}` }
      case "exploration.started":
        return { seq, kind: event.type, text: `前往历练，挑战${event.monsterName}（${event.realmLabel}）` }
      case "exploration.completed": {
        const result = event.result
        if (result.outcome !== "victory") {
          return { seq, kind: event.type, text: `挑战${result.monsterName}${result.outcome === "defeat" ? "战败" : "平局"}，未获战利品` }
        }
        const parts: string[] = [`修为 +${result.expGained}`]
        if (result.items.length > 0) parts.push(result.items.map((item) => `${item.itemId}×${item.amount}`).join("、"))
        if (result.currencies) {
          const currencyText = Object.entries(result.currencies)
            .filter(([, amount]) => amount > 0)
            .map(([id, amount]) => `${id}×${amount}`)
            .join("、")
          if (currencyText) parts.push(`通货：${currencyText}`)
        }
        if (result.technique) {
          parts.push(`稀有掉落：${result.technique.id}${result.technique.alreadyKnown ? "（已掌握）" : ""}`)
        }
        return { seq, kind: event.type, text: `击败${result.monsterName}：${parts.join("，")}` }
      }
      case "cultivation.breakthrough_attempted":
        return { seq, kind: event.type, text: `尝试突破至${event.toStage}${event.toPhase ?? ""}` }
      case "cultivation.phase_advanced":
        return { seq, kind: event.type, text: `晋升${event.stage}${event.toPhase}` }
      case "cultivation.stage_advanced":
        return { seq, kind: event.type, text: `晋升${event.toStage}${event.toPhase ?? ""}` }
      case "cultivation.breakthrough_failed":
        return { seq, kind: event.type, text: `突破${event.toStage}${event.toPhase ?? ""}失败` }
      case "flag.set":
        return { seq, kind: event.type, text: `记下因果：${event.key}` }
      case "flag.unset":
        return { seq, kind: event.type, text: `了却因果：${event.key}` }
      case "time.advanced":
        return { seq, kind: event.type, text: `第 ${event.to} 年` }
      case "time.season_advanced": {
        const date = calendarFromTicks(event.to * TICKS_PER_SEASON)
        return { seq, kind: event.type, text: `第 ${date.year} 年 ${formatSeason(date.season)}` }
      }
      case "character.died":
        return { seq, kind: event.type, text: `第 ${event.atYear} 年，${event.age} 岁${event.cause}` }
      case "command.rejected":
        return { seq, kind: event.type, text: `指令被拒绝：${event.reason}` }
    }
  }

  /**
   * 命令失败兜底：Owner 异常无回滚保证，这里回读一次最新快照保持视图一致，
   * 只暴露错误信息，绝不自动重试（监听器异常时命令已结算，重试会重复落地）。
   */
  private onCommandFailure(error: unknown): void {
    this.clearTimer()
    this.clearModalAutoCloseTimer()
    if (this.reportTimer !== null) clearTimeout(this.reportTimer)
    this.reportTimer = null
    const message = error instanceof AggregateError
      ? "界面通知出现异常；指令已结算完毕，未重复执行"
      : error instanceof Error
        ? `指令执行失败：${error.message}`
        : "指令执行失败：未知错误"
    let snapshot = this.view.snapshot
    let endgameBlocker = this.view.endgameBlocker
    try {
      if (this.runtime !== null) {
        snapshot = this.runtime.getSnapshot()
        endgameBlocker = this.queryEndgameBlocker()
      }
    } catch {
      // 回读失败时保留旧缓存，错误信息已足够玩家决策
    }
    this.view = { ...this.view, snapshot, endgameBlocker, error: message, automatic: false, speed: 0 }
    // 异常处理期间再次通知时，仍在抛错的监听器不能打断错误信息的落地
    try {
      this.notify()
    } catch {
      // 监听器异常已在 error 中呈现，不再外抛
    }
  }

  private teardownRuntime(): void {
    this.clearTimer()
    this.clearModalAutoCloseTimer()
    if (this.reportTimer !== null) clearTimeout(this.reportTimer)
    this.reportTimer = null
    for (const unsubscribe of this.unsubscribeRuntime) unsubscribe()
    this.unsubscribeRuntime = []
    this.runtime?.dispose()
    this.runtime = null
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener()
  }
}
