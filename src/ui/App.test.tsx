// @vitest-environment jsdom
import { TICKS_PER_YEAR } from "../core/index.ts"
import { StrictMode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { App } from "./App.tsx"
import { createGameRuntime } from "../app/createGameRuntime.ts"
import type { GameRuntime } from "../app/createGameRuntime.ts"
import { previewGameSetup } from "../app/generateGameSetup.ts"
import { formatStatModifier } from "../app/presentation.ts"
import { BASE_BATTLE_STATS } from "../data/module/battle/index.ts"
import {
  ELEMENT_BOOST_STAT,
  ELEMENT_RESIST_STAT,
  deriveAffinityElementModifiers,
} from "../modules/battle/index.ts"
import type { BattleElement } from "../modules/battle/index.ts"
import { queryAffixModifiers } from "../modules/forging/index.ts"
import type { ForgedEquipmentImprint } from "../modules/forging/index.ts"
import { testEvent, testPool } from "../testing/lifeEventFixtures.ts"
import { fixedLife } from "../testing/lifeFixtures.ts"

beforeEach(() => vi.useFakeTimers())
afterEach(() => { cleanup(); vi.useRealTimers() })

function countingDeps() {
  const created: GameRuntime[] = []
  return {
    created,
    sessionDeps: {
      createRuntime: (seed: number, characterName?: string) => {
        const runtime = createGameRuntime({ seed, characterName })
        created.push(runtime)
        return runtime
      },
    },
  }
}

function advanceOneYear() {
  fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
  act(() => vi.advanceTimersByTime(TICKS_PER_YEAR * 250))
  fireEvent.click(screen.getByRole("button", { name: "暂停" }))
}

function startGame(seedText: string, characterName?: string) {
  fireEvent.change(screen.getByPlaceholderText(/输入整数种子/), { target: { value: seedText } })
  if (characterName !== undefined) {
    fireEvent.change(screen.getByLabelText("角色姓名"), { target: { value: characterName } })
  }
  fireEvent.click(screen.getByRole("button", { name: "确认启程" }))
}

describe("App（StrictMode 下）", () => {
  it("双重挂载不重复创建 Runtime，开局流程完整", () => {
    const { created, sessionDeps } = countingDeps()
    render(
      <StrictMode>
        <App sessionDeps={sessionDeps} />
      </StrictMode>,
    )

    startGame("314159")

    expect(created).toHaveLength(1)
    expect(screen.getByText("第 0 年 春季")).toBeTruthy()
    expect(screen.getByText("在世")).toBeTruthy()
    expect(screen.getByText("种子 314159")).toBeTruthy()
    expect(screen.getByText("命格")).toBeTruthy()
    expect(screen.getByText("世界")).toBeTruthy()
    expect(screen.getByRole("heading", { name: "人生事件" })).toBeTruthy()
  })

  it("推进一年只记录一条纪年；年份与年龄同步更新", () => {
    const { created, sessionDeps } = countingDeps()
    render(
      <StrictMode>
        <App sessionDeps={sessionDeps} />
      </StrictMode>,
    )
    startGame("7")

    advanceOneYear()

    expect(created).toHaveLength(1)
    expect(screen.getByText("第 1 年 春季", { selector: ".year" })).toBeTruthy()
    expect(screen.getByText("5 岁")).toBeTruthy()
    // 日志中「第 1 年」恰好出现一次（单路径收集，无重复）
    const entries = screen.getAllByText("第 1 年", { selector: ".log-entry span:last-child" })
    expect(entries).toHaveLength(1)
  })

  it("非法种子提示错误且不创建 Runtime", () => {
    const { created, sessionDeps } = countingDeps()
    render(
      <StrictMode>
        <App sessionDeps={sessionDeps} />
      </StrictMode>,
    )

    fireEvent.change(screen.getByPlaceholderText(/输入整数种子/), { target: { value: "abc" } })
    fireEvent.click(screen.getByRole("button", { name: "确认启程" }))

    expect(created).toHaveLength(0)
    expect(screen.getByText(/种子需为整数/)).toBeTruthy()
  })

  it("季中保存在本地，重新挂载后继续原局并暂停", () => {
    window.localStorage.clear()
    const first = render(<App />)
    startGame("7")
    fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
    act(() => vi.advanceTimersByTime(500))
    fireEvent.click(screen.getByRole("button", { name: "保存进度" }))
    expect(screen.getByText("已保存到此设备")).toBeTruthy()
    first.unmount()
    render(<App />)
    fireEvent.click(screen.getByRole("button", { name: "继续本地存档" }))
    expect(screen.getByText("种子 7")).toBeTruthy()
    expect(screen.getByText("本季 2/4")).toBeTruthy()
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByText("本季 2/4")).toBeTruthy()
    window.localStorage.clear()
  })
  it("重新开始释放旧 Runtime，新局独立", () => {
    const { created, sessionDeps } = countingDeps()
    render(
      <StrictMode>
        <App sessionDeps={sessionDeps} />
      </StrictMode>,
    )
    startGame("1")
    advanceOneYear()
    fireEvent.click(screen.getByRole("button", { name: "重新开始" }))

    // 回到开局投胎页，旧 Runtime 已释放
    expect(created[0]?.getStatus()).toBe("disposed")
    expect(screen.getByRole("button", { name: "确认启程" })).toBeTruthy()

    startGame("2")
    expect(created).toHaveLength(2)
    expect(screen.getByText("第 0 年 春季")).toBeTruthy()
    expect(screen.getByText("种子 2")).toBeTruthy()
  })

  it("暂停、正常、2 倍和 4 倍速度可选，默认暂停", () => {
    const { sessionDeps } = countingDeps()
    render(
      <StrictMode>
        <App sessionDeps={sessionDeps} />
      </StrictMode>,
    )
    startGame("3")

    const breakthrough = screen.getByRole("button", { name: "尝试突破" }) as HTMLButtonElement
    expect(breakthrough.disabled).toBe(true)
    expect(screen.getByText(/下一境界 炼气初期/)).toBeTruthy()
    const autoAdvance = screen.getByRole("button", { name: "正常" }) as HTMLButtonElement
    expect(autoAdvance.disabled).toBe(false)
    expect(autoAdvance.getAttribute("aria-pressed")).toBe("false")
    expect(screen.getByRole("button", { name: "2 倍速" }).getAttribute("aria-pressed")).toBe("false")
    expect(screen.getByRole("button", { name: "4 倍速" }).getAttribute("aria-pressed")).toBe("false")
    expect(screen.getByRole("button", { name: "暂停" }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.queryByRole("button", { name: "推进一年" })).toBeNull()
    expect(screen.queryByRole("button", { name: "度过一年" })).toBeNull()
  })

  it("Dock 导航仅切换查看区块，不推进年份或重建会话", () => {
    const { created, sessionDeps } = countingDeps()
    render(<App sessionDeps={sessionDeps} />)
    startGame("314159")
    const snapshot = created[0]?.getSnapshot()
    const onEvent = vi.fn()
    const onSnapshot = vi.fn()
    created[0]?.subscribe(onEvent)
    created[0]?.subscribeSnapshot(onSnapshot)
    const dock = screen.getByRole("navigation", { name: "底部导航" })
    const characterLink = within(dock).getByRole("tab", { name: "行囊" })
    expect(within(dock).getAllByRole("tab").map(tab => tab.textContent)).toEqual(["修炼", "人物", "行囊", "历练", "炼器", "宗门", "洞府", "试炼塔"])
    fireEvent.click(characterLink)
    expect(characterLink.getAttribute("aria-selected")).toBe("true")
    expect(within(dock).getByRole("tab", { name: "修炼" }).getAttribute("aria-selected")).toBe("false")
    expect(screen.getByRole("region", { name: "命格" }).id).toBe("character")
    expect(created).toHaveLength(1)
    // Runtime 每次查询组合新快照；比较完整值，并验证导航没有结算或事件。
    expect(created[0]?.getSnapshot()).toStrictEqual(snapshot)
    expect(onEvent).not.toHaveBeenCalled()
    expect(onSnapshot).not.toHaveBeenCalled()
    fireEvent.click(within(dock).getByRole("tab", { name: "修炼" }))
    advanceOneYear()
    expect(screen.getByText("第 1 年 春季", { selector: ".year" })).toBeTruthy()
    expect(screen.getByText("3 岁")).toBeTruthy()
  })

  it("纪事筛选保留原始记录，切回全部可见完整事件", () => {
    render(<App />)
    startGame("7")
    advanceOneYear()
    const filter = screen.getByRole("combobox", { name: "日志筛选" })
    fireEvent.change(filter, { target: { value: "time.advanced" } })
    expect(within(screen.getByRole("list", { name: "人生事件" })).getAllByRole("listitem")).toHaveLength(1)
    expect(screen.queryByText(/新的人生开始/)).toBeNull()
    fireEvent.change(filter, { target: { value: "character.died" } })
    expect(screen.getByText("暂无记录")).toBeTruthy()
    fireEvent.change(filter, { target: { value: "all" } })
    expect(within(screen.getByRole("list", { name: "人生事件" })).getAllByRole("listitem").length).toBeGreaterThanOrEqual(10)
    expect(screen.getByText(/新的人生开始/)).toBeTruthy()
  })

  it("亲和数值超过 100 时仍可比较相对长度，不篡改游戏数值", () => {
    render(<App />)
    startGame("314159")
    const wood = screen.getByRole("meter", { name: "木行亲和" })
    const fire = screen.getByRole("meter", { name: "火行亲和" })
    expect(wood.getAttribute("aria-valuenow")).toBe("205")
    expect(fire.getAttribute("aria-valuenow")).toBe("515")
    expect(wood.getAttribute("aria-valuemax")).toBe("515")
    const woodFill = wood.firstElementChild as HTMLElement
    const fireFill = fire.firstElementChild as HTMLElement
    expect(parseFloat(woodFill.style.width)).toBeCloseTo(205 / 515 * 100)
    expect(fireFill.style.width).toBe("100%")
  })

  it("左栏八字默认收起，展开四柱明细不改变游戏状态，推进后保持展开", () => {
    const { created, sessionDeps } = countingDeps()
    render(<App sessionDeps={sessionDeps} />)
    startGame("314159")
    const before = created[0]?.getSnapshot()
    const onEvent = vi.fn()
    const onSnapshot = vi.fn()
    created[0]?.subscribe(onEvent)
    created[0]?.subscribeSnapshot(onSnapshot)
    const leftColumn = screen.getByRole("complementary", { name: "角色信息" })
    const toggle = within(leftColumn).getByRole("button", { name: "八字详情" })
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(screen.queryByRole("table", { name: "八字四柱详情" })).toBeNull()
    fireEvent.click(toggle)
    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    const table = within(leftColumn).getByRole("table", { name: "八字四柱详情" })
    expect(table.parentElement?.id).toBe(toggle.getAttribute("aria-controls"))
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["项目", "年柱", "月柱", "日柱", "时柱"])
    expect(within(table).getByRole("row", { name: /干神/ }).textContent).toBe("干神正财偏财日主偏财")
    expect(within(table).getByRole("row", { name: /天干/ }).textContent).toBe("天干庚金辛金丁火辛金")
    expect(within(table).getByRole("row", { name: /地支/ }).textContent).toBe("地支午火巳火亥水亥水")
    expect(created[0]?.getSnapshot()).toStrictEqual(before)
    expect(onEvent).not.toHaveBeenCalled()
    expect(onSnapshot).not.toHaveBeenCalled()
    advanceOneYear()
    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    fireEvent.click(toggle)
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(screen.queryByRole("table", { name: "八字四柱详情" })).toBeNull()
  })

  it("悬浮栏显示真实世界、当前资源及修为，不虚构数值上限", () => {
    render(<App />)
    startGame("314159")
    const bar = screen.getByRole("banner", { name: "悬浮状态栏" })
    const world = within(bar).getByRole("region", { name: "世界" })
    expect(within(world).getByText("道法昌盛")).toBeTruthy()
    expect(within(world).getByText("灵气平常")).toBeTruthy()
    for (const [label, value] of [["气血", 100], ["真气", 0], ["修为", 0]] as const) {
      const gauge = within(bar).getByRole("group", { name: `${label}：${value}` })
      expect(within(gauge).getByText(String(value))).toBeTruthy()
      expect(within(gauge).queryByText("待开放")).toBeNull()
      expect(within(gauge).queryByRole("meter")).toBeNull()
    }
    const right = screen.getByRole("complementary", { name: "修行概览" })
    const practice = screen.getByRole("tabpanel", { name: "修炼" })
    const log = within(practice).getByRole("region", { name: "人生事件" })
    expect(within(right).queryByRole("region", { name: "人生事件" })).toBeNull()
    expect(within(right).getByRole("region", { name: "战报摘要" })).toBeTruthy()
    expect(within(within(right).getByRole("region", { name: "战报摘要" })).getByText(/暂无战报记录/)).toBeTruthy()
    expect(log.compareDocumentPosition(within(practice).getByRole("region", { name: "突破" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(log.compareDocumentPosition(within(practice).getByRole("region", { name: "功法配置" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(right).queryByRole("region", { name: "世界" })).toBeNull()
  })

  it("中央玩法支持切换与键盘导航，查看功法和历练不触发结算", () => {
    const { created, sessionDeps } = countingDeps()
    render(<App sessionDeps={sessionDeps} />)
    startGame("7")
    const before = created[0]?.getSnapshot()
    const onEvent = vi.fn()
    created[0]?.subscribe(onEvent)
    const gameplay = screen.getByRole("region", { name: "玩法" })
    const tabs = screen.getByRole("tablist", { name: "玩法分类" })
    const techniques = within(tabs).getByRole("tab", { name: "行囊" })
    fireEvent.click(techniques)
    expect(techniques.getAttribute("aria-selected")).toBe("true")
    expect(within(gameplay).getByRole("tabpanel", { name: "行囊" })).toBeTruthy()
    expect(within(gameplay).queryByRole("tabpanel", { name: "修炼" })).toBeNull()
    fireEvent.keyDown(techniques, { key: "ArrowRight" })
    const exploration = within(tabs).getByRole("tab", { name: "历练" })
    expect(document.activeElement).toBe(exploration)
    expect(within(gameplay).getByRole("tabpanel", { name: "历练" }).id).toBe(exploration.getAttribute("aria-controls"))
    expect(created[0]?.getSnapshot()).toStrictEqual(before)
    expect(onEvent).not.toHaveBeenCalled()
    fireEvent.keyDown(exploration, { key: "Home" })
    expect(within(gameplay).getByRole("tabpanel", { name: "修炼" })).toBeTruthy()
    advanceOneYear()
    expect(screen.getByText("第 1 年 春季", { selector: ".year" })).toBeTruthy()
    expect(screen.getByText("5 岁")).toBeTruthy()
    expect(onEvent).toHaveBeenCalled()
    const renderedRows = within(screen.getByRole("list", { name: "人生事件" })).getAllByRole("listitem")
    // 每个人生事件及其分支/数值变化已折叠成单行展示
    expect(renderedRows.length).toBeLessThanOrEqual(onEvent.mock.calls.length + 1)
    expect(renderedRows.length).toBeGreaterThanOrEqual(6)
  })
})


it("真实 LifeEvents 链路展示事件、分支、功法和资源；死亡截断并禁用推进与突破", () => {
  render(<App sessionDeps={{ createRuntime: seed => createGameRuntime({ seed, life: fixedLife(80), pools: [
    { ...testPool("寿终", 0, [testEvent("寿终正寝", { effects: [{ type: "character.die", cause: "寿尽" }] })]), conditions: [{ type: "age.at_least", value: 2 }] },
    testPool("传承", 10, [{ id: "得遇仙师", weight: 1, conditions: [], maxOccurrences: 1, outcomes: [
      { id: "传授功法", conditions: [], effects: [
        { type: "technique.learn", techniqueId: "青木引气诀" },
        { type: "resource.change", resource: "气血", amount: -10 },
        { type: "cultivation.add", amount: 20 },
      ] },
    ] }]),
  ] }) }} />)
  startGame("7")
  advanceOneYear()
  const list = screen.getByRole("list", { name: "人生事件" })
  // 「得遇仙师」及其分支、功法、资源变化折叠为严格 1 行
  const masterItems = within(list).getAllByRole("listitem").filter(li => li.textContent?.includes("得遇仙师"))
  expect(masterItems).toHaveLength(1)
  const masterSummary = masterItems[0]!.querySelector(".log-summary")
  expect(masterSummary?.textContent).toContain("得遇仙师")
  expect(masterSummary?.textContent).toContain("习得《青木引气诀》")
  expect(masterSummary?.textContent).toContain("修为有所精进")
  expect(masterSummary?.textContent).toContain("气血略损")
  const masterDebug = masterItems[0]!.querySelector(".log-debug-detail")
  expect(masterDebug?.getAttribute("data-log-level")).toBe("debug")
  expect(masterDebug?.textContent).toContain("得遇仙师")
  expect(masterDebug?.textContent).toContain("传授功法分支")
  expect(masterDebug?.textContent).toContain("气血-10")
  // 20 基础修为经青木引气诀倍率加成后实得 25
  expect(masterDebug?.textContent).toContain("修为+25")
  // Debug 详情可一键隐藏/恢复
  const debugToggle = screen.getByRole("checkbox", { name: "显示Debug详情" }) as HTMLInputElement
  expect(debugToggle.checked).toBe(true)
  fireEvent.click(debugToggle)
  expect(masterItems[0]!.querySelector(".log-debug-detail")).toBeNull()
  fireEvent.click(debugToggle)
  expect(masterItems[0]!.querySelector(".log-debug-detail")).toBeTruthy()
  expect(screen.getByRole("group", { name: "气血：90" })).toBeTruthy()
  fireEvent.change(screen.getByRole("combobox", { name: "日志筛选" }), { target: { value: "life_event.triggered" } })
  expect(within(list).getAllByRole("listitem")).toHaveLength(1)
  fireEvent.click(screen.getByRole("tab", { name: "行囊" }))
  expect(within(screen.getByRole("region", { name: "行囊物品" })).getByText("青木引气诀")).toBeTruthy()
  fireEvent.click(screen.getByRole("tab", { name: "修炼" }))
  advanceOneYear()
  expect(screen.queryByRole("heading", { name: "此生已终" })).toBeNull()
  expect(screen.getByText("此生已终")).toBeTruthy()
  expect(within(list).getByRole("button", { name: "再入轮回" }).closest("li.log-entry")).not.toBeNull()
  expect(screen.getByText("已故")).toBeTruthy()
  expect((screen.getByRole("button", { name: "正常" }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole("tab", { name: "修炼" }))
  expect((screen.getByRole("button", { name: "2 倍速" }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole("button", { name: "尝试突破" }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.queryByRole("alert")).toBeNull()
  fireEvent.change(screen.getByRole("combobox", { name: "日志筛选" }), { target: { value: "all" } })
  expect(within(list).getByText("第 2 年，2 岁寿尽")).toBeTruthy()
  const diedRow = within(list).getByText("第 2 年，2 岁寿尽").closest("li.log-entry") as HTMLElement
  expect(within(diedRow).getByRole("button", { name: "再入轮回" })).toBeTruthy()
  expect(within(list).getAllByRole("listitem").filter(li => li.textContent?.includes("得遇仙师"))).toHaveLength(1)
})


it("功法配置经弹窗提交 Owner 命令（无下拉框）；切页保留自动状态，速度开关不额外推进", () => {
  const created: GameRuntime[] = []
  render(<App sessionDeps={{ createRuntime: seed => {
    const original = createGameRuntime({ seed })
    const saved = original.getSnapshot()
    original.dispose()
    if (!saved.player.character || !saved.world) throw new Error("测试开局缺失")
    const runtime = createGameRuntime({ restore: { ...saved, ticks: saved.time.ticks, character: saved.player.character, world: saved.world,
      techniques: { knownTechniqueIds: ["青木引气诀", "赤炎吐纳法"], activeTechniqueId: "青木引气诀" } } })
    created.push(runtime)
    return runtime
  } }} />)
  startGame("314159")
  const before = created[0]?.getSnapshot()
  expect(within(screen.getByRole("region", { name: "功法配置" })).queryByRole("combobox")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "配置功法与武技" }))
  const modal = screen.getByRole("dialog", { name: "人物配置" })
  expect(within(modal).queryByRole("combobox")).toBeNull()
  fireEvent.click(within(modal).getByRole("button", { name: "设为主修" }))
  expect(created[0]?.getSnapshot().techniques.activeTechniqueId).toBe("赤炎吐纳法")
  expect(created[0]?.getSnapshot().rng).toEqual(before?.rng)
  expect(created[0]?.getSnapshot().time).toEqual(before?.time)
  fireEvent.click(within(modal).getByRole("button", { name: "关闭配置" }))
  expect(screen.getByText("主修功法调整为赤炎吐纳法")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "2 倍速" }))
  expect(created[0]?.getSnapshot().time.year).toBe(0)
  fireEvent.click(screen.getByRole("tab", { name: "行囊" }))
  act(() => vi.advanceTimersByTime(500))
  expect(created[0]?.getSnapshot().time.ticks).toBe(1)
  fireEvent.click(screen.getByRole("tab", { name: "修炼" }))
  expect(screen.getByRole("button", { name: "正常" }).getAttribute("aria-pressed")).toBe("false")
  expect(screen.getByRole("button", { name: "2 倍速" }).getAttribute("aria-pressed")).toBe("true")
  fireEvent.click(screen.getByRole("button", { name: "暂停" }))
  act(() => vi.advanceTimersByTime(5000))
  expect(created[0]?.getSnapshot().time.ticks).toBe(1)
})

it("人物面板展示全属性与悬停公式（随 Debug 模式开关），弹窗配置武器/装备/心法/武技时暂停事件推进", () => {
  const created: GameRuntime[] = []
  render(<App sessionDeps={{ createRuntime: seed => {
    const original = createGameRuntime({ seed, pools: [] })
    const saved = original.getSnapshot()
    original.dispose()
    if (!saved.player.character || !saved.world) throw new Error("测试开局缺失")
    const runtime = createGameRuntime({
      pools: [],
      restore: {
        ...saved,
        ticks: saved.time.ticks,
        character: saved.player.character,
        world: saved.world,
        techniques: {
          knownTechniqueIds: ["青木引气诀", "赤炎吐纳法"],
          activeTechniqueId: "青木引气诀",
          knownArtIds: ["青锋三叠", "断金劈", "炎弹连珠"],
          equippedArtIds: [],
        },
        inventory: {
          counts: { 青钢灵剑: 1, 太古星辰重铠: 1, 赤血珊瑚坠: 1 },
          equipped: { weapon: null, armor: null, accessory: null },
        },
      },
    })
    created.push(runtime)
    return runtime
  } }} />)
  startGame("314159")

  // 先开启 4 倍速自动推进
  fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
  act(() => vi.advanceTimersByTime(250))
  expect(created[0]?.getSnapshot().time.ticks).toBe(1)

  // 切换到「人物」面板
  fireEvent.click(screen.getByRole("tab", { name: "人物" }))
  const sheet = screen.getByRole("region", { name: "人物面板" })
  expect(within(sheet).queryByRole("combobox")).toBeNull()
  expect(within(sheet).getByText("物理攻击")).toBeTruthy()
  expect(within(sheet).getByText("五行强化与抗性")).toBeTruthy()
  expect(within(sheet).getByText("火属性强化")).toBeTruthy()
  expect(within(sheet).getByText("暴击率")).toBeTruthy()
  expect(within(sheet).getByText("修炼总倍率")).toBeTruthy()
  expect(within(sheet).getByText("体质")).toBeTruthy()
  expect(within(sheet).getByText("木行亲和")).toBeTruthy()

  // 鼠标移入属性查看 Tooltip（默认 Debug 模式开启，可见计算公式）
  const maxHpItem = within(sheet).getByText("气血上限").closest(".stat-hover-item") as HTMLElement
  fireEvent.mouseEnter(maxHpItem)
  const debugTip = within(maxHpItem).getByRole("tooltip")
  expect(debugTip.textContent).toContain("最大气血上限")
  expect(debugTip.querySelector('[data-debug-formula="true"]')).not.toBeNull()
  expect(debugTip.textContent).toContain("青木引气诀")

  // 关闭全局 Debug 模式后，Tooltip 仍保留介绍但隐藏计算公式
  fireEvent.click(screen.getByRole("checkbox", { name: "显示Debug详情" }))
  const normalTip = within(maxHpItem).getByRole("tooltip")
  expect(normalTip.textContent).toContain("最大气血上限")
  expect(normalTip.querySelector('[data-debug-formula="true"]')).toBeNull()
  fireEvent.mouseLeave(maxHpItem)

  // 点击「配置武器」打开人物配置弹窗：确认事件自动推进立即暂停
  fireEvent.click(within(sheet).getByRole("button", { name: "配置武器" }))
  const modal = screen.getByRole("dialog", { name: "人物配置" })
  expect(within(modal).queryByRole("combobox")).toBeNull()
  act(() => vi.advanceTimersByTime(2000))
  expect(created[0]?.getSnapshot().time.ticks).toBe(1)

  // 弹窗内穿戴武器
  fireEvent.click(within(modal).getByRole("button", { name: "穿戴" }))
  expect(created[0]?.getSnapshot().inventory?.equipped.weapon).toBe("青钢灵剑")

  // 弹窗内切到「防具」并直接穿戴元婴阶凡品底材
  fireEvent.click(within(modal).getByRole("tab", { name: "防具" }))
  fireEvent.click(within(modal).getByRole("button", { name: "穿戴" }))
  expect(created[0]?.getSnapshot().inventory?.equipped.armor).toBe("太古星辰重铠")

  // 弹窗内切到「饰品」穿戴饰品
  fireEvent.click(within(modal).getByRole("tab", { name: "饰品" }))
  fireEvent.click(within(modal).getByRole("button", { name: "穿戴" }))
  expect(created[0]?.getSnapshot().inventory?.equipped.accessory).toBe("赤血珊瑚坠")

  // 弹窗内切到「武技」装配匹配的剑法，异兵器刀法与异属性火法禁用
  fireEvent.click(within(modal).getByRole("tab", { name: "武技" }))
  const artButtons = within(modal).getAllByRole("button", { name: "装配武技" }) as HTMLButtonElement[]
  expect(artButtons[0]!.disabled).toBe(false)
  expect(artButtons[1]!.disabled).toBe(true)
  expect(artButtons[2]!.disabled).toBe(true)
  expect(within(modal).getByText("需主修【火】心法")).toBeTruthy()
  fireEvent.click(artButtons[0]!)
  expect(created[0]?.getSnapshot().techniques.equippedArtIds).toEqual(["青锋三叠"])

  // 弹窗仍开启时事件仍保持暂停
  act(() => vi.advanceTimersByTime(1000))
  expect(created[0]?.getSnapshot().time.ticks).toBe(1)

  // 关闭弹窗后自动推进立即恢复
  fireEvent.click(within(modal).getByRole("button", { name: "关闭配置" }))
  expect(screen.queryByRole("dialog", { name: "人物配置" })).toBeNull()
  act(() => vi.advanceTimersByTime(250))
  expect(created[0]?.getSnapshot().time.ticks).toBe(2)

  // 回到修炼页状态文案不再提示暂停
  fireEvent.click(screen.getByRole("tab", { name: "修炼" }))
  expect(within(screen.getByRole("region", { name: "人生事件" })).getByText("自动推进中 · 4 倍速")).toBeTruthy()
})

it("点击四档速度后按 4 Tick 换季，暂停保持当前季节与季内进度", () => {
  render(<App />)
  startGame("7")
  fireEvent.click(screen.getByRole("button", { name: "正常" }))
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByText("本季 1/4")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "2 倍速" }))
  act(() => vi.advanceTimersByTime(500))
  expect(screen.getByText("本季 2/4")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
  act(() => vi.advanceTimersByTime(500))
  expect(screen.getByText("第 0 年 夏季", { selector: ".year" })).toBeTruthy()
  expect(screen.getByText("4 岁")).toBeTruthy()
  expect(screen.getByText("本季 0/4")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "暂停" }))
  act(() => vi.advanceTimersByTime(5000))
  expect(screen.getByText("第 0 年 夏季", { selector: ".year" })).toBeTruthy()
  expect(screen.getByText("本季 0/4")).toBeTruthy()
})

it("首季结束即出现人生事件与纪季记录，未满年时年龄不变", () => {
  render(<App />)
  startGame("42")
  fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
  act(() => vi.advanceTimersByTime(750))
  const list = screen.getByRole("list", { name: "人生事件" })
  expect(within(list).getAllByRole("listitem")).toHaveLength(1)
  act(() => vi.advanceTimersByTime(250))
  fireEvent.click(screen.getByRole("button", { name: "暂停" }))
  expect(within(list).getByText(/丹铺学徒/, { selector: ".log-summary" })).toBeTruthy()
  expect(within(list).getByText("第 0 年 夏季")).toBeTruthy()
  expect(screen.getByText("4 岁")).toBeTruthy()
  fireEvent.change(screen.getByRole("combobox", { name: "日志筛选" }), { target: { value: "time.season_advanced" } })
  expect(within(list).getAllByRole("listitem")).toHaveLength(1)
  act(() => vi.advanceTimersByTime(5000))
  expect(within(list).getAllByRole("listitem")).toHaveLength(1)
})

it("行囊分功法/装备/消耗品/图鉴四标签页，支持穿戴装备、材料炼丹与服用丹药", () => {
  const created: GameRuntime[] = []
  render(<App sessionDeps={{ createRuntime: seed => {
    const base = createGameRuntime({ seed, pools: [] })
    const snap = base.getSnapshot()
    base.dispose()
    const runtime = createGameRuntime({
      pools: [],
      restore: {
        ...snap,
        ticks: snap.time.ticks,
        character: snap.player.character!,
        world: snap.world!,
        resources: { ...snap.resources, 气血: 60 },
        techniques: { knownTechniqueIds: ["青木引气诀"], activeTechniqueId: "青木引气诀" },
        inventory: { counts: { 灵蚕法衣: 1, 妖兽皮毛: 2, 下品妖核: 2 }, equipped: { weapon: null, armor: null, accessory: null } },
      },
    })
    created.push(runtime)
    return runtime
  } }} />)
  startGame("11")
  fireEvent.click(screen.getByRole("tab", { name: "行囊" }))

  const invTabs = screen.getByRole("tablist", { name: "行囊分类" })
  expect(within(invTabs).getAllByRole("tab").map(tab => tab.textContent)).toEqual(["功法", "装备", "消耗品", "图鉴"])
  expect(within(screen.getByRole("region", { name: "行囊物品" })).getByText("青木引气诀")).toBeTruthy()

  // 键盘切到「装备」页签并穿戴灵蚕法衣
  fireEvent.keyDown(within(invTabs).getByRole("tab", { name: "功法" }), { key: "ArrowRight" })
  expect(within(invTabs).getByRole("tab", { name: "装备" }).getAttribute("aria-selected")).toBe("true")
  const invRegion = screen.getByRole("region", { name: "行囊物品" })
  expect(within(invRegion).getByText(/底材均为凡品 · 穿戴无境界限制/)).toBeTruthy()
  expect(within(invRegion).getAllByText("法袍·灵盾").length).toBeGreaterThanOrEqual(1)
  expect(within(invRegion).getByText(/底材固有【灵蚕柔光】/)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "穿戴" }))
  expect(created[0]?.getSnapshot().inventory?.equipped.armor).toBe("灵蚕法衣")
  // 基础气血 100 + 青木引气诀(木系特化) 24 + 灵蚕法衣 55 = 179
  expect(created[0]?.getSnapshot().resourceCaps?.气血.max).toBe(179)
  expect(within(invRegion).getAllByText(/灵蚕柔光/).length).toBeGreaterThanOrEqual(2)

  // 切到「消耗品」页签，炼制回春散并使用
  fireEvent.keyDown(within(invTabs).getByRole("tab", { name: "装备" }), { key: "ArrowRight" })
  expect(within(invTabs).getByRole("tab", { name: "消耗品" }).getAttribute("aria-selected")).toBe("true")
  const craftButtons = screen.getAllByRole("button", { name: "炼制" })
  fireEvent.click(craftButtons[0]!)
  expect(created[0]?.getSnapshot().inventory?.counts["回春散"]).toBe(1)
  fireEvent.click(screen.getByRole("button", { name: "使用" }))
  expect(created[0]?.getSnapshot().inventory?.counts["回春散"]).toBeUndefined()
  expect(created[0]?.getSnapshot().resources.气血).toBeGreaterThan(60)
})

it("主动历练强制弹窗推演战报，关闭后在右侧栏战报摘要可重新打开详细战报", () => {
  const created: GameRuntime[] = []
  render(<App sessionDeps={{ createRuntime: seed => {
    const base = createGameRuntime({ seed, pools: [] })
    const snap = base.getSnapshot()
    base.dispose()
    const runtime = createGameRuntime({
      pools: [],
      restore: {
        ...snap,
        ticks: snap.time.ticks,
        character: snap.player.character!,
        world: snap.world!,
        cultivation: { stage: "炼气", phase: "中期", exp: 300 },
        resources: { ...snap.resources, 气血: 210, 真气: 90 },
      },
    })
    created.push(runtime)
    return runtime
  } }} />)
  startGame("21")
  fireEvent.click(screen.getByRole("tab", { name: "历练" }))

  const panel = screen.getByRole("region", { name: "外出历练" })
  expect(within(panel).queryByText("快速结算战报")).toBeNull()
  expect(within(panel).getByText("炼气前期")).toBeTruthy()
  fireEvent.click(within(panel).getByRole("button", { name: /太虚魔渊/ }))
  expect(within(panel).getAllByText("元婴大圆满").length).toBeGreaterThanOrEqual(1)

  fireEvent.click(within(panel).getByRole("button", { name: /清风灵脉/ }))
  const challengeButtons = within(panel).getAllByRole("button", { name: "挑战" })
  fireEvent.click(challengeButtons[0]!)

  // 强制弹出战报推演弹窗，推演中不可关闭
  const dialog = screen.getByRole("dialog", { name: "战斗推演" })
  expect(dialog).toBeTruthy()
  expect((within(dialog).getByRole("button", { name: "推演中…" }) as HTMLButtonElement).disabled).toBe(true)

  // 点击显示全部并推进计时器完成推演与结算
  fireEvent.click(within(dialog).getByRole("button", { name: "显示全部" }))
  act(() => vi.advanceTimersByTime(50))
  expect(created[0]?.getSnapshot().exploration?.victories).toBe(1)
  expect(created[0]?.getSnapshot().cultivation.exp).toBe(312)

  // 推演完毕仍保留弹窗展示结果，关闭后右侧栏摘要可重新打开
  fireEvent.click(within(screen.getByRole("dialog", { name: "详细战报" })).getByRole("button", { name: "关闭战报" }))
  expect(screen.queryByRole("dialog")).toBeNull()

  expect(within(panel).getByLabelText("最近历练战果").textContent).toContain("青风妖狼")
  expect(within(panel).getByLabelText("最近历练战果").textContent).toContain("修为 +12")

  const summary = within(screen.getByRole("complementary", { name: "修行概览" })).getByRole("region", { name: "战报摘要" })
  expect(summary.textContent).toContain("青风妖狼")
  expect(summary.textContent).toContain("获胜")
  expect(summary.textContent).toContain("修为 +12")

  fireEvent.click(within(summary).getByRole("button", { name: "查看详细战报" }))
  expect(screen.getByRole("dialog", { name: "详细战报" }).textContent).toContain("青风妖狼")
})

it("事件触发的战斗同样强制弹窗并暂停事件自动推进，关闭弹窗后方可继续", () => {
  render(<App sessionDeps={{ createRuntime: seed => createGameRuntime({
    seed,
    pools: [{
      id: "战", order: 0, conditions: [], selection: { draws: 1 },
      events: [{
        id: "山道遇敌", conditions: [], maxOccurrences: 1, weight: 1,
        effects: [{ type: "battle.encounter", enemyId: "测试野狼", victory: [{ type: "resource.change", resource: "灵石", amount: 5 }] }],
      }],
    }],
    battle: {
      enemies: {
        测试野狼: { id: "enemy", name: "测试野狼", stats: { ...BASE_BATTLE_STATS, speed: 1 }, hp: 1, qi: 0, moves: [] },
      },
    },
  }) }} />)
  startGame("1")
  fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
  act(() => vi.advanceTimersByTime(1000))

  // 强制弹出战报弹窗，事件推进被暂停且速度按钮禁用
  expect(screen.getByRole("dialog", { name: "战斗推演" })).toBeTruthy()
  expect(within(screen.getByRole("region", { name: "人生事件" })).getByText("战斗推演中 · 事件暂停推进")).toBeTruthy()
  expect((screen.getByRole("button", { name: "4 倍速" }) as HTMLButtonElement).disabled).toBe(true)

  // 推演完毕后即便经过较长时间，依然停留在本季等待玩家关闭弹窗
  act(() => vi.advanceTimersByTime(10_000))
  expect(screen.getByText("第 0 年 夏季", { selector: ".year" })).toBeTruthy()
  expect(screen.getByText("本季 0/4")).toBeTruthy()

  // 关闭弹窗后自动推进恢复
  fireEvent.click(within(screen.getByRole("dialog", { name: "详细战报" })).getByRole("button", { name: "关闭战报" }))
  expect(screen.queryByRole("dialog")).toBeNull()
  act(() => vi.advanceTimersByTime(250))
  expect(screen.getByText("本季 1/4")).toBeTruthy()
})

it("战报弹窗推演完毕显示 15 秒自动关闭提示，滚动重置计时，无操作满 15 秒自动关闭并恢复挂机", () => {
  render(<App sessionDeps={{ createRuntime: seed => createGameRuntime({
    seed,
    pools: [{
      id: "战", order: 0, conditions: [], selection: { draws: 1 },
      events: [{
        id: "山道遇敌", conditions: [], maxOccurrences: 1, weight: 1,
        effects: [{ type: "battle.encounter", enemyId: "测试野狼", victory: [{ type: "resource.change", resource: "灵石", amount: 5 }] }],
      }],
    }],
    battle: {
      enemies: {
        测试野狼: { id: "enemy", name: "测试野狼", stats: { ...BASE_BATTLE_STATS, speed: 1 }, hp: 1, qi: 0, moves: [] },
      },
    },
  }) }} />)
  startGame("1")
  fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
  act(() => vi.advanceTimersByTime(1000))

  // 快进完成推演并进入结算完毕态
  fireEvent.click(within(screen.getByRole("dialog", { name: "战斗推演" })).getByRole("button", { name: "显示全部" }))
  act(() => vi.advanceTimersByTime(25))
  const dialog = screen.getByRole("dialog", { name: "详细战报" })
  expect(within(dialog).getByText("无操作 15 秒后自动关闭")).toBeTruthy()

  // 10 秒后滚动战报列表，重置 15 秒计时
  act(() => vi.advanceTimersByTime(10_000))
  expect(screen.getByRole("dialog", { name: "详细战报" })).toBeTruthy()
  fireEvent.scroll(within(dialog).getByRole("list", { name: "战斗推演过程" }))

  // 再过 10 秒仍未关闭（距上次滚动仅 10 秒）
  act(() => vi.advanceTimersByTime(10_000))
  expect(screen.getByRole("dialog", { name: "详细战报" })).toBeTruthy()
  expect(screen.getByText("本季 0/4")).toBeTruthy()

  // 再过 5 秒（距上次操作满 15 秒）自动关闭并恢复挂机推进
  act(() => vi.advanceTimersByTime(5_000))
  expect(screen.queryByRole("dialog")).toBeNull()
  act(() => vi.advanceTimersByTime(250))
  expect(screen.getByText("本季 1/4")).toBeTruthy()
})

it("战报弹窗展示左右角色与敌人头像及数值面板，点击不同回合自动切换该回合双方战斗参数", () => {
  render(<App sessionDeps={{ createRuntime: seed => createGameRuntime({
    seed,
    pools: [{
      id: "战", order: 0, conditions: [], selection: { draws: 1 },
      events: [{
        id: "山道遇敌", conditions: [], maxOccurrences: 1, weight: 1,
        effects: [{ type: "battle.encounter", enemyId: "测试悍匪", victory: [{ type: "resource.change", resource: "灵石", amount: 5 }] }],
      }],
    }],
    battle: {
      enemies: {
        测试悍匪: {
          id: "enemy",
          name: "测试悍匪",
          stats: { ...BASE_BATTLE_STATS, maxHp: 60, physicalDefense: 0, speed: 50, physicalAttack: 10 },
          hp: 60,
          qi: 0,
          moves: [],
        },
      },
    },
  }) }} />)
  startGame("1")
  fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
  act(() => vi.advanceTimersByTime(1000))

  // 快进完成整场战斗
  fireEvent.click(within(screen.getByRole("dialog", { name: "战斗推演" })).getByRole("button", { name: "显示全部" }))
  act(() => vi.advanceTimersByTime(25))

  const dialog = screen.getByRole("dialog", { name: "详细战报" })
  const playerPanel = within(dialog).getByRole("complementary", { name: "角色战斗数值" })
  const enemyPanel = within(dialog).getByRole("complementary", { name: "敌人战斗数值" })
  expect(within(playerPanel).getByLabelText(/头像/)).toBeTruthy()
  expect(within(enemyPanel).getByLabelText("测试悍匪头像")).toBeTruthy()
  expect(within(playerPanel).getByText("物攻")).toBeTruthy()
  expect(within(enemyPanel).getByText("法防")).toBeTruthy()
  expect(within(playerPanel).getByLabelText("五行属性强化与抗性")).toBeTruthy()
  expect(within(enemyPanel).getByLabelText("五行属性强化与抗性")).toBeTruthy()

  // 每回合单行：有明显概要与弱化详情
  const list = within(dialog).getByRole("list", { name: "战斗推演过程" })
  const openingRow = within(list).getByRole("button", { name: /开场/ })
  const turn1Row = within(list).getByRole("button", { name: /第 1 回合/ })
  expect(openingRow.querySelector(".battle-turn-summary")?.textContent).toContain("战斗开始")
  expect(turn1Row.querySelector(".battle-turn-summary")?.textContent).toContain("回合")
  expect(turn1Row.querySelector(".battle-turn-detail")?.textContent).toContain("跑条")

  // 等待 10 秒后点击「开场」回合，验证敌人满血且重置 15 秒自动关闭计时
  act(() => vi.advanceTimersByTime(10_000))
  fireEvent.click(openingRow)
  expect(enemyPanel.textContent).toContain("当前查看：开场")
  expect(enemyPanel.textContent).toContain("60 / 60")
  expect(enemyPanel.textContent).toContain("0%")
  const prevButton = within(dialog).getByRole("button", { name: "上一回合" }) as HTMLButtonElement
  const nextButton = within(dialog).getByRole("button", { name: "下一回合" }) as HTMLButtonElement
  expect(prevButton.disabled).toBe(true)
  expect(nextButton.disabled).toBe(false)

  // 点击「下一回合」切到「第 1 回合」，验证敌人气血或跑条较开场发生实时变化且显示 delta 徽标
  fireEvent.click(nextButton)
  expect(enemyPanel.textContent).toContain("当前查看：第 1 回合")
  expect(enemyPanel.textContent).not.toContain("60 / 60")
  expect(enemyPanel.querySelector(".battle-delta")).not.toBeNull()
  expect(prevButton.disabled).toBe(false)

  // 再点「上一回合」回到开场
  fireEvent.click(prevButton)
  expect(enemyPanel.textContent).toContain("当前查看：开场")
  expect(enemyPanel.textContent).toContain("60 / 60")
  expect(enemyPanel.querySelector(".battle-delta")).toBeNull()

  // 再点回合列表中的「第 1 回合」确认双向联动
  fireEvent.click(turn1Row)
  expect(enemyPanel.textContent).toContain("当前查看：第 1 回合")
  expect(enemyPanel.textContent).not.toContain("60 / 60")

  // 再等 10 秒仍未关闭（因为点击回合已重置计时），再等 5 秒自动关闭
  act(() => vi.advanceTimersByTime(10_000))
  expect(screen.getByRole("dialog", { name: "详细战报" })).toBeTruthy()
  act(() => vi.advanceTimersByTime(5_000))
  expect(screen.queryByRole("dialog")).toBeNull()
})

it("投胎页面支持真随机种子与姓名、自由改名、实时预览世界/命格/五维，并在身故后再入轮回自动重掷", () => {
  window.localStorage.clear()
  const seeds = [101, 202, 303]
  const names = ["林清玄", "苏青冥", "顾听雪"]
  let seedIdx = 0
  let nameIdx = 0
  render(
    <App
      sessionDeps={{
        generateSeed: () => seeds[seedIdx++] ?? 999,
        generateName: () => names[nameIdx++] ?? "叶长风",
        createRuntime: (seed, characterName) => createGameRuntime({
          seed,
          characterName,
          life: fixedLife(2),
          pools: [testPool("终局", 0, [testEvent("寿终", {
            conditions: [{ type: "life.lifespan_reached" }],
            effects: [{ type: "character.die", cause: "寿尽" }],
          })])],
        }),
      }}
    />,
  )

  // 无存档加载直接显示投胎页面，自动生成真随机种子与姓名并展示三大预览区
  const seedInput = screen.getByPlaceholderText(/输入整数种子/) as HTMLInputElement
  const nameInput = screen.getByLabelText("角色姓名") as HTMLInputElement
  expect(seedInput.value).toBe("101")
  expect(nameInput.value).toBe("林清玄")
  expect(screen.queryByRole("button", { name: "继续本地存档" })).toBeNull()
  expect(screen.getByRole("region", { name: "世界参数预览" })).toBeTruthy()
  expect(screen.getByRole("region", { name: "角色命格预览" })).toBeTruthy()
  expect(screen.getByRole("region", { name: "先天五维预览" })).toBeTruthy()

  // 点击「随机姓名」仅换姓名不换种子；点击「重掷命数」换新种子
  fireEvent.click(screen.getByRole("button", { name: "随机姓名" }))
  expect(nameInput.value).toBe("苏青冥")
  expect(seedInput.value).toBe("101")
  fireEvent.click(screen.getByRole("button", { name: "重掷命数" }))
  expect(seedInput.value).toBe("202")

  // 手动修改姓名后确认启程
  fireEvent.change(nameInput, { target: { value: "沈长歌" } })
  fireEvent.click(screen.getByRole("button", { name: "确认启程" }))
  expect(screen.getByText("种子 202")).toBeTruthy()
  expect(within(screen.getByRole("banner", { name: "悬浮状态栏" })).getByText("沈长歌")).toBeTruthy()
  expect(within(screen.getByRole("region", { name: "命格" })).getByText("沈长歌")).toBeTruthy()
  expect(screen.getByText("沈长歌，新的人生开始（种子 202）")).toBeTruthy()

  // 推进至身故，点击「再入轮回」自动重掷新真随机种子与姓名
  advanceOneYear()
  advanceOneYear()
  expect(screen.queryByRole("heading", { name: "此生已终" })).toBeNull()
  const reincarnateBtn = within(screen.getByRole("list", { name: "人生事件" })).getByRole("button", { name: "再入轮回" })
  expect(reincarnateBtn.closest("li.log-entry")).not.toBeNull()
  fireEvent.click(reincarnateBtn)
  expect(screen.getByText(/前尘已尽 · 再入轮回/)).toBeTruthy()
  expect((screen.getByPlaceholderText(/输入整数种子/) as HTMLInputElement).value).toBe("303")
  expect((screen.getByLabelText("角色姓名") as HTMLInputElement).value).toBe("顾听雪")
  fireEvent.click(screen.getByRole("button", { name: "确认启程" }))
  expect(screen.getByText("种子 303")).toBeTruthy()
  expect(within(screen.getByRole("banner", { name: "悬浮状态栏" })).getByText("顾听雪")).toBeTruthy()
})

it("有本地存档时在投胎页顶部展示存档摘要与角色名，点击继续可完整恢复", () => {
  window.localStorage.clear()
  const first = render(<App />)
  startGame("7", "白归尘")
  fireEvent.click(screen.getByRole("button", { name: "保存进度" }))
  first.unmount()

  render(<App />)
  const saveBanner = screen.getByRole("region", { name: "本地存档" })
  expect(saveBanner.textContent).toContain("白归尘")
  expect(saveBanner.textContent).toContain("种子 7")
  fireEvent.click(within(saveBanner).getByRole("button", { name: "继续本地存档" }))
  expect(within(screen.getByRole("banner", { name: "悬浮状态栏" })).getByText("白归尘")).toBeTruthy()
  window.localStorage.clear()
})

it("底部 8 标签页全部可切换，炼器/宗门/洞府/试炼塔面板可真实渲染并派发命令", () => {
  const created: GameRuntime[] = []
  render(<App sessionDeps={{
    createRuntime: (seed, characterName) => {
      const base = createGameRuntime({ seed, characterName, pools: [] })
      const snap = base.getSnapshot()
      base.dispose()
      const runtime = createGameRuntime({
        pools: [],
        restore: {
          ...snap,
          ticks: snap.time.ticks,
          character: snap.player.character!,
          world: snap.world!,
          cultivation: { stage: "炼气", phase: "初期", exp: 120 },
        },
      })
      created.push(runtime)
      return runtime
    },
  }} />)
  startGame("314159")

  const dock = screen.getByRole("navigation", { name: "底部导航" })
  const tabs = within(dock).getAllByRole("tab")
  expect(tabs.map((tab) => tab.textContent)).toEqual(["修炼", "人物", "行囊", "历练", "炼器", "宗门", "洞府", "试炼塔"])

  // 切换至炼器面板
  fireEvent.click(within(dock).getByRole("tab", { name: "炼器" }))
  const forgingPanel = screen.getByRole("tabpanel", { name: "炼器" })
  expect(forgingPanel.textContent).toContain("点灵石")

  // 切换至宗门面板并拜入「万象天工宗」
  fireEvent.click(within(dock).getByRole("tab", { name: "宗门" }))
  const sectPanel = screen.getByRole("tabpanel", { name: "宗门" })
  expect(sectPanel.textContent).toContain("万象天工宗")
  const joinButtons = within(sectPanel).getAllByRole("button", { name: /拜入/ })
  const enabledJoin = joinButtons.find((btn) => !(btn as HTMLButtonElement).disabled)
  expect(enabledJoin).toBeTruthy()
  fireEvent.click(enabledJoin!)
  expect(created[0]?.getSnapshot().sect?.currentSectId).not.toBeNull()

  // 切换至洞府面板并查看四大设施/灵兽园/本命法宝
  fireEvent.click(within(dock).getByRole("tab", { name: "洞府" }))
  const sanctuaryPanel = screen.getByRole("tabpanel", { name: "洞府" })
  expect(sanctuaryPanel.textContent).toContain("聚灵阵")
  fireEvent.click(within(sanctuaryPanel).getByRole("tab", { name: "灵兽园" }))
  expect(sanctuaryPanel.textContent).toContain("青鸾灵雀")
  fireEvent.click(within(sanctuaryPanel).getByRole("tab", { name: "本命法宝" }))
  expect(sanctuaryPanel.textContent).toContain("本命法宝")

  // 切换至试炼塔面板并开启第 1 层幻境挑战（非致命弹窗）
  fireEvent.click(within(dock).getByRole("tab", { name: "试炼塔" }))
  const pagodaPanel = screen.getByRole("tabpanel", { name: "试炼塔" })
  expect(pagodaPanel.textContent).toContain("试炼塔")
  const challengeBtn = within(pagodaPanel).getByRole("button", { name: "挑战第 1 层" })
  fireEvent.click(challengeBtn)
  expect(created[0]?.getSnapshot().battle?.report).toBeTruthy()
  expect(created[0]?.getSnapshot().pagoda?.pending?.floor).toBe(1)
})

describe("UI/UX 交互与可读性重构", () => {
  const sampleAncientImprint: ForgedEquipmentImprint = {
    baseItemId: "青钢灵剑",
    rarity: "古宝",
    prefixes: [
      {
        uid: "test-pref-1",
        groupId: "phys-atk",
        name: "破锋",
        position: "prefix",
        tier: 1,
        stat: "physicalAttack",
        kind: "flat",
        value: 28,
        min: 20,
        max: 30,
      },
    ],
    suffixes: [
      {
        uid: "test-suff-1",
        groupId: "fire-boost",
        name: "焚烈",
        position: "suffix",
        tier: 2,
        element: "火",
        stat: "fireBoost",
        kind: "flat",
        value: 35,
        min: 20,
        max: 40,
      },
    ],
    lockedAffixUid: null,
    temperLevel: 3,
  }

  const sampleSpiritImprint: ForgedEquipmentImprint = {
    baseItemId: "灵蚕法衣",
    rarity: "灵器",
    prefixes: [
      {
        uid: "test-pref-2",
        groupId: "max-hp",
        name: "长生",
        position: "prefix",
        tier: 3,
        stat: "maxHp",
        kind: "flat",
        value: 60,
        min: 40,
        max: 80,
      },
    ],
    suffixes: [],
    lockedAffixUid: null,
    temperLevel: 0,
  }

  it("全局快捷键（1-8 / Space / ? / Escape / 输入框忽略）与 StatusBar 快捷按钮和进度填充条正常", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            cultivation: { ...snap.cultivation, exp: 50 },
            resources: { ...snap.resources, 气血: 50, 真气: 15 },
          },
        })
      },
    }} />)
    startGame("314159")

    const bar = screen.getByRole("banner", { name: "悬浮状态栏" })
    const pauseBtn = within(bar).getByRole("button", { name: "全局暂停或继续" })
    const shortcutBtn = within(bar).getByRole("button", { name: "查看快捷键" })

    // 真实填充条且不使用 role="meter"
    for (const [label, value] of [["气血", 50], ["真气", 15], ["修为", 50]] as const) {
      const gauge = within(bar).getByRole("group", { name: `${label}：${value}` })
      expect(within(gauge).queryByRole("meter")).toBeNull()
      const fill = gauge.querySelector(".gauge-fill") as HTMLElement | null
      expect(fill).not.toBeNull()
      expect(parseFloat(fill!.style.width)).toBeGreaterThan(0)
    }

    // StatusBar 暂停/继续按钮切换速度
    expect(screen.getByRole("button", { name: "暂停" }).getAttribute("aria-pressed")).toBe("true")
    fireEvent.click(pauseBtn)
    expect(screen.getByRole("button", { name: "正常" }).getAttribute("aria-pressed")).toBe("true")
    fireEvent.click(pauseBtn)
    expect(screen.getByRole("button", { name: "暂停" }).getAttribute("aria-pressed")).toBe("true")

    // Space 切换全局暂停/播放
    fireEvent.keyDown(window, { key: " ", code: "Space" })
    expect(screen.getByRole("button", { name: "正常" }).getAttribute("aria-pressed")).toBe("true")
    fireEvent.keyDown(window, { key: " ", code: "Space" })
    expect(screen.getByRole("button", { name: "暂停" }).getAttribute("aria-pressed")).toBe("true")

    // 1-8 切换底部 8 大页签
    const dock = screen.getByRole("navigation", { name: "底部导航" })
    fireEvent.keyDown(window, { key: "4" })
    expect(within(dock).getByRole("tab", { name: "历练" }).getAttribute("aria-selected")).toBe("true")
    fireEvent.keyDown(window, { key: "2" })
    expect(within(dock).getByRole("tab", { name: "人物" }).getAttribute("aria-selected")).toBe("true")
    fireEvent.keyDown(window, { key: "8" })
    expect(within(dock).getByRole("tab", { name: "试炼塔" }).getAttribute("aria-selected")).toBe("true")
    fireEvent.keyDown(window, { key: "1" })
    expect(within(dock).getByRole("tab", { name: "修炼" }).getAttribute("aria-selected")).toBe("true")

    // 输入框聚焦时忽略 1-8 / Space / ?
    const searchInput = screen.getByRole("searchbox", { name: "搜索事件记录" })
    fireEvent.keyDown(searchInput, { key: "5" })
    fireEvent.keyDown(searchInput, { key: " ", code: "Space" })
    fireEvent.keyDown(searchInput, { key: "?" })
    expect(within(dock).getByRole("tab", { name: "修炼" }).getAttribute("aria-selected")).toBe("true")
    expect(screen.getByRole("button", { name: "暂停" }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.queryByRole("dialog", { name: "快捷键与操作指南" })).toBeNull()

    // ? 打开快捷键指南，Escape 关闭；StatusBar 按钮也可打开
    fireEvent.keyDown(window, { key: "?" })
    expect(screen.getByRole("dialog", { name: "快捷键与操作指南" })).toBeTruthy()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(screen.queryByRole("dialog", { name: "快捷键与操作指南" })).toBeNull()
    fireEvent.click(shortcutBtn)
    const hotkeyDialog = screen.getByRole("dialog", { name: "快捷键与操作指南" })
    fireEvent.click(within(hotkeyDialog).getByRole("button", { name: "关闭" }))
    expect(screen.queryByRole("dialog", { name: "快捷键与操作指南" })).toBeNull()
  })

  it("StartScreen 实时预览先天五行属强/属抗并随种子变更即时更新", () => {
    const readExpected = (seed: number) => {
      const map = new Map<string, number>()
      for (const mod of deriveAffinityElementModifiers(previewGameSetup(seed).innate.affinity)) {
        map.set(mod.stat, mod.value)
      }
      const fmtSigned = (v: number) => (v >= 0 ? `+${v}` : String(v))
      const elems: readonly BattleElement[] = ["木", "火", "土", "金", "水"]
      return elems.map((el) => `强${fmtSigned(map.get(ELEMENT_BOOST_STAT[el]) ?? 0)}/抗${fmtSigned(map.get(ELEMENT_RESIST_STAT[el]) ?? 0)}`)
    }

    render(<App />)
    const seedInput = screen.getByPlaceholderText(/输入整数种子/)
    fireEvent.change(seedInput, { target: { value: "314159" } })
    const previewA = screen.getByRole("region", { name: "角色命格预览" })
    const valuesA = Array.from(previewA.querySelectorAll(".start-elem-preview")).map((el) => el.textContent)
    expect(valuesA).toEqual(readExpected(314159))

    fireEvent.change(seedInput, { target: { value: "7" } })
    const valuesB = Array.from(previewA.querySelectorAll(".start-elem-preview")).map((el) => el.textContent)
    expect(valuesB).toEqual(readExpected(7))
    expect(valuesB).not.toEqual(valuesA)
  })

  it("LogPanel 快捷分类胶囊与关键词搜索协同筛选，保持 span:last-child 不变式", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => createGameRuntime({
        seed,
        life: fixedLife(80),
        pools: [
          testPool("奇遇", 10, [{
            id: "山泉饮露",
            weight: 1,
            conditions: [],
            maxOccurrences: 1,
            outcomes: [{ id: "饮用", conditions: [], effects: [{ type: "resource.change", resource: "灵石", amount: 5 }] }],
          }]),
        ],
      }),
    }} />)
    startGame("7")
    advanceOneYear()

    const list = screen.getByRole("list", { name: "人生事件" })
    expect(screen.getAllByText("第 1 年", { selector: ".log-entry span:last-child" })).toHaveLength(1)

    // 快捷分类：奇遇事件
    const quickBar = screen.getByRole("group", { name: "事件分类快捷筛选" })
    fireEvent.click(within(quickBar).getByRole("button", { name: "奇遇事件" }))
    const eventRows = within(list).getAllByRole("listitem")
    expect(eventRows.length).toBeGreaterThanOrEqual(1)
    expect(eventRows.every((li) => li.textContent?.includes("山泉饮露"))).toBe(true)

    // 快捷分类：修炼突破（无修炼事实）
    fireEvent.click(within(quickBar).getByRole("button", { name: "修炼突破" }))
    expect(screen.getByText("暂无记录")).toBeTruthy()

    // 切回全部并关键词搜索
    fireEvent.click(within(quickBar).getByRole("button", { name: "全部" }))
    const search = screen.getByRole("searchbox", { name: "搜索事件记录" })
    fireEvent.change(search, { target: { value: "山泉" } })
    expect(within(screen.getByRole("list", { name: "人生事件" })).getAllByRole("listitem")).toHaveLength(1)
    fireEvent.change(search, { target: { value: "不存在的关键字" } })
    expect(screen.getByText("暂无记录")).toBeTruthy()
    fireEvent.change(search, { target: { value: "" } })
    expect(screen.getAllByText("第 1 年", { selector: ".log-entry span:last-child" })).toHaveLength(1)
  })

  it("CharacterSheetPanel 属性筛选，且锻造品质（灵器/古宝）与词缀贯穿人物/行囊/配置弹窗", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            inventory: {
              counts: { 青钢灵剑: 1, 灵蚕法衣: 1 },
              equipped: { weapon: "青钢灵剑", armor: "灵蚕法衣", accessory: null },
            },
            forging: {
              currencies: { 点灵石: 2, 天工玉: 0, 洗练砂: 0, 崇高灵粹: 0, 锁词符: 0, 淬灵晶: 0 },
              imprints: { 青钢灵剑: sampleAncientImprint, 灵蚕法衣: sampleSpiritImprint },
              totalForges: 2,
              totalSalvages: 0,
            },
          },
        })
      },
    }} />)
    startGame("314159")

    // CharacterSheetPanel: 展示锻造品质与词缀缩放后的属性修正
    fireEvent.click(screen.getByRole("tab", { name: "人物" }))
    const sheet = screen.getByRole("region", { name: "人物面板" })
    const slotStrip = sheet.querySelector(".loadout-slot-strip") as HTMLElement
    expect(slotStrip.textContent).toContain("古宝 +3")
    expect(slotStrip.textContent).toContain("灵器")
    expect(slotStrip.textContent).toContain("词缀：")
    for (const mod of queryAffixModifiers(sampleAncientImprint.prefixes[0]!, sampleAncientImprint.temperLevel)) {
      expect(slotStrip.textContent).toContain(formatStatModifier(mod))
    }
    for (const mod of queryAffixModifiers(sampleAncientImprint.suffixes[0]!, sampleAncientImprint.temperLevel)) {
      expect(slotStrip.textContent).toContain(formatStatModifier(mod))
    }
    for (const mod of queryAffixModifiers(sampleSpiritImprint.prefixes[0]!, sampleSpiritImprint.temperLevel)) {
      expect(slotStrip.textContent).toContain(formatStatModifier(mod))
    }

    const statFilter = within(sheet).getByRole("searchbox", { name: "筛选属性" })
    fireEvent.change(statFilter, { target: { value: "火属性" } })
    expect(within(sheet).getByText("火属性强化")).toBeTruthy()
    expect(within(sheet).getByText("火属性抗性")).toBeTruthy()
    expect(within(sheet).queryByText("物理攻击")).toBeNull()
    fireEvent.change(statFilter, { target: { value: "" } })
    expect(within(sheet).getByText("物理攻击")).toBeTruthy()

    // LoadoutConfigModal
    fireEvent.click(within(sheet).getByRole("button", { name: "配置武器" }))
    const modal = screen.getByRole("dialog", { name: "人物配置" })
    expect(modal.textContent).toContain("古宝 +3")
    expect(modal.textContent).toContain("破锋")
    expect(modal.textContent).toContain("焚烈")
    fireEvent.click(within(modal).getByRole("button", { name: "关闭配置" }))

    // InventoryPanel
    fireEvent.click(screen.getByRole("tab", { name: "行囊" }))
    fireEvent.click(screen.getByRole("tab", { name: "装备" }))
    const inv = screen.getByRole("region", { name: "行囊物品" })
    expect(inv.textContent).toContain("古宝 +3")
    expect(inv.textContent).toContain("灵器")
    expect(inv.textContent).toContain("破锋")
    expect(inv.textContent).toContain("焚烈")
    expect(inv.textContent).toContain("长生")
  })

  it("ExplorationPanel 展示妖兽元素弱点标签并支持一键定位当前境界秘境", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            cultivation: { stage: "金丹", phase: "中期", exp: 1000 },
          },
        })
      },
    }} />)
    startGame("21")
    fireEvent.click(screen.getByRole("tab", { name: "历练" }))

    const panel = screen.getByRole("region", { name: "外出历练" })
    const locateBtn = within(panel).getByRole("button", { name: "定位当前境界秘境" }) as HTMLButtonElement
    expect(locateBtn.disabled).toBe(false)
    fireEvent.click(locateBtn)
    expect(within(panel).getByRole("button", { name: /紫府古墟/ }).getAttribute("aria-pressed")).toBe("true")
    expect(locateBtn.disabled).toBe(true)

    const weaknessChips = panel.querySelectorAll(".ui-weakness-chip")
    expect(weaknessChips.length).toBeGreaterThan(0)
    expect(Array.from(weaknessChips).some((chip) => /^弱[木火土金水]\s+-\d+$/.test(chip.textContent?.trim() ?? ""))).toBe(true)
  })

  it("ForgingPanel / SectPanel / SanctuaryPanel / PagodaPanel 深度交互与实时依赖接线正常", () => {
    const created: GameRuntime[] = []
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        const runtime = createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            cultivation: { stage: "炼气", phase: "初期", exp: 120 },
            resources: { ...snap.resources, 灵石: 500, 声望: 10 },
            inventory: {
              counts: { 青钢灵剑: 3, 灵蚕法衣: 2, 赤血珊瑚坠: 1, 妖兽皮毛: 3 },
              equipped: { weapon: "青钢灵剑", armor: "灵蚕法衣", accessory: null },
            },
            forging: {
              currencies: { 点灵石: 5, 天工玉: 3, 洗练砂: 2, 崇高灵粹: 2, 锁词符: 1, 淬灵晶: 5 },
              imprints: { 青钢灵剑: sampleAncientImprint, 灵蚕法衣: sampleSpiritImprint },
              totalForges: 2,
              totalSalvages: 0,
            },
          },
        })
        created.push(runtime)
        return runtime
      },
    }} />)
    startGame("314159")

    // ForgingPanel: 槽位筛选、完美度条、共鸣追踪、一键拆解全部富余
    fireEvent.click(screen.getByRole("tab", { name: "炼器" }))
    const forging = screen.getByRole("region", { name: "器炉锻造" })
    expect(within(forging).getByRole("button", { name: /全部（3）/ })).toBeTruthy()
    expect(within(forging).getByRole("button", { name: /已穿戴（2）/ })).toBeTruthy()
    expect(within(forging).getAllByRole("progressbar", { name: /主掷值完美度/ }).length).toBeGreaterThanOrEqual(2)
    const resonanceTrackers = within(forging).getByLabelText("共鸣进度追踪")
    expect(within(resonanceTrackers).getByRole("progressbar", { name: "火行共鸣进度" })).toBeTruthy()
    expect(within(resonanceTrackers).getByRole("progressbar", { name: "古宝共鸣进度" })).toBeTruthy()

    const batchSalvage = within(forging).getByRole("button", { name: "一键拆解全部富余（×4）" }) as HTMLButtonElement
    expect(batchSalvage.disabled).toBe(false)
    fireEvent.click(batchSalvage)
    expect(created[0]?.getSnapshot().inventory?.counts["青钢灵剑"]).toBe(1)
    expect(created[0]?.getSnapshot().inventory?.counts["灵蚕法衣"]).toBe(1)
    expect(created[0]?.getSnapshot().inventory?.counts["赤血珊瑚坠"]).toBeUndefined()
    expect((within(forging).getByRole("button", { name: "一键拆解全部富余（×0）" }) as HTMLButtonElement).disabled).toBe(true)

    // SectPanel: 未入门 req-chip + 当前可入筛选 + 实时 itemCounts 任务充足度
    fireEvent.click(screen.getByRole("tab", { name: "宗门" }))
    const sect = screen.getByRole("tabpanel", { name: "宗门" })
    expect(sect.querySelectorAll(".req-chip").length).toBeGreaterThan(0)
    fireEvent.click(within(sect).getByRole("button", { name: /当前可入/ }))
    const eligibleJoins = within(sect).getAllByRole("button", { name: /拜入/ }) as HTMLButtonElement[]
    expect(eligibleJoins.length).toBeGreaterThan(0)
    expect(eligibleJoins.every((btn) => !btn.disabled)).toBe(true)
    fireEvent.click(eligibleJoins[0]!)

    const hideMissionCard = within(sect).getByText("上交妖兽皮毛").closest("li") as HTMLElement
    expect(hideMissionCard.textContent).toContain("✓ 妖兽皮毛 3/2")
    fireEvent.click(within(hideMissionCard).getByRole("button", { name: "执行任务" }))
    expect(created[0]?.getSnapshot().inventory?.counts["妖兽皮毛"]).toBe(1)
    const hideMissionAfter = within(sect).getByText("上交妖兽皮毛").closest("li") as HTMLElement
    expect(hideMissionAfter.textContent).toContain("✗ 妖兽皮毛 1/2")
    expect((within(hideMissionAfter).getByRole("button", { name: "冷却中（第1季）" }) as HTMLButtonElement).disabled).toBe(true)
    // 推进 1 季消除冷却后，确认实时 itemCounts 充足度仍将按钮置为禁用「材料不足」
    fireEvent.click(screen.getByRole("tab", { name: "修炼" }))
    fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
    act(() => vi.advanceTimersByTime(1000))
    fireEvent.click(screen.getByRole("button", { name: "暂停" }))
    fireEvent.click(screen.getByRole("tab", { name: "宗门" }))
    const hideMissionAfterSeason = within(screen.getByRole("tabpanel", { name: "宗门" })).getByText("上交妖兽皮毛").closest("li") as HTMLElement
    expect(hideMissionAfterSeason.textContent).toContain("✗ 妖兽皮毛 1/2")
    expect((within(hideMissionAfterSeason).getByRole("button", { name: "材料不足" }) as HTMLButtonElement).disabled).toBe(true)

    // SanctuaryPanel: 无手动「结算本季产出」、键盘切页签、本命阶位预览切换
    fireEvent.click(screen.getByRole("tab", { name: "洞府" }))
    const sanctuary = screen.getByRole("tabpanel", { name: "洞府" })
    expect(within(sanctuary).queryByRole("button", { name: /结算本季产出/ })).toBeNull()
    const facilityTab = within(sanctuary).getByRole("tab", { name: "洞府设施" })
    fireEvent.keyDown(facilityTab, { key: "ArrowRight" })
    expect(within(sanctuary).getByRole("tab", { name: "灵兽园" }).getAttribute("aria-selected")).toBe("true")
    fireEvent.keyDown(within(sanctuary).getByRole("tab", { name: "灵兽园" }), { key: "End" })
    expect(within(sanctuary).getByRole("tab", { name: "本命法宝" }).getAttribute("aria-selected")).toBe("true")
    fireEvent.click(within(sanctuary).getByRole("button", { name: "预览 5阶化神·神通解锁" }))
    expect(sanctuary.textContent).toContain("5阶加成")
    expect(sanctuary.textContent).toContain("本命神通（已解锁）")
    fireEvent.click(within(sanctuary).getByRole("button", { name: "预览 9阶先天道宝" }))
    expect(sanctuary.textContent).toContain("9阶加成")

    // PagodaPanel: Hero Spotlight 与精确「挑战第 1 层」
    fireEvent.click(screen.getByRole("tab", { name: "试炼塔" }))
    const pagoda = screen.getByRole("tabpanel", { name: "试炼塔" })
    const heroCard = within(pagoda).getByRole("article", { name: "下一目标层" })
    expect(within(heroCard).getByRole("button", { name: "挑战第 1 层" })).toBeTruthy()
    expect(within(pagoda).getByRole("progressbar", { name: "试炼塔通关进度" })).toBeTruthy()
  })

  it("BattleReportModal 支持键盘 ArrowLeft / ArrowRight 切换回合", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => createGameRuntime({
        seed,
        pools: [{
          id: "战",
          order: 0,
          conditions: [],
          selection: { draws: 1 },
          events: [{
            id: "山道遇敌",
            conditions: [],
            maxOccurrences: 1,
            weight: 1,
            effects: [{ type: "battle.encounter", enemyId: "测试悍匪", victory: [{ type: "resource.change", resource: "灵石", amount: 5 }] }],
          }],
        }],
        battle: {
          enemies: {
            测试悍匪: {
              id: "enemy",
              name: "测试悍匪",
              stats: { ...BASE_BATTLE_STATS, maxHp: 60, physicalDefense: 0, speed: 50, physicalAttack: 10 },
              hp: 60,
              qi: 0,
              moves: [],
            },
          },
        },
      }),
    }} />)
    startGame("1")
    fireEvent.click(screen.getByRole("button", { name: "4 倍速" }))
    act(() => vi.advanceTimersByTime(1000))
    fireEvent.click(within(screen.getByRole("dialog", { name: "战斗推演" })).getByRole("button", { name: "显示全部" }))
    act(() => vi.advanceTimersByTime(25))

    const dialog = screen.getByRole("dialog", { name: "详细战报" })
    const enemyPanel = within(dialog).getByRole("complementary", { name: "敌人战斗数值" })
    const latestBanner = enemyPanel.querySelector(".battle-card-turn-banner")?.textContent ?? ""

    fireEvent.keyDown(window, { key: "ArrowLeft" })
    const prevBanner = enemyPanel.querySelector(".battle-card-turn-banner")?.textContent ?? ""
    expect(prevBanner).not.toBe(latestBanner)

    fireEvent.keyDown(window, { key: "ArrowRight" })
    const restoredBanner = enemyPanel.querySelector(".battle-card-turn-banner")?.textContent ?? ""
    expect(restoredBanner).toBe(latestBanner)
  })

  it("Dock 通知圆点正常渲染且 8 个页签 textContent 保持精确纯中文名", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            cultivation: { stage: "炼气", phase: "初期", exp: 500 },
            resources: { ...snap.resources, 灵石: 500, 声望: 10 },
            inventory: {
              counts: { 青钢灵剑: 1, 灵蚕法衣: 1, 妖兽皮毛: 2, 下品妖核: 2 },
              equipped: { weapon: "青钢灵剑", armor: null, accessory: null },
            },
            forging: {
              currencies: { 点灵石: 2, 天工玉: 0, 洗练砂: 0, 崇高灵粹: 0, 锁词符: 0, 淬灵晶: 0 },
              imprints: {},
              totalForges: 0,
              totalSalvages: 0,
            },
            pagoda: {
              highestClearedFloor: 1,
              totalChallenges: 1,
              lastSweepSeason: null,
              pending: null,
              lastResult: null,
            },
          },
        })
      },
    }} />)
    startGame("314159")

    const dock = screen.getByRole("navigation", { name: "底部导航" })
    const tabs = within(dock).getAllByRole("tab")
    expect(tabs.map((tab) => tab.textContent)).toEqual(["修炼", "人物", "行囊", "历练", "炼器", "宗门", "洞府", "试炼塔"])
    expect(dock.querySelectorAll(".dock-dot").length).toBeGreaterThanOrEqual(5)
  })

  it("三百重试炼塔支持 300 层进度、四级首领筛选、25 阶道号与元神出窍非致命文案及机制指引", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            cultivation: { stage: "炼气", phase: "初期", exp: 120 },
            pagoda: {
              highestClearedFloor: 0,
              totalChallenges: 1,
              lastSweepSeason: null,
              pending: null,
              lastResult: {
                floor: 1,
                guardianId: "塔守·01·青锋傀儡",
                guardianName: "青锋傀儡",
                stageLabel: "炼气初期·1重",
                outcome: "defeat",
                isFirstClear: false,
                stonesGained: 0,
                expGained: 0,
                currencies: {},
                items: [],
                unlockedBeastId: null,
                unlockedTitleId: null,
              },
            },
          },
        })
      },
    }} />)
    startGame("314159")

    fireEvent.click(screen.getByRole("tab", { name: "试炼塔" }))
    const pagoda = screen.getByRole("tabpanel", { name: "试炼塔" })

    // 标题、副标、进度条 max=300 与四大里程碑
    expect(within(pagoda).getByRole("heading", { name: "三百重试炼塔" })).toBeTruthy()
    expect(pagoda.textContent).toContain("元神出窍 · 模拟试炼 · 战败不陨")
    const progress = within(pagoda).getByRole("progressbar", { name: "试炼塔通关进度" })
    expect(progress.getAttribute("max")).toBe("300")
    expect(progress.getAttribute("value")).toBe("0")
    const milestones = within(pagoda).getByLabelText("稀有灵兽里程碑")
    expect(milestones.textContent).toContain("40层 离火金猊")
    expect(milestones.textContent).toContain("100层 厚土麒麟")
    expect(milestones.textContent).toContain("200层 太白剑灵")
    expect(milestones.textContent).toContain("300层 九天朱雀")

    // 战败横幅明确元神出窍非致命
    expect(pagoda.textContent).toContain("元神模拟阵亡")
    expect(pagoda.textContent).toContain("神识归窍、不伤肉身寿元、绝不触发终局身陨")

    // 默认「当前进度」展示 1～20 层（含首个小首领 F5 与大首领 F20）
    const floorList = pagoda.querySelector(".pagoda-floor-list") as HTMLElement
    expect(floorList.querySelectorAll(".pagoda-floor-card")).toHaveLength(20)
    expect(floorList.textContent).toContain("第 5 层")
    expect(floorList.textContent).toContain("小首领")
    expect(floorList.textContent).toContain("第 20 层")
    expect(floorList.textContent).toContain("大首领")
    expect(floorList.textContent).toContain("玄甲铁壁·蓄力震岳")
    expect(floorList.textContent).toContain("破局构筑指引：")

    // 25 阶永久道号
    fireEvent.click(within(pagoda).getByRole("button", { name: "道号谱（0/25）" }))
    expect(within(pagoda).getByRole("heading", { name: "25 阶永久道号" })).toBeTruthy()
    expect(pagoda.textContent).toContain("破阵新秀")
    expect(pagoda.textContent).toContain("三百重万古塔尊")

    // 四级首领筛选栏
    const filterBar = within(pagoda).getByRole("group", { name: "试炼塔楼层筛选" })
    fireEvent.click(within(filterBar).getByRole("button", { name: "百层终局(3)" }))
    const finaleCards = floorList.querySelectorAll(".pagoda-floor-card")
    expect(finaleCards).toHaveLength(3)
    expect(floorList.textContent).toContain("第 100 层")
    expect(floorList.textContent).toContain("第 200 层")
    expect(floorList.textContent).toContain("第 300 层")
    expect(floorList.textContent).toContain("南明焚界·浴火涅槃")
    expect(floorList.textContent).toContain("破局构筑指引：")
    expect(floorList.textContent).toContain("受属抗减免/加深")
    expect(floorList.textContent).toContain("无护盾伤害×1.85")
    expect(floorList.textContent).toContain("浴火涅槃")

    fireEvent.click(within(filterBar).getByRole("button", { name: "大首领(15)" }))
    expect(floorList.querySelectorAll(".pagoda-floor-card")).toHaveLength(15)
    fireEvent.click(within(filterBar).getByRole("button", { name: "全部首领(60)" }))
    expect(floorList.querySelectorAll(".pagoda-floor-card")).toHaveLength(60)
    fireEvent.click(within(filterBar).getByRole("button", { name: "炼气境(1-40)" }))
    expect(floorList.querySelectorAll(".pagoda-floor-card")).toHaveLength(40)
    fireEvent.click(within(filterBar).getByRole("button", { name: "筑基境(41-100)" }))
    expect(floorList.querySelectorAll(".pagoda-floor-card")).toHaveLength(60)
    fireEvent.click(within(filterBar).getByRole("button", { name: "金丹境(101-200)" }))
    expect(floorList.querySelectorAll(".pagoda-floor-card")).toHaveLength(100)
    fireEvent.click(within(filterBar).getByRole("button", { name: "元婴境(201-300)" }))
    expect(floorList.querySelectorAll(".pagoda-floor-card")).toHaveLength(100)
    fireEvent.click(within(filterBar).getByRole("button", { name: "全部 300 层" }))
    expect(floorList.querySelectorAll(".pagoda-floor-card")).toHaveLength(300)

    // 确认 PagodaPanel 无任何内联 style 属性
    expect(pagoda.querySelectorAll("[style]")).toHaveLength(0)

    // 首层挑战按钮可交互
    const hero = within(pagoda).getByRole("article", { name: "下一目标层" })
    fireEvent.click(within(hero).getByRole("button", { name: "挑战第 1 层" }))
    expect(screen.getByRole("dialog", { name: "战斗推演" })).toBeTruthy()
  })

  it("百层终局首领元神模拟战败写入神识归窍日志，且战报弹窗正确展示多类被动机制", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            cultivation: { stage: "炼气", phase: "初期", exp: 0 },
            resources: { ...snap.resources, 气血: 30, 真气: 0 },
            pagoda: {
              highestClearedFloor: 99,
              totalChallenges: 99,
              lastSweepSeason: null,
              pending: null,
              lastResult: null,
            },
          },
        })
      },
    }} />)
    startGame("314159")

    fireEvent.click(screen.getByRole("tab", { name: "试炼塔" }))
    const pagoda = screen.getByRole("tabpanel", { name: "试炼塔" })
    const hero = within(pagoda).getByRole("article", { name: "下一目标层" })
    expect(hero.className).toContain("is-finale-boss")
    expect(hero.textContent).toContain("第 100 层")
    expect(hero.textContent).toContain("镇岳麒麟神影")
    expect(hero.textContent).toContain("玄黄镇界·叠岳涅槃")
    expect(hero.textContent).toContain("破局构筑指引：")
    expect(hero.textContent).toContain("无护盾伤害×1.65")

    fireEvent.click(within(hero).getByRole("button", { name: "挑战第 100 层" }))
    const modal = screen.getByRole("dialog", { name: "战斗推演" })
    expect(modal.textContent).toContain("受属抗减免/加深")
    expect(modal.textContent).toContain("无护盾伤害×1.65")
    expect(modal.textContent).toContain("自身被动")
    expect(modal.textContent).toContain("阶段觉醒")

    fireEvent.click(within(modal).getByRole("button", { name: "显示全部" }))
    act(() => vi.advanceTimersByTime(50))
    fireEvent.click(within(screen.getByRole("dialog", { name: "详细战报" })).getByRole("button", { name: "关闭战报" }))

    // 战外气血未受损、角色仍在世，且日志文案正确记录元神模拟阵亡
    expect(screen.getByRole("group", { name: "气血：30" })).toBeTruthy()
    expect(screen.getByText("在世")).toBeTruthy()
    fireEvent.click(screen.getByRole("tab", { name: "修炼" }))
    expect(screen.getByText("试炼塔第 100 层「镇岳麒麟神影」元神模拟阵亡（神识归窍，肉身无损）")).toBeTruthy()
  })

  it("装备神话谱系徽章与筛选贯穿行囊、配置弹窗、人物面板与炼器工坊", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            inventory: {
              counts: {
                盘古开天破界刃: 1,
                誓约胜利之剑·艾克斯卡利伯: 1,
                天照高天原织神羽衣: 1,
                传国和氏玉玺印: 1,
              },
              equipped: { weapon: "盘古开天破界刃", armor: "天照高天原织神羽衣", accessory: null },
            },
          },
        })
      },
    }} />)
    startGame("314159")

    // 人物面板槽位展示谱系徽章
    fireEvent.click(screen.getByRole("tab", { name: "人物" }))
    const sheet = screen.getByRole("region", { name: "人物面板" })
    const slotStrip = sheet.querySelector(".loadout-slot-strip") as HTMLElement
    expect(slotStrip.textContent).toContain("华夏神话")
    expect(slotStrip.textContent).toContain("东瀛神话")

    // 配置弹窗谱系筛选与徽章
    fireEvent.click(within(sheet).getByRole("button", { name: "配置武器" }))
    const modal = screen.getByRole("dialog", { name: "人物配置" })
    const modalOriginFilter = within(modal).getByRole("group", { name: "装备谱系筛选" })
    fireEvent.click(within(modalOriginFilter).getByRole("button", { name: "西方神话" }))
    expect(modal.querySelectorAll(".loadout-card-grid .item-card")).toHaveLength(1)
    expect(modal.textContent).toContain("誓约胜利之剑·艾克斯卡利伯")
    fireEvent.click(within(modal).getByRole("button", { name: "关闭配置" }))

    // 炼器面板展示谱系徽章
    fireEvent.click(screen.getByRole("tab", { name: "炼器" }))
    const forging = screen.getByRole("region", { name: "器炉锻造" })
    expect(forging.querySelectorAll(".origin-badge").length).toBeGreaterThanOrEqual(4)
    expect(forging.textContent).toContain("历史名器")

    // 行囊装备页展示谱系徽章并支持谱系筛选
    fireEvent.click(screen.getByRole("tab", { name: "行囊" }))
    fireEvent.click(screen.getByRole("tab", { name: "装备" }))
    const inv = screen.getByRole("region", { name: "行囊物品" })
    const eqPanel = within(inv).getByRole("tabpanel", { name: "装备" })
    const originFilter = within(eqPanel).getByRole("group", { name: "装备谱系筛选" })
    fireEvent.click(within(originFilter).getByRole("button", { name: "东瀛神话" }))
    expect(eqPanel.querySelectorAll(".item-card-list .item-card")).toHaveLength(1)
    expect(eqPanel.textContent).toContain("天照高天原织神羽衣")
  })

  it("八大秘境支持层级筛选、被动机制、通货掉落预览与追梦标记，且战果与日志展示通货", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            cultivation: { stage: "炼气", phase: "中期", exp: 300 },
            resources: { ...snap.resources, 气血: 450, 真气: 180 },
            techniques: { knownTechniqueIds: ["青木引气诀", "筑紫不知火幽炎诀"], activeTechniqueId: "青木引气诀", knownArtIds: ["青锋三叠"], equippedArtIds: ["青锋三叠"] },
            inventory: { counts: { 青钢灵剑: 1 }, equipped: { weapon: "青钢灵剑", armor: null, accessory: null } },
            exploration: {
              totalBattles: 1,
              victories: 1,
              pending: null,
              lastResult: {
                monsterId: "离火毕方妖雏",
                monsterName: "离火毕方妖雏",
                realmLabel: "炼气后期",
                outcome: "victory",
                expGained: 28,
                items: [],
                technique: null,
                currencies: { 点灵石: 2, 天工玉: 1 },
              },
            },
          },
        })
      },
    }} />)
    startGame("21")
    fireEvent.click(screen.getByRole("tab", { name: "历练" }))
    const panel = screen.getByRole("region", { name: "外出历练" })

    // 8 大秘境按钮
    expect(within(within(panel).getByRole("group", { name: "历练秘境" })).getAllByRole("button")).toHaveLength(8)

    // 最近战果显示通货掉落
    expect(within(panel).getByLabelText("最近历练战果").textContent).toContain("通货：点灵石×2、天工玉×1")

    // 清风灵脉层级筛选与追梦掉落已拥有标记（✓ 青钢灵剑 / ✓ 青木引气诀）
    const tierBar = within(panel).getByRole("group", { name: "妖兽层级筛选" })
    expect(within(tierBar).getByRole("button", { name: "全部(8)" })).toBeTruthy()
    expect(within(tierBar).getByRole("button", { name: "普通妖兽(4)" })).toBeTruthy()
    expect(within(tierBar).getByRole("button", { name: "精英异种(2)" })).toBeTruthy()
    expect(within(tierBar).getByRole("button", { name: "神话领主(2)" })).toBeTruthy()
    expect(panel.textContent).toContain("✓ 青钢灵剑")
    expect(panel.textContent).toContain("✓ 青木引气诀")

    fireEvent.click(within(tierBar).getByRole("button", { name: "神话领主(2)" }))
    expect(panel.querySelectorAll(".monster-card")).toHaveLength(2)
    expect(panel.textContent).toContain("离火毕方妖雏")
    expect(panel.textContent).toContain("半血狂暴")
    expect(panel.textContent).toContain("通货：点灵石 100%(2-3)")
    expect(panel.textContent).toContain("★追梦：")
    expect(panel.textContent).toContain("✓ 筑紫不知火幽炎诀")

    // 切换至「诸神黄昏神陨渊」查看西方神话领主
    fireEvent.click(within(tierBar).getByRole("button", { name: "全部(8)" }))
    fireEvent.click(within(panel).getByRole("button", { name: /诸神黄昏神陨渊/ }))
    expect(panel.textContent).toContain("创世泰坦·克洛诺斯神骸")
    expect(panel.textContent).toContain("希腊神话")
    expect(panel.textContent).toContain("蓄力灭世")
    expect(panel.textContent).toContain("盖亚泰坦大地母神典")
  })

  it("行囊第四页签「万象藏宝图鉴」实时统计 170/80/146 进度、支持筛选搜索并自动索引掉落来源", () => {
    render(<App sessionDeps={{
      createRuntime: (seed) => {
        const base = createGameRuntime({ seed, pools: [] })
        const snap = base.getSnapshot()
        base.dispose()
        return createGameRuntime({
          pools: [],
          restore: {
            ...snap,
            ticks: snap.time.ticks,
            character: snap.player.character!,
            world: snap.world!,
            techniques: {
              knownTechniqueIds: ["青木引气诀", "东皇大日金乌真经"],
              activeTechniqueId: "东皇大日金乌真经",
              knownArtIds: ["青锋三叠"],
              equippedArtIds: [],
            },
            inventory: {
              counts: { 青钢灵剑: 1, 盘古开天破界刃: 1 },
              equipped: { weapon: "盘古开天破界刃", armor: null, accessory: null },
            },
          },
        })
      },
    }} />)
    startGame("314159")
    fireEvent.click(screen.getByRole("tab", { name: "行囊" }))

    const invTabs = screen.getByRole("tablist", { name: "行囊分类" })
    expect(within(invTabs).getAllByRole("tab").map((t) => t.textContent)).toEqual(["功法", "装备", "消耗品", "图鉴"])
    fireEvent.click(within(invTabs).getByRole("tab", { name: "图鉴" }))

    const comp = screen.getByLabelText("万象藏宝图鉴")
    expect(comp.textContent).toContain("神兵底材 2/170")
    expect(comp.textContent).toContain("心法神功 2/80")
    expect(comp.textContent).toContain("绝学武技 1/146")
    expect(within(comp).getByRole("progressbar", { name: "神兵底材收集进度" }).getAttribute("max")).toBe("170")
    expect(within(comp).getByRole("progressbar", { name: "心法神功收集进度" }).getAttribute("max")).toBe("80")
    expect(within(comp).getByRole("progressbar", { name: "绝学武技收集进度" }).getAttribute("max")).toBe("146")

    // 搜索盘古开天破界刃并校验试炼塔 F300 首通来源与已收集状态
    const search = within(comp).getByRole("searchbox", { name: "搜索图鉴" })
    fireEvent.change(search, { target: { value: "盘古开天破界刃" } })
    const list = within(comp).getByRole("list", { name: "图鉴条目列表" })
    expect(within(list).getAllByRole("listitem")).toHaveLength(1)
    expect(list.textContent).toContain("已收集")
    expect(list.textContent).toContain("华夏神话")
    expect(list.textContent).toContain("试炼塔 F300·九天朱雀道尊（首通）")

    // 切换「仅看未收集」后盘古开天破界刃应被过滤掉
    fireEvent.click(within(comp).getByRole("button", { name: "仅看未收集" }))
    expect(comp.textContent).toContain("暂无图鉴条目")
    fireEvent.click(within(comp).getByRole("button", { name: "仅看未收集" }))

    // 筛选心法神功并验证神话天品 9 武技位高亮
    fireEvent.click(within(comp).getByRole("button", { name: "心法神功" }))
    fireEvent.change(search, { target: { value: "东皇大日金乌真经" } })
    expect(comp.textContent).toContain("9武技位")
    expect(comp.querySelector(".art-cap-mythic")).not.toBeNull()

    // 筛选神兵底材 + 西方神话谱系
    fireEvent.click(within(comp).getByRole("button", { name: "神兵底材" }))
    fireEvent.change(search, { target: { value: "" } })
    fireEvent.click(within(within(comp).getByRole("group", { name: "图鉴谱系筛选" })).getByRole("button", { name: "西方神话" }))
    expect(within(comp).getByRole("list", { name: "图鉴条目列表" }).querySelectorAll(".compendium-card").length).toBeGreaterThanOrEqual(20)
  })
})
