/** One dictionary section: a method name and the sentence that calls it. */
export type Entry = {
  /** The section heading as written: the sticking point, then the name. */
  heading: string
  name: string
  /** Known alternative names in the entry's Aliases line. */
  aliases?: string[]
  /** The sticking point before `：` in the heading (`缩小排查范围`); absent when the heading has none. */
  trigger?: string
  /** The entry's 方法内核 line; absent when it has none. */
  core?: string
  /** The entry's own call sentence; the name when the entry has none. */
  call: string
}

/**
 * A cue shown above the prompt. `listed` is decided by the program, never the model.
 * `level`: the model's band, `needed` (the next step likely goes wrong without it) or `useful` (clearly better with it).
 * `here`: the model's line on what the method gives for the matter at hand; `trigger` is what the row draws before
 * the name, that line for a word the person has not yet typed unprompted, nothing for one they have.
 * `core`: one sentence on what the method does, drawn under a word not yet familiar once the row is opened:
 * the entry's own 方法内核, or the model's sentence for a name that has no entry.
 * `example`: a call sentence shown after a press, to write from: the entry's 一句调用, or the model's for a name with no entry.
 * `starter`: unlisted, but in the starter dictionary, its source checked; adopting it adds the entry.
 * `adopted`: pressed this turn; the cue stays in the row, marked.
 */
export type Cue = {
  name: string
  example?: string
  listed: boolean
  level: Level
  here: string
  trigger?: string
  core?: string
  starter?: boolean
  /** Fingerprints of the personal file and the specific starter section shown. */
  offer?: { target: string; section: string }
  adopted?: boolean
}

export type Level = 'needed' | 'useful'

/** Why the band asks for setup instead of showing cues: the dictionary cannot be read. */
export type Setup = 'unreadable'

/** The row's place in the turn cycle: before any answer, a turn running, matching its answer, matched. */
export type Phase = 'waiting' | 'running' | 'matching' | 'done' | 'failed' | 'old'

declare module 'claude-code' {
  interface PluginState {
    cantrip: { cues: Cue[]; setup: Setup | null; dismissed: boolean; phase: Phase; passed: string[]; said: string[]; expanded: boolean; point: number; drawnAt: number; asked: number; opened: boolean; settingsOpen: 'auto' | 'zh' | 'en' | false }
  }
}
