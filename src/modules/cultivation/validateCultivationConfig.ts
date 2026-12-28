import type {
  CultivationConfig,
  CultivationNodeDefinition,
} from "./cultivation.types.ts"

/**
 * 修炼配置静态校验：RuntimeGame 构造时调用一次，dispatch 突破命令时
 * 只读取缓存结果。返回错误描述列表，空数组表示合法。
 *
 * 为什么在运行时校验而不只靠 TS：配置是数据（可注入 fixture、未来可
 * 从存档 / 模组加载），类型约束挡不住 next 悬空、链成环这类结构错误。
 */
export function validateCultivationConfig(config: CultivationConfig): string[] {
  const errors: string[] = []

  const nodesById = new Map<string, CultivationNodeDefinition>()
  const duplicateIds = new Set<string>()
  for (const node of config.nodes) {
    if (nodesById.has(node.id)) {
      duplicateIds.add(node.id)
    } else {
      nodesById.set(node.id, node)
    }
  }
  for (const id of duplicateIds) {
    errors.push(`节点 id 重复：${id}`)
  }

  const stagesById = new Map(config.stages.map((stage) => [stage.id, stage]))

  const entry = nodesById.get(config.entryNodeId)
  if (entry === undefined) {
    errors.push(`entryNodeId 指向不存在的节点：${config.entryNodeId}`)
  }

  for (const node of config.nodes) {
    const stage = stagesById.get(node.stage)
    if (stage === undefined) {
      errors.push(`节点 ${node.id} 引用了不存在的 stage：${node.stage}`)
      continue
    }

    if (stage.phases.length === 0) {
      if (node.phase !== null) {
        errors.push(`节点 ${node.id}：stage ${node.stage} 无 phase 定义，却携带了 ${node.phase}`)
      }
    } else {
      // 分支内 node.phase 已收窄为非 null：stage 定义了 phase 时节点必须落在其中
      if (node.phase === null) {
        errors.push(`节点 ${node.id}：stage ${node.stage} 定义了 phase，节点必须落在某个 phase 上`)
      } else if (!stage.phases.includes(node.phase)) {
        errors.push(`节点 ${node.id}：phase ${node.phase} 不属于 stage ${node.stage} 的 phase 表`)
      }
    }

    if (node.next === null) {
      continue // 顶点：无突破语义，跳过后续检查
    }

    const next = nodesById.get(node.next)
    if (next === undefined) {
      errors.push(`节点 ${node.id} 的 next 指向不存在的节点：${node.next}`)
      continue
    }

    if (!Number.isFinite(node.requiredExp) || node.requiredExp < 0) {
      errors.push(`节点 ${node.id}：requiredExp 必须为非负有限数，收到 ${node.requiredExp}`)
    }

    const isMajor = next.stage !== node.stage
    if (isMajor) {
      const rate = node.majorBreakthroughRate
      if (rate === undefined) {
        errors.push(`节点 ${node.id}：跨 stage 突破（→ ${node.next}）必须声明 majorBreakthroughRate`)
      } else if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
        errors.push(`节点 ${node.id}：majorBreakthroughRate 必须在 [0, 1] 内，收到 ${rate}`)
      }
    } else if (node.majorBreakthroughRate !== undefined) {
      errors.push(
        `节点 ${node.id}：同 stage 的 phase 突破必成功，不得携带 majorBreakthroughRate（${node.majorBreakthroughRate}）`,
      )
    }
  }

  // 链完整性：从 entry 沿 next 走到顶点；途中有环会死循环，需先行检出
  if (entry !== undefined) {
    const visited = new Set<string>()
    let current: CultivationNodeDefinition | undefined = entry
    while (current !== undefined && current.next !== null) {
      if (visited.has(current.id)) {
        errors.push(`节点链在 ${current.id} 处成环（从 ${config.entryNodeId} 出发不可达顶点）`)
        break
      }
      visited.add(current.id)
      current = nodesById.get(current.next)
    }
    if (current !== undefined) {
      visited.add(current.id) // 终点顶点也在可达链上
    }

    // 孤儿节点：不在 entry 可达链上（数据错误，多半是 next 写错或漏挂）
    for (const id of visited) {
      nodesById.delete(id)
    }
    nodesById.delete(config.entryNodeId)
    for (const orphan of nodesById.keys()) {
      errors.push(`节点 ${orphan} 不在 entryNodeId 的可达链上（孤儿节点）`)
    }
  }

  return errors
}
