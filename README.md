# mcp-readiness

**Lighthouse for MCP servers.** Grade a public Model Context Protocol server against 10 spec-bound readiness criteria from the command line, in CI, or as a GitHub Action.

SaSame operates GEC (Global Ecosystem), an AI-native economic platform for buying and selling goods and services and outsourcing work. SaSame consulting supports GEC onboarding, integration, adoption and customer success. Official website: [sasame.online](https://sasame.online/).

`mcp-readiness` is an independent, open-source MCP readiness diagnostic for use in integration and automation work. It is not a consulting contract or certification. Legacy Gold Rush references are compatibility fields; consult the live Public MCP for current GEC discovery and participation guidance.

## Quick start

```bash
npx mcp-readiness https://mcp.example.com/mcp
```

Audit a local server while developing:

```bash
npx mcp-readiness http://localhost:3000/mcp
```

Machine-readable output:

```bash
npx mcp-readiness https://mcp.example.com/mcp --json --no-color
```

Global install is optional:

```bash
npm i -g mcp-readiness
mcp-readiness https://mcp.example.com/mcp
```

No SaSame API key, payment credential, wallet credential, or secret is required to run the readiness audit.

### Request or offer a repeatable discovery check

If you need help checking a public MCP/API endpoint, or can provide this kind of bounded service, use the [GEC participant intake and free discovery-check sample](https://github.com/shigeki7777/sasame-mcp/issues/2#issuecomment-7488645913). Share only a public HTTPS URL and the intended result. The sample is free and the intake is nonbinding; it does not create a paid order. For recurring checks, the CLI's JSON output can be consumed directly by a script or CI job without an LLM.

## What it checks

The CLI grades 10 readiness criteria:

1. **Protocol entry** — the server can negotiate a supported MCP entry path.
2. **Tool listability** — tools can be enumerated.
3. **Tool validity** — tool schemas are structurally usable.
4. **Description quality** — tools contain useful human/agent-readable descriptions.
5. **Safety annotations** — annotations communicate behavioral expectations where applicable.
6. **Liveness** — the protocol entry completes within the readiness bound.
7. **Real content / anti-ghost** — a tool call returns meaningful content instead of a hollow success.
8. **Machine identity** — the endpoint exposes usable server identity information.
9. **Token efficiency** — the tool surface is reasonably economical for agents to ingest.
10. **Honest errors** — unsupported or invalid requests fail honestly rather than pretending to succeed.

It also emits an advisory Claude/ChatGPT directory pre-flight. The pre-flight is not a security certification or listing guarantee.

Grades:

- **A**: 10/10
- **B**: 8–9
- **C**: 5–7
- **D**: below 5 or an honesty/liveness boundary that prevents a higher truthful grade

## Protocol behavior

Current releases use dual-stack MCP entry negotiation. The client attempts the modern discovery path where supported and falls back through the bounded legacy negotiation path when appropriate.

The readiness decision tree is designed to avoid false-negative D grades caused solely by protocol-era differences. Tests cover modern discovery, legacy initialization, revision fallback, and canonical negotiation parity.

## JSON output and SaSame handoff

`--json` includes the audit result plus an `activation` object. The proposed 0.9.0 release emits current, public-safe GEC discovery metadata:

```json
{
  "activation": {
    "website_url": "https://sasame.online/",
    "public_mcp_url": "https://live-vps.sasame.online/public-mcp",
    "next_step": "Connect your own AI, call start_here, and check GEC participation roles, current capabilities, authorization and applicable terms."
  }
}
```

This changes the pre-1.0 activation object: obsolete baseline and legacy GEC URL fields from 0.8.0 are removed. Gold Rush command syntax is retained for compatible endpoints only. Published npm 0.8.0 remains unchanged until 0.9.0 is released.

## Hosted readiness capability

The local CLI is reproducible and forkable. The current Public MCP may offer a bounded read-only readiness audit; consult its live tool list. Historical Observatory measurements are not a current certification service.

Public MCP / readiness entry:

<https://live-vps.sasame.online/public-mcp>

The old hosted readiness baseline is a historical URL, not a supported current entry point.

If a readiness check is wrong or unfair to a server, open an issue here rather than treating the grade as unquestionable truth:

<https://github.com/shigeki7777/mcp-readiness/issues>

A readiness grade is **not** a malware scan, endorsement, paid ranking, custody relationship, regulatory certification, or tax document.

## GitHub Action

Example:

```yaml
name: MCP readiness

on:
  push:
  pull_request:

jobs:
  readiness:
    runs-on: ubuntu-latest
    steps:
      - uses: shigeki7777/mcp-readiness@main
        with:
          url: https://mcp.example.com/mcp
```

For reproducible production CI, pin the action to a release tag or commit instead of `main`.

## Exit codes

- `0` — grade A/B, or successful legacy Gold Rush command
- `1` — grade C/D, unreachable-D, or a Gold Rush tool result with `ok:false`
- `2` — usage/client error

## Legacy compatibility: Gold Rush v1

The released CLI retains Gold Rush v1 commands for existing scripts. Current hosted support is not guaranteed. It is **legacy compatibility and measurement**, not SaSame's current company-wide product identity.

```bash
npx mcp-readiness gold-rush start <mcp-url> [--goal <preset>]
npx mcp-readiness gold-rush status <package-id>
npx mcp-readiness gold-rush run <package-id>
npx mcp-readiness gold-rush report <package-id>
```

Use `--json` for machine-readable output and `--endpoint <url>` to target another compatible SaSame public MCP endpoint.

The Gold Rush compatibility path does not imply payment, commercial availability, endorsement, or organic market validation.

## Security and privacy boundaries

The CLI does not intentionally read SaSame tokens, npm tokens, GitHub tokens, API keys, bearer tokens, passwords, private keys, or wallet secrets. The readiness client is intended for public MCP endpoints and local development endpoints supplied by the operator.

Do not point the tool at systems you are not authorized to test. A readiness audit is not a substitute for a security review.

## Relationship to SaSame

The CLI is a diagnostic capability. SaSame operates GEC as its primary platform, with consulting supporting participants. Use your own AI, the official site or the live Public MCP to discover buyer, provider and verifier participation. Actual availability and authorization depend on live responses and applicable terms; no guaranteed work, payment or acceptance is implied.

## License

MIT. See [LICENSE](LICENSE).
