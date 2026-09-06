export type { CultivationConfigStageId, CultivationConfigPhaseId, CultivationStageDefinition, AdvancingCultivationNode, ApexCultivationNode, CultivationNodeDefinition, CultivationConfig } from "../../modules/cultivation/index.ts"
import type { GameState } from "../../engine/GameState.ts"
import type { MajorBreakthroughStrategy as Strategy, MajorBreakthroughContext as Context } from "../../modules/cultivation/index.ts"
export type MajorBreakthroughStrategy = Strategy<GameState>
export type MajorBreakthroughContext = Context<GameState>
