export const meta = {
  name: 'adversarial-review',
  description:
    'Adversarial review of an implementation plan or a GitHub issue: four lenses look for what is wrong (design alignment, code reality, failure risk) and for what the plan carries without need (surplus and vision, against the Vision section of AGENTS.md), a skeptic verifies every finding and drops the invented ones, and the run returns each surviving finding with a severity and a verdict: pass, pass-with-fixes, blocked or incomplete. With fix: true it also edits the plan file to resolve the blockers. Never starts executing the plan.',
  whenToUse:
    'Run on a plan file (e.g. ~/.claude/plans/<name>.md) or on a GitHub issue before building it, or call it via workflow() from plan-feature. Pass args: { planPath?: string, issue?: string | number, designDocs?: string[], fix?: boolean, models?: { design?, code?, risk?, surplus?, verifier?, fixer? } }. Give planPath or issue, not both. issue is a number or a URL, read with gh issue view; an issue is never edited, so fix applies only to planPath. Without designDocs, the design lens looks for the design the plan cites, and for an issue it is skipped. The verdict describes the plan before any fix; when fix ran, report afterFix and unresolvedBlockers beside it. After it returns, report the verdict and the findings to the user and WAIT for orders: do not start executing the plan.',
  phases: [
    {
      title: 'Review',
      detail:
        'four lenses in parallel, read-only: design alignment (opus), code reality (sonnet), failure risk (opus), surplus and vision (opus)',
      model: 'opus',
    },
    {
      title: 'Verify',
      detail:
        'one skeptic (opus, high effort) checks every finding against the repo and the design, refuted unless the evidence holds, and sets the final severity',
      model: 'opus',
    },
    {
      title: 'Fix',
      detail:
        'only with fix: true and at least one blocker or major: edits the plan file in place (opus, high effort)',
      model: 'opus',
    },
  ],
};

const a = typeof args === 'string' ? JSON.parse(args) : args;
if (!a || (!a.planPath && !a.issue) || (a.planPath && a.issue)) {
  throw new Error(
    'adversarial-review requires args: { planPath: string } or { issue: string | number }, not both. Optional: designDocs, fix, models.',
  );
}
const { planPath, issue, designDocs = [], fix = false } = a;
const models = {
  design: 'opus',
  code: 'sonnet',
  risk: 'opus',
  surplus: 'opus',
  verifier: 'opus',
  fixer: 'opus',
  ...(a.models || {}),
};

// Severity scale, from worst to least. The verdict comes from this table in code,
// so the skeptic's opinion can explain the verdict but never contradict it.
const SEVERITIES = ['blocker', 'major', 'minor', 'nit'];
const SEVERITY_RULES = `Severity, pick exactly one:
- blocker: building the plan as written fails, builds the wrong thing, contradicts the design, breaks something that works today, or makes the platform depend on one model, customer or data provider against a goal in the Vision section of AGENTS.md.
- major: the plan can go ahead, but this will cause a real defect, rework or a missing test unless the plan changes first; or the plan adds a mechanism, validation, flag, screen, compatibility path or abstraction its problem does not need, or builds something new where the repo already has one.
- minor: worth fixing, small impact; a stale line number whose claim still holds is minor.
- nit: wording or presentation only.`;

const FINDINGS_SCHEMA = {
  type: 'object',
  required: ['findings'],
  properties: {
    designFound: {
      type: 'boolean',
      description: 'Design lens only: false when no design doc for this work could be found',
    },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['severity', 'summary', 'evidence', 'failure'],
        properties: {
          severity: { enum: SEVERITIES },
          summary: { type: 'string' },
          planSection: {
            type: 'string',
            description: 'Heading or excerpt of the plan or issue section the finding is about',
          },
          evidence: {
            type: 'string',
            description: 'The exact source: a design doc section, a file:line in the repo, or a quoted claim of the plan',
          },
          failure: {
            type: 'string',
            description: 'The concrete way it goes wrong if the plan is built as written; for surplus, the cost the extra part adds (a path to maintain, a model the platform now depends on, a duplicate that drifts)',
          },
          suggestedFix: { type: 'string' },
        },
      },
    },
  },
};

const VERIFY_SCHEMA = {
  type: 'object',
  required: ['verdicts', 'opinion'],
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'kept', 'reason'],
        properties: {
          id: { type: 'string' },
          kept: { type: 'boolean' },
          finalSeverity: { enum: SEVERITIES },
          duplicateOf: {
            type: 'string',
            description: 'The id of the finding this one repeats; set kept=false when used',
          },
          reason: {
            type: 'string',
            description: 'What you checked and what you found: why it holds, or why it is refuted',
          },
        },
      },
    },
    opinion: {
      type: 'string',
      description:
        'Three to six sentences: is this plan worth building, what is its biggest risk, and what must change first',
    },
  },
};

