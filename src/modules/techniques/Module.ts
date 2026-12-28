import type { ActiveBuff, BattleElement, BattleMove, ShieldSource, StatModifier, WeaponType } from "../battle/index.ts"
import { techniquesEquip, techniquesEquipArts, techniquesPruneIncompatibleArts, techniquesLearnArt, techniquesUseActive, techniquesAdvance } from "./Command.ts"
import type { GameModule, ModuleBus, Query, Command } from "../../core/index.ts"
import { TECHNIQUE_TABLE, MARTIAL_ARTS } from "../../data/module/techniques/index.ts"
import type { TechniqueTableConfig } from "./Config.ts"
import { validateMartialArtsTable, validateTechniqueTable } from "./validateTechniqueTable.ts"
import { emitEvent } from "../../core/index.ts"
import { techniquesInitialize, techniquesLearn, techniquesActivate } from "./Command.ts"
import { techniqueLearned, techniqueActivated } from "./Events.ts"
import { techniquesLoadoutQuery, techniquesStateQuery } from "./Query.ts"
import type { TechniqueState } from "./StateSchema.ts"

/**
 * Techniques Module：功法持有的唯一 Owner。
 *
 * 职责边界：
 * - 唯一拥有 TechniqueState（knownTechniqueIds / activeTechniqueId）；
 * - 构造期校验功法内容表（功法表校验归本 Owner，与旧 RuntimeGame
 *   构造校验同口径：五行映射完备性 + 引用一致性）；
 * - learn：结算时刻判定 becameActive（当时无主修 ⇒ 自动主修）、
 *   幂等插入 known 列表、落地后发布 technique.learned 事实
 *   （payload 键序与旧事件逐字一致）；
 * - 不消费 RNG、不修改其他模块 State、不缓存功法定义派生值
 *   （倍率加成查表结算归 cultivation）。

 */
export interface TechniquesModuleOptions {
  /** 覆盖默认功法内容表（测试注入小表） */
  readonly table?: TechniqueTableConfig
  readonly arts?: readonly BattleMove[]
  readonly currentTick?: Query<string, void, number>
  /** 当前已穿戴武器类型查询（注入后装配武技严格校验太吾式兵器要求） */
  readonly equippedWeaponType?: Query<string, void, WeaponType | null>
  readonly changed?: Command<string, void, void>
  readonly blocker?: Query<string, void, { readonly reason: string } | null>
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

let cachedDefaultTechniqueTable: TechniqueTableConfig | null = null
let cachedDefaultMartialArts: readonly BattleMove[] | null = null

function getDefaultTechniqueTable(): TechniqueTableConfig {
  if (cachedDefaultTechniqueTable !== null) return cachedDefaultTechniqueTable
  const table = freezeDeep(structuredClone(TECHNIQUE_TABLE))
  const errors = validateTechniqueTable(table)
  if (errors.length > 0) {
    throw new RangeError(`功法表非法：${errors.join("；")}`)
  }
  cachedDefaultTechniqueTable = table
  return cachedDefaultTechniqueTable
}

function getDefaultMartialArts(): readonly BattleMove[] {
  if (cachedDefaultMartialArts !== null) return cachedDefaultMartialArts
  const arts = freezeDeep(structuredClone(MARTIAL_ARTS))
  const artErrors = validateMartialArtsTable(arts, { requireProductionCounts: true })
  if (artErrors.length > 0) {
    throw new RangeError(`武技表非法：${artErrors.join("；")}`)
  }
  cachedDefaultMartialArts = arts
  return cachedDefaultMartialArts
}

export class TechniquesModule implements GameModule {
  private state: TechniqueState | null = null
  private readonly arts: readonly BattleMove[]
  private readonly table: TechniqueTableConfig
  private readonly blocker: TechniquesModuleOptions["blocker"]

