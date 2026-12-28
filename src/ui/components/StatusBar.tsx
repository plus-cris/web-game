import { TICKS_PER_SEASON, formatSeason } from "../../core/index.ts"
import type { SessionView } from "../session/GameSession.ts"
import { Icon } from "./Scenery.tsx"

interface GaugeView {
  readonly tone: "health" | "qi" | "cultivation"
  readonly label: "气血" | "真气" | "修为"
  readonly value: number | undefined
  readonly max: number | null
  readonly stateText: string
}

function computeFillPercent(value: number | undefined, max: number | null): number {
  if (value === undefined || max === null || !Number.isFinite(max) || max <= 0) return 0
  return Math.max(0, Math.min(100, (value / max) * 100))
}

/** 世界、纪年及当前资源直接来自各 Owner 的会话快照。 */
export function StatusBar({
  view,
  onRestart,
  onSave,
  onToggleDebug,
  onTogglePause,
  onToggleShortcuts,
}: {
  readonly onSave: () => void
  readonly view: SessionView
  readonly onRestart: () => void
  readonly onToggleDebug: (enabled: boolean) => void
  readonly onTogglePause?: () => void
  readonly onToggleShortcuts?: () => void
}) {
  const snapshot = view.snapshot
  const character = snapshot?.player.character
  const world = snapshot?.world
  const stones = snapshot?.resources.灵石
  const reputation = snapshot?.resources.声望
  const realmLabel = `${snapshot?.cultivation.stage ?? ""}${snapshot?.cultivation.phase ?? ""}`

  const gauges: readonly GaugeView[] = [
    {
      tone: "health",
      label: "气血",
      value: snapshot?.resources.气血,
      max: snapshot?.resourceCaps?.气血.max ?? null,
      stateText: "当前",
    },
    {
      tone: "qi",
      label: "真气",
      value: snapshot?.resources.真气,
      max: snapshot?.resourceCaps?.真气.max ?? null,
      stateText: "当前",
    },
    {
      tone: "cultivation",
      label: "修为",
      value: snapshot?.cultivation.exp,
      max: view.breakthrough?.requiredExp ?? null,
      stateText: realmLabel,
    },
  ]

  return (
    <header className="topbar" aria-label="悬浮状态栏">
      <div className="topbar-overview">
        <a className="brand" href="#journey"><span className="brand-seal">仙</span><span>修仙模拟器<small>一念入道 · 一世浮沉</small></span></a>
        <section className="topbar-world" id="world" aria-label="世界" tabIndex={-1}>
          <Icon name="world" /><span className="world-label">世界</span>
          <span>{world?.backgroundId ?? "尚未生成"}</span><span className="world-divider" aria-hidden="true">·</span><span>{world?.qiConcentrationId ?? "尚未生成"}</span>
        </section>
        <div className="topbar-status" aria-live="polite">
          <span className="year">第 {snapshot?.time.year ?? 0} 年 {formatSeason(snapshot?.time.season ?? 1)}</span>
          <span className="season-progress">本季 {snapshot?.time.tickOfSeason ?? 0}/{TICKS_PER_SEASON}</span>
          {character ? <>
            {character.name ? <span className="character-name-tag">{character.name}</span> : null}
            <span>{character.age} 岁</span>
            <span className={character.life.status === "dead" ? "life-dead" : "life-alive"}>{character.life.status === "dead" ? "已故" : "在世"}</span>
          </> : null}
          {snapshot ? (
            <span className="topbar-res-group" aria-label="灵石与声望">
              <span className="topbar-res-pill">灵石 <strong>{stones ?? 0}</strong></span>
              <span className={`topbar-res-pill${(reputation ?? 0) < 0 ? " is-negative" : ""}`}>声望 <strong>{reputation ?? 0}</strong></span>
            </span>
          ) : null}
        </div>
        <div className="topbar-actions">
          {onTogglePause ? (
            <button
              type="button"
              className="topbar-hud-btn"
              aria-label="全局暂停或继续"
              onClick={onTogglePause}
            >
              {view.automatic ? "⏸ 暂歇" : "▶ 续行"}
            </button>
          ) : null}
          {onToggleShortcuts ? (
            <button
              type="button"
              className="topbar-hud-btn"
              aria-label="查看快捷键"
              onClick={onToggleShortcuts}
            >
              快捷键
            </button>
          ) : null}
          <label className="debug-toggle topbar-debug-toggle">
            <input
              type="checkbox"
              checked={view.debugMode}
              onChange={(event) => onToggleDebug(event.target.checked)}
              aria-label="显示Debug详情"
            />
            <span>Debug模式</span>
          </label>
          <span className="seed-label">种子 {view.seed}</span>
          <button type="button" className="text-button" onClick={onSave}>保存进度</button>
          <span role="status" className="save-notice">{view.saveNotice}</span>
          <button type="button" className="text-button" onClick={onRestart}>重新开始</button>
        </div>
      </div>
      <div className="status-gauges" role="group" aria-label="气血、真气与修为">
        {gauges.map(({ label, tone, value, max, stateText }) => {
          const fillPercent = computeFillPercent(value, max)
          return (
            <div key={tone} className={`status-gauge gauge-${tone}`} role="group" aria-label={`${label}：${value}`}>
              <span className="gauge-label">{label}</span>
              <div className="gauge-track" aria-hidden="true">
                {value !== undefined && max !== null && max > 0 ? (
                  <span className="gauge-fill" style={{ width: `${fillPercent}%` }} />
                ) : null}
                <span className="gauge-unavailable">
                  <span>{value ?? "—"}</span>
                  {max !== null ? <small> / {max}</small> : null}
                </span>
              </div>
              <span className="gauge-state">{stateText}</span>
            </div>
          )
        })}
      </div>
    </header>
  )
}
