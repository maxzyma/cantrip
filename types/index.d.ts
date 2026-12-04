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
 * `starter`: unlisted, but in the starter dictionary, its source checked; adopting it adds the entry.
 * `adopted`: pressed this turn; the cue stays in the row, marked.
 */
export type Cue = { name: string; call: string; listed: boolean; score: number; trigger?: string; starter?: boolean; adopted?: boolean }

/** Why the band asks for setup instead of showing cues: the dictionary cannot be read. */
export type Setup = 'unreadable'

/** The row's place in the turn cycle: before any answer, a turn running, matching its answer, matched. */
export type Phase = 'waiting' | 'running' | 'matching' | 'done'

declare module 'claude-code' {
  interface PluginState {
    cantrip: { cues: Cue[]; setup: Setup | null; dismissed: boolean; phase: Phase; settingsOpen: 'auto' | 'zh' | 'en' | false }
  }
}