  constructor(private readonly options: TechniquesModuleOptions = {}) {
    this.blocker = options.blocker
    if (options.table === undefined) {
      this.table = getDefaultTechniqueTable()
    } else {
      this.table = structuredClone(options.table)
      const errors = validateTechniqueTable(this.table)
      if (errors.length > 0) {
        throw new RangeError(`功法表非法：${errors.join("；")}`)
      }
    }
    if (options.arts === undefined) {
      this.arts = getDefaultMartialArts()
    } else {
      this.arts = structuredClone(options.arts)
      const artErrors = validateMartialArtsTable(this.arts, { requireProductionCounts: false })
      if (artErrors.length > 0) {
        throw new RangeError(`武技表非法：${artErrors.join("；")}`)
      }
    }
  }

  /** 存档恢复：用既有持有状态原样回填 */
  restore(state: TechniqueState): void {
    if (!Array.isArray(state?.knownTechniqueIds) || state.knownTechniqueIds.some(id => typeof id !== "string" || id.length === 0)
      || new Set(state.knownTechniqueIds).size !== state.knownTechniqueIds.length
      || (state.activeTechniqueId !== null && !state.knownTechniqueIds.includes(state.activeTechniqueId))) {
      throw new RangeError("功法持有存档非法")
    }
    const ids = state.equippedArtIds ?? []
    if (new Set(ids).size !== ids.length || ids.some(id => !(state.knownArtIds ?? []).includes(id))) throw new RangeError("武技装备存档非法")
    this.state = isolate(state)
  }

  /** 只读导出当前 slice（未初始化时为 null） */
  getState(): TechniqueState | null {
    return this.state
  }

