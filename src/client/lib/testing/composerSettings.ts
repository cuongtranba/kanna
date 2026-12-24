import { buttonNamed, clickOn } from "#client/lib/testing/mountView.tsx"

function settingButtons(container: HTMLElement): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="dialog"]')].filter((button) => !button.textContent?.includes("chat settings"))
}

function shownLabel(button: HTMLButtonElement): string {
  return [...button.querySelectorAll("span")]
    .filter((span) => span.childElementCount === 0 && span.closest("[aria-hidden]") === null)
    .map((span) => span.textContent)
    .join("")
}

export function shownSettings(container: HTMLElement): string[] {
  return settingButtons(container).map(shownLabel)
}

export async function openSetting(container: HTMLElement, shown: string): Promise<HTMLElement> {
  const button = settingButtons(container).find((candidate) => shownLabel(candidate) === shown)
  if (!button) throw new Error(`no composer setting shows ${shown}, only ${shownSettings(container).join(", ")}`)
  await clickOn(button)
  const popover = document.getElementById(button.getAttribute("aria-controls") ?? "")
  if (!popover) throw new Error(`the ${shown} setting did not open`)
  return popover
}

export async function chooseSetting(container: HTMLElement, shown: string, next: string): Promise<void> {
  await clickOn(buttonNamed(await openSetting(container, shown), next))
}
