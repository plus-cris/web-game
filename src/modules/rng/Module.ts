import type { ModuleBus } from "../../core/index.ts"
import type { CoreBus } from "../../core/bus/CoreBus.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { rngChance, rngInt, rngNext, rngSeed } from "./Command.ts"
import { rngStateQuery } from "./Query.ts"
import type { RngState } from "./StateSchema.ts"

/**
 * RNG Module：全游戏唯一随机源 Owner。
 *
 * - 内部持有 SeededRandom（mulberry32，实现与旧引擎逐位一致）；
 * - 取数走 Command（同步推进状态），读状态走 Query（只读）；
 * - 每次推进立即写回内部状态（不再有「dispatch 首尾重建/写回」窗口，
 *   拒绝路径天然零消耗）；
 * - 不产生游戏事件、不含任何游戏规则。
 */
export class RngModule {
  private random: SeededRandom

  constructor(initial: RngState) {
    this.random = new SeededRandom(initial.state)
  }

  /** 存档恢复：用已消耗后的状态原样回填 */
  restore(state: RngState): void {
    this.random = new SeededRandom(state.state)
  }

  /** 只读导出当前内部状态 */
  getState(): RngState {
    return { state: this.random.getState() }
  }

  register(bus: CoreBus): void {
    bus.registerCommand(rngNext, () => this.random.next())
    bus.registerCommand(rngInt, ({ min, max }) => this.random.int(min, max))
    bus.registerCommand(rngChance, ({ probability }) => this.random.chance(probability))
    bus.registerCommand(rngSeed, ({ seed }) => {
      this.random = new SeededRandom(seed)
    })
    bus.registerQuery(rngStateQuery, () => this.getState())
  }
}

/**
 * RandomSource → CoreBus 的桥接适配器。
 *
 * 既有纯函数实现（reincarnation / scheduler / conditions 等）接收
 * 注入的 RandomSource 接口——迁移期以本适配器把它们的随机消耗
 * 路由到 RNG Module 的公开命令上，调用点零改动 ⇒ 消耗顺序零漂移。
 */
export class BusRandomSource implements RandomSource {
  private readonly bus: ModuleBus

  constructor(bus: ModuleBus) {
    this.bus = bus
  }

  next(): number {
    return this.bus.dispatchCommand(issueCommand(rngNext, undefined))
  }

  int(min: number, max: number): number {
    return this.bus.dispatchCommand(issueCommand(rngInt, { min, max }))
  }

  chance(probability: number): boolean {
    return this.bus.dispatchCommand(issueCommand(rngChance, { probability }))
  }
}
