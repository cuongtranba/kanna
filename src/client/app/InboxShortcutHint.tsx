import type { ReactElement } from "react"
import type { KeybindingAction } from "#shared/app-settings-types.ts"
import { Kbd, KbdGroup } from "#client/components/ui/kbd.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { useInboxShortcutKeys } from "#client/app/useInboxShortcutKeys.ts"

interface Props {
  label: string
  action: KeybindingAction
  children: ReactElement
}

export function InboxShortcutHint({ label, action, children }: Props) {
  const keys = useInboxShortcutKeys(action)
  const content = (
    <span className="inline-flex items-center gap-2">
      {label}
      {keys.length === 0 ? null : (
        <KbdGroup>
          {keys.map((key) => (
            <Kbd key={key}>{key}</Kbd>
          ))}
        </KbdGroup>
      )}
    </span>
  )
  return <HoverHint label={content} side="bottom">{children}</HoverHint>
}
