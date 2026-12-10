/// <reference types="vite/client" />

import type { ArchAPI } from '../../shared/ipc-channels'

declare global {
  interface Window {
    archAPI: ArchAPI
  }
}

export {}
