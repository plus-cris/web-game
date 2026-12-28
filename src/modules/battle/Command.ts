import { defineCommand } from "../../core/index.ts"
import type { BattleReport, FighterInput } from "./StateSchema.ts"
export interface BattleStart { readonly player: FighterInput; readonly enemy: FighterInput }
export const battleStart = defineCommand<"battle.start", BattleStart, BattleReport>("battle.start")
export const battleReveal = defineCommand<"battle.reveal", { readonly all?: boolean }, void>("battle.reveal")
export const battleClose = defineCommand<"battle.close", void, void>("battle.close")
