import { useEffect, useMemo, useState } from "react"
import { buildBattleTurns } from "../../app/battleReport.ts"
import { formatStatModifier } from "../../app/presentation.ts"
import { BATTLE_CONFIG, REPORT_PLAYBACK } from "../../data/module/battle/index.ts"
import { actionQiRecovery } from "../../modules/battle/index.ts"
import type { BattleReport, FighterTurnState } from "../../modules/battle/index.ts"
import type { GameSession, SessionView } from "../session/GameSession.ts"

const OUTCOME_LABELS: Readonly<Record<BattleReport["outcome"], string>> = {
  victory: "获胜",
  defeat: "战败",
  draw: "平局",
}

const fmt = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, ""))
const fmtPct = (ratio: number) => `${Math.round(ratio * 100)}%`

function formatDelta(current: number, previous: number | null, suffix = ""): { readonly text: string; readonly tone: "up" | "down" } | null {
  if (previous === null) return null
  const diff = current - previous
  if (Math.abs(diff) <= 1e-6) return null
  const tone = diff > 0 ? "up" : "down"
  const prefix = diff > 0 ? "+" : ""
  return { text: `${prefix}${fmt(diff)}${suffix}`, tone }
}

function DeltaTag({ delta }: { readonly delta: { readonly text: string; readonly tone: "up" | "down" } | null }) {
  if (!delta) return null
  return <span className={`battle-delta battle-delta-${delta.tone}`}>{delta.text}</span>
}

function StatItem({
  label,
  value,
  sub,
  changed,
  wide,
  delta,
}: {
  readonly label: string
  readonly value: string
  readonly sub?: string
  readonly changed: boolean
  readonly wide?: boolean
  readonly delta?: { readonly text: string; readonly tone: "up" | "down" } | null
}) {
  const classes = [
    wide ? "stat-wide" : "",
    changed ? "battle-stat-changed" : "",
  ].filter(Boolean).join(" ")
  return (
    <div className={classes || undefined}>
      <dt>{label}</dt>
      <dd>
        {value}
        {sub ? <small>{sub}</small> : null}
        <DeltaTag delta={delta ?? null} />
      </dd>
    </div>
  )
}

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

function FighterAvatar({ side, label }: { readonly side: "player" | "enemy"; readonly label: string }) {
  return (
    <div className={`battle-avatar battle-avatar-${side}`} aria-label={label}>
      {side === "player" ? (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="30" fill="#e6efe9" stroke="#395d4f" strokeWidth="2" />
          <circle cx="32" cy="23" r="9.5" fill="#395d4f" />
          <path d="M24 16 C28 11, 36 11, 40 16 L36 14 L28 14 Z" fill="#284637" />
          <path d="M16 52 C17 39, 24 34, 32 34 C40 34, 47 39, 48 52 Z" fill="#395d4f" />
          <path d="M27 34 L32 45 L37 34" fill="#e6efe9" />
          <path d="M46 14 L50 14 L46 47 L44 47 Z" fill="#7c9ba4" />
          <path d="M43 34 L50 34" stroke="#284637" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="30" fill="#f7e8e3" stroke="#a65946" strokeWidth="2" />
          <path d="M19 26 L15 11 L26 19 Z" fill="#8b3d2b" />
          <path d="M45 26 L49 11 L38 19 Z" fill="#8b3d2b" />
          <circle cx="32" cy="27" r="11" fill="#a65946" />
          <path d="M24 25 L29 27 L24 28 Z" fill="#fff6eb" />
          <path d="M40 25 L35 27 L40 28 Z" fill="#fff6eb" />
          <path d="M16 53 C18 41, 24 37, 32 37 C40 37, 46 41, 48 53 Z" fill="#8b3d2b" />
          <path d="M26 37 L32 44 L38 37" stroke="#f7e8e3" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      )}
      <span className={`battle-avatar-tag tag-${side}`}>{side === "player" ? "我方" : "敌方"}</span>
    </div>
  )
}

