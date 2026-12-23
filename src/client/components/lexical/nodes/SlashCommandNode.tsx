import type { EditorConfig, LexicalEditor, LexicalNode, SerializedLexicalNode, Spread } from "lexical"
import type { ReactNode } from "react"
import { DecoratorNode, $applyNodeReplacement } from "lexical"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { cn } from "#client/lib/utils.ts"


export type SerializedSlashCommandNode = Spread<
  {
    commandName: string
  },
  SerializedLexicalNode
>


export class SlashCommandNode extends DecoratorNode<ReactNode> {
  readonly __commandName: string
  readonly __dom: DomPort

  constructor(
    commandName: string,
    key?: string,
    dom: DomPort = domAdapter,
  ) {
    super(key)
    this.__commandName = commandName
    this.__dom = dom
  }


  static getType(): string {
    return "kanna-slash-command"
  }

  static clone(node: SlashCommandNode): SlashCommandNode {
    return new SlashCommandNode(node.__commandName, node.__key, node.__dom)
  }

  static importJSON(serializedNode: SerializedSlashCommandNode): SlashCommandNode {
    return $createSlashCommandNode({ commandName: serializedNode.commandName })
  }


  exportJSON(): SerializedSlashCommandNode {
    return {
      type: SlashCommandNode.getType(),
      version: 1,
      commandName: this.__commandName,
    }
  }


  createDOM(_config: EditorConfig, _editor: LexicalEditor): HTMLElement {
    const span = this.__dom.createElement("span")
    span.dataset.lexicalDecorator = "true"
    return span
  }

  updateDOM(): boolean {
    return false
  }


  isInline(): boolean {
    return true
  }

  isKeyboardSelectable(): boolean {
    return true
  }

  getTextContent(): string {
    return `/${this.__commandName}`
  }


  decorate(_editor: LexicalEditor, _config: EditorConfig): ReactNode {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded px-1 text-sm font-mono",
          "bg-muted text-muted-foreground border border-border",
        )}
      >
        {`/${this.__commandName}`}
      </span>
    )
  }
}


export interface CreateSlashCommandNodeArgs {
  commandName: string
}

export function $createSlashCommandNode(args: CreateSlashCommandNodeArgs): SlashCommandNode {
  return $applyNodeReplacement(new SlashCommandNode(args.commandName))
}

export function $isSlashCommandNode(node: LexicalNode | null | undefined): node is SlashCommandNode {
  return node instanceof SlashCommandNode
}
