import type { GameModule, ModuleBus } from "../../core/index.ts"
import { issueCommand, runQuery } from "../../core/index.ts"
import { characterInitialize, characterSnapshotQuery } from "../character/index.ts"
import { LIFE_CONFIG } from "../../data/module/rebirth/index.ts"
import type { LifeConfig } from "./life.types.ts"
import { validateLifeConfig } from "./validateLifeConfig.ts"
import { generateCharacter } from "./generateCharacter.ts"
import { BusRandomSource } from "../rng/index.ts"
import { rebirthCreateCharacter, rebirthReincarnate } from "./Command.ts"
import { reincarnate } from "./reincarnation.ts"

export interface RebirthModuleOptions {
  readonly life?: LifeConfig
}

/** 新角色生成入口；无持久状态，通过 Character Public Command 保存角色。 */
export class RebirthModule implements GameModule {
  private readonly life: LifeConfig

  constructor(options: RebirthModuleOptions = {}) {
    const life = structuredClone(options.life ?? LIFE_CONFIG)
    const errors = validateLifeConfig(life)
    if (errors.length > 0) throw new RangeError(`生命内容配置非法：${errors.join("；")}`)
    this.life = Object.freeze(life)
  }

  register(bus: ModuleBus): void {
    bus.registerCommand(rebirthCreateCharacter, (payload) => {
      if (bus.executeQuery(runQuery(characterSnapshotQuery, undefined)) !== null) {
        throw new RangeError("rebirth.create_character 不允许重复开局")
      }
      const generated = generateCharacter(new BusRandomSource(bus), this.life)
      bus.dispatchCommand(issueCommand(characterInitialize, {
        innate: generated.character.innate,
        naturalLifespan: generated.character.life.naturalLifespan,
        initialAge: generated.character.age,
        ...(payload?.name !== undefined ? { name: payload.name } : {}),
      }))
      const character = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
      if (character === null) throw new Error("角色初始化命令未保存新角色")
      return { character, initialLifespan: generated.initialLifespan }
    })
    const generate = () => reincarnate(new BusRandomSource(bus))
    bus.registerCommand(rebirthReincarnate, generate)
  }
}
