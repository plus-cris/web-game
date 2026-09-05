import { describe, expect, it } from "vitest"
import { CoreBus } from "./CoreBus.ts"
import { defineCommand, issueCommand } from "../contracts/command.ts"
import { defineEvent, emitEvent } from "../contracts/event.ts"
import { defineQuery, runQuery } from "../contracts/query.ts"
import {
  DuplicateCommandHandlerError,
  DuplicateQueryHandlerError,
  MissingCommandHandlerError,
  MissingQueryHandlerError,
  QuerySideEffectError,
} from "../contracts/errors.ts"

const 求和命令 = defineCommand<"test.add", { readonly a: number; readonly b: number }, number>(
  "test.add",
)
const 读取命令 = defineCommand<"test.identity", readonly string[], string>("test.identity")
const 查询快照 = defineQuery<"test.snapshot", void, string>("test.snapshot")
const 计数查询 = defineQuery<"test.len", string, number>("test.len")
const 事件一 = defineEvent<"test.first", number>("test.first")
const 事件二 = defineEvent<"test.second", string>("test.second")

describe("CoreBus Command", () => {
  it("派发命令并返回 Handler 结果，payload 类型安全传递", () => {
    const bus = new CoreBus()
    bus.registerCommand(求和命令, ({ a, b }) => a + b)
    expect(bus.dispatchCommand(issueCommand(求和命令, { a: 2, b: 3 }))).toBe(5)
  })

  it("一个 Command 只允许一个 Handler：重复注册显式失败", () => {
    const bus = new CoreBus()
    bus.registerCommand(求和命令, ({ a, b }) => a + b)
    expect(() => bus.registerCommand(求和命令, ({ a, b }) => a - b)).toThrow(
      DuplicateCommandHandlerError,
    )
  })

  it("未注册的 Command 派发显式失败", () => {
    const bus = new CoreBus()
    expect(() => bus.dispatchCommand(issueCommand(读取命令, ["x"]))).toThrow(
      MissingCommandHandlerError,
    )
  })

  it("Handler 抛出的业务错误不被吞没，原样传播到调用方", () => {
    const bus = new CoreBus()
    bus.registerCommand(读取命令, () => {
      throw new RangeError("业务失败")
    })
    expect(() => bus.dispatchCommand(issueCommand(读取命令, []))).toThrow(RangeError)
    // 错误后总线结构完好：其他命令仍可用
    bus.registerCommand(求和命令, ({ a, b }) => a + b)
    expect(bus.dispatchCommand(issueCommand(求和命令, { a: 1, b: 1 }))).toBe(2)
  })
})

describe("CoreBus Query", () => {
  it("嵌套只读查询可执行，Query 不能间接派发写命令", () => {
    const bus = new CoreBus()
    let writes = 0
    bus.registerCommand(求和命令, () => ++writes)
    bus.registerQuery(计数查询, (text) => text.length)
    bus.registerQuery(查询快照, () => String(bus.executeQuery(runQuery(计数查询, "只读"))))
    expect(bus.executeQuery(runQuery(查询快照, undefined))).toBe("2")
    const 非法查询 = defineQuery<"test.impure", void, number>("test.impure")
    bus.registerQuery(非法查询, () => bus.dispatchCommand(issueCommand(求和命令, { a: 1, b: 2 })))
    expect(() => bus.executeQuery(runQuery(非法查询, undefined))).toThrow(QuerySideEffectError)
    expect(writes).toBe(0)
    expect(bus.dispatchCommand(issueCommand(求和命令, { a: 1, b: 2 }))).toBe(1)
  })

  it("Query 不能发布事实或增删订阅，异常后保护状态复位", () => {
    const bus = new CoreBus()
    const seen: number[] = []
    const unsubscribe = bus.subscribe(事件一, (value) => seen.push(value))
    const operations = [
      () => bus.publishEvent(emitEvent(事件一, 1)),
      () => bus.subscribe(事件二, () => {}),
      () => bus.subscribeAll(() => {}),
      () => bus.registerCommand(读取命令, () => "非法"),
      unsubscribe,
    ]
    operations.forEach((operation, index) => {
      const 查询 = defineQuery<string, void, void>(`test.impure.${index}`)
      bus.registerQuery(查询, operation)
      expect(() => bus.executeQuery(runQuery(查询, undefined))).toThrow(QuerySideEffectError)
    })
    bus.publishEvent(emitEvent(事件一, 2))
    expect(seen).toEqual([2])
  })

  it("执行查询并返回结果", () => {
    const bus = new CoreBus()
    let value = "初始"
    bus.registerQuery(查询快照, () => value)
    expect(bus.executeQuery(runQuery(查询快照, undefined))).toBe("初始")
    value = "更新"
    expect(bus.executeQuery(runQuery(查询快照, undefined))).toBe("更新")
  })

  it("一个 Query 只允许一个 Handler：重复注册显式失败", () => {
    const bus = new CoreBus()
    bus.registerQuery(查询快照, () => "a")
    expect(() => bus.registerQuery(查询快照, () => "b")).toThrow(DuplicateQueryHandlerError)
  })

  it("未注册的 Query 执行显式失败", () => {
    const bus = new CoreBus()
    expect(() => bus.executeQuery(runQuery(计数查询, "abc"))).toThrow(MissingQueryHandlerError)
  })
})

