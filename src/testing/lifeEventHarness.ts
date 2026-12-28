import { elapsedSeasons } from "../core/index.ts"
import { applyLifeEffect } from "../app/LifeEffectCommand.ts"
import { CoreBus, ClockModule, issueCommand } from "../core/index.ts"
import { CharacterModule } from "../modules/character/index.ts"
import { WorldModule } from "../modules/world/index.ts"
import { rngNext, rngInt, rngChance } from "../modules/rng/index.ts"
import type { RandomSource } from "../modules/rng/index.ts"
import { assembleGameplay } from "../app/assembleGameplay.ts"
import { toGameState, toRuntimeRestore } from "../app/gameStateProjection.ts"
import { executeLifeEvent, executeLifeEventTick, recordLifeEvent } from "../modules/life-events/index.ts"
import type { Effect, LifeEventDefinition, LifeEventPoolDefinition, LifeEventResolutionPorts } from "../modules/life-events/index.ts"
import { characterDie } from "../modules/character/index.ts"
import { RESOURCE_CONFIG } from "../data/module/resources/index.ts"
import type { ResourcesConfig } from "../modules/resources/index.ts"
import { NEUTRAL_CULTIVATION_GAIN, type GlobalModifierRuntimeOptions } from "../modules/cultivation/index.ts"
import type { GameState } from "../app/GameState.ts"
import type { DomainEvent } from "../app/GameEvent.ts"

/** 纯调度器测试端口：真实业务 Owner 负责全部效果；只用测试历史记录器观察纯函数。 */
function setup(initial: GameState, rng: RandomSource, options: { resources: ResourcesConfig; modifiers: GlobalModifierRuntimeOptions } = { resources: RESOURCE_CONFIG, modifiers: { cultivationGain: NEUTRAL_CULTIVATION_GAIN } }) {
  const bus = new CoreBus()
  bus.registerCommand(rngNext, () => rng.next())
  bus.registerCommand(rngInt, ({ min, max }) => rng.int(min, max))
  bus.registerCommand(rngChance, ({ probability }) => rng.chance(probability))
  const character = new CharacterModule()
  character.register(bus)
  character.restore(toRuntimeRestore(initial).character)
  const world = new WorldModule()
  world.register(bus)
  world.restore(initial.world)
  const clock = new ClockModule()
  clock.register(bus)
  clock.restore(initial.time)
  const gameplay = assembleGameplay(bus, { pools: [], resources: options.resources, cultivation: { modifiers: options.modifiers } }, toRuntimeRestore(initial))
  let history = initial.eventHistory
  const read = () => toGameState({ ...gameplay(), eventHistory: history, time: initial.time, player: { character: character.getState() }, world: world.getState(), rng: initial.rng })
  const facts: DomainEvent[] = []
  const ports: LifeEventResolutionPorts = {
    read,
    emit: event => {
      if (event.type === "life_event.triggered") history = recordLifeEvent(history, event.eventId, elapsedSeasons(initial.time.ticks))
      facts.push(event)
    },
    apply: effect => {
      const trace = bus.withEventTrace(() => {
        if (effect.type === "character.die") {
          bus.dispatchCommand(issueCommand(characterDie, { cause: effect.cause, atYear: initial.time.year }))
          return true
        }
        return bus.dispatchCommand(issueCommand(applyLifeEffect, effect))
      })
      for (const event of trace.events) facts.push({ type: event.type, ...event.payload as Record<string, unknown> } as DomainEvent)
      return trace.result
    },
  }
  return { ports, result: (terminated: boolean) => ({ state: read(), events: facts, terminated }) }
}

export function resolveTick(state: GameState, pools: readonly LifeEventPoolDefinition[], rng: RandomSource, options?: { resources: ResourcesConfig; modifiers: GlobalModifierRuntimeOptions }) {
  const harness = setup(state, rng, options)
  return harness.result(executeLifeEventTick(harness.ports, pools, rng))
}
export function resolveLifeEvent(state: GameState, event: LifeEventDefinition, rng: RandomSource, options?: { resources: ResourcesConfig; modifiers: GlobalModifierRuntimeOptions }) {
  const harness = setup(state, rng, options)
  return harness.result(executeLifeEvent(harness.ports, event, rng))
}

/** 单效果装配回归：真实 Owner 完成结算；调用者传入的场景输入始终隔离。 */
export interface EffectResolutionContext {
  readonly resources: ResourcesConfig
  readonly modifiers: GlobalModifierRuntimeOptions
}
export function resolveEffect(state: GameState, effect: Effect, options: EffectResolutionContext): DomainEvent[] {
  const unexpectedRandom: RandomSource = {
    next: () => { throw new Error("单个效果不应消费随机数") },
    int: () => { throw new Error("单个效果不应消费随机数") },
    chance: () => { throw new Error("单个效果不应消费随机数") },
  }
  const harness = setup(state, unexpectedRandom, options)
  harness.ports.apply(effect)
  return harness.result(false).events
}
