# AI 编码任务精简入口

这份入口用于减少每轮提示词重复和规则冲突。它不复制工程规范，所有永久约束仍以仓库根目录 `AGENTS.md` 为准。

## 新任务提示词

```text
请在当前“修仙模拟器”仓库完成 <版本/任务名称>。

开始前：
1. 完整阅读并遵守 AGENTS.md。
2. 阅读 docs/development/workflow.md、docs/DEVELOPMENT_STATUS.md 和本次版本规格。
3. 以实际 Git 状态为准核对基线；长期记忆和旧聊天只作历史背景。
4. 先把任务拆成 3–5 个可独立全绿切片，并写入 docs/DEVELOPMENT_STATUS.md 的 In Progress 区块。
5. 每个切片通过 npm run verify 后立即独立提交，再进入下一片。

本次规格：
<只填写目标、非目标、行为规则、数据参数、兼容要求和验收标准>
```

## 恢复任务提示词

```text
继续当前任务。先阅读 AGENTS.md 与 docs/DEVELOPMENT_STATUS.md，检查 Git 状态和最近提交，按状态文档 In Progress 中的“当前下一步”继续。不要依赖聊天摘要猜测进度；若状态文档与代码冲突，以 Git、测试和实际 diff 为准并先修正文档。
```

## 信息职责

| 信息 | 唯一存放位置 | 不应出现在哪里 |
| --- | --- | --- |
| 永久架构、技术栈、Git 规则 | `AGENTS.md` | 每版重复提示 |
| 本版目标与验收标准 | 当前版本规格 | 长期记忆充当规范 |
| 当前进度、失败项、下一步 | `docs/DEVELOPMENT_STATUS.md`（In Progress） | 只存在聊天回复 |
| 执行、提交、交接流程 | `workflow.md` | 每个任务临时重写 |
| 历史原因与经验 | 长期记忆/交付报告 | 覆盖当前仓库规则 |

## 当前明确裁决

- 包管理器：npm。
- 开发分支：main。
- 提交门禁：`npm run verify`。
- 任务状态：`docs/DEVELOPMENT_STATUS.md`（In Progress + Latest Development）。
- 交付报告：`docs/development/delivery-report-template.md`。
