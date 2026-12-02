/** 标记由 Flags 独占写入。已清除的标记以 false 随存档保留。 */
export type FlagsState = Readonly<Record<string, boolean>>
