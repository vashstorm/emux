interface RuntimeFlags {
  isElectron: boolean
  omniAvailable: boolean
}

declare global {
  interface Window {
    __EMUX_RUNTIME__?: {
      baseUrl: string
      token: string
    }
    emux?: {
      config: {
        get: () => Promise<unknown>
        update: (config: unknown) => Promise<unknown>
      }
      connections: {
        list: () => Promise<unknown>
        create: (connection: unknown) => Promise<unknown>
        get: (targetName: string) => Promise<unknown>
        update: (connection: unknown) => Promise<unknown>
        delete: (targetName: string) => Promise<unknown>
        health: (targetName: string) => Promise<unknown>
        listHealth: () => Promise<unknown>
      }
      sessions: {
        list: (targetName: string) => Promise<unknown>
        create: (targetName: string, name?: string) => Promise<unknown>
        delete: (targetName: string, session: string) => Promise<unknown>
        rename: (targetName: string, session: string, newName: string) => Promise<unknown>
        analyze: (targetName: string, session: string) => Promise<unknown>
      }
      windows: {
        list: (targetName: string, session: string) => Promise<unknown>
        create: (targetName: string, session: string, name?: string) => Promise<unknown>
        delete: (targetName: string, session: string, windowId: string) => Promise<unknown>
        rename: (targetName: string, session: string, windowId: string, newName: string) => Promise<unknown>
      }
      panes: {
        list: (targetName: string, session: string, windowId: string) => Promise<unknown>
        split: (targetName: string, session: string, windowId: string, paneId: string, direction?: string, size?: number) => Promise<unknown>
        delete: (targetName: string, session: string, windowId: string, paneId: string) => Promise<unknown>
        sendKeys: (targetName: string, session: string, windowId: string, paneId: string, keys: string[]) => Promise<unknown>
        capture: (targetName: string, session: string, windowId: string, paneId: string, maxBytes?: number) => Promise<unknown>
        clear: (targetName: string, session: string, windowId: string, paneId: string) => Promise<unknown>
      }
      projects: {
        list: () => Promise<unknown>
        create: (name: string, path: string, description?: string) => Promise<unknown>
        get: (id: string) => Promise<unknown>
        update: (id: string, name?: string, path?: string, description?: string) => Promise<unknown>
        delete: (id: string) => Promise<unknown>
        launch: (id: string) => Promise<unknown>
        syncFromTmux: (id: string) => Promise<unknown>
        generateAiHtml: (id: string) => Promise<unknown>
      }
      skills: {
        list: () => Promise<unknown>
        create: (
          id: string,
          name: string,
          enabled?: boolean,
          description?: string,
          fullPrompt?: string,
          script?: string,
        ) => Promise<unknown>
        get: (id: string) => Promise<unknown>
        update: (
          id: string,
          name?: string,
          enabled?: boolean,
          description?: string,
          fullPrompt?: string,
          script?: string,
        ) => Promise<unknown>
        delete: (id: string) => Promise<unknown>
      }
      logs: {
        errors: {
          get: () => Promise<unknown>
          clear: () => Promise<unknown>
        }
        ai: {
          get: (limit?: number, before?: string, status?: string) => Promise<unknown>
          clear: () => Promise<unknown>
          stats: (limit?: number, status?: string) => Promise<unknown>
          statsCleanup: () => Promise<unknown>
        }
      }
      voice: {
        history: (conversationId?: string, limit?: number) => Promise<unknown>
        historyClear: () => Promise<unknown>
        start: () => Promise<unknown>
        stop: () => Promise<unknown>
        sendAudioChunk: (chunk: number[]) => Promise<unknown>
        sendText: (text: string) => Promise<unknown>
        sendMessage: (message: Record<string, unknown>) => Promise<unknown>
        openMicrophoneSettings?: () => Promise<unknown>
        requestMicrophoneAccess?: () => Promise<unknown>
        onOutput: (callback: (message: unknown) => void) => void
        offOutput: (callback: (message: unknown) => void) => void
      }
      terminal: {
        attach: (targetName: string, target: string, cols?: number, rows?: number) => Promise<unknown>
        input: (sessionId: string, data: string) => Promise<unknown>
        resize: (sessionId: string, cols: number, rows: number) => Promise<unknown>
        close: (sessionId: string) => Promise<unknown>
        onOutput: (callback: (message: unknown) => void) => void
        offOutput: (callback: (message: unknown) => void) => void
      }
      app: {
        ready: () => Promise<unknown>
        quit: () => Promise<unknown>
        getVersion: () => Promise<unknown>
      }
    }
  }
}

export function getBaseUrl(): string {
  return ""
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined" || typeof sessionStorage === "undefined") {
    return null
  }
  return sessionStorage.getItem("emux-auth-token")
}

export function getRuntimeFlags(): RuntimeFlags {
  const hasEmux = typeof window !== "undefined" && Boolean(window.emux)
  const mediaDevices = typeof navigator === "undefined" ? undefined : navigator.mediaDevices

  return {
    isElectron: hasEmux,
    omniAvailable: typeof mediaDevices?.getUserMedia === "function",
  }
}

export function getWebSocketUrl(path: string, query: URLSearchParams): string {
  const baseUrl = window.location
  const protocol = baseUrl.protocol === "https:" ? "wss:" : "ws:"

  return `${protocol}//${baseUrl.host}${path}?${query.toString()}`
}

export {}
