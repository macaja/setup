# setup

This repo holds my configuration for any Mac: zsh, git, Ghostty, yazi, atc
and Claude Code, plus my Claude Code skills. One command installs all of it.

Nothing in this repo belongs to a company. What changes from one machine to
the next, such as a work identity or the folders where the repos live, stays
in local files that are not in this repo (see "This machine only" below).

## Set up a new machine

Run these two commands:

```sh
git clone git@github.com:macaja/setup.git ~/setup
~/setup/install.sh
```

You can run the installer again at any time. It is idempotent: a step that is
already done does nothing. The installer does these steps:

1. It installs homebrew if it is missing. Then it installs the brew packages
   `ghostty`, `gh`, `yazi`, `git-delta`, `atc` (from `zgeoff/tap`) and
   `terminal-notifier`. macOS asks once to allow notifications from
   `terminal-notifier`: allow them in System Settings → Notifications.
2. It installs oh-my-zsh if it is missing.
3. It clones the custom zsh plugins that `zshrc` uses:
   `zsh-autosuggestions` and `zsh-syntax-highlighting`. The `git` and `z`
   plugins come with oh-my-zsh.
4. It links `~/.zshrc` to `zsh/zshrc`.
5. It links `~/.gitconfig` to `git/gitconfig`.
6. It links `~/.config/ghostty/config` to `ghostty/config`.
7. It links the yazi configuration into `~/.config/yazi`. Then it installs
   the yazi plugins again from `yazi/package.toml` (`ya pkg install`).
8. It links `~/.config/atc/notify-session.sh` to `atc/notify-session.sh`.
   When `~/.config/atc/config.json` is missing, it copies
   `atc/config.example.json` there.
9. It links every script in `bin/` into `~/.local/bin`. `zshrc` puts that
   folder on the PATH.
10. It links the global Claude Code configuration into `~/.claude`:
    `CLAUDE.md`, `settings.json`, `statusline.sh`, each skill folder in
    `skills/`, and each entry under `claude/output-styles/`,
    `claude/workflows/` and `claude/commands/`.
11. It registers the `atc mcp` server in Claude Code for every project, so a
    Claude session can start and drive other atc sessions. It skips this step
    when `claude` is not installed yet.
12. It runs `collapse-orca-hooks`. Orca writes eleven hooks into
    `settings.json`, and each one is a one-line blob of about 2.5 KB. The
    script makes each hook one readable line.

Each time Orca updates, it writes its long hook blobs into `settings.json`
again, and it can replace the `~/.claude/settings.json` link with a plain
file. After an Orca update, run `install.sh` again: it puts the link back and
runs `collapse-orca-hooks`.

## This machine only

These files are not in the repo. Create them on each machine that needs them:

| File | What goes in it |
|---|---|
| `~/.gitconfig-local` | Extra git configuration for this machine, such as an `includeIf` that loads a work identity for the repos of a company. `git/gitconfig` includes it, and git skips it when it does not exist. |
| `~/.config/atc/config.json` | The atc configuration with the repo folders of this machine in `sources.dirs.roots`. The installer starts it from `atc/config.example.json`. |
| `.claude/settings.local.json` in a work repo | Claude Code settings for that repo only, such as its MCP servers. Auto mode does not read `autoMode` from this file. |

Work workflows and skills stay in the work repos, and you link them by hand on
the machines that need them.

## Layout

```
install.sh            one-command machine setup
zsh/zshrc             shell configuration (oh-my-zsh, plugins, PATH, aliases)
git/gitconfig         delta pager, prdiff alias, personal identity, include of ~/.gitconfig-local
ghostty/config        terminal configuration (theme, transparency, splits, keybinds)
yazi/                 file manager configuration (pane ratio, keymap, theme, plugins)
atc/                  → ~/.config/atc
  config.example.json starting atc configuration: no repo roots, SessionState hook
  notify-session.sh   notification when a session waits for you or ends a turn; a click opens Ghostty
bin/                  → ~/.local/bin
  clean-wt            remove worktrees whose branch is merged into main
  collapse-orca-hooks make Orca's long hook blobs in settings.json short
skills/               → ~/.claude/skills (see below)
claude/               → ~/.claude
  CLAUDE.md           global instructions (communication rules, language)
  settings.json       model, statusline, theme, permissions, output style
  statusline.sh       worktree + model + context + usage
  output-styles/      plain-writing.md, a link to skills/plain-writing/SKILL.md
  workflows/          multi-agent workflow scripts (see below)
  commands/           slash commands (see below)
```

