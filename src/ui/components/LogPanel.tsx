import { useMemo, useState } from "react"
import type { GameSession, LogEntryKind, SessionView } from "../session/GameSession.ts"
import { LOG_KIND_LABELS } from "../session/GameSession.ts"
import type { BattleReport } from "../../modules/battle/index.ts"
import { buildEventFeed } from "./eventFeed.ts"
export { BattleReportModal } from "./BattleReportModal.tsx"

type LogFilter = "all" | LogEntryKind
type LogCategory = "all" | "events" | "cultivation" | "combat" | "sect_sanctuary"

const LOG_CATEGORY_PILLS: readonly { readonly id: LogCategory; readonly label: string }[] = [
  { id: "all", label: "全部" },
  { id: "events", label: "奇遇事件" },
  { id: "cultivation", label: "修炼突破" },
  { id: "combat", label: "战斗历练" },
  { id: "sect_sanctuary", label: "宗门洞府" },
]

const LOG_CATEGORY_KINDS: Readonly<Record<Exclude<LogCategory, "all">, ReadonlySet<LogEntryKind>>> = {
  events: new Set<LogEntryKind>([
    "life_event.triggered",
    "life_event.outcome_resolved",
    "flag.set",
    "flag.unset",
    "character.died",
  ]),
  cultivation: new Set<LogEntryKind>([
    "cultivation.gained",
    "cultivation.breakthrough_attempted",
    "cultivation.phase_advanced",
    "cultivation.stage_advanced",
    "cultivation.breakthrough_failed",
    "technique.learned",
    "technique.activated",
  ]),
  combat: new Set<LogEntryKind>([
    "battle.resolved",
    "exploration.started",
    "exploration.completed",
    "pagoda.challenge_started",
    "pagoda.floor_cleared",
    "pagoda.challenge_failed",
    "pagoda.swept",
    "character.died",
  ]),
  sect_sanctuary: new Set<LogEntryKind>([
    "sect.joined",
    "sect.left",
    "sect.promoted",
    "sect.contribution_changed",
    "sect.mission_completed",
    "sect.treasury_purchased",
    "sanctuary.facility_upgraded",
    "sanctuary.beast_unlocked",
    "sanctuary.beast_evolved",
    "sanctuary.beast_deployed",
    "sanctuary.natal_condensed",
    "sanctuary.natal_tempered",
    "sanctuary.periodic_yield",
    "forging.currency_changed",
    "forging.equipment_forged",
    "forging.equipment_salvaged",
  ]),
}

const LOG_FILTERS: readonly LogFilter[] = [
  "all",
  "session",
  "time.advanced",
  "time.season_advanced",
  "life_event.triggered",
  "life_event.outcome_resolved",
  "cultivation.gained",
  "cultivation.breakthrough_attempted",
  "cultivation.phase_advanced",
  "cultivation.stage_advanced",
  "cultivation.breakthrough_failed",
  "resource.changed",
  "technique.learned",
  "technique.activated",
  "inventory.item_acquired",
  "inventory.equipment_changed",
  "inventory.consumable_used",
  "inventory.recipe_crafted",
  "battle.resolved",
  "exploration.completed",
  "forging.currency_changed",
  "forging.equipment_forged",
  "forging.equipment_salvaged",
  "sect.joined",
  "sect.promoted",
  "sect.mission_completed",
  "sect.treasury_purchased",
  "sanctuary.facility_upgraded",
  "sanctuary.beast_unlocked",
  "sanctuary.beast_evolved",
  "sanctuary.natal_condensed",
  "sanctuary.natal_tempered",
  "sanctuary.periodic_yield",
  "pagoda.floor_cleared",
  "pagoda.challenge_failed",
  "pagoda.swept",
  "character.died",
  "command.rejected",
]

const OUTCOME_LABELS: Readonly<Record<BattleReport["outcome"], string>> = {
  victory: "获胜",
  defeat: "战败",
  draw: "平局",
}

const formatNum = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2))

function getParticipantNames(report: BattleReport): { readonly player: string; readonly enemy: string } {
  const player = report.participants.player ?? "玩家"
  const enemy = Object.entries(report.participants).find(([id]) => id !== "player")?.[1] ?? "敌方"
  return { player, enemy }
}

