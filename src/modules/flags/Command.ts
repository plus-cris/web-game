import { defineCommand } from "../../core/index.ts"

export const flagsSet = defineCommand<"flags.set", { readonly key: string; readonly value: boolean }>("flags.set")
