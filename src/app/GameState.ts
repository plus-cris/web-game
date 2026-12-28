import type { BattleState } from "../modules/battle/index.ts"
import type { WorldProtectionState, ResourcesConfig } from "../modules/resources/index.ts"
import type { CharacterState as CharacterSlice } from "../modules/character/index.ts"
import type { CultivationState } from "../modules/cultivation/index.ts"
import type { ResourcesState } from "../modules/resources/index.ts"
import type { TechniqueState } from "../modules/techniques/index.ts"
import type { InventoryState } from "../modules/inventory/index.ts"
import type { ExplorationState } from "../modules/exploration/index.ts"
import type { ForgingState } from "../modules/forging/index.ts"
import type { SectState } from "../modules/sect/index.ts"
import type { SanctuaryState } from "../modules/sanctuary/index.ts"
import type { PagodaState } from "../modules/pagoda/index.ts"
import type { EventHistoryState } from "../modules/life-events/index.ts"
import type { FlagsState } from "../modules/flags/index.ts"
import type { RngState } from "../modules/rng/index.ts"
import type { WorldState } from "../modules/world/index.ts"
import type { CalendarTime } from "../core/index.ts"

/** 统计与场景输入的数据投影。实际持久状态归各 Module，不存在全局写入器。 */
export interface AcquiredState {
  resources: ResourcesState
  techniques: TechniqueState
}
export interface CharacterState extends CharacterSlice {
  cultivation: CultivationState
  acquired: AcquiredState
}
export interface GameState {
  readonly battle?: BattleState
  readonly worldProtection?: WorldProtectionState
  readonly resourceCaps?: ResourcesConfig
  readonly inventory?: InventoryState
  readonly exploration?: ExplorationState
  readonly forging?: ForgingState
  readonly sect?: SectState
  readonly sanctuary?: SanctuaryState
  readonly pagoda?: PagodaState
  time: CalendarTime
  player: CharacterState
  world: WorldState
  rng: RngState
  eventHistory: EventHistoryState
  flags: FlagsState
}
export type GameFlags = FlagsState
