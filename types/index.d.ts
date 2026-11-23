/** One dictionary section: a method name and the sentence that calls it. */
export type Entry = {
  /** The section heading as written: the sticking point, then the name. */
  heading: string
  name: string
  /** The entry's own call sentence; the name when the entry has none. */
  call: string
}

/** A cue shown above the prompt. `listed` is decided by the program, never the model. */
export type Cue = { name: string; call: string; listed: boolean }

declare module 'claude-code' {
  interface PluginState {
    cantrip: { cues: Cue[] }
  }
}