### Hooks

A hook is a shell script or a text that `settings.json` connects to a Claude
Code event. This repo connects no hook. Orca adds its own hooks again each
time it updates.

Put a rule that must apply to a full session in `CLAUDE.md`, not in a hook
that runs on each prompt. A hook adds its text again on every message.

### Workflows

These scripts are for `/workflows`. Each one sends work out to a group of
subagents:

- `plan-feature.js` writes an implementation plan for a feature branch. It
  gives the plan to `adversarial-review` only when you pass `review: true`.
- `adversarial-review.js` tries to break a plan or a GitHub issue. Four
  lenses look for faults: alignment with the tech design, the claims the plan
  makes about the repo and the outside world (costs, limits, counts), the risk
  that it fails once built, and the part the plan does not need. A cheap
  triage reads the plan and starts a security lens only when the plan changes
  something security depends on; pass `security: "always"` or `"never"` to
  skip the triage. An open security question keeps the verdict at
  pass-with-fixes or worse.
  Each suggested fix prefers the most impact with the least code. A skeptic
  checks each finding and drops the invented ones. The result gives each finding a severity (blocker, major,
  minor, nit) and a verdict: pass, pass-with-fixes, blocked or incomplete.
  With `fix: true`, it also corrects the plan file.
- `review-loop.js` is the shared loop of review, fix and review again. Other
  review workflows call it.

### Skills

Each folder in `skills/` is one skill. The output style is the
`plain-writing` skill: `claude/output-styles/plain-writing.md` is a link to
its `SKILL.md`, and `settings.json` selects it with
`"outputStyle": "plain-writing"`. The `keep-coding-instructions: true` line in
that file keeps the coding instructions of Claude Code in the system prompt.
If you change the `name` in that file, change `outputStyle` too.

| Skill | What it does |
|---|---|
| [explain-me](skills/explain-me/SKILL.md) | Explains things with a ladder of formats: text close to ASD-STE100, then a diagram, then an interactive page on claude.ai, and last a video. |
| [spec-docs](skills/spec-docs/SKILL.md) | Starts, writes and reviews a project specification in `docs/projects/<name>/`, approved before any code. Rules have ids, and a script checks the ones a machine can check. |
| [plain-writing](skills/plain-writing/SKILL.md) | Writes or rewrites any text in plain language with the same rules. It keeps every fact, adds none, and draws a small diagram only when words are not enough. |
| [technical-writing](skills/technical-writing/SKILL.md) | A layered standard for technical writing: Diátaxis structure, Google developer style sentences, Simplified Technical English rules for instructions, and Global English syntax. Copied unchanged from [cursor/plugins](https://github.com/cursor/plugins/blob/2f87c854fe3e2fcda44ca86b46ede35aad3c46b7/pstack/skills/technical-writing/SKILL.md) under the MIT license in [`technical-writing/LICENSE`](skills/technical-writing/LICENSE). |
| [design-docs](skills/design-docs/SKILL.md) | Records a technical design as contracts and constraints: code sketches, constraint bullets and a diagram, in a work item for small work, a design doc for big work, and a decision record for a choice that outlives both. Copied unchanged from [zgeoff/skills](https://github.com/zgeoff/skills/tree/e33c090/skills/design-docs) under the MIT license in [`design-docs/LICENSE`](skills/design-docs/LICENSE). |
| [bake-off](skills/bake-off/SKILL.md) | Puts your design up against independent sketches from subagents, a blind judge scores them all, and the best parts of the losers get grafted onto the winner. |
| [brainstorming](skills/brainstorming/SKILL.md) | Explores intent, requirements and design before any creative or feature work. Copied from [obra/superpowers](https://github.com/obra/superpowers/tree/main/skills/brainstorming) under the MIT license in [`brainstorming/LICENSE`](skills/brainstorming/LICENSE). |
| [worktree-creation](skills/worktree-creation/SKILL.md) | Creates a git worktree with `scripts/create-wt`, which enforces conventional-commit branch names and puts the checkout under `.worktrees/`. |

### Commands

These slash commands are available in every session:

- `/handoff` gives work from the current conversation to a different Orca
  worktree. It writes a brief that a reader understands without other
  context to `~/.claude/plans/<slug>.md`. Then it starts a Claude session in
  that worktree and points it at the brief.

## Change the configuration

Edit the files in this repo, then commit and push. `~/.claude`, `~/.zshrc`,
`~/.gitconfig` and the `~/.config` entries are links into this repo, so an
edit here changes the live configuration.
