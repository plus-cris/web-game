# Agent.md

> 本文件定义本项目中 AI Coding Agent 必须遵守的开发规则。
> 目标：保持模块边界稳定、代码可测试、任务状态可追踪。
>
> 详细架构规范见 `docs/ARCHITECTURE.md`。
> 详细测试规范见 `docs/TESTING.md`。
> 当前项目状态见 `docs/DEVELOPMENT_STATUS.md`。

---

## 1. Mandatory Rules

以下规则为强制规则。

### 1.1 开发状态

- 修改任何项目代码前，必须先阅读 `DEVELOPMENT_STATUS.md`。
- 每次实际修改项目代码后，都必须实时更新 `DEVELOPMENT_STATUS.md`。
- 无论任务大小，包括 Bug Fix、字段修改、公式调整、测试新增，都必须记录。
- 未完成的任务不得标记为 `Completed`，必须使用 `Partial` 或 `Blocked`。

### 1.2 模块边界

- 每个持久游戏 State 必须有唯一 Owner Domain。
- 只有 State Owner 可以直接修改自己的 State。
- 跨 Domain 只能通过 Public API、Command、Event、Query 或明确的 Domain Contract 协作。
- 禁止跨 Domain deep import 内部实现。
- 禁止其他模块直接修改不属于自己的 State。
- Domain 不得依赖 UI / Presentation。
- 禁止新增循环依赖。

### 1.3 Contract First

- 新增跨模块功能前，先检查现有 Contract。
- 如果现有 Contract 不足，先修改 Contract，再修改 Implementation。
- Public Contract 的变更必须同步检查所有 Consumer。
- 修改 Command、Event、Snapshot、Save Schema、DSL 或 Public API 时，必须检查 Breaking Change。

### 1.4 Deterministic Core

Domain / Game Engine 中：

- 禁止直接使用 `Math.random()`。
- 随机逻辑必须通过可注入 RNG。
- 禁止直接使用 `Date.now()` 表达游戏时间。
- 游戏时间必须通过 Game Clock、World Time 或 Tick。
- 相同 Initial State + Seed + Command Sequence 应尽可能得到相同结果。

### 1.5 Game Rule 单一来源

- 同一个游戏规则不得在 UI、Engine、Simulator 中重复实现。
- Simulator 必须复用 Production Game Engine / Domain Logic。
- UI 不得复制 Domain Rule。
- 可推导状态优先使用 Query / Derived Value，不重复持久化。

### 1.6 TypeScript

- 禁止使用 `any` 逃避类型问题，优先使用明确类型或 `unknown` + validation。
- 禁止无理由使用 `as any`。
- Discriminated Union 应优先使用 exhaustive checking。
- 跨模块只允许依赖 Public Export。

### 1.7 Tests

- 新功能必须有与风险等级匹配的测试。
- Bug Fix 应尽可能增加 Regression Test。
- 不得通过删除 assertion、skip test 或降低测试要求来掩盖 Regression。
- 未实际执行的测试不得声明为通过。

---

## 2. Development Workflow

每个开发任务按以下流程执行：

1. 阅读 `DEVELOPMENT_STATUS.md`。
2. 阅读当前任务相关模块、Contract 和已有测试。
3. 确认任务所属 Domain。
4. 确认被修改 State 的 Owner。
5. 判断是否涉及：
   - Public Contract
   - Command / Event
   - RNG
   - Game Time
   - Save Schema
   - DSL / Content Schema
   - Breaking Change
6. 设计最小范围修改。
7. 实现 Contract 与 Implementation。
8. 添加或更新测试。
9. 执行相关验证。
10. 更新 `DEVELOPMENT_STATUS.md`。
11. 汇报 Implemented / Tests / Validation / Remaining Issues。

不要先写完整实现，再考虑模块如何对接。

---

## 3. Architecture Loading Rules

普通局部修改不要求完整阅读所有架构文档。

以下情况必须先阅读 `docs/ARCHITECTURE.md`：

- 新增 Domain
- 修改 GameState Ownership
- 修改 Engine 主流程
- 新增或修改 Command / Event 模型
- 修改 Public API
- 修改 RNG / Clock
- 修改 Simulator 架构
- 修改 Content / Logic 分层
- 出现循环依赖或跨模块耦合问题
- 大范围 Refactor

如果任务只是局部实现，应只读取与当前任务相关的章节，避免无意义扩大上下文。

---

## 4. Testing Loading Rules

以下情况必须先阅读 `docs/TESTING.md`：

- 新增复杂 Domain
- 概率 / 随机逻辑
- 长周期成长系统
- Event Selection
- Battle
- Reincarnation
- Save / Load
- Bug Regression
- Simulator
- Integration Test
- E2E

---

