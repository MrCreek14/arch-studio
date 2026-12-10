import { useCallback, useEffect, useRef, useState } from 'react'

interface SplashScreenProps {
  onComplete: () => void
}

export function SplashScreen({ onComplete }: SplashScreenProps): React.JSX.Element {
  const [exiting, setExiting] = useState(false)
  const onCompleteRef = useRef(onComplete)
  const finishedRef = useRef(false)
  const timersRef = useRef<number[]>([])

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  const finishSplash = useCallback(() => {
    if (finishedRef.current) return
    finishedRef.current = true
    for (const timer of timersRef.current) {
      window.clearTimeout(timer)
    }
    timersRef.current = []
    setExiting(true)
    const doneTimer = window.setTimeout(() => {
      onCompleteRef.current()
    }, 180)
    timersRef.current.push(doneTimer)
  }, [])

  useEffect(() => {
    const exitStartTimer = window.setTimeout(() => {
      setExiting(true)
    }, 2950)
    const doneTimer = window.setTimeout(() => {
      if (finishedRef.current) return
      finishedRef.current = true
      onCompleteRef.current()
    }, 3300)
    timersRef.current = [exitStartTimer, doneTimer]

    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.key === 'Meta' ||
        event.key === 'Control' ||
        event.key === 'Alt' ||
        event.key === 'Shift'
      ) {
        return
      }
      finishSplash()
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      for (const timer of timersRef.current) {
        window.clearTimeout(timer)
      }
      timersRef.current = []
    }
  }, [finishSplash])

  return (
    <div
      role="status"
      aria-label="层构 Stratum 正在加载"
      onClick={finishSplash}
      className={`fixed inset-0 z-[100] flex cursor-pointer select-none flex-col items-center justify-center bg-[#F8FAFC] transition-[opacity,transform] duration-300 ease-out ${
        exiting ? 'scale-[1.015] opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      <div className="relative flex flex-col items-center">
        <svg
          width="176"
          height="176"
          viewBox="0 0 176 176"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* 0.00s - 0.55s: 空间标定十字线与 4 个微缩工程角标 */}
          <g className="stratum-splash-grid" stroke="#CBD5E1" strokeWidth="1">
            <line x1="88" y1="16" x2="88" y2="160" strokeDasharray="2 3" />
            <line x1="16" y1="88" x2="160" y2="88" strokeDasharray="2 3" />
            <path d="M24 34V24H34" strokeWidth="1.25" strokeLinecap="square" />
            <path d="M142 24H152V34" strokeWidth="1.25" strokeLinecap="square" />
            <path d="M24 142V152H34" strokeWidth="1.25" strokeLinecap="square" />
            <path d="M142 152H152V142" strokeWidth="1.25" strokeLinecap="square" />
          </g>

          {/* 将 64×64 标准等轴测三层棱片等比放大居中至画布 */}
          <g transform="translate(24, 24) scale(2)">
            {/* 0.55s - 1.25s: 底层一笔成图 + 浅灰填色 */}
            <path
              d="M32 34L54 45L32 56L10 45L32 34Z"
              pathLength={100}
              fill="#E2E8F0"
              stroke="#64748B"
              strokeWidth="2.1"
              strokeLinejoin="round"
              className="stratum-splash-base"
            />

            {/* 2.05s - 2.55s: 下段中轴 */}
            <line
              x1="32"
              y1="45"
              x2="32"
              y2="32"
              pathLength={100}
              stroke="#94A3B8"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="stratum-splash-axis"
            />

            {/* 1.25s - 2.05s: 中层升维 */}
            <g className="stratum-splash-mid">
              <path
                d="M32 21L54 32L32 43L10 32L32 21Z"
                fill="#FFFFFF"
                stroke="#0F172A"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
            </g>

            {/* 2.05s - 2.55s: 上段中轴 */}
            <line
              x1="32"
              y1="32"
              x2="32"
              y2="19"
              pathLength={100}
              stroke="#2563EB"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="stratum-splash-axis"
            />

            {/* 1.25s - 2.05s: 顶层错落升维 */}
            <g className="stratum-splash-top">
              <path
                d="M32 8L54 19L32 30L10 19L32 8Z"
                fill="#EFF6FF"
                stroke="#2563EB"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
            </g>

            {/* 2.05s - 2.55s: 顶层核心锚点点亮 */}
            <circle cx="32" cy="19" r="2.8" fill="#2563EB" className="stratum-splash-anchor" />
          </g>
        </svg>

        <div className="mt-2 flex flex-col items-center text-center">
          <div className="stratum-splash-wordmark pl-[0.14em] text-[24px] font-semibold text-[#0F172A]">
            层构
          </div>
          <div className="stratum-splash-subtitle mt-1.5 font-mono text-[11px] font-medium tracking-[0.18em] text-[#64748B]">
            STRATUM · 全栈系统架构与演播平台
          </div>
          <div className="mt-5 text-[11px] text-[#94A3B8]">点击任意处或按任意键立即进入</div>
        </div>
      </div>
    </div>
  )
}
