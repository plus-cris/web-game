import { describe, expect, it } from "vitest"
import { absorbWorldDamage, refreshWorldProtection, withResourceCaps, settleResourceChange } from "./index.ts"
import { RESOURCE_CONFIG } from "../../data/module/resources/index.ts"
import type { ShieldSource } from "../battle/index.ts"
const source = (cooldownSeasons: number): ShieldSource => ({ id: "护体真气", category: "technique", amount: 10, cooldownActions: 2, cooldownSeasons })
describe("战外资源与护体真气", () => {
  it.each([1, 6])("破盾后%d个季恢复，不受战内CD影响", (seasons) => {
    const before = refreshWorldProtection(undefined, 10, [source(seasons)], 100, 1)
    const hit = absorbWorldDamage(before, 12, 1, 10)
    expect(hit.absorbed).toBe(10); expect(hit.remaining).toBe(2)
    expect(refreshWorldProtection(hit.protection, 10 + seasons - 1, [source(seasons)], 100, 1).base).toBe(0)
    expect(refreshWorldProtection(hit.protection, 10 + seasons, [source(seasons)], 100, 1).base).toBe(10)
    expect(before.base).toBe(10)
  })
  it("倍率0保留余量与等待态；恢复倍率不恢复已用盾", () => {
    const initial = refreshWorldProtection(undefined, 0, [source(3)], 100, 2)
    const hit = absorbWorldDamage(initial, 6, 2, 0)
    expect(hit.protection.base).toBe(7)
    const zero = absorbWorldDamage(hit.protection, 3, 0, 1)
    expect(zero.protection.base).toBe(7); expect(zero.remaining).toBe(3)
    expect(zero.protection.sources.护体真气?.waiting).toBe(true)
    expect(refreshWorldProtection(zero.protection, 10, [source(3)], 100, 0).base).toBe(7)
  })
  it("突破后按当前境界开始破盾冷却，但不刷新已开始的冷却或补盾", () => {
    const initial = refreshWorldProtection(undefined, 0, [source(3)], 100, 1)
    const partial = absorbWorldDamage(initial, 4, 1, 0).protection
    const advanced = refreshWorldProtection(partial, 1, [source(2)], 150, 1)
    expect(advanced.base).toBe(6)
    expect(advanced.sources.护体真气?.cooldown).toBe(2)
    expect(partial.sources.护体真气?.cooldown).toBe(3)
    const broken = absorbWorldDamage(advanced, 20, 1, 1).protection
    expect(broken.sources.护体真气?.readyAt).toBe(3)
    const changedDuringCooldown = refreshWorldProtection(broken, 2, [source(1)], 210, 1)
    expect(changedDuringCooldown.base).toBe(0)
    expect(changedDuringCooldown.sources.护体真气?.readyAt).toBe(3)
    expect(refreshWorldProtection(changedDuringCooldown, 3, [source(1)], 210, 1).base).toBe(10)
  })
  it("上限变化只截超额，不自动填满；最小气血1真气0", () => {
    const high = withResourceCaps(RESOURCE_CONFIG, 150, 80)
    expect(settleResourceChange({ current: 80, requestedDelta: 0, resource: "气血", config: high }).after).toBe(80)
    const low = withResourceCaps(RESOURCE_CONFIG, -5, -5)
    expect(settleResourceChange({ current: 80, requestedDelta: 0, resource: "气血", config: low }).after).toBe(1)
    expect(settleResourceChange({ current: 80, requestedDelta: 0, resource: "真气", config: low }).after).toBe(0)
  })
})