## 5. Module Boundary Rules

### MUST

- State 必须有唯一 Owner。
- Domain 必须通过 Contract 对外暴露能力。
- 外部模块只能使用 Public API。

### DO

```ts
import {
  CharacterSnapshot,
  CharacterCommand,
} from "@/domains/character";
```

### DO NOT

```ts
import {
  CharacterInternalManager,
} from "@/domains/character/internal/CharacterInternalManager";
```

禁止：

```ts
gameState.character.cultivation += 100;
```

如果当前代码不属于 Character State Owner。

---

## 6. Command / Event

Command 表示“请求执行”。

例如：

```ts
{
  type: "cultivation.breakthrough"
}
```

Event 表示“事实已经发生”。

例如：

```ts
{
  type: "cultivation.stage_advanced",
  fromStage: "炼气",
  toStage: "筑基"
}
```

不要混用 Command 与 Event。

推荐命名（点号分隔 domain 与动作，复合词用下划线，与现有代码一致）：

```text
Command:
domain.verb

Event:
domain.past_form
```

例如：

```text
time.advance
cultivation.breakthrough

time.advanced
life_event.triggered
cultivation.gained
cultivation.breakthrough_failed
character/died
```

---

## 7. Scope Control

Agent 必须优先完成当前任务的最小闭环。

可以顺带处理：

- 当前任务必须修复的问题
- 阻塞当前任务的问题
- 极小范围必要重构

不要因为发现“可以优化”就扩大成大规模重构。

非必要问题记录到：

```text
Technical Debt
```

---

## 8. Refactor Rules

重构时尽量不要同时大规模改变：

```text
Architecture
+
Behavior
+
Game Balance
```

优先拆分：

```text
Refactor
```

与：

```text
Behavior Change
```

数值平衡调整优先通过 Config / Rule Data 完成，而不是修改 Engine。

---

## 9. Validation

完成任务前，根据项目已有 scripts 执行适用项：

```text
lint
typecheck
unit test
integration test
simulation smoke test
build
```

使用项目当前 Package Manager，不得随意混用 npm / pnpm / yarn。

如果某项没有执行，必须明确标记：

```text
Not Run
```

不得写成：

```text
Passed
```

---

## 10. DEVELOPMENT_STATUS.md

每次实际修改项目后，必须新增或更新本次任务记录。

至少记录：

```md
### YYYY-MM-DD - Task Name

Status: Completed / Partial / Blocked

Changes:
- ...

Contracts:
- ...

Tests:
- ...

Validation:
- ...

Files:
- ...

Remaining:
- ...

Notes:
- ...
```

状态文档描述的是“当前项目真实状态”，不是 Git Commit Log。

如果修改导致系统当前状态发生变化，同时更新：

- Implemented Systems
- In Progress
- Known Issues
- Technical Debt
- Next Recommended Tasks

---

## 11. Definition of Done

任务只有满足以下条件后才可以标记 `Completed`：

- 功能实现完成。
- 相关 Contract 已同步。
- 必要测试已添加或更新。
- 相关验证已实际执行。
- 没有已知未处理 Regression。
- `DEVELOPMENT_STATUS.md` 已更新。

如果缺失必要部分：

```text
Status: Partial
```

如果存在阻塞：

```text
Status: Blocked
```

---

## 12. Pre-Completion Checklist

完成任务前检查：

- [ ] 是否跨模块直接修改了 State？
- [ ] 是否绕过 Public Contract？
- [ ] 是否新增 deep import？
- [ ] 是否新增循环依赖？
- [ ] Domain 是否依赖 UI？
- [ ] 是否直接使用 `Math.random()`？
- [ ] 是否直接使用 `Date.now()` 表达游戏时间？
- [ ] 是否引入 `any` / `as any` 掩盖类型问题？
- [ ] 是否复制已有 Game Rule？
- [ ] 是否有相应测试？
- [ ] 是否实际执行相关验证？
- [ ] 是否更新 `DEVELOPMENT_STATUS.md`？

---

## 13. Final Report

任务完成后使用简洁格式汇报：

```text
Implemented
- ...

Contracts
- ...

Tests
- ...

Validation
- ...

Development Status
- Updated DEVELOPMENT_STATUS.md

Remaining
- ...
```

不要输出虚假的验证结果。

---

## 14. Golden Rules

> 不直接修改别人的 State。

> 不绕过 Public Contract。

> 不让 Domain 依赖 UI。

> 不在核心逻辑直接使用 Math.random。

> 不用 Date.now 表达游戏时间。

> 不复制 Game Rule。

> 不通过 any 掩盖类型问题。

> 不删除测试来掩盖 Regression。

> 不在未执行测试时声称测试通过。

> Contract、Implementation、Test、Development Status 必须一起演进。
