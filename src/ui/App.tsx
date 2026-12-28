import { useEffect, useState } from "react"
import { GameSession } from "./session/GameSession.ts"
import type { GameSessionDeps } from "./session/GameSession.ts"
import { useSessionView } from "./session/useGameSession.ts"
import { StartScreen } from "./components/StartScreen.tsx"
import { GameScreen } from "./components/GameScreen.tsx"

/**
 * 应用入口组件。会话在组件状态初始化时创建（构造无副作用，StrictMode 安全）；
 * Runtime 只由用户动作（开始新人生）触发创建，卸载时统一 dispose。
 */
export function App(props: { readonly sessionDeps?: GameSessionDeps }) {
  const [session] = useState(() => new GameSession(props.sessionDeps))
  const view = useSessionView(session)

  useEffect(() => () => session.dispose(), [session])

  if (view.phase === "start") {
    return (
      <StartScreen
        onStart={(seed, characterName) => session.start(seed, characterName)}
        onResume={() => session.resume()}
        rollSeed={() => session.rollSeed()}
        rollName={() => session.rollName()}
        hasSave={view.hasSave}
        saveSummary={view.saveSummary}
        rebirthReason={view.rebirthReason}
        rebirthRevision={view.rebirthRevision}
        error={view.error}
      />
    )
  }
  return <GameScreen session={session} view={view} />
}
