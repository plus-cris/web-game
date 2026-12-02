import { defineQuery } from "../../core/index.ts"
import type { FlagsState } from "./StateSchema.ts"

export const flagsStateQuery = defineQuery<"flags.state", void, FlagsState>("flags.state")
