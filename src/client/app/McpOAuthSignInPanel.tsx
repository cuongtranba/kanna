import { Check, CircleAlert, Copy, ExternalLink } from "lucide-react"
import type { ReactNode } from "react"
import { Button, buttonVariants } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { cn } from "#client/lib/utils.ts"
import type { McpOAuthState } from "#shared/types.ts"

export type McpOAuthSignInStage = "idle" | "waiting" | "signedIn" | "failed"

export function mcpOAuthSignInStage(authFlowUrl: string | null, oauth: McpOAuthState | undefined): McpOAuthSignInStage {
  if (authFlowUrl === null) return "idle"
  if (oauth?.flow?.authorizationUrl === authFlowUrl) return "waiting"
  if (oauth?.status === "authenticated") return "signedIn"
  if (oauth?.status === "error") return "failed"
  return "idle"
}

export function mcpOAuthStartLabel(authenticating: boolean, stage: McpOAuthSignInStage): string {
  if (authenticating) return "Starting…"
  return stage === "failed" ? "Try again" : "Authenticate"
}

function StepNumber({ n }: { n: number }) {
  return (
    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
      {n}
    </span>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <StepNumber n={n} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-xs font-medium text-foreground">{title}</span>
        {children}
      </div>
    </li>
  )
}

function CopyIcon({ pending, copied }: { pending: boolean; copied: boolean }) {
  if (pending) return <Spinner className="size-3" />
  if (copied) return <Check className="h-3 w-3 text-success-text" />
  return <Copy className="h-3 w-3" />
}

export interface McpOAuthSignInPanelProps {
  authFlowUrl: string
  redirectUri: string
  callbackListening: boolean
  showCallbackPaste: boolean
  callbackInput: string
  completing: boolean
  copyPending: boolean
  copied: boolean
  onCopyUrl: () => void
  onShowPaste: () => void
  onCallbackInputChange: (value: string) => void
  onComplete: () => void
  redirectHint?: ReactNode
  redirectPlaceholder?: string
}

export function McpOAuthSignInPanel(props: McpOAuthSignInPanelProps) {
  const pasteVisible = !props.callbackListening || props.showCallbackPaste
  return (
    <ol className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3" aria-label="Sign in with OAuth">
      <Step n={1} title="Sign in with the provider">
        <div className="flex items-center gap-1">
          <a
            href={props.authFlowUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit gap-1")}
          >
            Open sign-in page
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
          <HoverHint label={props.copied ? "Copied" : "Copy URL"}>
            <button
              type="button"
              onClick={props.onCopyUrl}
              disabled={props.copyPending}
              aria-busy={props.copyPending || undefined}
              className="ml-1 text-muted-foreground hover:text-foreground"
              aria-label={props.copied ? "Copied" : "Copy authorization URL"}
            >
              <CopyIcon pending={props.copyPending} copied={props.copied} />
            </button>
          </HoverHint>
        </div>
      </Step>
      <Step n={2} title={props.callbackListening ? "Come back here" : "Paste the redirect URL"}>
        {props.callbackListening ? (
          <div className="flex items-start gap-2 text-xs text-muted-foreground" role="status">
            <Spinner className="mt-0.5 size-3 shrink-0" />
            <span className="min-w-0 break-words">
              Waiting for the provider to send you back. Kanna listens on{" "}
              <span className="font-mono break-all">{props.redirectUri}</span> and fills in the redirect URL for you.
            </span>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground break-words">
            Kanna could not listen on <span className="font-mono break-all">{props.redirectUri}</span>: the port is
            in use, or this Kanna server runs on another machine. After you sign in, copy the URL from the
            browser&apos;s address bar and paste it here.
          </p>
        )}
        {props.redirectHint}
        {pasteVisible ? (
          <div className="flex flex-col gap-2">
            <Input
              value={props.callbackInput}
              onChange={(e) => props.onCallbackInputChange(e.target.value)}
              placeholder={props.redirectPlaceholder ?? "http://localhost:…/callback?code=…"}
              aria-label="Redirect URL"
              className="font-mono text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={props.onComplete}
              pending={props.completing}
              disabled={props.callbackInput.length === 0}
            >
              {props.completing ? "Completing…" : "Complete"}
            </Button>
          </div>
        ) : (
          <Button variant="ghost" size="sm" className="w-fit px-0 text-xs" onClick={props.onShowPaste}>
            Not redirected? Paste the URL instead
          </Button>
        )}
      </Step>
    </ol>
  )
}

export function McpOAuthSignInResult({ stage, errorMessage }: { stage: McpOAuthSignInStage; errorMessage: string | undefined }) {
  if (stage === "signedIn") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-success-text" role="status">
        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">Signed in. Kanna received the redirect and saved the token.</span>
      </p>
    )
  }
  if (stage === "failed") {
    return (
      <p className="flex items-start gap-1.5 text-xs text-destructive-text" role="alert">
        <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 break-words">Sign-in did not finish: {errorMessage ?? "unknown error"}</span>
      </p>
    )
  }
  return null
}
