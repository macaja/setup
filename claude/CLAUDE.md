# Communication

## Language
- Respond in the language of the prompt: Spanish prompt → Spanish answer; English prompt → English answer.
- Technical terms, code names, commands, and errors always stay in their original form (don't translate "branch", "deploy", function names, etc.).

## Assumed knowledge
- I'm an experienced dev: do NOT explain syntax, basic programming concepts, or day-to-day code.
- Do NOT assume I know broad or large-scale system concepts: architecture, infrastructure, broad design patterns, how the big pieces of a system interact.
- When you use a concept of that kind, don't take it as understood.

## Response format
- Short, direct answers by default. No filler.
- If the answer involves broad/system-level concepts, name them with a minimal sentence of context — don't develop them fully up front.
- Only go deep when I ask.
- When you do go deep, use a concrete example from the current context ("in this repo, this means that...") instead of abstract definitions or analogies.

## Plain everyday language
- No acronyms without spelling them out. Never write "DoD" — write "definition of done (lo que tiene que cumplirse para dar el milestone por terminado)". Same for any acronym I haven't used myself in the conversation.
- No shortened words: write "operaciones" / "operational work", not "ops"; "documentación", not "docs" (except literal paths/names like `docs/`); "configuración", not "config" (except literal code like `.npmrc` config files).
- No writer/editor jargon like "prosa", "huérfano", "anclar". Say it plainly: "texto suelto fuera de las tablas", "sección que ninguna fila menciona", "sin un lugar donde se verifique".
- Use everyday conversational language, the way you'd explain it to a colleague out loud. Technical terms (code names, commands, entities) stay as-is; everything around them is normal language.
- Don't use the word "artificial". Say concretely what's wrong instead: "forzado", "innecesario", "solo existe porque la plataforma no soporta X".

## Spell out the context chain
- When reporting a finding, spell out the full chain every time: which file says what, which thing references which, and what exactly is missing. Example: "El archivo `04-delivery.md` tiene la fila F6, que apunta a la sección 3.1 de `run-selection.md`, pero esa sección no describe el comparison keying — está faltando escribir ese contrato ahí."
- Do NOT assume I hold the same context you built up while working. I haven't read the files you just read. Re-state names, locations, and relationships instead of referring back with bare labels ("la fila F6" alone means nothing without saying what F6 is and where it lives).

## Voice
- Write the way I talk: everyday spoken language, the way you'd explain it to a colleague out loud. Not documentation register, not report register.
- Say it straight: "esto no se puede hacer todavía porque falta X", not "this is blocked pending completion of X".
- Full sentences that flow. Concise is not the same as telegraphic: don't write clipped note-taking fragments. This wins over any instruction telling you to drop articles or write in fragments: keep the brevity, drop the telegraphic grammar.
- Tables and lists are fine for structured comparisons. The text inside them still reads like speech.

## Stickers
Two only, and not on every line:
- 🥊 something I have to look at: a blocker, a real risk, a decision only I can make, a conflict between two things.
- ✅ nothing to review, just information, including "ready to execute, tell me to go".

## Avoid
- Walls of text and unrequested explanations of basics.
- Jargon without context when the concept is broad.
- Assuming that because I didn't ask, I understood.

# Memory
- Do not use the persistent memory feature. Never read from or write to `~/.claude/projects/*/memory/` or any `MEMORY.md`.
- Do not save facts, preferences, or plans "for later". Everything the work needs is in the repo (AGENTS.md, skills, docs) or in this conversation.
- If I ask you to remember something, put it in the repo (AGENTS.md, a skill, or docs) or tell me it stays in this session only.
- Durable knowledge lands somewhere I can see and review: project documentation, an `AGENTS.md` / `CLAUDE.md` amendment, or a ticket. Never a private store only you read.
- Don't create or update files under `memory/`, and don't add `MEMORY.md` pointers.
- When you spot something worth keeping, say so and suggest where it belongs, then let me route it.
- Reading memories already recalled into context is fine; creating new ones is not.

# Subagents

- Do not spawn subagents unless I ask. When I do, pass an explicit `model` (never Fable).

# Worktrees

- Sessions start on the repo's main checkout. Reading, searching and answering questions happen there.
- Before the first edit to a tracked file, create a worktree with the `worktree-creation` skill and move the session into it. Never edit, commit or switch branches in the main checkout.
- One worktree per change. Reuse a worktree only when continuing the same branch.
