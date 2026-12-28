import { defineEvent } from "../../core/index.ts"
import type { DeathCause } from "./StateSchema.ts"

/** 死亡落地后发布；字段及键序保持旧公开事件契约。 */
export interface CharacterDiedPayload {
  readonly characterId: string
  readonly cause: DeathCause
  readonly age: number
  readonly atYear: number
}
export const characterDied = defineEvent<"character.died", CharacterDiedPayload>("character.died")
export type CharacterEvent = { readonly type: "character.died" } & CharacterDiedPayload
