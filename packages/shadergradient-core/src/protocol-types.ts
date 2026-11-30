export type Dispose = () => void

export interface GradientError {
  code:
    | 'missing-context'
    | 'duplicate-managed'
    | 'duplicate-producer'
    | 'unsupported-webgl'
    | 'unsupported-renderer'
    | 'renderer'
    | 'context-lost'
    | 'environment'
    | 'copy'
    | 'source-disposed'
  message: string
  cause?: unknown
}
