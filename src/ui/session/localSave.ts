import { calendarFromTicks } from "../../core/index.ts"
import type { GameRuntimeRestoreState, GameSnapshot } from "../../app/createGameRuntime.ts"
import { toGameState, toRuntimeRestore } from "../../app/gameStateProjection.ts"
import type { LogEntry } from "./GameSession.ts"

export const SAVE_KEY = "修仙模拟器.本地存档"

export interface LocalSaveSummary {
  readonly seed: number
  readonly characterName: string | null
  readonly stage: string
  readonly phase: string | null
  readonly year: number
  readonly age: number
}

export function encodeSave(seed: number, snapshot: GameSnapshot, log: readonly LogEntry[]): string {
  const state = toRuntimeRestore(toGameState(snapshot))
  return JSON.stringify({ version: 1, seed, state, log })
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

/** 安全探测本地存档是否存在及简要信息；缺失或损坏均返回 null 不抛错。 */
export function peekLocalSave(storage: Pick<Storage, "getItem"> | undefined): LocalSaveSummary | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(SAVE_KEY)
    if (raw === null) return null
    const data: unknown = JSON.parse(raw)
    if (!record(data) || data.version !== 1 || typeof data.seed !== "number" || !Number.isSafeInteger(data.seed)) {
      return null
    }
    const state = data.state
    if (!record(state) || !Number.isSafeInteger(state.ticks) || (state.ticks as number) < 0) {
      return null
    }
    const character = state.character
    const cultivation = state.cultivation
    if (!record(character) || !record(cultivation)) return null
    const stage = typeof cultivation.stage === "string" ? cultivation.stage : "凡人"
    const phase = typeof cultivation.phase === "string" ? cultivation.phase : null
    const age = typeof character.age === "number" && Number.isSafeInteger(character.age) ? character.age : 0
    const characterName = typeof character.name === "string" && character.name.trim().length > 0
      ? character.name.trim()
      : null
    return {
      seed: data.seed,
      characterName,
      stage,
      phase,
      year: calendarFromTicks(state.ticks as number).year,
      age,
    }
  } catch {
    return null
  }
}

export function decodeSave(text: string, logKinds: Readonly<Record<string, string>>) {
  const data: unknown = JSON.parse(text)
  if (!record(data) || data.version !== 1 || typeof data.seed !== "number" || !Number.isSafeInteger(data.seed)) {
    throw new Error("存档格式或版本无效")
  }
  const state = data.state
  const slices = ["character", "world", "rng", "resources", "techniques", "cultivation", "flags", "eventHistory", "battle", "worldProtection", "inventory", "exploration"]
  const optionalSlices = ["forging", "sect", "sanctuary", "pagoda"]
  if (
    !record(state)
    || !Number.isSafeInteger(state.ticks)
    || !slices.every(key => record(state[key]))
    || !optionalSlices.every(key => state[key] === undefined || record(state[key]))
  ) {
    throw new Error("存档缺少完整游戏状态")
  }
  if (!Array.isArray(data.log) || !data.log.every((entry: unknown, index: number) =>
    record(entry) && entry.seq === index && typeof entry.text === "string" &&
    typeof entry.kind === "string" && Object.hasOwn(logKinds, entry.kind))) {
    throw new Error("人生记录损坏")
  }
  // 外壳和日志已校验；各游戏字段由对应模块的 restore 校验。
  return { seed: data.seed, state: state as unknown as GameRuntimeRestoreState, log: data.log as LogEntry[] }
}
