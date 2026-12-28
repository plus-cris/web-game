import { defineEvent } from "../../core/index.ts"
export const flagSet = defineEvent<"flag.set", { readonly key: string }>("flag.set")
export const flagUnset = defineEvent<"flag.unset", { readonly key: string }>("flag.unset")
export type FlagEvent = { readonly type: "flag.set" | "flag.unset"; readonly key: string }