  register(bus: ModuleBus): void {
    const outside = () => { const block = this.blocker ? bus.executeQuery(this.blocker) : null; if (block) throw new RangeError(block.reason) }
    const changed = () => { if (this.options.changed) bus.dispatchCommand(this.options.changed) }
    const tick = () => this.options.currentTick ? bus.executeQuery(this.options.currentTick) : 0
    bus.registerCommand(techniquesEquip, ({ id }) => { outside(); this.equip(id); changed() })
    bus.registerCommand(techniquesEquipArts, ({ ids }) => {
      outside()
      const weaponType = this.options.equippedWeaponType ? bus.executeQuery(this.options.equippedWeaponType) : undefined
      this.equipArts(ids, weaponType)
      changed()
    })
    bus.registerCommand(techniquesPruneIncompatibleArts, ({ weaponType }) => {
      const removed = this.pruneIncompatibleArts(weaponType)
      if (removed.length > 0) changed()
      return { removed }
    })
    bus.registerCommand(techniquesLearnArt, ({ id }) => { outside(); return this.learnArt(id) })
    bus.registerCommand(techniquesUseActive, () => { outside(); this.useActive(tick()); changed() })
    bus.registerCommand(techniquesAdvance, () => {
      const state = this.requireState()
      if (state.worldBuff && state.worldBuff.expiresAt <= tick()) this.restore({ ...state, worldBuff: null })
    })
    bus.registerCommand(techniquesInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("techniques.initialize 不允许重复初始化")
      }
      // v0.15 开局无功法——学法走 learn 命令，不预置
      this.restore({ knownTechniqueIds: [], activeTechniqueId: null })
    })
    bus.registerCommand(techniquesLearn, ({ characterId, techniqueId }) => {
      const state = this.requireState()
      const alreadyKnown = state.knownTechniqueIds.includes(techniqueId)
      // becameActive 在结算时刻判定（事实发布前读取本 Owner 当前状态）
      const becameActive = state.activeTechniqueId === null
      if (!alreadyKnown) {
        this.restore({
          ...state, knownTechniqueIds: [...state.knownTechniqueIds, techniqueId],
          activeTechniqueId: becameActive ? techniqueId : state.activeTechniqueId,
        })
      } else if (becameActive) {
        // 理论不可达（已知功法时 active 必非 null），保守按事实落地
        this.restore({ ...state, activeTechniqueId: techniqueId })
      }
      bus.publishEvent(
        emitEvent(techniqueLearned, { characterId, techniqueId, becameActive }),
      )
      changed()
      return { becameActive, alreadyKnown }
    })
    bus.registerQuery(techniquesLoadoutQuery, ({ tick, realm, equippedWeaponType }) =>
      queryTechniqueLoadout(this.requireState(), tick, this.table, this.arts, realm, equippedWeaponType))
    bus.registerQuery(techniquesStateQuery, () => this.requireState())
    bus.registerCommand(techniquesActivate, ({ techniqueId }) => {
      const blocked = this.blocker ? bus.executeQuery(this.blocker) : null
      if (blocked) throw new RangeError(blocked.reason)
      const state = this.requireState()
      if (!state.knownTechniqueIds.includes(techniqueId)) throw new RangeError("只能配置已经习得的功法")
      if (state.activeTechniqueId === techniqueId) return { changed: false }
      this.equip(techniqueId)
      changed()
      bus.publishEvent(emitEvent(techniqueActivated, { previousTechniqueId: state.activeTechniqueId, techniqueId }))
      return { changed: true }
    })
  }

  learnArt(id: string): { readonly alreadyKnown: boolean } {
    if (!this.arts.some((m) => m.id === id)) throw new RangeError(`未知武技：${id}`)
    const state = this.requireState(); const known = state.knownArtIds ?? []
    const alreadyKnown = known.includes(id)
    if (!alreadyKnown) this.state = isolate({ ...state, knownArtIds: [...known, id] })
    return { alreadyKnown }
  }
  equip(id: string | null): void {
    const state = this.requireState()
    if (id !== null && !state.knownTechniqueIds.includes(id)) throw new RangeError("尚未学会该心法")
    const mind = this.table.techniques.find((m) => m.id === id)
    if (id !== null && mind === undefined) throw new RangeError("心法配置缺失")
    const equipped = state.equippedArtIds ?? []
    const compatible = id === null || mind === undefined
      ? []
      : equipped.filter((artId) => {
          const art = this.arts.find((m) => m.id === artId)
          return !(art?.element !== undefined && art.element !== mind.element)
        })
    this.state = isolate({ ...state, activeTechniqueId: id,
      equippedArtIds: compatible.length > (mind?.artCapacity ?? 0) ? [] : compatible,
      worldBuff: id !== state.activeTechniqueId ? null : state.worldBuff,
    })
  }
  equipArts(ids: readonly string[], equippedWeaponType?: WeaponType | null): void {
    const state = this.requireState()
    const mind = this.table.techniques.find((m) => m.id === state.activeTechniqueId)
    if (ids.length > (mind?.artCapacity ?? 0)) throw new RangeError("武技超出心法容量")
    if (new Set(ids).size !== ids.length || ids.some((id) => !(state.knownArtIds ?? []).includes(id))) throw new RangeError("武技未学会或重复装备")
    for (const id of ids) {
      const art = this.arts.find((m) => m.id === id)
      if (art === undefined) throw new RangeError(`未知武技：${id}`)
      if (art.element !== undefined && (!mind || mind.element !== art.element)) {
        throw new RangeError(`武技「${art.name}」需要主修【${art.element}】属性心法后方可装配`)
      }
      if (equippedWeaponType !== undefined && art.weaponType !== undefined) {
        if (equippedWeaponType === null) {
          throw new RangeError(`武技「${art.name}」需要装备【${art.weaponType}】类武器后方可装配`)
        }
        if (equippedWeaponType !== art.weaponType) {
          throw new RangeError(`武技「${art.name}」仅限【${art.weaponType}】类武器施展，当前装备为【${equippedWeaponType}】`)
        }
      }
    }
    this.state = isolate({ ...state, equippedArtIds: [...ids] })
  }
  /** 切换或卸下兵器/心法时自动剔除不兼容的已装配武技（保留已学记录）。 */
  pruneIncompatibleArts(weaponType: WeaponType | null): readonly string[] {
    const state = this.requireState()
    const mind = this.table.techniques.find((m) => m.id === state.activeTechniqueId)
    const current = state.equippedArtIds ?? []
    const kept: string[] = []
    const removed: string[] = []
    for (const id of current) {
      const art = this.arts.find((m) => m.id === id)
      const weaponIncompatible = art?.weaponType !== undefined && art.weaponType !== weaponType
      const elementIncompatible = art?.element !== undefined && mind?.element !== art.element
      if (weaponIncompatible || elementIncompatible) {
        removed.push(id)
      } else {
        kept.push(id)
      }
    }
    if (removed.length > 0) {
      this.state = isolate({ ...state, equippedArtIds: kept })
    }
    return removed
  }
  useActive(tick: number): void {
    const state = this.requireState()
    const mind = this.table.techniques.find((m) => m.id === state.activeTechniqueId)
    if (!mind?.activeSkill) throw new RangeError("当前心法没有主动技能")
    if ((state.activeCooldowns?.[mind.id] ?? 0) > tick) throw new RangeError("心法主动仍在冷却")
    this.state = isolate({ ...state,
      activeCooldowns: { ...state.activeCooldowns, [mind.id]: tick + mind.activeSkill.cooldownTicks },
      worldBuff: { techniqueId: mind.id, expiresAt: tick + mind.activeSkill.durationTicks,
        buff: { definition: mind.activeSkill.buff, stacks: 1, remaining: mind.activeSkill.durationTicks, appliedAtAction: 0, world: true } },
    })
  }

  private requireState(): TechniqueState {
    if (this.state === null) {
      throw new RangeError("Techniques 尚未初始化（缺 techniques.initialize 或 restore）")
    }
    return this.state
  }
}

