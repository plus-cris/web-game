/**
 * 兼容 re-export：人物先天类型的真实定义源自 v0.6 起上移至
 * engine/CharacterProfile.ts（GameState 长期持有，依赖方向
 * systems → engine）。本文件保留旧 import 路径，避免重复定义漂移。
 */
export type {
  Affinity,
  Bazi,
  CharacterAttributeKey,
  CharacterAttributes,
  CharacterInnateProfile,
  DayPillarTier,
  EarthlyBranch,
  Element,
  HeavenlyStem,
  InnateTalent,
  Pillar,
} from "../../engine/CharacterProfile.ts"

import type {
  CharacterInnateProfile,
  InnateTalent,
} from "../../engine/CharacterProfile.ts"

/** 投胎系统的生成结果：即先天资料的完整快照 */
export type ReincarnationResult = CharacterInnateProfile

/** 投胎内部评估中间量（不进入 GameState，留在 system 层） */
export interface InnateTalentEvaluation {
  sameElementCount: number
  innateTalent: InnateTalent
}
