import type { GameModule, ModuleBus } from "../../core/index.ts"
import { WORLD_CONFIG } from "../../data/module/world/index.ts"
import type { WorldTablesConfig } from "./Config.ts"
import { generateWorld } from "./generateWorld.ts"
import { validateWorldTables } from "./validateWorldTables.ts"
import { BusRandomSource } from "../rng/index.ts"
import { worldGenerate } from "./Command.ts"
import { worldStateQuery } from "./Query.ts"
import type { WorldState } from "./StateSchema.ts"
import { createWorldState } from "./StateSchema.ts"

/**
 * World Module：世界事实的唯一 Owner。
 *
 * 职责边界：
 * - 唯一拥有 WorldState（灵气浓度 + 世界背景两个 ID）；
 * - generate：开局一次抽取（经 RNG Module 公开命令消耗恰好 2 次
 *   rng.next，顺序：先灵气浓度、后世界背景——与旧 generateWorld
 *   完全一致，与旧生产适配共用本模块生成规则）；
 * - 世界事实整局不变：重复 generate 显式抛错；存档恢复走 restore；
 * - 不发布公开事件、不修改其他模块 State。
 */
export interface WorldModuleOptions {
  /** 覆盖默认世界参数表（测试注入小表验证抽取与分布） */
  readonly tables?: WorldTablesConfig
}

export class WorldModule implements GameModule {
  private state: WorldState | null = null
  private generating = false
  private readonly tables: WorldTablesConfig

  constructor(options: WorldModuleOptions = {}) {
    const tables = structuredClone(options.tables === undefined ? WORLD_CONFIG : options.tables)
    const errors = validateWorldTables(tables)
    if (errors.length > 0) throw new RangeError(`世界参数配置非法：${errors.join("；")}`)
    for (const table of [tables.qiConcentration, tables.background]) {
      for (const definition of Object.values(table)) Object.freeze(definition)
      Object.freeze(table)
    }
    this.tables = Object.freeze(tables)
  }

  /** 存档恢复：用既有世界事实原样回填（不重新随机） */
  restore(state: unknown): void {
    if (this.generating) throw new Error("世界生成中不能恢复存档")
    this.state = createWorldState(state)
  }

  /** 只读导出当前 slice（未抽取时为 null） */
  getState(): WorldState | null {
    return this.state
  }

  register(bus: ModuleBus): void {
    bus.registerCommand(worldGenerate, () => {
      if (this.generating) throw new Error("世界生成不允许重入")
      if (this.state !== null) {
        throw new RangeError("world.generate 不允许重复抽取（世界事实整局不变）")
      }
      this.generating = true
      try {
        const world = generateWorld(new BusRandomSource(bus), this.tables)
        this.state = world
        return world
      } finally {
        this.generating = false
      }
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
