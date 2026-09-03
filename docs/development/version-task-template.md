# 任务状态模板（写入 docs/DEVELOPMENT_STATUS.md 的 In Progress 区块）

> 本模板定义 docs/DEVELOPMENT_STATUS.md 中 In Progress 区块的结构。
> 任务开始时按此模板把目标、切片清单与开始状态写入 In Progress；
> 每片推进时更新切片状态与"当前下一步"；
> 任务收尾后摘要折叠进 Latest Development，In Progress 清空。

## 任务：vX.Y 标题

> 最后更新：YYYY-MM-DD HH:mm（Asia/Shanghai）
> 状态：待开始 / 进行中 / 已完成 / 已阻塞
> 当前切片：编号—名称

### 目标

- 一句话说明本版本最终交付能力。

### 非目标

- 明确本版本不会顺手实现的相邻能力。

### 开始状态

- 分支：`main`
- HEAD：`<commit>`
- 工作区：干净 / 已登记保留项
- 基线：`npm run verify` 结果

### 不变式与决策

- 确定性：同 seed + 同输入序列 ⇒ 完全相同局面。
- 数据兼容：是否改变 GameState / 存档版本。
- RNG 契约：是否增加、删除或移动随机调用。
- 已确认决策：
- 待用户决策：

### 切片清单

| 顺序 | 切片 | 单一目标 | 状态 | 定向测试 | 提交 |
| --- | --- | --- | --- | --- | --- |
| 1 | 契约与数据 |  | 待开始 |  |  |
| 2 | 纯规则 |  | 待开始 |  |  |
| 3 | 引擎接入 |  | 待开始 |  |  |
| 4 | 内容/观测 |  | 待开始 |  |  |

### 验收命令

- 定向测试：
- 统一门禁：`npm run verify`
- 金标：`npm run simulate:golden -- --runs 200 --seed <seed>`
- 平衡观察：`npm run simulate:balance -- --runs 10000 --seed <seed>`
- 异常样本：按需要填写正式命令。

### 进度记录

- YYYY-MM-DD HH:mm：发生了什么；对应命令和结果是什么。

### 当前下一步

- 只写一个可立即执行的动作。
