import { shieldBatchBase } from "../battle/index.ts"
import type { ShieldSource } from "../battle/index.ts"
export interface WorldProtectionState {
  readonly base: number
  readonly sources: Readonly<Record<string, { readonly waiting: boolean; readonly readyAt: number; readonly cooldown: number }>>
}
/** 战外盾独立存档，永不读写本场 Battle 盾/CD。无战外行动期限，破盾才开始季度冷却。 */
export function refreshWorldProtection(state: WorldProtectionState | undefined, tick: number, sources: readonly ShieldSource[], maxHp: number, multiplier: number): WorldProtectionState {
  let current = state ?? { base: 0, sources: {} }
  // 尚未破盾的来源按当前境界确定下一次恢复时间；已经开始的冷却不重算。
  for (const source of sources) {
    const existing = current.sources[source.id]
    const cooldown = Math.max(1, Math.min(6, source.cooldownSeasons))
    if (existing?.waiting && existing.cooldown !== cooldown) {
      current = { ...current, sources: { ...current.sources, [source.id]: { ...existing, cooldown } } }
    }
  }
  if (current.base * multiplier !== 0) return current
  const ready = sources.filter((s) => !current.sources[s.id]?.waiting && (current.sources[s.id]?.readyAt ?? 0) <= tick)
  if (ready.length === 0) return current
  const next = { ...current.sources }
  for (const source of ready) next[source.id] = { waiting: true, readyAt: 0, cooldown: Math.max(1, Math.min(6, source.cooldownSeasons)) }
  return { base: current.base + shieldBatchBase(ready, maxHp), sources: next }
}
export function absorbWorldDamage(state: WorldProtectionState | undefined, damage: number, multiplier: number, tick: number): { protection: WorldProtectionState; absorbed: number; remaining: number } {
  const current = state ?? { base: 0, sources: {} }
  const actual = current.base * multiplier
  const absorbed = Math.min(damage, actual)
  if (absorbed === 0) return { protection: current, absorbed, remaining: damage }
  const base = absorbed === actual ? 0 : Math.max(0, current.base - absorbed / multiplier)
  const sources = { ...current.sources }
  if (base === 0) for (const [id, source] of Object.entries(sources)) if (source.waiting) sources[id] = { ...source, waiting: false, readyAt: tick + source.cooldown }
  return { protection: { base, sources }, absorbed, remaining: damage - absorbed }
}