describe("CoreBus Event", () => {
  it("零订阅者的事件发布安全无事", () => {
    const bus = new CoreBus()
    expect(() => bus.publishEvent(emitEvent(事件一, 1))).not.toThrow()
  })

  it("多订阅者按订阅顺序同步执行", () => {
    const bus = new CoreBus()
    const calls: string[] = []
    bus.subscribe(事件一, () => calls.push("甲"))
    bus.subscribe(事件一, () => calls.push("乙"))
    bus.subscribe(事件一, () => calls.push("丙"))
    bus.publishEvent(emitEvent(事件一, 42))
    expect(calls).toEqual(["甲", "乙", "丙"])
  })

  it("publishEvent 返回点保证全部订阅者已执行（同步落地语义）", () => {
    const bus = new CoreBus()
    let landed = false
    bus.subscribe(事件一, () => {
      landed = true
    })
    bus.publishEvent(emitEvent(事件一, 0))
    expect(landed).toBe(true)
  })

  it("退订后不再收到事件，且句柄幂等", () => {
    const bus = new CoreBus()
    let count = 0
    const unsubscribe = bus.subscribe(事件一, () => count++)
    bus.publishEvent(emitEvent(事件一, 0))
    unsubscribe()
    unsubscribe()
    bus.publishEvent(emitEvent(事件一, 0))
    expect(count).toBe(1)
  })

  it("同一订阅函数重复注册显式失败", () => {
    const bus = new CoreBus()
    const handler = (): void => {}
    bus.subscribe(事件一, handler)
    expect(() => bus.subscribe(事件一, handler)).toThrow()
  })

  it("订阅者执行中发布新事件：FIFO 入队，当前事件全部订阅者完成后处理", () => {
    const bus = new CoreBus()
    const order: string[] = []
    bus.subscribe(事件一, (payload) => {
      order.push(`一·甲(${payload})`)
      bus.publishEvent(emitEvent(事件二, "嵌套"))
    })
    bus.subscribe(事件一, () => {
      order.push("一·乙")
    })
    bus.subscribe(事件二, (payload) => {
      order.push(`二(${payload})`)
    })
    bus.publishEvent(emitEvent(事件一, 1))
    expect(order).toEqual(["一·甲(1)", "一·乙", "二(嵌套)"])
  })

  it("多个嵌套发布严格按入队顺序处理", () => {
    const bus = new CoreBus()
    const order: string[] = []
    bus.subscribe(事件一, () => {
      order.push("一")
      bus.publishEvent(emitEvent(事件二, "A"))
      bus.publishEvent(emitEvent(事件二, "B"))
    })
    bus.subscribe(事件二, (payload) => order.push(`二:${payload}`))
    bus.publishEvent(emitEvent(事件一, 0))
    expect(order).toEqual(["一", "二:A", "二:B"])
  })

  it("订阅者错误传播后 drain 状态复位，总线仍可继续工作", () => {
    const bus = new CoreBus()
    let secondRan = false
    bus.subscribe(事件一, () => {
      throw new Error("订阅者失败")
    })
    expect(() => bus.publishEvent(emitEvent(事件一, 0))).toThrow("订阅者失败")
    expect(bus.isDraining()).toBe(false)
    bus.subscribe(事件二, () => {
      secondRan = true
    })
    bus.publishEvent(emitEvent(事件二, "恢复"))
    expect(secondRan).toBe(true)
  })

  it("handler 执行中新增的订阅只影响之后发布的事件", () => {
    const bus = new CoreBus()
    const order: string[] = []
    bus.subscribe(事件一, () => {
      order.push("一")
      bus.subscribe(事件二, () => order.push("二·新订阅"))
    })
    bus.publishEvent(emitEvent(事件一, 0))
    // 本次发布时事件二尚无订阅者：安全无事
    expect(order).toEqual(["一"])
    bus.publishEvent(emitEvent(事件二, "第二次"))
    expect(order).toEqual(["一", "二·新订阅"])
  })
})

