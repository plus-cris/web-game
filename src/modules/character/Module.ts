import { emitEvent } from "../../core/index.ts"
import { characterDied } from "./Events.ts"
import { characterLifeQuery, characterEndgameBlockerQuery, queryCharacterEndgameBlocker } from "./Query.ts"
import type { GameModule, ModuleBus } from "../../core/index.ts"
import { timeAdvanced } from "../../core/index.ts"
import type { CharacterStatsConfig } from "./StatsSchema.ts"
import { CHARACTER_STATS_CONFIG } from "../../data/module/character/index.ts"
import { queryCharacterAttributes } from "./aggregateCharacterAttributes.ts"
import { validateCharacterStatsConfig } from "./validateCharacterStatsConfig.ts"
import { characterInitialize, characterDie, characterExtendLifespan } from "./Command.ts"
import { characterAttributesQuery, characterAgeQuery, characterInnateQuery, characterSnapshotQuery } from "./Query.ts"
import type { CharacterState } from "./StateSchema.ts"
import { createCharacterState, applyCharacterDeath, validateCharacterState, DEATH_CAUSES } from "./StateSchema.ts"

/**
 * Character 唯一拥有角色资料、年龄和生命状态。
 * Rebirth 经初始化命令提交角色；LifeEvents 判定死亡并调用 character.die。
 * Character 必须先于 LifeEvents 注册，确保事件条件读取当年最新年龄。
 * 不消费 RNG，不修改其他模块状态；死亡事实先落地再发布。
 */
export interface CharacterModuleOptions {
  readonly stats?: CharacterStatsConfig
}

export class CharacterModule implements GameModule {
  private state: CharacterState | null = null

  private readonly stats: CharacterStatsConfig

  constructor(options: CharacterModuleOptions = {}) {
    const stats = structuredClone(options.stats ?? CHARACTER_STATS_CONFIG)
    const errors = validateCharacterStatsConfig(stats)
    if (errors.length > 0) throw new RangeError(`属性配置非法：${errors.join("；")}`)
    this.stats = stats
  }

  /** 存档恢复：用既有状态原样回填（跳过 initialize，直接落地） */
  restore(state: CharacterState): void {
    validateCharacterState(state)
    this.state = isolateState(state)
  }

  /** 只读导出当前 slice（快照组合用；未初始化时为 null） */
  getState(): CharacterState | null {
    return this.state
  }

  register(bus: ModuleBus): void {
    bus.registerCommand(characterInitialize, ({ innate, naturalLifespan, initialAge, name }) => {
      if (this.state !== null) {
        throw new RangeError("character.initialize 不允许重复初始化")
      }
      this.state = isolateState(createCharacterState(innate, naturalLifespan, initialAge ?? 0, name))
    })
    bus.registerCommand(characterDie, ({ cause, atYear }) => {
      const current = this.requireState()
      if (current.life.status === "dead") throw new RangeError("character.die 不允许重复死亡（终局已落地）")
      if (!(DEATH_CAUSES as readonly string[]).includes(cause) || !Number.isSafeInteger(atYear) || atYear < 0) throw new RangeError("死亡原因或年份非法")
      const payload = { characterId: current.id, cause, age: current.age, atYear }
      const life = applyCharacterDeath(current.life, payload)
      if (life.death !== null) Object.freeze(life.death)
      this.state = Object.freeze({ ...current, life: Object.freeze(life) })
      bus.publishEvent(emitEvent(characterDied, payload))
    })
    bus.registerCommand(characterExtendLifespan, ({ years }) => {
      const current = this.requireState()
      if (current.life.status === "dead") return { lifespanLimit: current.life.lifespanLimit }
      if (!Number.isSafeInteger(years) || years <= 0) throw new RangeError("延寿年数必须为正安全整数")
      const lifespanLimit = current.life.lifespanLimit + years
      if (!Number.isSafeInteger(lifespanLimit)) throw new RangeError("寿元上限超出安全整数范围")
      const life = Object.freeze({ ...current.life, lifespanLimit })
      this.state = Object.freeze({ ...current, life })
      return { lifespanLimit }
    })
    bus.subscribe(timeAdvanced, ({ from, to }) => {
      if (this.state === null) return
      this.state = Object.freeze({ ...this.state, age: this.state.age + (to - from) })
    })
    bus.registerQuery(characterAttributesQuery, (cultivation) => queryCharacterAttributes({
      attributes: this.requireState().innate.attributes,
      cultivation,
    }, this.stats))
    bus.registerQuery(characterSnapshotQuery, () => this.state)
    bus.registerQuery(characterAgeQuery, () => ({ age: this.requireState().age }))
    bus.registerQuery(characterInnateQuery, () => this.requireState().innate)
    bus.registerQuery(characterLifeQuery, () => this.requireState().life)
    bus.registerQuery(characterEndgameBlockerQuery, () => queryCharacterEndgameBlocker(this.requireState().life))
  }

  private requireState(): CharacterState {
    if (this.state === null) {
      throw new RangeError("Character 尚未初始化（缺 character.initialize 或 restore）")
    }
    return this.state
  }
}

/** 隔离外部输入并冻结完整对象树，防止通过查询引用绕过 Owner 写状态。 */
function isolateState(state: CharacterState): CharacterState {
  const copy = structuredClone(state)
  function freeze(value: unknown): void {
    if (value === null || typeof value !== "object") return
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  freeze(copy)
  return copy
}
