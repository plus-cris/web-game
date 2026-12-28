import { emitEvent, issueCommand } from "../../core/index.ts"
import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import type { BattleReport } from "../battle/index.ts"
import { BusRandomSource, weightedPick } from "../rng/index.ts"
import { EXPLORATION_CONFIG } from "../../data/module/exploration/index.ts"
import {
  explorationChallenge,
  explorationInitialize,
  explorationSettlePending,
} from "./Command.ts"
import { explorationCompleted, explorationStarted } from "./Events.ts"
import { explorationStateQuery } from "./Query.ts"
import {
  createEmptyExplorationState,
  isolateExplorationState,
} from "./StateSchema.ts"
import type {
  ExplorationConfig,
  ExplorationItemLoot,
  ExplorationMonsterDefinition,
  ExplorationResultSummary,
  ExplorationState,
  ExplorationTechniqueLoot,
} from "./StateSchema.ts"
import { validateExplorationConfig } from "./validateExplorationConfig.ts"

export interface ExplorationModuleOptions {
  readonly config?: ExplorationConfig
  readonly enforceFullCoverage?: boolean
  readonly blocker?: Query<string, void, { readonly reason: string } | null>
  readonly isAlive?: Query<string, void, boolean>
  readonly startBattle?: (monsterId: string) => Command<string, unknown, BattleReport>
  readonly addExp?: (baseAmount: number) => Command<string, unknown, readonly { readonly type: string; readonly amount?: number }[]>
  readonly addItem?: (itemId: string, amount: number) => Command<string, unknown, unknown>
  readonly addCurrency?: (currencyId: string, amount: number) => Command<string, unknown, unknown>
  readonly learnTechnique?: (techniqueId: string) => Command<string, unknown, { readonly alreadyKnown: boolean }>
  readonly learnArt?: (artId: string) => Command<string, unknown, { readonly alreadyKnown: boolean }>
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

interface DefaultExplorationBundle {
  readonly config: ExplorationConfig
  readonly monstersById: ReadonlyMap<string, ExplorationMonsterDefinition>
  readonly monsterIds: ReadonlySet<string>
}

let cachedDefaultExploration: DefaultExplorationBundle | null = null

function getDefaultExplorationBundle(): DefaultExplorationBundle {
  if (cachedDefaultExploration !== null) return cachedDefaultExploration
  const config = freezeDeep(structuredClone(EXPLORATION_CONFIG))
  const errors = validateExplorationConfig(config, { enforceFullCoverage: true })
  if (errors.length > 0) {
    throw new RangeError(`历练配置非法：${errors.join("；")}`)
  }
  const monstersById = new Map(config.monsters.map((monster) => [monster.id, monster]))
  cachedDefaultExploration = Object.freeze({
    config,
    monstersById,
    monsterIds: new Set(monstersById.keys()),
  })
  return cachedDefaultExploration
}

/**
 * Exploration Module：主动历练（打怪）流程与战利品结算的唯一 Owner。
 * 战斗本体由 Battle 同步模拟，战报关闭后通过 exploration.settle_pending 发放修为与掉落。
 */
export class ExplorationModule implements GameModule {
  private state: ExplorationState | null = null
  private readonly config: ExplorationConfig
  private readonly monstersById: ReadonlyMap<string, ExplorationMonsterDefinition>
  private readonly monsterIds: ReadonlySet<string>

  constructor(private readonly options: ExplorationModuleOptions = {}) {
    const useDefault = options.config === undefined && (options.enforceFullCoverage ?? true) === true
    if (useDefault) {
      const bundle = getDefaultExplorationBundle()
      this.config = bundle.config
      this.monstersById = bundle.monstersById
      this.monsterIds = bundle.monsterIds
    } else {
      this.config = structuredClone(options.config ?? EXPLORATION_CONFIG)
      const errors = validateExplorationConfig(this.config, {
        enforceFullCoverage: options.enforceFullCoverage ?? options.config === undefined,
      })
      if (errors.length > 0) {
        throw new RangeError(`历练配置非法：${errors.join("；")}`)
      }
      this.monstersById = new Map(this.config.monsters.map((monster) => [monster.id, monster]))
      this.monsterIds = new Set(this.monstersById.keys())
    }
  }

  restore(state: ExplorationState): void {
    this.state = isolateExplorationState(state, this.monsterIds)
  }

  getState(): ExplorationState | null {
    return this.state
  }

  private requireState(): ExplorationState {
    if (this.state === null) {
      throw new RangeError("Exploration 尚未初始化（缺 exploration.initialize 或 restore）")
    }
    return this.state
  }

  register(bus: ModuleBus): void {
    bus.registerQuery(explorationStateQuery, () => this.requireState())

    bus.registerCommand(explorationInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("exploration.initialize 不允许重复初始化")
      }
      this.state = createEmptyExplorationState()
    })

