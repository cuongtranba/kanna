
import type { SoundPort } from "#client/ports/soundPort.ts"

export const soundAdapter: SoundPort = {
  play(src: string): Promise<void> {
    const audio = new Audio(src)
    audio.preload = "auto"
    return audio.play()
  },
}
