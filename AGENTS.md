# Agent.md

> 本文件定义本项目中 AI Coding Agent 必须遵守的开发规则。
> 目标：保持模块边界稳定、代码可测试、任务状态可追踪。
>
> 当前项目状态见 `docs/DEVELOPMENT_STATUS.md`。

---

## 1. Mandatory Rules

### 1.1 开发状态

- 绝对不允许并行修改文件！完整完成一次Edit后再进行下一次Edit调用！
- 描述性字面量尽量使用中文!
- 禁止直接使用 `Math.random()`, 随机事件必须使用`RNG`注入。
- 禁止直接使用 `Date.now()` 表达游戏时间，游戏时间必须通过 Tick 计算，

### 1.2 模块边界

- 每个持久游戏 State 必须有唯一 Owner Module，只有 State Owner 可以直接修改自己的 State。
- 每个 Module 单独一个文件夹，至少有6个文件，Module.ts实现模块逻辑，StateSchema.ts定义持久化的数据结构，Command.ts定义对外暴露的命令API参数和预期返回，Events.ts声明此模块发送的所有Events的结构和含义，Query.ts定义对外暴露的查询API参数和预期返回。
- 跨 Module 只能通过 Module 主动暴露的 Public API:Command、Event、Query进行操作。
- 禁止其他模块直接修改不属于自己的 State。
- 可调的数据层应当放入`/data/module`目录。

### 1.5 Game Rule 单一来源

- 同一个游戏规则不得在 UI、Engine、Simulator 中重复实现。
- Simulator 必须复用 Production Game Engine / Domain Logic。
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