function FighterStatsPanel({
  side,
  fallbackName,
  fighter,
  prevFighter,
  baseFighter,
  distanceMax,
  isActing,
  selectedLabel,
}: {
  readonly side: "player" | "enemy"
  readonly fallbackName: string
  readonly fighter: FighterTurnState | null
  readonly prevFighter: FighterTurnState | null
  readonly baseFighter: FighterTurnState | null
  readonly distanceMax: number
  readonly isActing: boolean
  readonly selectedLabel: string
}) {
  const name = fighter?.name ?? fallbackName
  const maxHp = fighter ? Math.max(1, fighter.stats.maxHp) : 1
  const maxQi = fighter ? Math.max(1, fighter.stats.maxQi) : 1
  const hpPct = fighter ? Math.max(0, Math.min(100, (fighter.hp / maxHp) * 100)) : 0
  const qiPct = fighter ? Math.max(0, Math.min(100, (fighter.qi / maxQi) * 100)) : 0
  const runRounded = fighter ? Math.round(Math.max(0, Math.min(100, (fighter.distance / Math.max(1, distanceMax)) * 100))) : 0
  const prevRunRounded = prevFighter ? Math.round(Math.max(0, Math.min(100, (prevFighter.distance / Math.max(1, distanceMax)) * 100))) : null
  const shieldPct = fighter ? Math.max(0, Math.min(100, (fighter.shield / maxHp) * 100)) : 0
  const critRate = fighter ? Math.min(1, Math.sqrt(Math.max(0, fighter.stats.critical) / BATTLE_CONFIG.criticalK)) : 0
  const qiRec = fighter ? actionQiRecovery(fighter.stats) : 0
  const prevQiRec = prevFighter ? actionQiRecovery(prevFighter.stats) : null
  const baseQiRec = baseFighter ? actionQiRecovery(baseFighter.stats) : null

  const statDelta = (key: keyof FighterTurnState["stats"], isPercent = false) => {
    if (!fighter) return { changed: false, delta: null }
    const cur = fighter.stats[key]
    const prev = prevFighter?.stats[key] ?? null
    const base = baseFighter?.stats[key] ?? null
    const changedVsBase = base !== null && Math.abs(cur - base) > 1e-6
    const rawDelta = isPercent
      ? formatDelta(Math.round(cur * 100), prev !== null ? Math.round(prev * 100) : null, "%")
      : formatDelta(cur, prev)
    return { changed: changedVsBase || rawDelta !== null, delta: rawDelta }
  }

  return (
    <aside
      className={`battle-fighter-card side-${side} ${isActing ? "is-acting" : ""}`}
      aria-label={`${side === "player" ? "角色" : "敌人"}战斗数值`}
    >
      <div className="battle-card-turn-banner">
        <span>当前查看：{selectedLabel}</span>
        {isActing ? <strong>本回合出手</strong> : null}
      </div>

      <div className="battle-fighter-head">
        <FighterAvatar side={side} label={`${name}头像`} />
        <div className="battle-fighter-title">
          <strong>{name}</strong>
          <span className="battle-turn-indicator">
            {isActing ? "本回合出手" : selectedLabel}
          </span>
        </div>
      </div>

      {fighter ? (
        <>
          <div className="battle-vitals">
            <div className="battle-vital-row">
              <span>气血</span>
              <strong>
                {fmt(fighter.hp)} / {fmt(fighter.stats.maxHp)}
                <DeltaTag delta={formatDelta(fighter.hp, prevFighter?.hp ?? null)} />
              </strong>
            </div>
            <div className="battle-vital-track">
              <div className="battle-vital-fill fill-hp" style={{ width: `${hpPct}%` }} />
            </div>

            <div className="battle-vital-row">
              <span>真气</span>
              <strong>
                {fmt(fighter.qi)} / {fmt(fighter.stats.maxQi)}
                <DeltaTag delta={formatDelta(fighter.qi, prevFighter?.qi ?? null)} />
              </strong>
            </div>
            <div className="battle-vital-track">
              <div className="battle-vital-fill fill-qi" style={{ width: `${qiPct}%` }} />
            </div>

            <div className="battle-vital-row">
              <span>护盾</span>
              <strong>
                {fmt(fighter.shield)}
                <DeltaTag delta={formatDelta(fighter.shield, prevFighter?.shield ?? null)} />
              </strong>
            </div>
            <div className="battle-vital-track">
              <div className="battle-vital-fill fill-shield" style={{ width: `${shieldPct}%` }} />
            </div>

            <div className="battle-vital-row">
              <span>跑条</span>
              <strong>
                {runRounded}%
                <DeltaTag delta={formatDelta(runRounded, prevRunRounded, "%")} />
              </strong>
            </div>
            <div className="battle-vital-track">
              <div className="battle-vital-fill fill-run" style={{ width: `${runRounded}%` }} />
            </div>
          </div>

          <dl className="battle-stat-grid">
            <StatItem label="物攻" value={fmt(fighter.stats.physicalAttack)} {...statDelta("physicalAttack")} />
            <StatItem label="法攻" value={fmt(fighter.stats.magicalAttack)} {...statDelta("magicalAttack")} />
            <StatItem label="物防" value={fmt(fighter.stats.physicalDefense)} {...statDelta("physicalDefense")} />
            <StatItem label="法防" value={fmt(fighter.stats.magicalDefense)} {...statDelta("magicalDefense")} />
            <StatItem label="物穿" value={fmt(fighter.stats.physicalPenetration)} {...statDelta("physicalPenetration")} />
            <StatItem label="法穿" value={fmt(fighter.stats.magicalPenetration)} {...statDelta("magicalPenetration")} />
            <StatItem label="速度" value={fmt(fighter.stats.speed)} {...statDelta("speed")} />
            <StatItem label="命中" value={fmt(fighter.stats.hit)} {...statDelta("hit")} />
            <StatItem label="闪避" value={fmt(fighter.stats.evasion)} {...statDelta("evasion")} />
            <StatItem label="暴击" value={fmt(fighter.stats.critical)} sub={`(${fmtPct(critRate)})`} {...statDelta("critical")} />
            <StatItem label="暴伤" value={fmtPct(fighter.stats.criticalDamage)} {...statDelta("criticalDamage", true)} />
            <StatItem label="盾强" value={fmtPct(fighter.stats.shieldPower)} {...statDelta("shieldPower", true)} />
            <StatItem
              label="行动回气"
              value={String(qiRec)}
              wide
              changed={(baseQiRec !== null && qiRec !== baseQiRec) || (prevQiRec !== null && qiRec !== prevQiRec)}
              delta={formatDelta(qiRec, prevQiRec)}
            />
          </dl>

          <div className="battle-element-section" aria-label="五行属性强化与抗性">
            <span className="battle-buff-heading">五行属强 / 属抗</span>
            <dl className="battle-element-grid">
              {([
                ["木", "woodBoost", "woodResist"],
                ["火", "fireBoost", "fireResist"],
                ["土", "earthBoost", "earthResist"],
                ["金", "metalBoost", "metalResist"],
                ["水", "waterBoost", "waterResist"],
              ] as const).map(([label, boostKey, resistKey]) => {
                const boost = fighter.stats[boostKey]
                const resist = fighter.stats[resistKey]
                const boostState = statDelta(boostKey)
                const resistState = statDelta(resistKey)
                const changed = boostState.changed || resistState.changed
                return (
                  <div key={label} className={changed ? "battle-stat-changed" : undefined}>
                    <dt><span className={`elem-badge elem-${label}`}>{label}</span></dt>
                    <dd>
                      <span className={boost < 0 ? "stat-val-neg" : boost > 0 ? "stat-val-pos" : undefined}>
                        强{boost >= 0 ? `+${fmt(boost)}` : fmt(boost)}
                      </span>
                      <span className="battle-elem-sep">/</span>
                      <span
                        className={resist < 0 ? "stat-val-neg" : resist > 0 ? "stat-val-pos" : undefined}
                        title={resist < 0 ? `${label}抗为负值，承受${label}属性伤害会被放大` : undefined}
                      >
                        抗{resist >= 0 ? `+${fmt(resist)}` : fmt(resist)}
                      </span>
                      {resist < 0 ? (
                        <span className="ui-weakness-chip" title={`弱${label}`}>弱{label}</span>
                      ) : null}
                      <DeltaTag delta={boostState.delta ?? resistState.delta} />
                    </dd>
                  </div>
                )
              })}
            </dl>
          </div>

          <div className="battle-buff-section">
            <span className="battle-buff-heading">当前 Buff（{fighter.buffs.length}）</span>
            {fighter.buffs.length === 0 ? (
              <p className="battle-buff-empty">无生效 Buff</p>
            ) : (
              <ul className="battle-buff-list">
                {fighter.buffs.map((buff) => (
                  <li key={`${buff.id}-${buff.world ? "w" : "b"}`} className="battle-buff-item">
                    <div className="battle-buff-title">
                      <strong>{buff.name}{buff.stacks > 1 ? ` ×${buff.stacks}` : ""}</strong>
                      <span>{buff.world ? "常驻" : `剩${buff.remaining}回合`}</span>
                    </div>
                    <p>{buff.modifiers.map(formatStatModifier).join(" · ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {fighter.passives && fighter.passives.length > 0 ? (
            <div className="battle-buff-section">
              <span className="battle-buff-heading">被动技能（{fighter.passives.length}）</span>
              <ul className="battle-buff-list">
                {fighter.passives.map((passive) => {
                  switch (passive.trigger) {
                    case "on_opponent_action": {
                      const extras: string[] = []
                      if (passive.scaleWithTargetResist) extras.push("受属抗减免/加深")
                      if (passive.unshieldedMultiplier !== undefined) {
                        extras.push(`无护盾伤害×${passive.unshieldedMultiplier}`)
                      }
                      const suffix = extras.length > 0 ? `（${extras.join("；")}）` : ""
                      return (
                        <li key={passive.id} className="battle-buff-item">
                          <div className="battle-buff-title">
                            <strong>{passive.name}</strong>
                            <span className={`elem-badge elem-${passive.element}`}>{passive.element}属性</span>
                          </div>
                          <p>
                            对手每次行动承受 {fmt(passive.fixedDamage)} 点固定{passive.element}属性伤害{suffix}
                          </p>
                        </li>
                      )
                    }
                    case "on_self_action": {
                      const summaryParts: string[] = []
                      if (passive.description) {
                        summaryParts.push(passive.description)
                      } else {
                        const conds: string[] = []
                        if (passive.hpBelowRatio !== undefined) {
                          conds.push(`气血≤${Math.round(passive.hpBelowRatio * 100)}%`)
                        }
                        if (passive.everyActions !== undefined && passive.everyActions > 1) {
                          conds.push(`每${passive.everyActions}次行动`)
                        } else if (conds.length === 0) {
                          conds.push("每次自身行动")
                        }
                        if (passive.maxTriggers !== undefined) {
                          conds.push(`限${passive.maxTriggers}次`)
                        }
                        const effects: string[] = []
                        if (passive.selfHealRatio !== undefined && passive.selfHealRatio > 0) {
                          effects.push(`回春${Math.round(passive.selfHealRatio * 100)}%气血`)
                        }
                        if (passive.selfShield) {
                          effects.push("展开护盾")
                        }
                        if (passive.selfBuff) {
                          effects.push(`获得「${passive.selfBuff.name}」`)
                        }
                        summaryParts.push(`${conds.join("，")}：${effects.length > 0 ? effects.join("、") : "触发被动"}`)
                      }
                      return (
                        <li key={passive.id} className="battle-buff-item">
                          <div className="battle-buff-title">
                            <strong>{passive.name}</strong>
                            <span className="meta-chip">
                              {passive.hpBelowRatio !== undefined ? "阶段觉醒" : "自身被动"}
                            </span>
                          </div>
                          <p>{summaryParts.join("；")}</p>
                        </li>
                      )
                    }
                  }
                })}
              </ul>
            </div>
          ) : null}
        </>
      ) : (
        <p className="muted">暂无该回合数值快照</p>
      )}
    </aside>
  )
}

/** 详细战报与实时推演弹窗：左右头像与回合实时数值面板 + 中间按回合单行战报。 */
export function BattleReportModal({ view, session }: { readonly view: SessionView; readonly session: GameSession }) {
  const active = view.snapshot?.battle
  const report = active?.report ?? view.lastBattle
  const isPlaying = !!active?.report
  const [manualTurn, setManualTurn] = useState<number | null>(null)

  useEffect(() => {
    setManualTurn(null)
  }, [report])

  const visible = report ? (isPlaying ? active.visible : report.facts.length) : 0
  const turns = useMemo(
    () => (report ? buildBattleTurns(report, visible) : []),
    [report, visible],
  )
  const latestTurn = turns[turns.length - 1] ?? null
  const selectedTurn = (manualTurn !== null ? turns.find((t) => t.turn === manualTurn) : null) ?? latestTurn
  const selectedIndex = selectedTurn ? turns.findIndex((t) => t.turn === selectedTurn.turn) : -1
  const prevTurn = selectedIndex > 0 ? turns[selectedIndex - 1] ?? null : null
  const nextTurn = selectedIndex >= 0 && selectedIndex < turns.length - 1 ? turns[selectedIndex + 1] ?? null : null

  useEffect(() => {
    if (!view.battleModalOpen || !report) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement
        && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
      ) {
        return
      }
      if (event.key === "ArrowLeft") {
        if (prevTurn) {
          event.preventDefault()
          setManualTurn(prevTurn.turn)
          session.touchBattleModal()
        }
        return
      }
      if (event.key === "ArrowRight") {
        if (nextTurn) {
          event.preventDefault()
          setManualTurn(nextTurn.turn)
          session.touchBattleModal()
        }
        return
      }
      if (isPlaying) {
        if ((event.key === " " || event.code === "Space") && report && visible < report.facts.length) {
          event.preventDefault()
          session.showAllBattle()
        }
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        session.closeBattleModal()
      } else {
        session.touchBattleModal()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [view.battleModalOpen, report, isPlaying, visible, prevTurn, nextTurn, session])

  if (!view.battleModalOpen || !report) return null

  const names = getParticipantNames(report)
  const lootText = isPlaying ? null : getMatchingLootText(report, view)
  const autoCloseSeconds = Math.round(REPORT_PLAYBACK.autoCloseMilliseconds / 1000)

  const selectedSnapshot = selectedTurn?.snapshot ?? null
  const prevSnapshot = selectedIndex > 0 ? (turns[selectedIndex - 1]?.snapshot ?? null) : null
  const openingSnapshot = turns[0]?.snapshot ?? null
  const distanceMax = selectedSnapshot?.distanceMax ?? BATTLE_CONFIG.distance
  const selectedLabel = selectedTurn ? selectedTurn.label : "等待开始"

  const selectTurn = (turn: number) => {
    setManualTurn(turn)
    session.touchBattleModal()
  }

  return (
    <div
      className="battle-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isPlaying) session.closeBattleModal()
      }}
    >
      <section
        className="panel battle-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="battle-modal-title"
        onPointerDown={() => session.touchBattleModal()}
        onWheel={() => session.touchBattleModal()}
        onTouchStart={() => session.touchBattleModal()}
        onKeyDown={() => session.touchBattleModal()}
      >
        <div className="log-header battle-modal-header">
          <div>
            <p className="eyebrow">
              {isPlaying ? "战斗推演中 · 事件暂停推进" : "推演完毕 · 点击任意回合查看该回合双方数值"}
            </p>
            <h2 id="battle-modal-title">{isPlaying ? "战斗推演" : "详细战报"}</h2>
          </div>
          <div className="battle-modal-header-right">
            {manualTurn !== null && latestTurn && manualTurn !== latestTurn.turn ? (
              <button
                type="button"
                className="ghost-button compact-button"
                onClick={() => {
                  setManualTurn(null)
                  session.touchBattleModal()
                }}
              >
                回到最新
              </button>
            ) : null}
            <span className={`battle-summary-badge ${isPlaying ? "is-playing" : `outcome-${report.outcome}`}`}>
              {isPlaying ? `${visible}/${report.facts.length} 步` : OUTCOME_LABELS[report.outcome]}
            </span>
          </div>
        </div>

        <div className="battle-stage-grid">
          <FighterStatsPanel
            side="player"
            fallbackName={names.player}
            fighter={selectedSnapshot?.player ?? null}
            prevFighter={prevSnapshot?.player ?? null}
            baseFighter={openingSnapshot?.player ?? null}
            distanceMax={distanceMax}
            isActing={selectedSnapshot?.actorId === (selectedSnapshot?.player.id ?? "player")}
            selectedLabel={selectedLabel}
          />

          <div className="battle-center-pane">
            <div className="battle-modal-match">
              <span><strong>{names.player}</strong> 对阵 <strong>{names.enemy}</strong></span>
              <div className="battle-turn-stepper" aria-label="切换查看回合">
                <button
                  type="button"
                  className="ghost-button compact-button"
                  disabled={!prevTurn}
                  onClick={() => prevTurn && selectTurn(prevTurn.turn)}
                >
                  <kbd className="kbd-hint" aria-hidden="true">←</kbd> 上一回合
                </button>
                <span className="muted">当前：{selectedLabel}（{visible}/{report.facts.length}）</span>
                <button
                  type="button"
                  className="ghost-button compact-button"
                  disabled={!nextTurn}
                  onClick={() => nextTurn && selectTurn(nextTurn.turn)}
                >
                  下一回合 <kbd className="kbd-hint" aria-hidden="true">→</kbd>
                </button>
              </div>
            </div>

            <ol
              className="battle-facts battle-modal-facts"
              aria-label="战斗推演过程"
              onScroll={() => session.touchBattleModal()}
            >
              {turns.map((item) => {
                const isSelected = selectedTurn?.turn === item.turn
                return (
                  <li
                    key={item.turn}
                    data-turn={item.turn}
                    aria-current={isSelected ? "step" : undefined}
                    className={`battle-turn-row side-${item.actorSide} ${isSelected ? "is-selected" : ""}`}
                    onClick={() => selectTurn(item.turn)}
                  >
                    <button
                      type="button"
                      className="battle-turn-button"
                      aria-pressed={isSelected}
                      onClick={(event) => {
                        event.stopPropagation()
                        selectTurn(item.turn)
                      }}
                    >
                      <span className="battle-turn-badge">{item.label}</span>
                      <span className="battle-turn-content">
                        <span className="battle-turn-summary" title={item.summary}>{item.summary}</span>
                        {item.detail ? (
                          <span className="battle-turn-detail" title={item.detail}>{item.detail}</span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>

            {visible >= report.facts.length ? (
              <div className={`battle-modal-result outcome-${report.outcome}`}>
                <p>
                  战果：<strong>{{ victory: "获胜", defeat: "战败", draw: "平局，结束遭遇" }[report.outcome]}</strong>，共 {report.actions} 次行动
                </p>
                <p className="item-meta">
                  {names.player}剩余：气血 {fmt(report.player.hp)} · 真气 {fmt(report.player.qi)}
                  {" ｜ "}
                  {names.enemy}剩余：气血 {fmt(report.enemy.hp)} · 真气 {fmt(report.enemy.qi)}
                </p>
                {lootText ? <p className="item-meta">{lootText}</p> : null}
              </div>
            ) : null}
          </div>

          <FighterStatsPanel
            side="enemy"
            fallbackName={names.enemy}
            fighter={selectedSnapshot?.enemy ?? null}
            prevFighter={prevSnapshot?.enemy ?? null}
            baseFighter={openingSnapshot?.enemy ?? null}
            distanceMax={distanceMax}
            isActing={selectedSnapshot?.actorId === selectedSnapshot?.enemy.id}
            selectedLabel={selectedLabel}
          />
        </div>

        <div className="battle-modal-actions">
          {!isPlaying ? (
            <span className="muted battle-autoclose-hint">
              无操作 {autoCloseSeconds} 秒后自动关闭
            </span>
          ) : null}
          {isPlaying && visible < report.facts.length ? (
            <button type="button" className="ghost-button compact-button" onClick={() => session.showAllBattle()}>
              显示全部 <kbd className="kbd-hint" aria-hidden="true">Space</kbd>
            </button>
          ) : null}
          <button
            type="button"
            className="primary-button compact-button"
            disabled={isPlaying}
            onClick={() => session.closeBattleModal()}
          >
            {isPlaying ? "推演中…" : "关闭战报"}
          </button>
        </div>
      </section>
    </div>
  )
}