const techniquesByIdCache = new WeakMap<
  TechniqueTableConfig,
  ReadonlyMap<string, TechniqueTableConfig["techniques"][number]>
>()
const artsByIdCache = new WeakMap<readonly BattleMove[], ReadonlyMap<string, BattleMove>>()

function getTechniquesById(
  table: TechniqueTableConfig,
): ReadonlyMap<string, TechniqueTableConfig["techniques"][number]> {
  let byId = techniquesByIdCache.get(table)
  if (!byId) {
    byId = new Map(table.techniques.map((t) => [t.id, t]))
    techniquesByIdCache.set(table, byId)
  }
  return byId
}

function getArtsById(arts: readonly BattleMove[]): ReadonlyMap<string, BattleMove> {
  let byId = artsByIdCache.get(arts)
  if (!byId) {
    byId = new Map(arts.map((m) => [m.id, m]))
    artsByIdCache.set(arts, byId)
  }
  return byId
}

export function queryTechniqueLoadout(state: TechniqueState, tick: number, table: TechniqueTableConfig = TECHNIQUE_TABLE, arts: readonly BattleMove[] = MARTIAL_ARTS, realm?: string, equippedWeaponType?: WeaponType | null): {
  modifiers: readonly StatModifier[]; buffs: readonly ActiveBuff[]; moves: readonly BattleMove[]; shields: readonly ShieldSource[]; activeElement: BattleElement | null
} {
  const mind = state.activeTechniqueId === null ? undefined : getTechniquesById(table).get(state.activeTechniqueId)
  if (state.activeTechniqueId !== null && mind === undefined) throw new RangeError(`未知心法：${state.activeTechniqueId}`)
  const buffs = state.worldBuff && state.worldBuff.expiresAt > tick ? [state.worldBuff.buff] : []
  const artsById = getArtsById(arts)
  const moves: BattleMove[] = []
  for (const id of state.equippedArtIds ?? []) {
    const move = artsById.get(id)
    if (move === undefined) throw new RangeError(`未知武技：${id}`)
    if (equippedWeaponType !== undefined && move.weaponType !== undefined && move.weaponType !== equippedWeaponType) {
      continue
    }
    if (move.element !== undefined && mind?.element !== move.element) {
      continue
    }
    moves.push(move)
  }
  return {
    modifiers: mind?.battleModifiers ?? [], buffs,
    moves,
    shields: (mind?.passiveShields ?? []).map((s) => ({ ...s, cooldownSeasons: (realm === undefined ? undefined : s.worldRecoveryByRealm?.[realm]) ?? s.cooldownSeasons })),
    activeElement: mind?.element ?? null,
  }
}

function isolate(state: TechniqueState): TechniqueState {
  const copy = structuredClone(state)
  const freeze = (value: unknown): void => {
    if (value === null || typeof value !== "object") return
    Object.values(value).forEach(freeze); Object.freeze(value)
  }
  freeze(copy); return copy
}
