import type { CharacterInnateProfile } from "../engine/CharacterProfile.ts"
import {
  createInitialState,
  type CultivationState,
  type EventHistoryState,
  type GameFlags,
  type GameState,
  type LifeState,
} from "../engine/GameState.ts"
import type { ResourceId } from "../engine/resources/resource.types.ts"
import type { RngState } from "../engine/rng/RngState.ts"
import type { TechniqueState } from "../engine/techniques/technique.types.ts"
import type { WorldState } from "../engine/world/world.types.ts"
import { createTestInnateProfile } from "./characterFixtures.ts"
import { createTestWorld } from "./worldFixtures.ts"

export interface TestPlayerStateOverrides {
  readonly id?: string
  readonly age?: number
  readonly innate?: CharacterInnateProfile
  readonly cultivation?: Partial<CultivationState>
  readonly life?: Partial<LifeState>
  readonly resources?: Partial<Record<ResourceId, number>>
  readonly techniques?: Partial<TechniqueState>
}

export interface TestGameStateOverrides {
  readonly seed?: number
  readonly year?: number
  readonly player?: TestPlayerStateOverrides
  readonly world?: WorldState
  readonly rng?: RngState
  readonly eventHistory?: EventHistoryState
  readonly flags?: GameFlags
}

/**
 * 构造完整且可局部覆盖的测试状态。GameState 新增必填字段时只需更新这里，
 * 不让与该字段无关的测试复制整棵 player/acquired 状态树。
 */
export function createTestGameState(overrides: TestGameStateOverrides = {}): GameState {
  const playerOverrides = overrides.player ?? {}
  const lifeOverrides = playerOverrides.life ?? {}
  const naturalLifespan = lifeOverrides.naturalLifespan ?? 80
  const base = createInitialState({
    seed: overrides.seed ?? 1,
    innate: playerOverrides.innate ?? createTestInnateProfile(),
    naturalLifespan,
    world: overrides.world ?? createTestWorld(),
  })
  const year = overrides.year ?? 0
  const techniqueOverrides = playerOverrides.techniques
  const eventHistory = overrides.eventHistory ?? base.eventHistory

  return {
    ...base,
    time: { year },
    player: {
      ...base.player,
      id: playerOverrides.id ?? base.player.id,
      age: playerOverrides.age ?? year,
      innate: playerOverrides.innate ?? base.player.innate,
      cultivation: { ...base.player.cultivation, ...playerOverrides.cultivation },
      life: { ...base.player.life, ...lifeOverrides },
      acquired: {
        resources: { ...base.player.acquired.resources, ...playerOverrides.resources },
        techniques: {
          knownTechniqueIds: [
            ...(techniqueOverrides?.knownTechniqueIds ??
              base.player.acquired.techniques.knownTechniqueIds),
          ],
          activeTechniqueId:
            techniqueOverrides?.activeTechniqueId === undefined
              ? base.player.acquired.techniques.activeTechniqueId
              : techniqueOverrides.activeTechniqueId,
        },
      },
    },
    world: { ...base.world },
    rng: { ...(overrides.rng ?? base.rng) },
    eventHistory: {
      occurrences: Object.fromEntries(
        Object.entries(eventHistory.occurrences).map(([id, occurrence]) => [
          id,
          { ...occurrence },
        ]),
      ),
    },
    flags: { ...(overrides.flags ?? base.flags) },
  }
}
