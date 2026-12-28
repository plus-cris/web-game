import { defineQuery } from "../../core/index.ts"
import { SECT_CONFIG } from "../../data/module/sect/index.ts"
import type { FighterInput } from "../battle/index.ts"
import type {
  SectConfig,
  SectDefinition,
  SectLoadoutResult,
  SectMissionDefinition,
  SectScriptureListing,
  SectState,
  SectTreasuryListing,
} from "./StateSchema.ts"

export const sectStateQuery = defineQuery<"sect.state", void, SectState>("sect.state")

export const sectLoadoutQuery = defineQuery<"sect.loadout", void, SectLoadoutResult>(
  "sect.loadout",
)

/** 只读返回默认宗门配置（单一数据源）。 */
export function querySectConfig(): SectConfig {
  return SECT_CONFIG
}

/** 导出全部 24 名宗门试炼守关者战斗模板，供战斗模块或悬赏任务查表使用。 */
export function querySectGuardianFighters(
  config: SectConfig = SECT_CONFIG,
): Readonly<Record<string, FighterInput>> {
  return config.guardians
}

export function querySectDefinition(
  sectId: string,
  config: SectConfig = SECT_CONFIG,
): SectDefinition | null {
  return config.sects.find((sect) => sect.id === sectId) ?? null
}

export function querySectMissions(
  sectId: string | null,
  config: SectConfig = SECT_CONFIG,
): readonly SectMissionDefinition[] {
  if (sectId === null) return []
  return config.missions.filter((m) => m.sectId === null || m.sectId === sectId)
}

export function querySectTreasury(
  sectId: string | null,
  config: SectConfig = SECT_CONFIG,
): readonly SectTreasuryListing[] {
  if (sectId === null) return []
  return config.treasury.filter((item) => item.sectId === null || item.sectId === sectId)
}

export function querySectScriptures(
  sectId: string | null,
  config: SectConfig = SECT_CONFIG,
): readonly SectScriptureListing[] {
  if (sectId === null) return []
  return config.scriptures.filter((item) => item.sectId === sectId)
}

export function querySectLoadout(
  state: SectState,
  config: SectConfig = SECT_CONFIG,
): SectLoadoutResult {
  if (state.currentSectId === null) {
    return { sectId: null, sectName: null, rankName: null, modifiers: [], shields: [] }
  }
  const sect = config.sects.find((s) => s.id === state.currentSectId)
  if (!sect) {
    return { sectId: null, sectName: null, rankName: null, modifiers: [], shields: [] }
  }
  const rank = sect.ranks[state.rankIndex]
  if (!rank) {
    return { sectId: sect.id, sectName: sect.name, rankName: null, modifiers: [], shields: [] }
  }
  return {
    sectId: sect.id,
    sectName: sect.name,
    rankName: rank.rankName,
    modifiers: rank.modifiers,
    shields: rank.shields,
  }
}
