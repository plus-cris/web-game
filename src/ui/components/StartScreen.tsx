import { useEffect, useMemo, useRef, useState } from "react"
import type { FormEvent } from "react"
import { previewGameSetup } from "../../app/generateGameSetup.ts"
import {
  AFFINITY_LABELS,
  AFFINITY_ORDER,
  ATTRIBUTE_LABELS,
  ATTRIBUTE_ORDER,
  describeBazi,
  formatMainRoot,
  formatTalent,
} from "../../app/presentation.ts"
import {
  ELEMENT_BOOST_STAT,
  ELEMENT_RESIST_STAT,
  deriveAffinityElementModifiers,
} from "../../modules/battle/index.ts"
import type { BattleElement } from "../../modules/battle/index.ts"
import type { Affinity } from "../../modules/character/index.ts"
import { queryCharacterNamePool } from "../../modules/rebirth/index.ts"
import { queryWorldTables } from "../../modules/world/index.ts"
import { parseSeed } from "../session/GameSession.ts"
import type { LocalSaveSummary } from "../session/localSave.ts"
import { BaziDetails } from "./BaziDetails.tsx"
import { Scenery } from "./Scenery.tsx"

const ATTRIBUTE_HINTS = {
  constitution: "决定先天寿元基数与体魄检定",
  intelligence: "影响悟性顿悟与古籍研习",
  willpower: "影响道心稳固与心魔抗性",
  charisma: "影响同道结缘与机缘交易",
  luck: "影响奇遇机缘与秘宝感应",
} as const

const AFFINITY_TO_ELEMENT: Readonly<Record<keyof Affinity, BattleElement>> = {
  wood: "木",
  fire: "火",
  earth: "土",
  metal: "金",
  water: "水",
}

const formatSignedPct = (bps: number): string => {
  const pct = bps / 100
  const text = Number.isInteger(pct) ? String(pct) : pct.toFixed(1).replace(/\.0$/, "")
  return bps >= 0 ? `+${text}%` : `${text}%`
}

const formatSignedInt = (value: number): string => (value >= 0 ? `+${value}` : String(value))

function signedValueClass(value: number): string | undefined {
  if (value > 0) return "stat-val-pos"
  if (value < 0) return "stat-val-neg"
  return undefined
}

export interface StartScreenProps {
  readonly onStart: (seed: number, characterName: string) => void
  readonly onResume: () => void
  readonly rollSeed: () => number
  readonly rollName: () => string
  readonly hasSave: boolean
  readonly saveSummary: LocalSaveSummary | null
  readonly rebirthReason: "initial" | "reincarnate"
  readonly rebirthRevision: number
  readonly error: string | null
}

