/** One dictionary section: a method name and the sentence that calls it. */
export type Entry = {
  /** The section heading as written: the sticking point, then the name. */
  heading: string
  name: string
  /** The sticking point before `：` in the heading (`缩小排查范围`); absent when the heading has none. */
  trigger?: string
  /** The entry's 方法内核 line; absent when it has none. */
  core?: string
  /** The entry's own call sentence; the name when the entry has none. */
  call: string
}

/**
 * A cue shown above the prompt. `listed` is decided by the program, never the model;
 * `score` is the model's own 0–100 estimate of how well the name fits the next turn.
 */
export type Cue = { name: string; call: string; listed: boolean; score: number; trigger?: string }

/** Why the band asks for setup instead of showing cues: no dictionary set, or one that cannot be read. */
export type Setup = 'missing' | 'unreadable'

/** The row's place in the turn cycle: before any answer, a turn running, matching its answer, matched, a cue adopted. */
export type Phase = 'waiting' | 'running' | 'matching' | 'done' | 'adopted'

declare module 'claude-code' {
  interface PluginState {
    cantrip: { cues: Cue[]; setup: Setup | null; dismissed: boolean; phase: Phase }
  }
}
