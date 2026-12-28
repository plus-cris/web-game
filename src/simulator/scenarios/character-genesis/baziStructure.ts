import { SIXTY_JIAZI } from "../../../data/module/rebirth/index.ts"
import { deriveHourPillar, deriveMonthPillar } from "../../../modules/rebirth/index.ts"
import type { Bazi } from "../../../modules/character/index.ts"

/**
 * 八字结构合法性校验（切片 4）：Simulator 侧的只读观测，
 * 复用生产推导函数（deriveMonthPillar / deriveHourPillar）与
 * 生产六十甲子表，不复制任何规则公式。
 *
 * 合法 = 四柱全部属于六十甲子 + 月柱由五虎遁自年干推出 +
 * 时柱由五鼠遁自日干推出。原 baziGenerator.test.ts 的万次循环
 * 统计职责迁移至此，供聚合器逐局统计与 scan 判据共用。
 */

function pillarKey(pillar: { readonly stem: string; readonly branch: string }): string {
  return `${pillar.stem}${pillar.branch}`
}

/** 六十甲子合法柱全集（模块级缓存；生产表为冻结静态数据） */
const LEGAL_PILLAR_KEYS: ReadonlySet<string> = new Set(
  SIXTY_JIAZI.map((pillar) => pillarKey(pillar)),
)

export interface PillarCheck {
  readonly pillar: "year" | "month" | "day" | "hour"
  readonly problem: string
}

/** 列出八字的结构问题；合法八字返回空数组 */
export function describeBaziStructureProblems(bazi: Bazi): readonly PillarCheck[] {
  const problems: PillarCheck[] = []

  for (const pillar of ["year", "month", "day", "hour"] as const) {
    if (!LEGAL_PILLAR_KEYS.has(pillarKey(bazi[pillar]))) {
      problems.push({
        pillar,
        problem: `${pillarKey(bazi[pillar])} 不属于六十甲子`,
      })
    }
  }

  if (
    bazi.month.stem !== deriveMonthPillar(bazi.year.stem, bazi.month.branch).stem
  ) {
    problems.push({
      pillar: "month",
      problem: `月柱 ${pillarKey(bazi.month)} 与五虎遁推导不符（年干 ${bazi.year.stem}）`,
    })
  }
  if (
    bazi.hour.stem !== deriveHourPillar(bazi.day.stem, bazi.hour.branch).stem
  ) {
    problems.push({
      pillar: "hour",
      problem: `时柱 ${pillarKey(bazi.hour)} 与五鼠遁推导不符（日干 ${bazi.day.stem}）`,
    })
  }

  return problems
}

/** 结构是否非法（describeBaziStructureProblems 非空的便捷投影） */
export function hasInvalidBaziStructure(bazi: Bazi): boolean {
  return describeBaziStructureProblems(bazi).length > 0
}
