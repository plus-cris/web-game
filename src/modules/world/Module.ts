import type { GameModule, ModuleBus } from "../../core/index.ts"
import { WORLD_CONFIG } from "../../data/world.ts"
import type { WorldTablesConfig } from "../../engine/world/world.types.ts"
import { generateWorld } from "../../systems/world/generateWorld.ts"
import { BusRandomSource } from "../rng/index.ts"
import { worldGenerate } from "./Command.ts"
import { worldStateQuery } from "./Query.ts"
import type { WorldState } from "./StateSchema.ts"

/**
 * World Module：世界事实的唯一 Owner。
 *
 * 职责边界：
 * - 唯一拥有 WorldState（灵气浓度 + 世界背景两个 ID）；
 * - generate：开局一次抽取（经 RNG Module 公开命令消耗恰好 2 次
 *   rng.next，顺序：先灵气浓度、后世界背景——与旧 generateWorld
 *   完全一致，实现直接复用旧纯函数 + BusRandomSource 桥接，零漂移）；
 * - 世界事实整局不变：重复 generate 显式抛错；存档恢复走 restore；
 * - 不发布公开事件、不修改其他模块 State。
 *
 * 迁移期说明：generateWorld 纯函数暂从 systems/world/ 引用，
 * 切片 5 物理搬移时归位到本模块目录。
 */
export interface WorldModuleOptions {
  /** 覆盖默认世界参数表（测试注入小表验证抽取与分布） */
  readonly tables?: WorldTablesConfig
}

export class WorldModule implements GameModule {
  private state: WorldState | null = null
  private readonly tables: WorldTablesConfig

  constructor(options: WorldModuleOptions = {}) {
    this.tables = options.tables ?? WORLD_CONFIG
  }

  /** 存档恢复：用既有世界事实原样回填（不重新随机） */
  restore(state: WorldState): void {
    this.state = Object.freeze({ ...state })
  }

  /** 只读导出当前 slice（未抽取时为 null） */
  getState(): WorldState | null {
    return this.state
  }

  register(bus: ModuleBus): void {
    bus.registerCommand(worldGenerate, () => {
      if (this.state !== null) {
        throw new RangeError("world.generate 不允许重复抽取（世界事实整局不变）")
      }
      const world = Object.freeze(generateWorld(new BusRandomSource(bus), this.tables))
      this.state = world
      return world
    })
    bus.registerQuery(worldStateQuery, () => this.requireState())
  }

  private requireState(): WorldState {
    if (this.state === null) {
      throw new RangeError("World 尚未抽取（缺 world.generate 或 restore）")
    }
    return this.state
  }
}
