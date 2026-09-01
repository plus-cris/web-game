import { describe, expect, it } from "vitest"
import { createCounter, incrementCounter } from "./Counter.ts"

describe("Counter", () => {
  it("独立累计多个 key，并允许一次增加指定数量", () => {
    const counter = createCounter()

    incrementCounter(counter, "normal")
    incrementCounter(counter, "sr", 2)
    incrementCounter(counter, "normal")

    expect(counter).toEqual({ normal: 2, sr: 2 })
  })

  it("空 Counter 是可 JSON 序列化的纯数据", () => {
    const counter = createCounter()
    expect(JSON.parse(JSON.stringify(counter))).toEqual({})
  })
})

