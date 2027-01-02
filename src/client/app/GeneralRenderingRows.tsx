import type { RenderingSettings } from "#shared/settings/rendering.ts"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { useRenderingFlag } from "#client/stores/appSettingsStore.ts"
import { PendingSegmentedControl } from "#client/app/PendingSegmentedControl.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useAppSettingsWriter } from "#client/app/useAppSettingsWriter.ts"

const OPTIONS = [
  { value: "off" as const, label: "Off" },
  { value: "on" as const, label: "On" },
]

const FLAGS: { flag: keyof RenderingSettings; title: string; description: string }[] = [
  {
    flag: "holdHiddenLiveText",
    title: "Pause live text in hidden tabs",
    description: "Experimental. A session tab you are not looking at stops drawing its reply and catches up when you open it, so several sessions can stream with less processor time.",
  },
  {
    flag: "highlightInWorker",
    title: "Color code in the background",
    description: "Experimental. Code blocks get their colors on a separate thread, so long code in a streaming reply does not hold up scrolling and typing.",
  },
  {
    flag: "terminalWebgl",
    title: "Draw terminals with the graphics card",
    description: "Experimental. The terminal you are looking at is drawn with WebGL, so heavy output and scrolling take less processor time. It uses more graphics memory.",
  },
]

type RenderingRowsState = Pick<KannaState, "handleWriteAppSettings">

function RenderingRow({ state, flag, title, description }: { state: RenderingRowsState } & (typeof FLAGS)[number]) {
  const { writeAsync } = useAppSettingsWriter(state)
  const isOn = useRenderingFlag(flag)
  return (
    <SettingsRow title={title} description={description}>
      <PendingSegmentedControl
        pendingKey={`settings.rendering.${flag}`}
        value={isOn ? "on" : "off"}
        onValueChange={async (next) => {
          await writeAsync({ rendering: { [flag]: next === "on" } })
        }}
        options={OPTIONS}
        size="sm"
      />
    </SettingsRow>
  )
}

export function GeneralRenderingRows({ state }: { state: RenderingRowsState }) {
  return FLAGS.map((row) => <RenderingRow key={row.flag} state={state} {...row} />)
}
