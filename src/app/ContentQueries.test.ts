import { describe, expect, it } from "vitest"
import { queryTechniqueTable } from "../modules/techniques/index.ts"
import { queryWorldTables } from "../modules/world/index.ts"
import { queryAffinityScore, queryElements } from "../modules/rebirth/index.ts"
import { calculatePracticeEfficiency, deriveGlobalModifiers } from "../modules/cultivation/index.ts"
import { TECHNIQUE_TABLE } from "../data/module/techniques/index.ts"
import { WORLD_CONFIG } from "../data/module/world/index.ts"
import { AFFINITY_KEY_BY_ELEMENT, ELEMENTS } from "../data/module/rebirth/index.ts"
import { createTestGameState } from "../testing/gameStateFixtures.ts"

describe("跨 Owner 内容查询", () => {
  it("公开功法 / 世界表与唯一配置源一致，嵌套引用不能被修改", () => {
    const techniques = queryTechniqueTable()
    expect(techniques).toEqual(TECHNIQUE_TABLE)
    expect(Object.isFrozen(techniques)).toBe(true)
    expect(Object.isFrozen(techniques.techniques)).toBe(true)
    expect(Reflect.set(techniques.techniques[0]!, "cultivationSpeedBonusBps", 99999)).toBe(false)
    expect(Reflect.set(techniques.mainRootTechniqueByElement, "木", "不存在")).toBe(false)
    const world = queryWorldTables()
    expect(world).toEqual(WORLD_CONFIG)
    expect(Reflect.set(world.background.百宗并立, "speedBonusBps", 99999)).toBe(false)
  })

  it("五行全集和亲和映射来自 Rebirth，不能污染配置", () => {
    const state = createTestGameState()
    const elements = queryElements()
    expect(elements).toEqual(ELEMENTS)
    expect(Reflect.set(elements, "0", "未知")).toBe(false)
    for (const element of elements) {
      expect(queryAffinityScore(state.player.innate.affinity, element)).toBe(state.player.innate.affinity[AFFINITY_KEY_BY_ELEMENT[element]])
    }
  })

  it("Cultivation 的默认公开查询路径与显式注入完整配置结果一致", () => {
    const state = createTestGameState({ player: { techniques: { knownTechniqueIds: ["青木引气诀"], activeTechniqueId: "青木引气诀" } } })
    expect(deriveGlobalModifiers(state)).toEqual(deriveGlobalModifiers(state, { techniques: TECHNIQUE_TABLE, worldTables: WORLD_CONFIG }))
    const input = { affinity: state.player.innate.affinity, world: state.world, techniqueElement: "木" as const, baseSpeedCapBps: 15000 }
    expect(calculatePracticeEfficiency(input)).toEqual(calculatePracticeEfficiency(input, undefined, WORLD_CONFIG))
  })
})
