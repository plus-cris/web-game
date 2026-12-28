import type { CharacterInnateProfile } from "./Profile.ts"

/**
 * Character Module 的持久 State Slice（唯一 Owner：modules/character）。
 *
 * - id / innate：开局一次写入，终身只读（先天命格与初始寿元由 Rebirth
 *   生成并提交初始化命令）；
 * - age：只能由本模块在消费 time.advanced 事件时累加
 *   （增量 = to - from，与旧 applyEvent 语义一致）；
 * - life：初始寿元、当前寿元上限、生死状态与死亡记录。
 */
export interface CharacterState {
  readonly id: string
  readonly name?: string
  readonly age: number
  readonly innate: CharacterInnateProfile
  readonly life: LifeState
}

const CHARACTER_NAME_MAX_LENGTH = 16

function normalizeCharacterName(name: string | undefined): string | undefined {
  if (name === undefined) return undefined
  const trimmed = name.trim()
  if (trimmed.length === 0 || trimmed.length > CHARACTER_NAME_MAX_LENGTH) {
    throw new RangeError(`角色姓名去除首尾空白后需为 1～${CHARACTER_NAME_MAX_LENGTH} 个字符`)
  }
  return trimmed
}

/** 开局构建（Rebirth 生成角色与 Character 接收初始化时复用） */
export function createCharacterState(
  innate: CharacterInnateProfile,
  naturalLifespan: number,
  initialAge = 0,
  name?: string,
): CharacterState {
  if (!Number.isSafeInteger(initialAge) || initialAge < 0) {
    throw new RangeError(`initialAge 必须为非负安全整数，收到 ${initialAge}`)
  }
  const normalizedName = normalizeCharacterName(name)
  return {
    id: "player",
    ...(normalizedName !== undefined ? { name: normalizedName } : {}),
    age: initialAge,
    innate,
    life: createLifeState(naturalLifespan),
  }
}

/** 生命状态属于 Character；寿尽与其它终局条件由 LifeEvents 判定。 */
export const DEATH_CAUSES = ["寿尽", "气血耗尽", "战败", "天劫", "走火入魔"] as const
export type DeathCause = (typeof DEATH_CAUSES)[number]
export interface DeathRecord {
  readonly cause: DeathCause
  readonly age: number
  readonly atYear: number
}
export interface LifeState {
  readonly status: "alive" | "dead"
  readonly naturalLifespan: number
  readonly lifespanLimit: number
  readonly death: DeathRecord | null
}

export function createLifeState(naturalLifespan: number): LifeState {
  if (!Number.isInteger(naturalLifespan) || naturalLifespan <= 0) {
    throw new RangeError(`naturalLifespan 必须为正有限整数，收到 ${naturalLifespan}`)
  }
  return { status: "alive", naturalLifespan, lifespanLimit: naturalLifespan, death: null }
}

/** 已结算死亡事实的唯一落地规则；旧存档 reducer 也委托此函数。 */
export function applyCharacterDeath(life: LifeState, death: DeathRecord): LifeState {
  return { ...life, status: "dead", death: { cause: death.cause, age: death.age, atYear: death.atYear } }
}

/** 恢复失败不得替换现有 Owner 状态。 */
export function validateCharacterState(state: CharacterState): void {
  if (typeof state.id !== "string" || state.id.length === 0 || !Number.isSafeInteger(state.age) || state.age < 0) {
    throw new RangeError("角色 id 或年龄非法")
  }
  if (state.name !== undefined) {
    if (typeof state.name !== "string") throw new RangeError("角色姓名必须为字符串")
    normalizeCharacterName(state.name)
  }
  const life = state.life
  if (life === undefined) throw new RangeError("角色存档缺少生命状态")
  createLifeState(life.naturalLifespan)
  if (!Number.isInteger(life.lifespanLimit) || life.lifespanLimit <= 0) throw new RangeError("寿元上限必须为正有限整数")
  if (life.status === "alive" && life.death === null) return
  if (life.status !== "dead" || life.death === null || !(DEATH_CAUSES as readonly string[]).includes(life.death.cause)
    || !Number.isSafeInteger(life.death.age) || life.death.age < 0
    || !Number.isSafeInteger(life.death.atYear) || life.death.atYear < 0) {
    throw new RangeError("角色生命状态与死亡记录不一致")
  }
}
