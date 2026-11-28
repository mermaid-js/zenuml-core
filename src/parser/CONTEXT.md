# Parser Module — Context

**Location**: `src/parser/`, `src/g4/`, `src/generated-parser/`

## Purpose

Converts ZenUML DSL text into a structured parse tree and semantic data model used by the rendering pipeline. Two-stage design: ANTLR lexer + parser generates a raw parse tree, then custom listeners enrich it with semantic information.

## Two-Stage Pipeline

```
DSL text
  │
  ▼
RootContext(code)          ← src/parser/index.ts
  │  ├─ HeaderRecoveringLexer ← src/parser/HeaderRecoveringLexer.ts (extends sequenceLexer)
  │  └─ sequenceParser     ← src/generated-parser/sequenceParser.js
  │
  ▼
ProgContext (ANTLR parse tree)
  │
  ├─▶ ToCollector           → Participants map (who exists, in what order)
  ├─▶ MessageCollector      → OwnableMessage list (for horizontal layout)
  ├─▶ FrameBuilder          → Frame tree (fragment nesting for borders)
  └─▶ OrderedParticipants   → IParticipantModel[] (display order)
```

## Key Files

| File | Role |
|---|---|
| `src/g4/sequenceLexer.g4` | ANTLR lexer grammar. Channels: `HIDDEN` (whitespace), `COMMENT_CHANNEL`, `MODIFIER_CHANNEL`. |
| `src/g4/sequenceParser.g4` | ANTLR parser grammar. Top rule: `prog → title? head? block`. |
| `src/generated-parser/` | ANTLR output — do not edit by hand. Regenerate with `bun antlr`. |
| `src/parser/HeaderRecoveringLexer.ts` | Ends an unclosed fragment header at the end of its line, so the next line stays a statement. Never rewrites complete DSL. The plan is in `headerRecovery.ts`, shared with Langium. |
| `src/parser/repairLooseTokens.ts` | Token-stream repairs before parsing (#672): `C.b: x` is read as `C->b: x` (also for a document that parses); a `@return` with no message is hidden, and `@return x` is read as `return x`, so neither takes the next token. |
| `src/parser/index.ts` | Entry point. `RootContext(code)` → `ProgContext`. Adds prototype methods: `getFormattedText()`, `getComment()`. Collects errors via `SeqErrorListener`. |
| `src/parser/Participants.ts` | `Participant` model + `Participants` collection (Map). Tracks name, type, stereotype, label, color, emoji, width, groupId, positions. |
| `src/parser/ToCollector.js` | ANTLR listener. Walks parse tree → populates `Participants` from declarations, from/to mentions, `new` constructors, `ref` targets. |
| `src/parser/MessageCollector.ts` | ANTLR listener → `OwnableMessage[]` (from, to, signature, type enum). Used by horizontal coordinate solver. |
| `src/parser/FrameBuilder.ts` | ANTLR listener → nested `Frame` tree for fragments. Each frame: `{ type, left, right, children }`. Used to draw fragment borders. |
| `src/parser/OrderedParticipants.ts` | `OrderedParticipants(rootContext)` → `IParticipantModel[]` in insertion order. Injects `_STARTER_` when needed. |
| `src/parser/Messages/MessageContext.ts` | Extends ANTLR `MessageContext` with `Statements()` helper for nested statement access. |
| `src/parser/AntlrTypes.ts` | TypeScript types wrapping ANTLR context nodes. Two projections in one file: the all-optional `*Node` shapes the tree walkers probe, and the required-member `BaseContext` / `Parameter` / `MessageContext` / `AsyncMessageContext` / `CreationContext` / `RetContext` shapes `SignatureText.ts` patches prototypes against (merged in from the former `Parser.types.ts`). |

## Public API

```typescript
// Parse code → root context
import { RootContext } from '@/parser'
const root = RootContext(code)   // returns ProgContext | null

// Get ordered participants
import { OrderedParticipants } from '@/parser/OrderedParticipants'
const participants = OrderedParticipants(root)  // IParticipantModel[]

// Collect all messages
import MessageCollector from '@/parser/MessageCollector'
const messages = new MessageCollector(root).AllMessages()  // OwnableMessage[]

// Build frame tree
import FrameBuilder from '@/parser/FrameBuilder'
const frame = new FrameBuilder(participantNames).getFrame(context)
```

## Key Types

```typescript
// Plain readonly data: Participant.ToValue() fields plus `left`. Fields are declared once, in Participants.ts.
type IParticipantModel = Readonly<ReturnType<Participant['ToValue']> & { left: string }>
// name, label, type, stereotype, color, emoji, groupId, isStarter, ... + left (previous participant's name)
participantDisplayName(p)  // label || name
participantHasIcon(p)      // the type has an icon (hasIconFor), see #661

interface OwnableMessage {
  from: string
  to: string
  signature: string
  type: MessageType     // SyncMessage | AsyncMessage | CreationMessage | ReturnMessage
}

interface Frame {
  type: string          // "alt" | "loop" | "opt" | "par" | "section" | "critical" | "tcf" | "ref"
  left: string          // leftmost participant name
  right: string         // rightmost participant name
  children: Frame[]
}
```

## Grammar Overview

The lexer handles:
- Context-aware `title` keyword (only at start of file)
- `EVENT` mode for async message content (after `:`)
- `TITLE_MODE` for title content
- `DIVIDER` must start at column 0 (`==...`)
- Variable modifiers on `MODIFIER_CHANNEL` (const, readonly, static, await)
- Unicode identifiers via `\p{L}` pattern

The parser grammar `prog → title? head? block` where:
- `head` = participant/group declarations + optional `@Starter`
- `block` = one or more statements
- `stat` = message | asyncMessage | creation | return | divider | alt | loop | opt | par | section | critical | ref | tcf

## Regenerating the Parser

```bash
bun antlr
```

Requires Java. The ANTLR tool jar is `antlr/antlr-4.13.2-complete.jar`; upgrade it together with the `antlr4` runtime in package.json (a parser generated by the 4.11 tool does not load on the 4.13 runtime). The generated files in `src/generated-parser/` are committed to the repo.