describe("CoreBus 确定性", () => {
  it("相同注册与消息序列产生完全相同的调用序列（两次独立运行）", () => {
    function runOnce(): string[] {
      const bus = new CoreBus()
      const trace: string[] = []
      bus.registerCommand(求和命令, ({ a, b }) => a + b)
      bus.registerQuery(计数查询, (text) => text.length)
      bus.subscribe(事件一, (payload) => {
        trace.push(`事件一:${payload}`)
        const sum = bus.dispatchCommand(issueCommand(求和命令, { a: payload, b: 1 }))
        trace.push(`命令结果:${sum}`)
      })
      bus.subscribe(事件二, (payload) => {
        trace.push(`事件二:${payload}:${bus.executeQuery(runQuery(计数查询, payload))}`)
      })
      bus.publishEvent(emitEvent(事件一, 10))
      bus.publishEvent(emitEvent(事件二, "abc"))
      bus.publishEvent(emitEvent(事件一, 20))
      return trace
    }

    expect(runOnce()).toEqual(runOnce())
  })
})

describe("CoreBus subscribeAll / withEventTrace", () => {
  it("全局监听中新增类型订阅不加入当前消息的注册快照", () => {
    const bus = new CoreBus()
    const seen: number[] = []
    const unsubscribe = bus.subscribeAll(() => {
      bus.subscribe(事件一, (value) => seen.push(value))
    })
    bus.publishEvent(emitEvent(事件一, 1))
    unsubscribe()
    expect(seen).toEqual([])
    bus.publishEvent(emitEvent(事件一, 2))
    expect(seen).toEqual([2])
  })

  it("全局重复监听的退订句柄彼此独立", () => {
    const bus = new CoreBus()
    const seen: string[] = []
    const listener = (type: string): void => { seen.push(type) }
    const unsubscribe = bus.subscribeAll(listener)
    bus.subscribeAll(listener)
    unsubscribe()
    unsubscribe()
    bus.publishEvent(emitEvent(事件一, 1))
    expect(seen).toEqual(["test.first"])
  })

  it("subscribeAll 按处理顺序收到全部事件（含无订阅者事件）", () => {
    const bus = new CoreBus()
    const seen: string[] = []
    bus.subscribeAll((type) => seen.push(type))
    bus.subscribe(事件二, () => seen.push("订阅者:二"))
    bus.publishEvent(emitEvent(事件一, 0))
    bus.publishEvent(emitEvent(事件二, "x"))
    expect(seen).toEqual(["test.first", "test.second", "订阅者:二"])
  })

  it("withEventTrace 收集事务期间的全部事件，事务外不收集", () => {
    const bus = new CoreBus()
    const outer: string[] = []
    bus.subscribeAll((type) => outer.push(type))
    bus.subscribe(事件一, (payload) => {
      bus.publishEvent(emitEvent(事件二, `嵌套:${payload}`))
    })
    const { result, events } = bus.withEventTrace(() => {
      bus.publishEvent(emitEvent(事件一, 1))
      return "返回值"
    })
    expect(result).toBe("返回值")
    expect(events.map((event) => event.type)).toEqual(["test.first", "test.second"])
    // 事务结束后恢复全局收集
    bus.publishEvent(emitEvent(事件二, "外部"))
    expect(outer).toEqual(["test.first", "test.second", "test.second"])
  })

  it("drain 中的嵌套事务只收集自己驱动的处理，嵌套发布归外层 drain（非重入语义）", () => {
    const bus = new CoreBus()
    let innerSeen: string[] = []
    bus.subscribe(事件一, () => {
      // 订阅者处于外层 drain 中：此处 withEventTrace 内的 publish 只入队，
      // 由外层 drain 处理——内层事务收集不到，外层事务全收
      const inner = bus.withEventTrace(() => {
        bus.publishEvent(emitEvent(事件二, "内部"))
        return 0
      })
      innerSeen = inner.events.map((event) => event.type)
    })
    const outer = bus.withEventTrace(() => {
      bus.publishEvent(emitEvent(事件一, 0))
      return 0
    })
    expect(innerSeen).toEqual([])
    expect(outer.events.map((event) => event.type)).toEqual(["test.first", "test.second"])
  })

  it("事务内 handler 抛错时 trace sink 正确移除（finally 语义）", () => {
    const bus = new CoreBus()
    bus.subscribe(事件一, () => {
      throw new Error("失败")
    })
    expect(() =>
      bus.withEventTrace(() => {
        bus.publishEvent(emitEvent(事件一, 0))
      }),
    ).toThrow("失败")
    // sink 已清理：后续事务正常
    const second = bus.withEventTrace(() => {
      bus.publishEvent(emitEvent(事件二, "恢复"))
      return 0
    })
    expect(second.events.map((event) => event.type)).toEqual(["test.second"])
  })
})