/** 投胎转世页：真随机种子与修仙姓名（支持自由修改），实时预览世界参数、角色命格与先天五维。 */
export function StartScreen(props: StartScreenProps) {
  const { onStart, onResume, rollSeed, rollName, hasSave, saveSummary, rebirthReason, rebirthRevision, error } = props
  const nameMaxLength = queryCharacterNamePool().maxLength
  const worldTables = useMemo(() => queryWorldTables(), [])

  const [seedText, setSeedText] = useState(() => String(rollSeed()))
  const [nameText, setNameText] = useState(() => rollName())
  const [seedInvalid, setSeedInvalid] = useState(false)
  const [nameInvalid, setNameInvalid] = useState(false)
  const lastRevisionRef = useRef(rebirthRevision)

  // 仅在同一挂载实例内 rebirthRevision 变化时重掷；重新挂载已由 useState 初始值完成一次真随机抽取。
  useEffect(() => {
    if (rebirthRevision === lastRevisionRef.current) return
    lastRevisionRef.current = rebirthRevision
    setSeedText(String(rollSeed()))
    setNameText(rollName())
    setSeedInvalid(false)
    setNameInvalid(false)
  }, [rebirthRevision, rollSeed, rollName])

  const parsedSeed = useMemo(() => parseSeed(seedText), [seedText])
  const preview = useMemo(
    () => (parsedSeed !== null ? previewGameSetup(parsedSeed) : null),
    [parsedSeed],
  )
  const trimmedName = nameText.trim()
  const isNameValid = trimmedName.length >= 1 && trimmedName.length <= nameMaxLength
  const showSeedError = seedInvalid || (seedText.trim().length > 0 && parsedSeed === null)
  const showNameError = nameInvalid || (nameText.length > 0 && !isNameValid)

  const handleRerollSeed = () => {
    setSeedText(String(rollSeed()))
    setSeedInvalid(false)
  }

  const handleRerollName = () => {
    setNameText(rollName())
    setNameInvalid(false)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const seed = parseSeed(seedText)
    const finalName = nameText.trim()
    let blocked = false
    if (seed === null) {
      setSeedInvalid(true)
      blocked = true
    }
    if (finalName.length === 0 || finalName.length > nameMaxLength) {
      setNameInvalid(true)
      blocked = true
    }
    if (blocked || seed === null) return
    onStart(seed, finalName)
  }

  const showSaveCard = hasSave && rebirthReason !== "reincarnate"
  const qiInfo = preview ? worldTables.qiConcentration[preview.world.qiConcentrationId] : null
  const bgInfo = preview ? worldTables.background[preview.world.backgroundId] : null
  const affinityScale = preview
    ? Math.max(1, ...AFFINITY_ORDER.map((key) => preview.innate.affinity[key]))
    : 1
  const attributeSum = preview
    ? ATTRIBUTE_ORDER.reduce((sum, key) => sum + preview.innate.attributes[key], 0)
    : 0
  const baziColumns = useMemo(
    () => (preview ? describeBazi(preview.innate.bazi) : []),
    [preview],
  )
  const dayMasterColumn = baziColumns.find((col) => col.key === "day") ?? null
  const innateElementMap = useMemo(() => {
    const map = new Map<string, number>()
    if (!preview) return map
    for (const mod of deriveAffinityElementModifiers(preview.innate.affinity)) {
      map.set(mod.stat, mod.value)
    }
    return map
  }, [preview])

  return (
    <main className="page start-page">
      <Scenery />
      <div className="start-card rebirth-card">
        <header className="rebirth-header">
          <span className="brand-seal start-seal" aria-hidden="true">仙</span>
          <div>
            <p className="eyebrow">
              {rebirthReason === "reincarnate" ? "前尘已尽 · 再入轮回" : "一世一浮沉 · 一种一乾坤"}
            </p>
            <h1 className="game-title">修仙模拟器 · 投胎转世</h1>
            <p className="rebirth-subtitle">
              {rebirthReason === "reincarnate"
                ? "已为新一世重掷真随机命数与名讳，审视此世世界与命格后再确认启程。"
                : "命数种子由真随机生成（不消耗局内随机流），可随时重掷或手填复现；姓名可自由修改。"}
            </p>
          </div>
        </header>

        {showSaveCard ? (
          <section className="rebirth-save-banner" aria-label="本地存档">
            <div>
              <strong>发现本地存档</strong>
              {saveSummary ? (
                <p>
                  {saveSummary.characterName ? `${saveSummary.characterName} · ` : ""}
                  {saveSummary.stage}{saveSummary.phase ?? ""} · 第 {saveSummary.year} 年（{saveSummary.age} 岁）· 种子 {saveSummary.seed}
                </p>
              ) : (
                <p>可继续上次未竟的道途。</p>
              )}
            </div>
            <button type="button" className="ghost-button compact-button" onClick={onResume}>
              继续本地存档
            </button>
          </section>
        ) : null}

        <form className="rebirth-form" onSubmit={submit}>
          <section className="rebirth-controls" aria-label="姓名与命数配置">
            <div className="rebirth-field">
              <label className="field-label" htmlFor="rebirth-name-input">角色姓名</label>
              <div className="rebirth-input-row">
                <input
                  id="rebirth-name-input"
                  className="seed-input"
                  aria-label="角色姓名"
                  maxLength={nameMaxLength}
                  placeholder={`输入姓名（最多 ${nameMaxLength} 字）`}
                  aria-invalid={showNameError}
                  value={nameText}
                  onChange={(event) => {
                    setNameText(event.target.value)
                    setNameInvalid(false)
                  }}
                />
                <button type="button" className="ghost-button compact-button" onClick={handleRerollName}>
                  随机姓名
                </button>
              </div>
              {showNameError ? (
                <p className="field-error" role="alert">姓名需为 1～{nameMaxLength} 个字符</p>
              ) : null}
            </div>

            <div className="rebirth-field">
              <label className="field-label" htmlFor="rebirth-seed-input">命数种子（真随机）</label>
              <div className="rebirth-input-row">
                <input
                  id="rebirth-seed-input"
                  className="seed-input"
                  inputMode="numeric"
                  placeholder="输入整数种子，例如 314159"
                  aria-invalid={showSeedError}
                  aria-describedby={showSeedError ? "seed-error" : "seed-hint"}
                  value={seedText}
                  onChange={(event) => {
                    setSeedText(event.target.value)
                    setSeedInvalid(false)
                  }}
                />
                <button type="button" className="ghost-button compact-button" onClick={handleRerollSeed}>
                  重掷命数
                </button>
              </div>
              {showSeedError ? (
                <p className="field-error" id="seed-error" role="alert">种子需为整数（可复现同一局人生）</p>
              ) : null}
            </div>
          </section>

          {preview ? (
            <div className="rebirth-preview-grid">
              <section className="rebirth-panel" aria-label="世界参数预览">
                <div className="rebirth-panel-head">
                  <h2>世界参数</h2>
                  <span className="meta-chip">天地局势</span>
                </div>
                <dl className="fact-list rebirth-facts">
                  <div>
                    <dt>世界背景</dt>
                    <dd><strong>{preview.world.backgroundId}</strong></dd>
                  </div>
                  <div>
                    <dt>背景修正</dt>
                    <dd>{bgInfo ? `速度 ${formatSignedPct(bgInfo.speedBonusBps)} · 上限 ${formatSignedPct(bgInfo.speedCapBonusBps)}` : "—"}</dd>
                  </div>
                  <div>
                    <dt>灵气浓度</dt>
                    <dd><strong>{preview.world.qiConcentrationId}</strong></dd>
                  </div>
                  <div>
                    <dt>灵气修正</dt>
                    <dd>{qiInfo ? `速度 ${formatSignedPct(qiInfo.speedBonusBps)} · 上限 ${formatSignedPct(qiInfo.speedCapBonusBps)}` : "—"}</dd>
                  </div>
                  <div className="rebirth-highlight-row">
                    <dt>综合环境</dt>
                    <dd>
                      {qiInfo && bgInfo
                        ? `速度 ${formatSignedPct(qiInfo.speedBonusBps + bgInfo.speedBonusBps)} · 上限 ${formatSignedPct(qiInfo.speedCapBonusBps + bgInfo.speedCapBonusBps)}`
                        : "—"}
                    </dd>
                  </div>
                </dl>
                <p className="rebirth-panel-note">
                  世界参数决定本局修炼基础倍率与效率上限，也影响小境界突破鉴定分。
                </p>
              </section>

              <section className="rebirth-panel" aria-label="角色命格预览">
                <div className="rebirth-panel-head">
                  <h2>角色命格</h2>
                  <span className={preview.innate.innateTalent.rarity === "NONE" ? "status-chip" : `elem-badge elem-${preview.innate.innateTalent.element}`}>
                    {formatTalent(preview.innate.innateTalent)}
                  </span>
                </div>
                <div className="rebirth-identity">
                  <div className={`root-emblem rebirth-root-emblem elem-${preview.innate.mainRootElement}`}>{preview.innate.mainRootElement}<span>灵根</span></div>
                  <dl className="fact-list rebirth-identity-meta">
                    <div><dt>名讳</dt><dd><strong>{trimmedName || "未定名"}</strong></dd></div>
                    <div>
                      <dt>主灵根</dt>
                      <dd><span className={`elem-badge elem-${preview.innate.mainRootElement}`}>{formatMainRoot(preview.innate.mainRootElement)}</span></dd>
                    </div>
                    {dayMasterColumn ? (
                      <div>
                        <dt>八字日主</dt>
                        <dd><span className={`elem-badge elem-${dayMasterColumn.stemElement}`}>{dayMasterColumn.stem}·{dayMasterColumn.stemElement}</span></dd>
                      </div>
                    ) : null}
                    <div><dt>开局年龄</dt><dd>{preview.initialAge} 岁</dd></div>
                    <div><dt>先天寿元</dt><dd>{preview.initialLifespan.total} 年</dd></div>
                  </dl>
                </div>
                <BaziDetails bazi={preview.innate.bazi} />
                <ul className="affinity-list rebirth-affinity-list">
                  {AFFINITY_ORDER.map((key) => {
                    const elem = AFFINITY_TO_ELEMENT[key]
                    const label = AFFINITY_LABELS[key]
                    const boost = innateElementMap.get(ELEMENT_BOOST_STAT[elem]) ?? 0
                    const resist = innateElementMap.get(ELEMENT_RESIST_STAT[elem]) ?? 0
                    return (
                      <li key={key}>
                        <span className={`elem-badge elem-${elem}`}>{label}</span>
                        <span
                          className="affinity-bar"
                          role="meter"
                          aria-label={`${label}行亲和预览`}
                          aria-valuemin={0}
                          aria-valuemax={affinityScale}
                          aria-valuenow={preview.innate.affinity[key]}
                        >
                          <span
                            className={`affinity-fill affinity-${key}`}
                            style={{ width: `${Math.max(0, preview.innate.affinity[key]) / affinityScale * 100}%` }}
                          />
                        </span>
                        <span className="affinity-value">{preview.innate.affinity[key]}</span>
                        <span className="start-elem-preview" title={`先天${label}属强 ${formatSignedInt(boost)} / 属抗 ${formatSignedInt(resist)}`}>
                          强<span className={signedValueClass(boost)}>{formatSignedInt(boost)}</span>
                          <span>/</span>
                          抗<span className={signedValueClass(resist)}>{formatSignedInt(resist)}</span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </section>

              <section className="rebirth-panel" aria-label="先天五维预览">
                <div className="rebirth-panel-head">
                  <h2>先天五维</h2>
                  <span className="meta-chip">总和 {attributeSum}</span>
                </div>
                <ul className="rebirth-attr-list">
                  {ATTRIBUTE_ORDER.map((key) => {
                    const attrVal = preview.innate.attributes[key]
                    return (
                      <li key={key} className={`rebirth-attr-item${attrVal >= 8 ? " start-attr-top" : ""}`}>
                        <div>
                          <strong>{ATTRIBUTE_LABELS[key]}</strong>
                          <small>{ATTRIBUTE_HINTS[key]}</small>
                        </div>
                        <span className="rebirth-attr-value">{attrVal}</span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            </div>
          ) : (
            <div className="rebirth-preview-empty">
              <p className="muted">请输入有效整数种子，或点击「重掷命数」生成真随机命盘预览。</p>
            </div>
          )}

          {error ? <p role="alert" className="field-error">{error}</p> : null}

          <footer className="rebirth-actions">
            <p className="start-hint" id="seed-hint">
              预览与正式开局共用同一套命格与世界生成规则，确认启程后即踏入此世。
            </p>
            <button
              className="primary-button rebirth-submit-button"
              type="submit"
              disabled={parsedSeed === null || !isNameValid}
            >
              确认启程
            </button>
          </footer>
        </form>
      </div>
    </main>
  )
}
