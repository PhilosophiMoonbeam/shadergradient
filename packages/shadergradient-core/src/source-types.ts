import type { Dispose, GradientError } from './protocol-types'

export type SourceState = Readonly<
  | {
      status: 'absent' | 'loading' | 'ready' | 'disposed'
      generation: number
      error?: never
    }
  | { status: 'error'; generation: number; error: GradientError }
>

export interface SourceDemand {
  readonly visibleViews: number
  readonly pendingFrames: number
}

export interface ProducerToken {
  readonly generation: number
  readonly identity: symbol
}

/** Minimal raster dimensions; the protocol requires no drawing or platform APIs. */
export interface SourceCanvas {
  readonly width: number
  readonly height: number
}

/** Borrowed synchronously during publication; neither record nor canvas is retained. */
export interface CompletedFrame<Canvas extends SourceCanvas = SourceCanvas> {
  readonly canvas: Canvas
  readonly width: number
  readonly height: number
  readonly sequence: number
}

export interface FrameLease {
  release: Dispose
}

export interface SourceViewLease {
  setVisible(visible: boolean): void
  release: Dispose
}

export interface SourceProducer {
  invalidate(): void
  onDemandChange(demand: SourceDemand): void
}

export interface GradientSourceHandle<
  Canvas extends SourceCanvas = SourceCanvas
> {
  readonly state: SourceState
  readonly demand: SourceDemand
  subscribe(listener: (state: SourceState) => void): Dispose
  subscribeDemand(listener: (demand: SourceDemand) => void): Dispose
  subscribeFrames(
    listener: (frame: CompletedFrame<Canvas>, token: ProducerToken) => void
  ): Dispose
  resetProducer(token: ProducerToken): ProducerToken | undefined
  attachProducer(producer: SourceProducer): ProducerToken
  setProducerState(
    token: ProducerToken,
    state: { status: 'loading' } | { status: 'error'; error: GradientError }
  ): boolean
  publishFrame(token: ProducerToken, frame: CompletedFrame<Canvas>): boolean
  detachProducer(token: ProducerToken): void
  attachView(visible: boolean): SourceViewLease
  requestFrame(): FrameLease
  dispose(): void
}

export interface GradientSourceOptions {
  label?: string
}