    bus.registerCommand(explorationChallenge, ({ monsterId }) => {
      const state = this.requireState()
      const block = this.options.blocker ? bus.executeQuery(this.options.blocker) : null
      if (block) throw new RangeError(block.reason)
      if (state.pending !== null) throw new RangeError("尚有未结算的历练战报，请先完成当前战斗")

      const monster = this.monstersById.get(monsterId)
      if (!monster) throw new RangeError(`未知历练怪物：${monsterId}`)
      if (!this.options.startBattle) throw new RangeError("历练模块缺少战斗启动端口")

      this.state = isolateExplorationState(
        { ...state, totalBattles: state.totalBattles + 1 },
        this.monsterIds,
      )
      bus.publishEvent(
        emitEvent(explorationStarted, {
          monsterId: monster.id,
          monsterName: monster.name,
          realmLabel: monster.realmLabel,
        }),
      )

      const report = bus.dispatchCommand(this.options.startBattle(monster.id))
      const afterStart = this.requireState()
      if (report.outcome === "defeat") {
        const result: ExplorationResultSummary = {
          monsterId: monster.id,
          monsterName: monster.name,
          realmLabel: monster.realmLabel,
          outcome: "defeat",
          expGained: 0,
          items: [],
          technique: null,
        }
        this.state = isolateExplorationState(
          { ...afterStart, pending: null, lastResult: result },
          this.monsterIds,
        )
        bus.publishEvent(emitEvent(explorationCompleted, { result }))
        return
      }

      this.state = isolateExplorationState(
        { ...afterStart, pending: { monsterId: monster.id, outcome: report.outcome } },
        this.monsterIds,
      )
    })

    bus.registerCommand(explorationSettlePending, () => {
      const state = this.requireState()
      const pending = state.pending
      if (!pending) return null

      const monster = this.monstersById.get(pending.monsterId)
      if (!monster) throw new RangeError(`历练待结算引用未知怪物：${pending.monsterId}`)

      const alive = this.options.isAlive ? bus.executeQuery(this.options.isAlive) : true
      // 先清空 pending，避免异常或重入导致重复发奖。
      this.state = isolateExplorationState({ ...state, pending: null }, this.monsterIds)

      if (pending.outcome !== "victory" || !alive) {
        const result: ExplorationResultSummary = {
          monsterId: monster.id,
          monsterName: monster.name,
          realmLabel: monster.realmLabel,
          outcome: alive ? pending.outcome : "defeat",
          expGained: 0,
          items: [],
          technique: null,
        }
        this.state = isolateExplorationState(
          { ...this.requireState(), lastResult: result },
          this.monsterIds,
        )
        bus.publishEvent(emitEvent(explorationCompleted, { result }))
        return result
      }

      const rng = new BusRandomSource(bus)

      // 1. 少量修为（经 Cultivation Owner 按当前倍率结算）
      let expGained = 0
      if (this.options.addExp) {
        const expEvents = bus.dispatchCommand(this.options.addExp(monster.expReward))
        const gained = expEvents.find((event) => event.type === "cultivation.gained")
        expGained = typeof gained?.amount === "number" ? gained.amount : monster.expReward
      } else {
        expGained = monster.expReward
      }

      // 2. 材料与装备掉落合并统计（同类合并）
      const lootMap = new Map<string, number>()
      const addLoot = (itemId: string, amount: number) => {
        lootMap.set(itemId, (lootMap.get(itemId) ?? 0) + amount)
        if (this.options.addItem) bus.dispatchCommand(this.options.addItem(itemId, amount))
      }

      for (const mat of monster.materialDrops) {
        if (rng.chance(mat.chance)) {
          const amount = mat.min === mat.max ? mat.min : rng.int(mat.min, mat.max)
          addLoot(mat.itemId, amount)
        }
      }

      if (monster.equipmentDrops.chance > 0 && rng.chance(monster.equipmentDrops.chance)) {
        const picked = weightedPick(monster.equipmentDrops.pool, (entry) => entry.weight, rng)
        if (picked) addLoot(picked.itemId, 1)
      }

      const items: ExplorationItemLoot[] = [...lootMap.entries()].map(([itemId, amount]) => ({
        itemId,
        amount,
      }))

      // 3. 极低概率功法/武技掉落
      let technique: ExplorationTechniqueLoot | null = null
      if (monster.techniqueDrops.chance > 0 && rng.chance(monster.techniqueDrops.chance)) {
        const picked = weightedPick(monster.techniqueDrops.pool, (entry) => entry.weight, rng)
        if (picked) {
          let alreadyKnown = false
          if (picked.kind === "technique" && this.options.learnTechnique) {
            alreadyKnown = bus.dispatchCommand(this.options.learnTechnique(picked.id)).alreadyKnown
          } else if (picked.kind === "art" && this.options.learnArt) {
            alreadyKnown = bus.dispatchCommand(this.options.learnArt(picked.id)).alreadyKnown
          }
          technique = { kind: picked.kind, id: picked.id, alreadyKnown }
        }
      }

      // 4. 炼器通货直接掉落（无 currencyDrops 时零额外 RNG 消耗）
      const currencyMap = new Map<string, number>()
      if (monster.currencyDrops && monster.currencyDrops.length > 0) {
        for (const drop of monster.currencyDrops) {
          if (rng.chance(drop.chance)) {
            const amount = drop.min === drop.max ? drop.min : rng.int(drop.min, drop.max)
            currencyMap.set(drop.currencyId, (currencyMap.get(drop.currencyId) ?? 0) + amount)
            if (this.options.addCurrency) {
              bus.dispatchCommand(this.options.addCurrency(drop.currencyId, amount))
            }
          }
        }
      }
      const currencies = currencyMap.size > 0 ? Object.fromEntries(currencyMap.entries()) : undefined

      const result: ExplorationResultSummary = {
        monsterId: monster.id,
        monsterName: monster.name,
        realmLabel: monster.realmLabel,
        outcome: "victory",
        expGained,
        items,
        technique,
        ...(currencies ? { currencies } : {}),
      }
      const current = this.requireState()
      this.state = isolateExplorationState(
        {
          ...current,
          victories: current.victories + 1,
          lastResult: result,
        },
        this.monsterIds,
      )
      bus.publishEvent(emitEvent(explorationCompleted, { result }))
      return result
    })
  }
}

export function createExplorationChallengeCommand(monsterId: string) {
  return issueCommand(explorationChallenge, { monsterId })
}
