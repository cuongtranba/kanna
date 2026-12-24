export interface LatestWins<Input> {
  submit(key: string, input: Input): void
  release(key: string): void
}

interface Lane<Input> {
  next: Input | null
  running: boolean
}

export function createLatestWins<Input extends {}, Output>(
  run: (input: Input) => Promise<Output>,
  deliver: (key: string, input: Input, output: Output) => void,
): LatestWins<Input> {
  const lanes = new Map<string, Lane<Input>>()

  const pump = (key: string, lane: Lane<Input>) => {
    const input = lane.next
    if (lane.running || input === null) return
    lane.next = null
    lane.running = true
    const settle = () => {
      lane.running = false
      pump(key, lane)
    }
    run(input).then((output) => {
      if (lanes.get(key) === lane) deliver(key, input, output)
      settle()
    }, settle)
  }

  return {
    submit(key, input) {
      const lane = lanes.get(key) ?? { next: null, running: false }
      lanes.set(key, lane)
      lane.next = input
      pump(key, lane)
    },
    release(key) {
      const lane = lanes.get(key)
      if (lane) lane.next = null
      lanes.delete(key)
    },
  }
}
