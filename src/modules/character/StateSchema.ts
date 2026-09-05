import type { CharacterInnateProfile } from "../../engine/CharacterProfile.ts"

/**
 * Character Module 的持久 State Slice（唯一 Owner：modules/character）。
 *
 * - id / innate：开局一次写入，终身只读（先天命格由 reincarnation
 *   生成、genesis 编排传入）；
 * - age：只能由本模块在消费 time.advanced 事件时累加
 *   （增量 = to - from，与旧 applyEvent 语义一致）。
 */
export interface CharacterState {
  readonly id: string
  age: number
  readonly innate: CharacterInnateProfile
}

/** 开局构建（genesis 编排调用；innate 为已生成的先天命格） */
export function createCharacterState(innate: CharacterInnateProfile): CharacterState {
  return { id: "player", age: 0, innate }
}
