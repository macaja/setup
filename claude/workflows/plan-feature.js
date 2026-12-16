export const meta = {
  name: 'plan-feature',
  description:
    'Plan a feature end to end: a Fable planner reads the tech design and the codebase and writes an implementation plan named after the feature branch, and stops there. Only with review: true does it then hand the plan to the adversarial-review workflow, which reviews it (design alignment, claims about the repo and the outside world, failure risk, surplus and vision, and security when a triage says the plan changes something security depends on), gives a verdict, and fixes the blockers and major findings. The plan stays a local file. Returns a digest — never starts executing the plan.',
  whenToUse:
    'Run when a feature needs a fresh implementation plan. Pass args: { feature: string, branch: string, designDocs?: string[], planDir?: string, base?: string, review?: boolean }. review defaults to false: pass true only when the user asks for an adversarial review, because it adds several opus agents and minutes to the run. Before planning, the checkout this session runs in fetches origin/<base> (default main) and merges it, so the planner reads current code; the run stops if that checkout has uncommitted changes or the merge conflicts. feature is the full task context (deliverable, ticket/epic refs, agreed decisions); branch is the feat branch name — the plan file is named after it (slashes become dashes). The finished plan stays a local file. If a plan already exists and the user wants it reviewed, run adversarial-review instead. After it returns, report the digest to the user (with review: true, also the review verdict, afterFix and unresolvedBlockers) and WAIT for orders — do NOT ask to execute the plan; the user will say when.',
  phases: [
    {
      title: 'Sync',
      detail:
        'haiku (low effort) fetches the base branch from origin and merges it into the checkout the planner reads',
      model: 'haiku',
    },
    {
      title: 'Plan',
      detail:
        'fable (medium effort) reads the design docs and codebase, writes the plan file; only with review: true it then hands off to the adversarial-review workflow (see its meta for reviewer models and efforts)',
      model: 'fable',
    },
  ],
};

const a = typeof args === 'string' ? JSON.parse(args) : args;
if (!a || !a.feature || !a.branch) {
  throw new Error(
    'plan-feature requires args: { feature: string, branch: string, designDocs?: string[], planDir?: string, base?: string, review?: boolean }',
  );
}
// Workflow scripts run sandboxed without Node APIs, so process may not exist at
// all; typeof keeps that from throwing and the literal stays as the fallback.
const HOME =
  typeof process !== 'undefined' && process.env && process.env.HOME
    ? process.env.HOME
    : '/Users/macaja';
