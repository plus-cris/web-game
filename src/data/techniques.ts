import type { Element } from "../engine/CharacterProfile.ts"
import type {
  MainRootTechniqueMap,
  TechniqueDefinition,
  TechniqueTableConfig,
} from "../engine/techniques/technique.types.ts"

/**
 * v0.15 功法内容表：五行各一本凡品基础功法。
 *
 * 数值口径（整数 BPS，10000 = ×1）：
 * - 五本凡品基础功法统一 cultivationSpeedBonusBps = 1000（+10% 修炼速度）、
 *   baseSpeedCapBps = 15000（沿用 v0.13 defaultBaseSpeedCapBps 的口径，
 *   数值本版起以本表为唯一来源，效率配置中的默认值仅作测试兜底）；
 * - 加成经 otherSpeedBonusBps 通道进入 calculatePracticeEfficiency，
 *   与未来丹药 / 阵法加成相加后统一受 speedCapBps 截断；
 * - grade 本版仅作分类展示，不参与倍率。
 *
 * 校验在 systems/techniques/validateTechniqueTable（GameEngine 构造时
 * 调用一次），systems / resolver 不硬编码功法数值（AGENTS.md §3c）。
 */
const TECHNIQUES = [
  { id: "青木引气诀", name: "青木引气诀", grade: "凡品", element: "木", cultivationSpeedBonusBps: 1000, baseSpeedCapBps: 15000 },
  { id: "赤炎吐纳法", name: "赤炎吐纳法", grade: "凡品", element: "火", cultivationSpeedBonusBps: 1000, baseSpeedCapBps: 15000 },
  { id: "厚土培元功", name: "厚土培元功", grade: "凡品", element: "土", cultivationSpeedBonusBps: 1000, baseSpeedCapBps: 15000 },
  { id: "白帝纳气诀", name: "白帝纳气诀", grade: "凡品", element: "金", cultivationSpeedBonusBps: 1000, baseSpeedCapBps: 15000 },
  { id: "玄水周天法", name: "玄水周天法", grade: "凡品", element: "水", cultivationSpeedBonusBps: 1000, baseSpeedCapBps: 15000 },
] satisfies readonly TechniqueDefinition[]

/**
 * 主灵根 → 初始功法映射（云游老道按此传授）：Record<Element, …> 的
 * satisfies 锁五行完备性，缺一行即类型错误。映射与功法五行的一致性
 * 由 validateTechniqueTable 交叉校验（运行期防线，防 as / JSON 注入）。
 */
const MAIN_ROOT_TECHNIQUE_BY_ELEMENT = {
  木: "青木引气诀",
  火: "赤炎吐纳法",
  土: "厚土培元功",
  金: "白帝纳气诀",
  水: "玄水周天法",
} satisfies MainRootTechniqueMap

/** 生产功法内容表：注入 GameEngine / 派生器的默认来源 */
export const TECHNIQUE_TABLE = {
  techniques: TECHNIQUES,
  mainRootTechniqueByElement: MAIN_ROOT_TECHNIQUE_BY_ELEMENT,
} satisfies TechniqueTableConfig
