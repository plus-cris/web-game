import { defineEvent } from "../../core/index.ts"
import type { BattleReport } from "./StateSchema.ts"
export interface BattleResolvedEvent { readonly type: "battle.resolved"; readonly report: BattleReport }
export const battleResolved = defineEvent<"battle.resolved", { readonly report: BattleReport }>("battle.resolved")