const {
  feature,
  branch,
  designDocs = [],
  planDir = `${HOME}/.claude/plans`,
  base = 'main',
  review: runReview = false,
} = a;
// The local base branch can lag origin, so the planner reads a checkout that
// already contains the remote-tracking ref.
const baseRef = `origin/${base}`;
const slug = branch.replace(/\//g, '-');
const planPath = `${planDir}/${slug}.md`;

const PLAN_SCHEMA = {
  type: 'object',
  required: ['status', 'sources', 'digest'],
  properties: {
    status: { enum: ['done', 'blocked'] },
    blockedReason: { type: 'string' },
    sources: {
      type: 'array',
      description:
        'Repo-relative paths of the design docs and key code files the plan relies on',
      items: { type: 'string' },
    },
    digest: {
      type: 'string',
      description: 'Five lines max: what the plan covers and its key decisions',
    },
  },
};

const designDocsBlock =
  designDocs.length > 0
    ? `Start from these design docs (paths relative to the repo root):\n${designDocs.map((d) => `- ${d}`).join('\n')}\nFollow their references to related docs (ADRs, sibling design files) as needed.`
    : 'No design doc paths were provided: locate the relevant docs under docs/projects/ (and any ADRs they cite) from the feature context below.';

phase('Sync');

const SYNC_SCHEMA = {
  type: 'object',
  required: ['status'],
  properties: {
    status: { enum: ['up-to-date', 'merged', 'conflict', 'dirty', 'failed'] },
    reason: {
      type: 'string',
      description:
        'For conflict, dirty or failed: what happened, with the conflicting or uncommitted paths',
    },
  },
};

const sync = await agent(
  `Bring the current checkout up to date with ${baseRef} before planning starts. Run each step in the current working directory and stop at the first one that fails.

1. \`git fetch origin ${base}\`. If it fails, return status=failed with the error.
2. \`git status --porcelain\`. If it prints anything, return status=dirty with the paths and change nothing.
3. \`git merge-base --is-ancestor ${baseRef} HEAD\` exits 0 when the checkout already contains ${baseRef}: return status=up-to-date.
4. \`git merge --no-edit ${baseRef}\`. If it stops on conflicts, run \`git merge --abort\` and return status=conflict with the conflicting paths. Otherwise return status=merged.

Never rebase, reset, push, switch branches, or delete anything. Do not resolve conflicts yourself.`,
  {
    label: 'sync-base',
    model: 'haiku',
    effort: 'low',
    schema: SYNC_SCHEMA,
    phase: 'Sync',
  },
);

if (!sync || !['up-to-date', 'merged'].includes(sync.status)) {
  return {
    status: 'sync-blocked',
    reason: sync
      ? `could not bring the checkout up to date with ${baseRef} (${sync.status}): ${sync.reason || 'no detail'}`
      : 'sync agent died',
  };
}
log(`Checkout ${sync.status} against ${baseRef}`);

phase('Plan');

const plan = await agent(
  `Write an implementation plan for the feature described below, then save it as a markdown file.

Feature context (includes any agreed decisions — treat those as fixed, they are the user's calls):

${feature}

${designDocsBlock}

How to work:
- Read each file once, in full, with the Read tool. Do not slice one file across several sed/head calls, and issue independent reads as parallel tool calls in a single turn — every extra turn re-sends the whole context and is the dominant cost of this workflow.
- Read the design docs AND the code they touch. Every file path, symbol, and pattern the plan cites must exist in the current working tree — verify by reading, include file:line references where they help the implementer.
- Use relative paths from the repo root in every tool call except writing the plan file itself.
- Plan structure: Diagrama (see below), Context (what this deliverable is, its design sources, agreed decisions, explicit out-of-scope list), Cambios (numbered, per package/module, concrete: files, symbols, patterns to follow), Tests, Riesgos/bordes, Verificación. Match the language of the feature context (Spanish context → Spanish plan; code identifiers stay as-is).
- Diagrama: the plan file opens with a Mermaid block (fenced as \`\`\`mermaid) showing where the change is going — code flow, module relationships, data flow, or a sequence of calls. Use \`flowchart TD\` for control flow, module relationships, and decision trees; \`sequenceDiagram\` when the order of calls between parties is the point; \`erDiagram\` for tables and their relationships. Keep each diagram under 15 nodes — split at a natural seam (happy path vs error handling) rather than shrinking labels. Label an edge only when the label carries information (\`writes\`, \`on 401\`). If the change only makes sense against what exists today, show both, two stacked diagrams, labelled. Skip the diagram when there is nothing structural to show; a single box is noise.
- Scope discipline: plan ONLY this deliverable. Anything the design assigns to another deliverable goes in the out-of-scope list.
- Vision: if AGENTS.md at the repo root has a "## Vision" section, read it before you design and aim the plan at its goals. Before you settle on a design, look for: a validation, flag, screen, abstraction or second mechanism you can remove and still solve the problem; anything that works against a goal in that section; and an existing pattern, library, mock, helper or term the change can reuse instead of a new one. Also check the other direction: when the problem is bigger than the request, say so in the plan. In Context, add a short "Visión" paragraph that names only the goals this plan comes close to breaking, how it stays within them, and what you left out because of them. When no goal is at stake, say so in one line.

Write the finished plan to: ${planPath}

Return sources (the repo-relative design docs + key code files the plan relies on, so reviewers read only those) and a five-line digest. If you cannot produce a plan (missing design, contradictory context), return status "blocked" with the reason.`,
  {
    label: 'plan',
    model: 'fable',
    effort: 'medium',
    schema: PLAN_SCHEMA,
    phase: 'Plan',
  },
);

if (!plan) {
  return { status: 'agent-died', reason: 'planner died or was skipped' };
}
if (plan.status === 'blocked') {
  return { status: 'plan-blocked', reason: plan.blockedReason };
}
if (!runReview) {
  log(`Plan written to ${planPath}`);
  return { status: 'planned', planPath, digest: plan.digest };
}
log(`Plan written to ${planPath} — handing off to adversarial-review`);

const review = await workflow('adversarial-review', {
  planPath,
  designDocs: plan.sources,
  fix: true,
});

return {
  status: review.status,
  planPath,
  digest: plan.digest,
  review,
};