const FIX_SCHEMA = {
  type: 'object',
  required: ['status', 'edits', 'skipped'],
  properties: {
    status: { enum: ['done', 'blocked'] },
    edits: {
      type: 'array',
      items: {
        type: 'object',
        required: ['finding', 'before', 'after'],
        properties: {
          finding: { type: 'string', description: 'The id of the finding this edit resolves' },
          before: { type: 'string', description: 'The plan text as it was' },
          after: { type: 'string', description: 'The plan text as it is now' },
        },
      },
    },
    skipped: {
      type: 'array',
      items: {
        type: 'object',
        required: ['finding', 'reason'],
        properties: {
          finding: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
    blockedReason: { type: 'string' },
  },
};

const target = planPath
  ? `Plan file (read it first, absolute path): ${planPath}`
  : `GitHub issue ${issue}. Read it first with \`gh issue view ${issue} --comments\`; the body and the comments together are the plan.`;

const designDocsBlock =
  designDocs.length > 0
    ? `Design docs to read (paths relative to the repo root):\n${designDocs.map((d) => `- ${d}`).join('\n')}`
    : 'No design doc paths were given: find the design docs the plan cites (a plan normally names its design sources in a "Diseño"/"Design" line). When you find none, return designFound=false and no findings.';

const commonRules = `Read each file once, in full, with the Read tool. Issue independent reads as parallel tool calls in one turn: every extra turn re-sends the whole context.
Use relative paths from the repo root in every tool call, except for the plan file itself.
Every finding needs evidence you can point at and a concrete failure. A defense against an input the contract makes impossible, a hypothetical with no realistic trigger, a style preference, or scope the plan does not touch is not a finding. Surplus or coupling that a goal in the Vision section of AGENTS.md rules out is a finding, never a style preference.
Respect any "decisiones acordadas"/"agreed decisions" section: those are user decisions, never findings. The one exception: when a decision rests on a fact the code shows to be false, report that fact.
${SEVERITY_RULES}
Do NOT edit any file. Return findings only. Your final output is consumed by a script, not a human.`;

const LENSES = [
  {
    key: 'design',
    run: designDocs.length > 0 || Boolean(planPath),
    prompt: `You are reviewing an implementation plan for ALIGNMENT WITH THE TECH DESIGN.

${target}

${designDocsBlock}

Check, against the design docs only:
- Does every change in the plan match what the design specifies (contracts, data model, error shapes, sequencing, ADR constraints)?
- Does the plan miss scope the design assigns to this work, or pull in scope the design assigns elsewhere? Respect an explicit out-of-scope list.
- Are the design references in the plan (section numbers, ADR ids, acceptance-criteria ids) real and pointing at what the plan claims?

${commonRules}`,
  },
  {
    key: 'code',
    run: true,
    prompt: `You are reviewing an implementation plan for CODE REALITY: whether the codebase the plan describes exists as described.

${target}

Verify against the current repo (the working tree you are in):
- Every file path the plan names exists, or is marked as new.
- Every line reference (file.ts:123) still points at the code the plan says is there.
- Every function, class, type, export or pattern the plan says exists ("patrón de X", "espejo de Y", "hereda de Z") exists with that shape.
- Every assumption about current behaviour ("hoy X descarta Y", "el payload ya lleva Z") still holds.

${commonRules}`,
  },
  {
    key: 'surplus',
    run: true,
    prompt: `You are reviewing an implementation plan for SURPLUS AND FIT WITH THE VISION. The other reviewers look for what the plan misses. You look for what the plan carries without need, and for what it ties to one model.

${target}

Read AGENTS.md at the repo root first. When it has a "## Vision" section, its goals are your standard. Then read the code the plan touches. Look for:
- Surplus: a validation, flag, option, screen, abstraction, compatibility path or second mechanism that the problem in front of the plan does not need. Say what to remove, and show that the plan still solves its problem without it.
- Coupling: anything that makes the platform know about one model, customer or data provider, when it belongs in that model or outside the app.
- Reinvention: a new pattern, library, helper, mock or term where the repo already has one. Cite the existing one by file:line.
- Placement: code put in a shared package when it has one consumer.
- Under-sizing: a plan that covers only today's request when the problem it describes is bigger.
For these findings, the evidence is the plan section beside the goal or the existing code it conflicts with, and the failure is the cost of building it as written.

${commonRules}`,
  },
  {
    key: 'risk',
    run: true,
    prompt: `You are an ADVERSARIAL reviewer of an implementation plan. Your only objective is to find how this plan fails once it is built. Do not confirm that it works and do not praise it. Assume a fault exists and find it.

${target}

Read the code the plan touches, so each attack rests on how the code behaves today. Attack along these lines:
- Edge cases and error paths the plan never handles: empty input, a missing record, a timeout, a partial failure, a retry.
- Concurrency and ordering: two writers, a restart in the middle, events out of order.
- Sequencing: a step that leaves the build, the tests or the running system broken before a later step lands.
- Data and rollback: a migration or a format change with no way back, or old data the new code cannot read.
- Callers and contracts: a change that breaks a caller, a public contract or a stored format the plan does not mention.
- Tests: behaviour the plan adds or changes with no test that would catch a regression.
- Premises: an assumption the whole plan rests on, including one the design makes, that is false or unproven.
- Size: work the plan describes as small that touches far more than it says.

${commonRules}`,
  },
];

phase('Review');

const active = LENSES.filter((l) => l.run);
const skipped = LENSES.filter((l) => !l.run).map((l) => l.key);
if (skipped.length > 0) {
  log(`Skipped lens: ${skipped.join(', ')} (no design docs for an issue)`);
}

const results = await parallel(
  active.map((l) => () =>
    agent(l.prompt, {
      label: `review:${l.key}`,
      model: models[l.key],
      effort: 'medium',
      agentType: 'general-purpose',
      schema: FINDINGS_SCHEMA,
      phase: 'Review',
    }).then((r) => (r ? { key: l.key, ...r } : null)),
  ),
);

const done = results.filter(Boolean);
const deadLenses = active.map((l) => l.key).filter((k) => !done.some((r) => r.key === k));
if (deadLenses.length > 0) {
  log(`Lens died: ${deadLenses.join(', ')} — the verdict will be incomplete`);
}
const designMissing = done.some((r) => r.key === 'design' && r.designFound === false);
if (designMissing) {
  log('Design lens found no design doc for this work');
}

const findings = done.flatMap((r) =>
  r.findings.map((f, i) => ({ id: `${r.key}-${i + 1}`, lens: r.key, ...f })),
);
log(`Review done: ${findings.length} findings from ${done.length} lenses`);

let verification = null;
if (findings.length > 0) {
  phase('Verify');
  verification = await agent(
    `You are the skeptic of an adversarial review. ${active.length} reviewers were told to find faults in a plan, so some of their findings are invented. Check every finding yourself and keep only the ones that hold.

${target}
${designDocs.length > 0 ? `\n${designDocsBlock}\n` : ''}
For each finding:
- Check its evidence against the repo, the design docs and the plan. Read the source; do not trust the reviewer's quote.
- Default to refuted. Keep it only when the evidence holds and the failure it describes can happen.
- Refute a defense against an input the contract makes impossible, a hypothetical with no realistic trigger, a style preference, a re-opened decision from an "agreed decisions" section, and scope the plan does not touch.
- Surplus or coupling that a goal in the Vision section of AGENTS.md rules out is never a style preference. Keep a surplus finding when the plan still solves its problem without the part it names.
- When one finding asks to add a defense and another asks to remove the same part, judge them against the Vision goals and keep one.
- When two findings describe the same fault, keep the better one and mark the other with duplicateOf.
- Set finalSeverity for each kept finding. You may raise or lower the reviewer's severity.

${SEVERITY_RULES}

Then write your opinion: is this plan worth building, what is its biggest risk, and what must change first.

Do NOT edit any file. Your final output is consumed by a script, not a human.

Findings:

${JSON.stringify(findings, null, 2)}`,
    {
      label: 'verify',
      model: models.verifier,
      effort: 'high',
      agentType: 'general-purpose',
      schema: VERIFY_SCHEMA,
      phase: 'Verify',
    },
  );
}

if (findings.length > 0 && !verification) {
  return {
    status: 'agent-died',
    verdict: 'incomplete',
    afterFix: null,
    reason: 'the skeptic died or was skipped, so no finding is verified',
    opinion: null,
    target: planPath || `issue ${issue}`,
    totals: null,
    findings: [],
    unverified: findings,
    dropped: [],
    lenses: { ran: done.map((r) => r.key), skipped, died: deadLenses, designMissing },
    fix: null,
    unresolvedBlockers: [],
  };
}

const verdictById = new Map((verification ? verification.verdicts : []).map((v) => [v.id, v]));
const unchecked = findings.filter((f) => !verdictById.has(f.id));
if (unchecked.length > 0) {
  log(`The skeptic gave no verdict on ${unchecked.length} findings; they stay at their reviewer severity`);
}
const kept = findings
  .filter((f) => {
    const v = verdictById.get(f.id);
    return !v || v.kept;
  })
  .map((f) => {
    const v = verdictById.get(f.id);
    return { ...f, severity: (v && v.finalSeverity) || f.severity, verified: Boolean(v), check: v ? v.reason : null };
  })
  .sort((x, y) => SEVERITIES.indexOf(x.severity) - SEVERITIES.indexOf(y.severity));
const dropped = findings
  .filter((f) => {
    const v = verdictById.get(f.id);
    return v && !v.kept;
  })
  .map((f) => {
    const v = verdictById.get(f.id);
    return { id: f.id, lens: f.lens, summary: f.summary, reason: v.reason, duplicateOf: v.duplicateOf || null };
  });

const count = (s) => kept.filter((f) => f.severity === s).length;
const totals = { blocker: count('blocker'), major: count('major'), minor: count('minor'), nit: count('nit') };

// A missing lens never gives a pass: a blocker still blocks, anything else is incomplete.
let verdict;
if (totals.blocker > 0) verdict = 'blocked';
else if (deadLenses.length > 0) verdict = 'incomplete';
else if (totals.major > 0) verdict = 'pass-with-fixes';
else verdict = 'pass';
log(`Verdict: ${verdict} — ${totals.blocker} blocker, ${totals.major} major, ${totals.minor} minor, ${totals.nit} nit; ${dropped.length} dropped`);

let fixResult = null;
const toFix = kept.filter((f) => f.severity === 'blocker' || f.severity === 'major');
if (fix && planPath && toFix.length > 0) {
  phase('Fix');
  fixResult = await agent(
    `You are fixing an implementation plan in place. An adversarial review found blockers and major problems, and a skeptic verified each one.

Plan file to edit: ${planPath}

Rules:
- Resolve each finding below by editing the plan file directly (Read, then Edit). Fix every blocker; fix a major when the fix is clear from the finding.
- Preserve the plan's structure, language and any "decisiones acordadas"/"agreed decisions": those are user decisions, never change them.
- When removing a part resolves a finding as well as adding one would, remove it. Read the Vision section of AGENTS.md at the repo root, when there is one, before you add anything to the plan.
- If a finding needs a decision only the user can make, skip it with the reason "needs user decision: ...". A finding that says the plan covers less than the problem always needs one: never grow the plan's scope yourself.
- For each edit, return the plan text before and after, so the user can see what changed.
- Use relative paths from the repo root for any repo file you read; the plan file path above is absolute.

Findings to fix:

${JSON.stringify(toFix, null, 2)}`,
    {
      label: 'fix-plan',
      model: models.fixer,
      effort: 'high',
      schema: FIX_SCHEMA,
      phase: 'Fix',
    },
  );
  if (!fixResult) log('The fixer died or was skipped; the plan is unchanged');
} else if (fix && issue) {
  log('fix is ignored for an issue: the issue is never edited');
}

const unresolvedBlockers = kept
  .filter((f) => f.severity === 'blocker')
  .filter((f) => !fixResult || !fixResult.edits.some((e) => e.finding === f.id))
  .map((f) => f.id);

const fixRan = Boolean(fix && planPath && toFix.length > 0);

let status = 'done';
if (deadLenses.length > 0) status = 'partial';
if (fixRan && (!fixResult || fixResult.status === 'blocked')) status = 'fix-blocked';

// Nothing re-reviews the edited plan, so a fix never turns the verdict into a pass.
let afterFix = null;
if (fixRan) {
  if (!fixResult) afterFix = 'fixer-died';
  else afterFix = unresolvedBlockers.length > 0 ? 'blockers-remain' : 'blockers-edited';
}

return {
  status,
  // The verdict describes the plan as it was reviewed, before any fix. Read afterFix
  // and unresolvedBlockers beside it.
  verdict,
  afterFix,
  opinion: verification ? verification.opinion : 'No findings to verify.',
  target: planPath || `issue ${issue}`,
  totals,
  findings: kept,
  dropped,
  lenses: { ran: done.map((r) => r.key), skipped, died: deadLenses, designMissing },
  fix: fixResult,
  unresolvedBlockers,
};
