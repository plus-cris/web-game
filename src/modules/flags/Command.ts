import { defineCommand } from "../../core/index.ts"
export const flagsSet = defineCommand<"flags.set", { readonly key: string }, void>("flags.set")
export const flagsUnset = defineCommand<"flags.unset", { readonly key: string }, void>("flags.unset")
