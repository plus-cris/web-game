import { useId, useState } from "react"
import type { Bazi } from "../../modules/character/index.ts"
import { describeBazi, formatBazi } from "../../app/presentation.ts"

/** 八字展开态仅属于界面，四柱及派生信息均从只读资料投影。 */
export function BaziDetails({ bazi }: { readonly bazi: Bazi }) {
  const [expanded, setExpanded] = useState(false)
  const detailsId = useId()
  const columns = describeBazi(bazi)

  return (
    <div className="bazi-disclosure">
      <button
        type="button"
        className="bazi-toggle"
        aria-label="八字详情"
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={() => setExpanded((previous) => !previous)}
      >
        <span className="bazi-toggle-heading"><span>八字</span><span className="bazi-toggle-hint">{expanded ? "收起" : "展开"}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></span></span>
        <span className="bazi-pillars">{formatBazi(bazi).map((pillar) => <span key={pillar}>{pillar}</span>)}</span>
      </button>
      <div id={detailsId} hidden={!expanded} className="bazi-content">
        <table className="bazi-table" aria-label="八字四柱详情">
          <thead><tr><th scope="col"><span className="sr-only">项目</span></th>{columns.map((column) => <th scope="col" key={column.key}>{column.label}</th>)}</tr></thead>
          <tbody>
            <tr className="bazi-relations"><th scope="row">干神</th>{columns.map((column) => <td key={column.key} data-element={column.key === "day" ? undefined : column.stemElement}>{column.relation}</td>)}</tr>
            <tr className="bazi-characters"><th scope="row">天干</th>{columns.map((column) => <td key={column.key} data-element={column.stemElement}><span>{column.stem}</span><small>{column.stemElement}</small></td>)}</tr>
            <tr className="bazi-characters"><th scope="row">地支</th>{columns.map((column) => <td key={column.key} data-element={column.branchElement}><span>{column.branch}</span><small>{column.branchElement}</small></td>)}</tr>
          </tbody>
        </table>
        <p className="bazi-note">以日干为日主，观四柱五行。</p>
      </div>
    </div>
  )
}
