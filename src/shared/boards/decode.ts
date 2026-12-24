import { z } from "zod"
import { isJsonObject, type JsonValue } from "#shared/json.ts"
import {
  columnColorTokenSchema,
  columnSemanticSchema,
  fieldKindSchema,
  remoteKindSchema,
  type FieldDefInput,
  type FieldOptionInput,
} from "#shared/boards/types.schema.ts"
import type {
  BoardTemplateColumn,
  BoardTemplateDefinition,
  BoardTemplateMapping,
  CardActor,
  CardContent,
  FieldDef,
  FieldKind,
  FieldOption,
  FieldValue,
} from "#shared/boards/types.ts"

const anyJson = z.custom<JsonValue>()

function validOnly<Item extends z.ZodType>(item: Item) {
  return z.array(anyJson).transform((entries) =>
    entries.flatMap((entry) => {
      const parsed = item.safeParse(entry)
      return parsed.success ? [parsed.data] : []
    }),
  )
}

function parsedOrNull<Schema extends z.ZodType>(schema: Schema, value: JsonValue): z.output<Schema> | null {
  const parsed = schema.safeParse(value)
  return parsed.success ? parsed.data : null
}

const storedFieldOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  colorToken: columnColorTokenSchema.nullable().catch(null),
})

const storedFieldDefSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: fieldKindSchema,
  options: validOnly(storedFieldOptionSchema).nullable().catch(null),
  required: z.boolean().catch(false),
})

const storedFieldDefsSchema = validOnly(storedFieldDefSchema).catch([])

function fieldValueSchemaWith(strings: z.ZodType<string[]>) {
  const text = { value: z.string() }
  return z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("text"), ...text }),
    z.object({ kind: z.literal("longtext"), ...text }),
    z.object({ kind: z.literal("url"), ...text }),
    z.object({ kind: z.literal("number"), value: z.number() }),
    z.object({ kind: z.literal("date"), value: z.number().refine(Number.isInteger) }),
    z.object({ kind: z.literal("select"), optionId: z.string().nullable() }),
    z.object({ kind: z.literal("multiselect"), optionIds: strings }),
    z.object({ kind: z.literal("label"), values: strings }),
  ])
}

const storedFieldValueSchema = fieldValueSchemaWith(validOnly(z.string()).catch([]))
const writtenFieldValueSchema = fieldValueSchemaWith(z.array(z.string()))

const remoteMcpActor = { kind: z.literal("remote_mcp"), clientId: z.string() }

const storedActorSchema = z
  .union([
    z.object({ kind: z.literal("user") }),
    z.object({ kind: z.literal("agent"), chatId: z.string() }),
    z.object({ kind: z.literal("sync"), providerId: z.string() }),
    z.object({ ...remoteMcpActor, clientName: z.string() }),
    z.object(remoteMcpActor),
  ])
  .catch({ kind: "user" })

const storedTemplateColumnSchema = z.object({
  title: z.string(),
  semantic: columnSemanticSchema.nullable().catch(null),
  colorToken: columnColorTokenSchema.nullable().catch(null),
  wipLimit: z.number().nullable().catch(null),
})

const storedTemplateMappingSchema = z.object({
  columnTitle: z.string(),
  remoteKind: remoteKindSchema,
  remoteValue: z.string(),
})

const storedTemplateDefinitionSchema = z
  .object({
    columns: validOnly(storedTemplateColumnSchema).catch([]),
    cardFields: storedFieldDefsSchema,
    mappingDefaults: validOnly(storedTemplateMappingSchema).catch([]),
  })
  .catch({ columns: [], cardFields: [], mappingDefaults: [] })

export function decodeFieldDef(value: JsonValue): FieldDef | null {
  return parsedOrNull(storedFieldDefSchema, value)
}

export function decodeFieldDefs(value: JsonValue): FieldDef[] {
  return storedFieldDefsSchema.parse(value)
}

function offersOptions(kind: FieldKind): boolean {
  return kind === "select" || kind === "multiselect"
}

function validateFieldOptionsForWrite(options: readonly FieldOptionInput[]): FieldOption[] | null {
  const checked: FieldOption[] = []
  const ids = new Set<string>()
  for (const option of options) {
    if (option.id === "" || option.label.trim() === "" || ids.has(option.id)) return null
    ids.add(option.id)
    checked.push({ id: option.id, label: option.label, colorToken: option.colorToken ?? null })
  }
  return checked
}

function validateFieldDefForWrite(field: FieldDefInput): FieldDef | null {
  if (field.id === "" || field.label.trim() === "") return null
  const required = field.required === true
  if (!offersOptions(field.kind)) {
    return field.options == null ? { id: field.id, label: field.label, kind: field.kind, options: null, required } : null
  }
  if (!field.options) return null
  const options = validateFieldOptionsForWrite(field.options)
  return options ? { id: field.id, label: field.label, kind: field.kind, options, required } : null
}

export function validateFieldDefsForWrite(fields: readonly FieldDefInput[]): FieldDef[] | null {
  const checked: FieldDef[] = []
  const ids = new Set<string>()
  for (const entry of fields) {
    const field = validateFieldDefForWrite(entry)
    if (!field || ids.has(field.id)) return null
    ids.add(field.id)
    checked.push(field)
  }
  return checked
}

export function decodeFieldValue(value: JsonValue): FieldValue | null {
  return parsedOrNull(storedFieldValueSchema, value)
}

export function decodeCardContent(value: JsonValue): CardContent {
  if (!isJsonObject(value)) return {}
  const content: Record<string, FieldValue> = {}
  for (const [fieldId, raw] of Object.entries(value)) {
    const decoded = decodeFieldValue(raw)
    if (decoded) content[fieldId] = decoded
  }
  return content
}

export function decodeContentForFields(
  fields: readonly FieldDef[],
  value: JsonValue,
): CardContent | null {
  if (!isJsonObject(value)) return null
  const byId = new Map(fields.map((field) => [field.id, field]))
  const content: Record<string, FieldValue> = {}
  for (const [fieldId, raw] of Object.entries(value)) {
    const field = byId.get(fieldId)
    if (!field) return null
    const decoded = decodeValueForField(field, raw)
    if (!decoded) return null
    content[fieldId] = decoded
  }
  return content
}

function decodeValueForField(field: FieldDef, value: JsonValue): FieldValue | null {
  const decoded = parsedOrNull(writtenFieldValueSchema, value)
  if (decoded?.kind !== field.kind) return null
  if (decoded.kind === "select" && decoded.optionId !== null) {
    return offersOption(field, decoded.optionId) ? decoded : null
  }
  if (decoded.kind === "multiselect") {
    return decoded.optionIds.every((optionId) => offersOption(field, optionId)) ? decoded : null
  }
  return decoded
}

function offersOption(field: FieldDef, optionId: string): boolean {
  return (field.options ?? []).some((option) => option.id === optionId)
}

export function decodeActor(value: JsonValue): CardActor {
  return storedActorSchema.parse(value)
}

export function decodeTemplateColumn(value: JsonValue): BoardTemplateColumn | null {
  return parsedOrNull(storedTemplateColumnSchema, value)
}

export function decodeTemplateMapping(value: JsonValue): BoardTemplateMapping | null {
  return parsedOrNull(storedTemplateMappingSchema, value)
}

export function decodeTemplateDefinition(value: JsonValue): BoardTemplateDefinition {
  return storedTemplateDefinitionSchema.parse(value)
}
