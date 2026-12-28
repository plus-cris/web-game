# Agent.md

> 本文件定义本项目中 AI Coding Agent 必须遵守的开发规则。

---
## 0. 架构解释
- bus: 事件驱动总线，游戏主循环，负责时间中断，UI调度，event监听，目前bus会主动发起的Command就是随时间抽取事件池推进
- module: 处理游戏主要业务逻辑，允许相互依赖，如需要对外接口规范声明文件分为Command,Event，模块内不维护数据
- data: 存放业务逻辑所用的硬编码数据，包括文案，条件表达式，公式常数，item对象数值
- user: 用户数据用一个json对象在浏览器内存中维护，其快照对象就是存档


## 1. Mandatory Rules

## 1.1 开发原则
- Module必须从底层类(`src/contracts`)组装，不允许直接新增底层类，如果需要新增底层类，说明必要原因并交给user评审
- 当前开发状态无视存档兼容，架构优先，开发优先，允许破坏性重构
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

### 1.8 数值与策划表格同步（`docs/tables/*.xlsx`）

- 项目维护以下 5 份人类可读表格作为与代码现状对应的策划/数值视图：
  1. `docs/tables/1_事件池表.xlsx`（事件池、权重、条件、分支结果、调度规则）
  2. `docs/tables/2_对象数值模型表.xlsx`（角色 / 敌人 / 世界对象字段、简写、用途与敌人数值实例）
  3. `docs/tables/3_公式逻辑表.xlsx`（L0～L4 全层级随机、派生、修炼/突破、战斗伤害与回合优先级、事件与掉落公式）
  4. `docs/tables/4_物品表.xlsx`（装备、心法、武技、消耗品、材料与炼丹配方）
  5. `docs/tables/5_补充系统与配置表.xlsx`（境界成长与 17 阶面板、秘境与完整掉率、词条/Buff/护盾图鉴、八字五行与地支权重、世界配置与待扩展项）
- 凡涉及上述 5 张表格覆盖范围的代码或数据修改，**必须**在同一开发任务内同步更新对应的 `.xlsx` 表格，维护表格数值、说明及 Excel 公式与代码现状一致，并检查无 `#REF!` / `#VALUE!` / `#NAME?` / `#DIV/0!` / `#N/A` 等公式错误。
- 如本次改动不影响任何表格内容，在汇报中无需修改表格，但须确认未产生漂移。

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
10. 如本次修改涉及 `docs/tables/` 下 5 张表格覆盖的内容，同步更新对应 `.xlsx` 表格并校验无公式错误。
11. 更新 `DEVELOPMENT_STATUS.md`。
12. 汇报 Implemented / Tests / Validation / Remaining Issues。
