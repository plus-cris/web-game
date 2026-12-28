import { CoreBus, ClockModule, calendarFromTicks, issueCommand } from "../core/index.ts"
import { CharacterModule, characterInitialize } from "../modules/character/index.ts"
import type { CharacterInnateProfile } from "../modules/character/index.ts"
import { WorldModule } from "../modules/world/index.ts"
import type { WorldState } from "../modules/world/index.ts"
import { RngModule, createRngState } from "../modules/rng/index.ts"
import type { ResourcesConfig } from "../modules/resources/index.ts"
import { assembleGameplay } from "../app/assembleGameplay.ts"
import { toGameState } from "../app/gameStateProjection.ts"
import type { GameState } from "../app/GameState.ts"

export interface InitialStateOptions {
  seed: number
  innate: CharacterInnateProfile
  naturalLifespan: number
  world: WorldState
  resources?: ResourcesConfig
}

/** 测试输入工厂：实际初始化全部委托生产 Owner，最后复制出可修改的场景输入。 */
export function createInitialState(options: InitialStateOptions): GameState {
  const bus = new CoreBus()
  const rng = new RngModule(createRngState(options.seed))
  rng.register(bus)
  const character = new CharacterModule()
  character.register(bus)
  bus.dispatchCommand(issueCommand(characterInitialize, options))
  const world = new WorldModule()
  world.register(bus)
  world.restore(options.world)
  const clock = new ClockModule()
  clock.register(bus)
  const gameplay = assembleGameplay(bus, { resources: options.resources, pools: [] })
  const projected = structuredClone(toGameState({
    ...gameplay(), time: calendarFromTicks(clock.getState().ticks), player: { character: character.getState() },
    world: world.getState(), rng: rng.getState(),
  }))
  return { ...projected, world: world.getState()! }
}
