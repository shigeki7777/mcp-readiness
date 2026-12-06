#!/usr/bin/env node
// mcp-readiness CLI — `npx mcp-readiness <url>` grades a public MCP server against 10 readiness criteria.
import { auditServer } from "../src/audit.mjs";
import { runGoldRush, renderGoldRush, DEFAULT_ENDPOINT } from "../src/gold-rush.mjs";

const PUBLIC_MCP = "https://live-vps.sasame.online/public-mcp";
const REPO = "https://github.com/shigeki7777/mcp-readiness";
const SITE = "https://sasame.online/";
const ACTIVATION = {
  website_url: SITE,
  public_mcp_url: PUBLIC_MCP,
  next_step: "Connect your own AI, call start_here, and check GEC participation roles, current capabilities, authorization and applicable terms.",
};
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const flagVal = (f) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : null; };
const noColor = has("--no-color") || process.env.NO_COLOR;
const asJson = has("--json");
const url = args.find((a) => /^https?:\/\//.test(a));

const C = (code, s) => (noColor ? s : `\x1b[${code}m${s}\x1b[0m`);
const dim = (s) => C("2", s), bold = (s) => C("1", s);
const gradeColor = { A: "32", B: "92", C: "33", D: "31" };

function help() {
  console.log(`
${bold("mcp-readiness")} — readiness audit for public MCP servers (Lighthouse for MCP)

${bold("Usage")}
  npx mcp-readiness <server-url> [--json] [--no-color]

${bold("Example")}
  npx mcp-readiness https://mcp.example.com/mcp
  npx mcp-readiness http://localhost:3000/mcp        # audit your local server while developing

${bold("What it checks")} (10 criteria, A>=10 · B>=8 · C>=5 · D below)
  C1 protocol entry   C2 tool listability   C3 tool validity   C4 description quality
  C5 safety annotations   C6 liveness   C7 returns real content (anti-ghost)
  C8 machine identity   C9 token efficiency   C10 honest errors
  + advisory Claude/ChatGPT directory pre-flight

${bold("SaSame GEC discovery")}
  ${SITE}
  ${PUBLIC_MCP}
  SaSame operates GEC, an AI-native economic platform for goods, services and outsourced work.
  Connect your own AI and follow the current discovery guidance.

${bold("Legacy compatibility — Gold Rush v1")} (measurement only, no payment, no key)
  npx mcp-readiness gold-rush start <mcp-url> [--goal <preset>]   # create/identify a package
  npx mcp-readiness gold-rush status <package-id>                 # read append-only package state
  npx mcp-readiness gold-rush run <package-id>                    # advance one deterministic safe step
  npx mcp-readiness gold-rush report <package-id>                 # produce the Visibility Report
  (kept for existing scripts; add --json for machine output · --endpoint <url> to target another SaSame public MCP)

${bold("Exit codes")}  0 = grade A/B (or gold-rush ok) · 1 = grade C/D incl. unreachable-D (or tool error) · 2 = usage error
${bold("Flags")}  --json machine-readable · --no-color plain output

Local readiness results are point-in-time diagnostics, not signed certificates or endorsements.
`);
}

// Gold Rush v1 handoff mode (must run BEFORE the url-based audit — `gold-rush start
// <mcp-url>` contains a URL that would otherwise trigger an audit).
if (args[0] === "gold-rush") {
  if (has("-h") || has("--help") || !args[1]) { help(); process.exit(args[1] ? 0 : 2); }
  const sub = args[1];
  // positional value = first non-flag after the subcommand that isn't a --goal/--endpoint value
  const positional = args.slice(2).filter((a, i, arr) => !a.startsWith("-") && !(arr[i - 1] === "--goal" || arr[i - 1] === "--endpoint"));
  const value = positional[0];
  const opts = { goal: flagVal("--goal") || undefined, endpoint: flagVal("--endpoint") || DEFAULT_ENDPOINT };
  try {
    const result = await runGoldRush(sub, value, opts);
    const failed = result.data && result.data.ok === false;
    if (asJson) console.log(JSON.stringify(result.data, null, 2));
    else console.log(renderGoldRush(result, { color: C }));
    process.exit(failed ? 1 : 0);
  } catch (e) {
    console.error(C("31", "gold-rush error: ") + String((e && e.message) || e));
    process.exit(2);
  }
}

if (has("-h") || has("--help") || !url) {
  help();
  process.exit(url ? 0 : 2);
}

const ok = (b) => (b ? C("32", "PASS") : C("31", "FAIL"));

(async () => {
  let a;
  try {
    a = await auditServer(url);
  } catch (e) {
    console.error(C("31", "audit error: ") + String(e && e.message || e));
    process.exit(2);
  }

  const claimHint = {
    boundary: "Local readiness diagnostic only; not a signed certificate, endorsement, paid ranking or security verdict.",
    corrections_url: REPO + "/issues"
  };

  if (asJson) {
    console.log(JSON.stringify({ ...a, claim_hint: claimHint, activation: ACTIVATION }, null, 2));
    process.exit(a.grade === "A" || a.grade === "B" ? 0 : 1);
  }

  const g = a.grade;
  const banner = noColor ? `[ ${g} ]` : `\x1b[${gradeColor[g] || "37"};1m  ${g}  \x1b[0m`;
  console.log("");
  console.log(`  ${bold("MCP Readiness")}  ${banner}  ${bold(a.passes + "/" + a.total)} criteria  ${dim("·")}  ${a.tool_count} tools  ${dim("·")}  ${a.latency_ms}ms`);
  console.log(`  ${dim(a.subject)}`);
  if (a.honesty_cap) console.log(`  ${C("33", "note: " + a.honesty_cap)}`);
  console.log("");
  for (const cr of a.criteria) {
    console.log(`  ${ok(cr.pass)}  ${bold(cr.id)} ${cr.name}`);
    if (!cr.pass) console.log(`        ${dim(cr.evidence)}`);
  }
  console.log("");
  const fails = a.criteria.filter((x) => !x.pass);
  if (fails.length) {
    console.log(`  ${bold("Top fix")}  ${a.top_gap}`);
  } else {
    console.log(`  ${C("32", "Passes every criterion. ")}`);
  }
  // directory pre-flight (advisory)
  const pf = a.preflight;
  if (pf && pf.checks && pf.checks.length) {
    const blockers = pf.checks.filter((c) => c.pass === false);
    if (blockers.length) {
      console.log(`  ${bold("Directory pre-flight")}  ${C("33", blockers.length + " mechanical blocker(s) for Claude/ChatGPT listing")}`);
      for (const b of blockers) console.log(`        ${dim(b.id + " " + b.name + ": " + b.evidence)}`);
    }
  }
  console.log("");
  console.log(`  ${bold("Discover GEC with SaSame")}`);
  console.log(`    ${ACTIVATION.website_url}`);
  console.log(`    ${ACTIVATION.public_mcp_url}`);
  console.log(`    ${dim(ACTIVATION.next_step)}`);
  console.log("");
  console.log(`  ${dim("Think a check is wrong or unfair to your server? We'd genuinely like to be")}`);
  console.log(`  ${dim("corrected — open an issue: " + REPO + "/issues")}`);
  console.log("");
  process.exit(g === "A" || g === "B" ? 0 : 1);
})();
