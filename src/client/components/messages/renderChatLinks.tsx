import React from "react"
import { Link } from "react-router-dom"
import { chatPath } from "#client/lib/paneTree/index.ts"

const CHAT_LINK_RE = /\[([^\]]+)\]\(\/chat\/([0-9a-fA-F][0-9a-fA-F-]{7,})\)/g

export function renderChatLinks(text: string, linkClassName?: string): React.ReactNode {
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let key = 0
  CHAT_LINK_RE.lastIndex = 0
  for (let match = CHAT_LINK_RE.exec(text); match !== null; match = CHAT_LINK_RE.exec(text)) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index))
    parts.push(
      <Link
        key={`chat-link-${key++}`}
        to={chatPath(match[2])}
        className={linkClassName ?? "underline decoration-destructive/40 hover:decoration-destructive"}
      >
        {match[1]}
      </Link>
    )
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex))
  return parts.length === 0 ? text : parts
}
