import { defineQuery } from "../../core/index.ts"
import type { FighterInput } from "../battle/index.ts"
import { PAGODA_CONFIG } from "../../data/module/pagoda/index.ts"
import type {
  PagodaConfig,
  PagodaFloorDefinition,
  PagodaLoadoutResult,
  PagodaState,
} from "./StateSchema.ts"

export const pagodaStateQuery = defineQuery<"pagoda.state", void, PagodaState>(
  "pagoda.state",
)

export const pagodaLoadoutQuery = defineQuery<"pagoda.loadout", void, PagodaLoadoutResult>(
  "pagoda.loadout",
)

export function queryPagodaConfig(): PagodaConfig {
  return PAGODA_CONFIG
}

export function queryPagodaGuardians(
  config: PagodaConfig = PAGODA_CONFIG,
): readonly FighterInput[] {
  return config.floors.map((floor) => floor.guardian)
}

export function queryPagodaFloor(
  floor: number,
  config: PagodaConfig = PAGODA_CONFIG,
): PagodaFloorDefinition | null {
  return config.floors.find((entry) => entry.floor === floor) ?? null
}

export function queryPagodaLoadout(
  highestClearedFloor: number,
  config: PagodaConfig = PAGODA_CONFIG,
): PagodaLoadoutResult {
  const unlockedTitles = config.titles
    .filter((title) => highestClearedFloor >= title.requiredFloor)
    .sort((a, b) => a.requiredFloor - b.requiredFloor)
  const activeTitle = unlockedTitles.length > 0 ? unlockedTitles[unlockedTitles.length - 1]! : null
  return {
    highestClearedFloor,
    activeTitle,
    unlockedTitles,
    modifiers: activeTitle ? activeTitle.modifiers : [],
  }
}
