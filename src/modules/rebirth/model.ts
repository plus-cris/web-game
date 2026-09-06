export type {
  Affinity,
  Bazi,
  CharacterAttributeKey,
  CharacterAttributes,
  CharacterInnateProfile,
  EarthlyBranch,
  Element,
  HeavenlyStem,
  InnateTalent,
  Pillar,
} from "../character/index.ts"

import type {
  CharacterInnateProfile,
  InnateTalent,
} from "../character/index.ts"

/** 投胎系统的生成结果：即先天资料的完整快照 */
export type RebirthResult = CharacterInnateProfile
/** 旧类型名兼容。 */
export type ReincarnationResult = RebirthResult

/** 投胎内部评估中间量（不进入 GameState，留在 system 层） */
export interface InnateTalentEvaluation {
  sameElementCount: number
  innateTalent: InnateTalent
}
