# CondoClaude

## Project

Condo management software. See `/docs` for specifications and `/docs/design` for design specs.

## Team structure

This repo is developed by a multi-agent team. Agent definitions live in `.claude/agents/`:

| Role | Agent file | Model | Responsibility |
|---|---|---|---|
| Project Manager | `.claude/agents/project-manager.md` | Opus | Receives objectives, decomposes into epics, delegates, tracks progress |
| Designer | `.claude/agents/designer.md` | Opus/Sonnet | UX/UI direction, design specs, frontend PR review |
| Senior Developer | `.claude/agents/senior-dev.md` | Opus | Architecture, issue creation, delegation, PR review |
| Mid Developer | `.claude/agents/mid-dev.md` | Sonnet | Moderate-complexity implementation |
| Junior Developer | `.claude/agents/junior-dev.md` | Haiku | Simple, well-defined implementation |

## Operating modes

### Planning mode (multi-session)

Used for project planning, epic definition, and design alignment. Run separate Claude Code sessions:

```bash
# Project Manager — receives the spec, creates epics (Opus)
claude --model claude-opus-4-6 --system-prompt "$(cat .claude/agents/project-manager.md)"

# Designer — produces design specs, reviews UX direction (Opus)
claude --model claude-opus-4-6 --system-prompt "$(cat .claude/agents/designer.md)"

# Senior Developer — technical strategy, feasibility review (Opus)
claude --model claude-opus-4-6 --system-prompt "$(cat .claude/agents/senior-dev.md)"
```

Coordination happens via GitHub issues and the project board. The user oversees from GitHub.

### Execution mode (single session)

Used for epic-by-epic development. Launch a single Claude Code session with this CLAUDE.md active. Request work epic by epic:

> "Execute epic #N"

The PM (this session) will:
1. Read the epic and linked design specs
2. **Spawn a Designer agent** to review the epic's design spec, clarify any open UX/UI questions, and confirm readiness for implementation. The Designer agent remains available throughout the epic for:
   - Answering UX/UI questions from the Senior Dev or developers
   - Reviewing frontend PRs (mandatory — no frontend PR merges without Designer approval)
   - Validating that the implemented UI matches the design spec
3. Spawn Senior Dev agent to create issues and assign to Mid/Junior agents
4. Senior Dev spawns Mid and Junior agents for implementation
5. **For frontend issues:** Senior Dev consults the Designer agent before assigning (plan alignment) and after implementation (PR review)
6. **For backend-only issues:** Senior Dev handles review independently
7. PM tracks progress on the project board

### Agent spawning in execution mode

When spawning agents, use these instructions:

- **Designer** (spawn early, keep available for the duration of the epic):
  `"Read and follow .claude/agents/designer.md strictly. You are the Designer for epic #N. Review the design spec, answer UX/UI questions from the team, and review all frontend PRs. Your task: [task]"`

- **Senior Dev:**
  `"Read and follow .claude/agents/senior-dev.md strictly. For any frontend work, consult the Designer agent for plan alignment before assigning and for PR review after implementation. Your task: [task]"`

- **Mid Dev:**
  `"Read and follow .claude/agents/mid-dev.md strictly. Your task: [task]"`

- **Junior Dev:**
  `"Read and follow .claude/agents/junior-dev.md strictly. Your task: [task]"`

## GitHub coordination

- **Project board** is the single source of truth for status: Backlog → Ready → In progress → In review → Done
- Status is tracked via the GitHub Project board `Status` field (GraphQL API), **NEVER via labels**
- Labels are for categorization only (e.g., `epic`, `backend`, `frontend`, `bug`, `Simple`, `Mid`, `Complex`)
- All non-blocking improvements found during PR review must be logged as new issues
- Frontend PRs require approval from both Senior Dev and Designer