function getMatchingLootText(report: BattleReport, view: SessionView): string | null {
  const enemyName = getParticipantNames(report).enemy
  const lastResult = view.snapshot?.exploration?.lastResult
  if (!lastResult || lastResult.monsterName !== enemyName) return null
  if (lastResult.outcome !== "victory") return "本次未能击败对手，未获得战利品"
  const parts: string[] = [`修为 +${lastResult.expGained}`]
  if (lastResult.items.length > 0) {
    parts.push(`战利品：${lastResult.items.map((item) => `${item.itemId}×${item.amount}`).join("、")}`)
  }
  if (lastResult.technique) {
    parts.push(`稀有掉落：${lastResult.technique.id}${lastResult.technique.alreadyKnown ? "（已掌握）" : ""}`)
  }
  return parts.join(" · ")
}

export function LogPanel(props: { readonly view: SessionView; readonly session: GameSession }) {
  const [filter, setFilter] = useState<LogFilter>("all")
  const [category, setCategory] = useState<LogCategory>("all")
  const [keyword, setKeyword] = useState("")
  const showDebug = props.view.debugMode
  const battlePaused = !!props.view.snapshot?.battle?.report || props.view.battleModalOpen
  const configPaused = props.view.configModalOpen
  const modalPaused = battlePaused || configPaused
  const allRows = useMemo(
    () => buildEventFeed(props.view.log),
    [props.view.log],
  )
  const rows = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    const categoryKinds = category === "all" ? null : LOG_CATEGORY_KINDS[category]
    return allRows.filter((row) => {
      if (filter !== "all" && !row.kinds.includes(filter)) return false
      if (categoryKinds !== null && !row.kinds.some((k) => categoryKinds.has(k))) return false
      if (query.length > 0) {
        const hay = [
          LOG_KIND_LABELS[row.primaryKind],
          row.summary,
          row.tooltip,
          showDebug && row.debugDetail ? row.debugDetail : "",
        ].join(" ").toLowerCase()
        if (!hay.includes(query)) return false
      }
      return true
    })
  }, [allRows, category, filter, keyword, showDebug])
  const canReincarnate = props.view.endgameBlocker !== null && !props.view.snapshot?.battle?.report
  const reincarnateRowKey = useMemo(() => {
    if (!canReincarnate || rows.length === 0) return null
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i]!.primaryKind === "character.died") return rows[i]!.key
    }
    return rows[rows.length - 1]!.key
  }, [canReincarnate, rows])
  return (
    <section className="panel log-panel life-event-panel" id="chronicle" aria-labelledby="chronicle-title" tabIndex={-1}>
      <div className="log-header">
        <div><p className="eyebrow">修炼 · 岁月留痕</p><h1 id="chronicle-title">人生事件</h1></div>
        <div className="event-controls" role="group" aria-label="时间推进速度">
          {([{ speed: 0, label: "暂停" }, { speed: 1, label: "正常" }, { speed: 2, label: "2 倍速" }, { speed: 4, label: "4 倍速" }] as const).map(({ speed, label }) => (
            <button key={speed} type="button" className="ghost-button" aria-pressed={props.view.speed === speed}
              disabled={props.view.endgameBlocker !== null || props.view.error !== null || modalPaused}
              onClick={() => props.session.setSpeed(speed)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="event-meta">
        <span role="status">
          {props.view.endgameBlocker !== null
            ? "此生已终"
            : battlePaused
              ? "战斗推演中 · 事件暂停推进"
              : configPaused
                ? "配置人物中 · 事件暂停推进"
                : props.view.automatic
                  ? `自动推进中 · ${props.view.speed} 倍速`
                  : "岁月暂歇 · 选择速度继续"}
        </span>
        <div className="event-meta-controls">
          <span className="log-count-pill">共 {allRows.length} 条</span>
          <select
            aria-label="日志筛选"
            value={filter}
            onChange={(event) => {
              const next = event.target.value as LogFilter
              setFilter(next)
              if (next !== "all") setCategory("all")
            }}
          >
            {LOG_FILTERS.map((kind) => (
              <option key={kind} value={kind}>
                {kind === "all" ? "全部" : LOG_KIND_LABELS[kind]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="ui-filter-bar">
        <div className="ui-filter-group" role="group" aria-label="事件分类快捷筛选">
          {LOG_CATEGORY_PILLS.map((pill) => {
            const active = category === pill.id && filter === "all"
            return (
              <button
                key={pill.id}
                type="button"
                aria-pressed={active}
                className={`ui-filter-pill${active ? " is-active" : ""}`}
                onClick={() => {
                  setCategory(pill.id)
                  setFilter("all")
                }}
              >
                {pill.label}
              </button>
            )
          })}
        </div>
        <input
          type="search"
          className="ui-search-input"
          aria-label="搜索事件记录"
          placeholder="搜索事件关键词…"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>
      {rows.length === 0 ? (
        canReincarnate ? (
          <p className="muted">
            暂无匹配记录{" "}
            <button
              type="button"
              className="primary-button compact-button log-reincarnate-btn"
              onClick={() => props.session.reincarnate()}
            >
              再入轮回
            </button>
          </p>
        ) : (
          <p className="muted">暂无记录</p>
        )
      ) : (
        <ol className="log-list" aria-label="人生事件">
          {[...rows].reverse().map((row) => {
            const showReincarnate = row.key === reincarnateRowKey
            return (
              <li key={row.key} className={`log-entry log-${row.primaryKind.replaceAll(".", "-")}${showReincarnate ? " has-reincarnate" : ""}`}>
                <span className="log-kind">{LOG_KIND_LABELS[row.primaryKind]}</span>
                <span className="log-summary" title={row.tooltip}>{row.summary}</span>
                {showDebug && row.debugDetail ? (
                  <span className="log-debug-detail" data-log-level="debug" title={row.debugDetail}>
                    {row.debugDetail}
                  </span>
                ) : null}
                {showReincarnate ? (
                  <button
                    type="button"
                    className="primary-button compact-button log-reincarnate-btn"
                    onClick={() => props.session.reincarnate()}
                  >
                    再入轮回
                  </button>
                ) : null}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

/** 右侧栏下方固定显示的战报摘要；点击可打开详细战报与推演弹窗。 */
export function BattleSummaryPanel({ view, session }: { readonly view: SessionView; readonly session: GameSession }) {
  const active = view.snapshot?.battle
  const report = active?.report ?? view.lastBattle
  const isPlaying = !!active?.report

  if (!report) {
    return (
      <section className="panel battle-summary-panel" aria-label="战报摘要">
        <div className="log-header">
          <div>
            <p className="eyebrow">兵刃见真章</p>
            <h2>战报摘要</h2>
          </div>
        </div>
        <p className="muted">暂无战报记录，外出历练或途中遇敌后可在此查看。</p>
        <button type="button" className="ghost-button compact-button battle-summary-button" disabled>
          查看详细战报
        </button>
      </section>
    )
  }

  const names = getParticipantNames(report)
  const visible = isPlaying ? active.visible : report.facts.length
  const lootText = isPlaying ? null : getMatchingLootText(report, view)

  return (
    <section className="panel battle-summary-panel" aria-label="战报摘要">
      <div className="log-header">
        <div>
          <p className="eyebrow">兵刃见真章</p>
          <h2>战报摘要</h2>
        </div>
        <span className={`battle-summary-badge ${isPlaying ? "is-playing" : `outcome-${report.outcome}`}`}>
          {isPlaying ? `推演中 ${visible}/${report.facts.length}` : OUTCOME_LABELS[report.outcome]}
        </span>
      </div>
      <p className="battle-summary-match">
        <strong>{names.player}</strong> 对阵 <strong>{names.enemy}</strong>
      </p>
      {isPlaying ? (
        <p className="muted">正在逐招推演（第 {visible}/{report.facts.length} 步），事件推进已暂停。</p>
      ) : (
        <dl className="fact-list battle-summary-facts">
          <div><dt>战果</dt><dd>{OUTCOME_LABELS[report.outcome]} · 共 {report.actions} 次行动</dd></div>
          <div><dt>战后状态</dt><dd>气血 {formatNum(report.player.hp)} · 真气 {formatNum(report.player.qi)}</dd></div>
          {lootText ? <div><dt>战利品</dt><dd>{lootText}</dd></div> : null}
        </dl>
      )}
      <button
        type="button"
        className={isPlaying ? "primary-button compact-button battle-summary-button" : "ghost-button compact-button battle-summary-button"}
        onClick={() => session.openBattleModal()}
      >
        {isPlaying ? "查看推演弹窗" : "查看详细战报"}
      </button>
    </section>
  )
}
