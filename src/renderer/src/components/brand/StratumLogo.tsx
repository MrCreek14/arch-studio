import React from 'react'

interface StratumLogoProps {
  size?: number
  className?: string
}

/**
 * 层构 Stratum 官方矢量标志（方案 A：等轴测三层棱片）
 * 严格遵循单色中性灰 + #2563EB 克制主色，禁止发光与重渐变
 */
export function StratumLogo({ size = 24, className = '' }: StratumLogoProps): React.JSX.Element {
  const strokeWidth = size <= 20 ? 2.6 : 2.1

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="层构 Stratum Logo"
    >
      {/* 底层：物理基础层（浅灰填充 + 沉稳灰描边） */}
      <path
        d="M32 34L54 45L32 56L10 45L32 34Z"
        fill="#E2E8F0"
        stroke="#64748B"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      {/* 下段中轴 */}
      <line
        x1="32"
        y1="45"
        x2="32"
        y2="32"
        stroke="#94A3B8"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />

      {/* 中层：网络与中间件层（纯白平面 + 深石板灰描边） */}
      <path
        d="M32 21L54 32L32 43L10 32L32 21Z"
        fill="#FFFFFF"
        stroke="#0F172A"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      {/* 上段中轴 */}
      <line
        x1="32"
        y1="32"
        x2="32"
        y2="19"
        stroke="#2563EB"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />

      {/* 顶层：应用与代码升维层（极淡蓝底 + 科技蓝主描边） */}
      <path
        d="M32 8L54 19L32 30L10 19L32 8Z"
        fill="#EFF6FF"
        stroke="#2563EB"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />

      {/* 核心中轴锚点（象征跨层穿透与唯一真源） */}
      <circle cx="32" cy="19" r={size <= 20 ? 3.2 : 2.8} fill="#2563EB" />
    </svg>
  )
}
