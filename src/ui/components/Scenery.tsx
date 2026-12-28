/** 原生矢量山水，仅作装饰，不承载游戏状态。 */
export function Scenery() {
  return (
    <svg className="scenery" viewBox="0 0 800 380" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <circle cx="594" cy="85" r="37" fill="#dedac6" opacity=".65" />
      <path d="M0 290 72 193 114 224 207 107 250 172 283 151 366 256 445 173 478 201 565 133 647 222 713 166 800 263V380H0Z" fill="#d8dfd6" />
      <path d="m0 314 84-69 64 29 127-108 38 57 40-23 125 110 87-88 52 45 81-65 102 87v91H0Z" fill="#b9cabc" opacity=".7" />
      <path d="m0 347 113-51 73 19 119-56 122 83 113-40 67 12 107-49 86 48v67H0Z" fill="#8eaa99" opacity=".6" />
      <path d="M0 358c148-33 215-14 330 1s273-48 470-17v38H0Z" fill="#52796b" opacity=".35" />
      <path d="M421 287c-25 24 3 32 28 39s-30 11-45 19 69 7 99 35" fill="none" stroke="#f5f6ed" strokeWidth="5" opacity=".65" />
      <g fill="none" stroke="#647c6d" strokeWidth="1.5" strokeLinecap="round" opacity=".65">
        <path d="m499 103 7-2 5 4m15-20 6-2 5 3m-47 5 6-1 4 3" />
      </g>
    </svg>
  )
}

export type IconName = "mountain" | "person" | "world" | "book" | "arrow" | "lotus" | "bag" | "hammer" | "sect" | "sanctuary" | "pagoda"

export function Icon({ name }: { readonly name: IconName }) {
  const paths: Record<IconName, string> = {
    bag: "M7 7V5a5 5 0 0 1 10 0v2M5 7h14l2 14H3L5 7Zm3 4h8",
    mountain: "M2 19 9 5l4 8 3-5 6 11H2Zm4-8 3 2 2-2",
    person: "M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21v-2a8 8 0 0 1 16 0v2",
    world: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18",
    book: "M12 5C8 2 4 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-2-1-6-2-10 1Zm0 0v16",
    arrow: "M4 12h16m-6-6 6 6-6 6",
    lotus: "M12 21C5 17 5 9 12 3c7 6 7 14 0 18Zm0 0C4 22 1 16 2 10c4 0 7 2 10 6m0 5c8 1 11-5 10-11-4 0-7 2-10 6",
    hammer: "m14 4 6 6-3 3-6-6 3-3ZM11 7 4 14l3 3 7-7M3 20h10",
    sect: "M3 10h18M5 10V7l7-4 7 4v3M6 10v9m6-9v9m6-9v9M3 19h18",
    sanctuary: "M4 20h16M6 20v-7l6-5 6 5v7M9 20v-4h6v4M12 3l1.5 2.5h-3L12 3Z",
    pagoda: "M12 2v3M8 7h8M9 7l-1 4h8l-1-4M6 11h12M8 11l-1 5h10l-1-5M5 16h14M7 16v4h10v-4M4 20h16",
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}
