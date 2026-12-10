# setup

This repo holds my dotfiles and the bootstrap for a new Mac. `./install.sh`
sets up a new Mac from start to end. You can run it again at any time: it is
idempotent, so a step that is already done does nothing.

The installer links every file. It does not copy them, except
`atc/config.example.json`, which it copies once. The files in this repo
are the live configuration: edit them here, commit, and the change is live.

## Structure

```
setup/
├── install.sh          # machine bootstrap: homebrew, ghostty, gh, oh-my-zsh, links
├── CLAUDE.md           # points to this file
├── AGENTS.md
├── bin/                # each script linked into ~/.local/bin (on PATH through zshrc): clean-wt, collapse-orca-hooks
├── zsh/
│   └── zshrc           # linked to ~/.zshrc
├── git/gitconfig       # linked to ~/.gitconfig; includes ~/.gitconfig-local
├── ghostty/config      # linked to ~/.config/ghostty/config
├── yazi/               # linked into ~/.config/yazi
├── atc/                # notify-session.sh linked into ~/.config/atc; config.example.json copied once
├── skills/             # each folder linked into ~/.claude/skills/
└── claude/             # global Claude Code configuration
    ├── CLAUDE.md       # linked to ~/.claude/CLAUDE.md (communication rules)
    ├── settings.json   # linked to ~/.claude/settings.json (model, permissions, output style)
    ├── statusline.sh   # statusline: folder + branch + model + context, one color per session
    ├── output-styles/  # each .md linked into ~/.claude/output-styles/ (plain-writing → ../../skills/plain-writing/SKILL.md)
    ├── workflows/      # each .js linked into ~/.claude/workflows/ (plan-feature, adversarial-review, review-loop)
    └── commands/       # each file linked into ~/.claude/commands/ (slash commands: handoff)
```

## Conventions

- Install with brew. Use curl only for what brew cannot install: homebrew
  itself and oh-my-zsh.
- Make each step in install.sh check before it acts (`command -v`,
  `brew list`, `[ -d ]`, `ln -sfn`). Then a second run changes nothing.
- Put new global Claude configuration (a script, a bin command) under
  `claude/`, and a new skill under `skills/`. Add a matching link line to
  install.sh when no loop covers it.
- Keep every company out of this repo: no company names, work emails, work
  repo paths, cloud profiles or internal links. This repo is public and runs
  on machines of different employers. Put what one machine needs in a local
  file (`~/.gitconfig-local`, `~/.config/atc/config.json`) or in the work
  repo itself. The README section "This machine only" lists them.
- install.sh only installs tools and creates links from this repo. It does
  not clone other repos.
