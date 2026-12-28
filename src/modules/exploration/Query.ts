import { defineQuery } from "../../core/index.ts"
import { EXPLORATION_CONFIG } from "../../data/module/exploration/index.ts"
import type {
  ExplorationConfig,
  ExplorationMonsterDefinition,
  ExplorationState,
  ExplorationZoneDefinition,
} from "./StateSchema.ts"

export const explorationStateQuery = defineQuery<"exploration.state", void, ExplorationState>(
  "exploration.state",
)

export function queryExplorationConfig(): ExplorationConfig {
  return EXPLORATION_CONFIG
}

export function queryExplorationZones(
  config: ExplorationConfig = EXPLORATION_CONFIG,
): readonly ExplorationZoneDefinition[] {
  return config.zones
}

export function queryExplorationMonsters(
  config: ExplorationConfig = EXPLORATION_CONFIG,
): readonly ExplorationMonsterDefinition[] {
  return config.monsters
}

export function queryExplorationMonster(
  monsterId: string,
  config: ExplorationConfig = EXPLORATION_CONFIG,
): ExplorationMonsterDefinition | null {
  return config.monsters.find((monster) => monster.id === monsterId) ?? null
}
