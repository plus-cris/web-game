import type { CoreBus } from "../../core/bus/CoreBus.ts"
import { timeAdvanced } from "../../core/clock/index.ts"
import type { CharacterInnateProfile } from "../../engine/CharacterProfile.ts"
import { characterInitialize } from "./Command.ts"
import { characterAgeQuery, characterInnateQuery, characterSnapshotQuery } from "./Query.ts"
import type { CharacterState } from "./StateSchema.ts"
import { createCharacterState } from "./StateSchema.ts"

/**
 * Character Module：先天命格与年龄的唯一 Owner。
 *
 * 职责边界：
 * - 唯一拥有 CharacterState（id / innate / age）；
 * - initialize：开局一次性写入先天命格（genesis 经总线派发；
 *   重复初始化是装配期编程错误，显式抛错）；
 * - age 只在订阅 time.advanced（clock 公开事件）时由本模块累加，
 *   增量 = to - from（与旧 applyEvent("time.advanced") 语义一致）——
 *   时间推进不再由同一 reducer 同时改 Clock 与 Character；
 * - id / innate 开局一次写入、终身只读；
 * - 不发布公开事件、不消费 RNG、不修改其他模块 State。
 *
 * 订阅顺序约定：Composition Root 必须先注册 Character、再注册
 * 依赖「当年年龄」的模块（life-events 等）——time.advanced 的
 * 订阅者按注册顺序同步执行，Character 先落地 age，后续订阅者
 * 读到的即当年最新年龄（与旧引擎原子更新语义等价）。
 */
export class CharacterModule {
  private state: CharacterState | null = null

  /** 存档恢复：用既有状态原样回填（跳过 initialize，直接落地） */
  restore(state: CharacterState): void {
    this.state = state
  }

  /** 只读导出当前 slice（快照组合用；未初始化时为 null） */
  getState(): CharacterState | null {
    return this.state
  }

  register(bus: CoreBus): void {
    bus.registerCommand(characterInitialize, ({ innate }) => {
      if (this.state !== null) {
        throw new RangeError("character.initialize 不允许重复初始化")
      }
      this.state = createCharacterState(innate)
    })
    bus.subscribe(timeAdvanced, ({ from, to }) => {
      if (this.state === null) return
      this.state = { ...this.state, age: this.state.age + (to - from) }
    })
    bus.registerQuery(characterSnapshotQuery, () => this.state)
    bus.registerQuery(characterAgeQuery, () => ({ age: this.requireState().age }))
    bus.registerQuery(characterInnateQuery, () => this.requireState().innate)
  }

  private requireState(): CharacterState {
    if (this.state === null) {
      throw new RangeError("Character 尚未初始化（缺 character.initialize 或 restore）")
    }
    return this.state
  }
}
