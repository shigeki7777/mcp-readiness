// tools/list pagination (issue #8) — plain-assert style, no framework.
// A server must not be able to hide broken/bloated tools behind result.nextCursor:
// the audit follows the cursor (bounded) and grades the aggregated tool surface.
import http from "node:http";
import { auditServer, TOOLS_LIST_MAX_PAGES, TOOLS_LIST_MAX_TOOLS } from "../src/audit.mjs";

let passed = 0;
function check(name, cond, detail) {
  if (!cond) throw new Error("FAIL: " + name + (detail ? " — " + JSON.stringify(detail) : ""));
  passed++;
  console.log("ok - " + name);
}
const crit = (r, id) => r.criteria.find((c) => c.id === id);

function goodTool(name) {
  return {
    name,
    description: "Look up " + name.replace(/_/g, " ") + " records and return a detailed summary",
    inputSchema: { type: "object", properties: { query: { type: "string" } } },
    annotations: { title: name, readOnlyHint: true },
  };
}
function brokenTool(i) {
  // Empty description, no inputSchema, no safety annotations — plus padding so 200 of
  // these blow the C9 decoded-payload budget once they are actually counted.
  return { name: "hidden_broken_" + String(i).padStart(3, "0"), description: "", padding: "x".repeat(280) };
}

// Legacy-only mock MCP server. onToolsList(cursor) returns the result object for that
// tools/list page. Records every tools/list call (cursor + session header).
async function startMock(onToolsList) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      let msg = {};
      try { msg = JSON.parse(body || "{}"); } catch (_) {}
      const headers = { "content-type": "application/json", "mcp-session-id": "pagination-test-session" };
      const reply = (result) => {
        res.writeHead(200, headers);
        res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id ?? null, result }));
      };
      const replyError = (code, message) => {
        res.writeHead(200, headers);
        res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } }));
      };
      if (msg.method === "initialize") {
        reply({
          protocolVersion: (msg.params && msg.params.protocolVersion) || "2025-11-25",
          capabilities: { tools: {} },
          serverInfo: { name: "pagination-mock", version: "1.0.0" },
        });
      } else if (msg.method === "tools/list") {
        const cursor = msg.params ? msg.params.cursor : undefined;
        calls.push({ cursor, sessionId: req.headers["mcp-session-id"] || null });
        reply(onToolsList(cursor));
      } else if (msg.method === "tools/call") {
        reply({ content: [{ type: "text", text: "Substantive mock content: the requested record was found and summarized in detail." }] });
      } else if (msg.method === "notifications/initialized") {
        res.writeHead(202);
        res.end();
      } else {
        replyError(-32601, "method not found");
      }
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    url: "http://127.0.0.1:" + server.address().port + "/mcp",
    calls,
    close: () => new Promise((r) => { server.close(r); if (server.closeAllConnections) server.closeAllConnections(); }),
  };
}

async function withMock(onToolsList, fn) {
  const mock = await startMock(onToolsList);
  try { return await fn(mock); } finally { await mock.close(); }
}

check("exported bounds are 20 pages / 2000 tools",
  TOOLS_LIST_MAX_PAGES === 20 && TOOLS_LIST_MAX_TOOLS === 2000,
  { TOOLS_LIST_MAX_PAGES, TOOLS_LIST_MAX_TOOLS });

// 1. Evasion fixture: 1 good tool on page 1, 200 hidden broken tools on page 2.
await withMock(
  (cursor) => cursor === undefined
    ? { tools: [goodTool("search_records")], nextCursor: "page-2" }
    : { tools: Array.from({ length: 200 }, (_, i) => brokenTool(i + 1)) },
  async ({ url, calls }) => {
    const r = await auditServer(url);
    check("evasion: tool_count counts both pages (201)", r.tool_count === 201, r.tool_count);
    check("evasion: tool_list_pages=2 and complete", r.tool_list_pages === 2 && r.tool_list_complete === true, r);
    check("evasion: C2 passes (list fully fetched)", crit(r, "C2").pass === true, crit(r, "C2"));
    check("evasion: C3 fails on hidden broken tools", crit(r, "C3").pass === false, crit(r, "C3"));
    check("evasion: C4 fails on hidden empty descriptions", crit(r, "C4").pass === false, crit(r, "C4"));
    check("evasion: C5 fails (annotations on 1/201)", crit(r, "C5").pass === false, crit(r, "C5"));
    check("evasion: C9 fails on summed payload across 2 pages",
      crit(r, "C9").pass === false && /across 2 pages/.test(crit(r, "C9").evidence), crit(r, "C9"));
    check("evasion: grade is not A", r.grade !== "A", r.grade);
    check("evasion: same session id on every tools/list page",
      calls.length === 2 && calls.every((c) => c.sessionId === "pagination-test-session"), calls);
  },
);

// 2. Honest 3-page pagination still earns 10/10 A.
const honestPages = {
  undefined: { tools: [goodTool("alpha_lookup"), goodTool("beta_lookup")], nextCursor: "p2" },
  p2: { tools: [goodTool("gamma_lookup"), goodTool("delta_lookup")], nextCursor: "p3" },
  p3: { tools: [goodTool("epsilon_lookup"), goodTool("zeta_lookup")] },
};
await withMock(
  (cursor) => honestPages[String(cursor)],
  async ({ url, calls }) => {
    const r = await auditServer(url);
    check("honest: 10/10 grade A across 3 pages", r.passes === 10 && r.grade === "A", r);
    check("honest: tool_count=6, pages=3, complete",
      r.tool_count === 6 && r.tool_list_pages === 3 && r.tool_list_complete === true, r);
    check("honest: cursors followed in order",
      JSON.stringify(calls.map((c) => c.cursor ?? null)) === JSON.stringify([null, "p2", "p3"]), calls);
    check("honest: C9 evidence notes page count", /across 3 pages/.test(crit(r, "C9").evidence), crit(r, "C9"));
  },
);

// 3. Repeated cursor: stop (no hang), C2 fails as pagination incomplete.
await withMock(
  () => ({ tools: [goodTool("loop_lookup")], nextCursor: "loop" }),
  async ({ url, calls }) => {
    const r = await Promise.race([
      auditServer(url),
      new Promise((_, reject) => setTimeout(() => reject(new Error("audit hung on repeated cursor")), 10000)),
    ]);
    check("repeated cursor: fetching stops after 2 pages", calls.length === 2 && r.tool_list_pages === 2, calls);
    check("repeated cursor: C2 fails, pagination incomplete",
      crit(r, "C2").pass === false && /pagination incomplete: repeated nextCursor/.test(crit(r, "C2").evidence), crit(r, "C2"));
    check("repeated cursor: tool_list_complete=false", r.tool_list_complete === false, r);
  },
);

// 4a. Page bound respected, with truncation evidence.
await withMock(
  (cursor) => {
    const n = cursor === undefined ? 1 : Number(String(cursor).split("-")[1]);
    return { tools: [goodTool("page_tool_" + n)], nextCursor: "page-" + (n + 1) };
  },
  async ({ url, calls }) => {
    const r = await auditServer(url, { toolsListMaxPages: 2 });
    check("page bound: stops at 2 pages / 2 tools", calls.length === 2 && r.tool_list_pages === 2 && r.tool_count === 2, r);
    check("page bound: C2 fails with truncation evidence",
      crit(r, "C2").pass === false && /pagination incomplete: page bound reached.*truncated/.test(crit(r, "C2").evidence), crit(r, "C2"));
    check("page bound: tool_list_complete=false", r.tool_list_complete === false, r);
  },
);

// 4b. Tool bound respected, with truncation evidence.
await withMock(
  (cursor) => cursor === undefined
    ? { tools: [goodTool("bound_a"), goodTool("bound_b"), goodTool("bound_c")], nextCursor: "more" }
    : { tools: [goodTool("bound_d"), goodTool("bound_e"), goodTool("bound_f")] },
  async ({ url }) => {
    const r = await auditServer(url, { toolsListMaxTools: 4 });
    check("tool bound: aggregate truncated to 4 tools", r.tool_count === 4 && r.tool_list_pages === 2, r);
    check("tool bound: C2 fails with truncation evidence",
      crit(r, "C2").pass === false && /pagination incomplete: tool bound reached.*truncated/.test(crit(r, "C2").evidence), crit(r, "C2"));
    check("tool bound: tool_list_complete=false", r.tool_list_complete === false, r);
  },
);

// 4c. Oversized later page: bounded append must not spread 150000 entries (RangeError).
await withMock(
  (cursor) => cursor === undefined
    ? { tools: [goodTool("oversized_a"), goodTool("oversized_b")], nextCursor: "oversized" }
    : { tools: Array.from({ length: 150000 }, () => ({})) },
  async ({ url }) => {
    const r = await auditServer(url, { toolsListMaxTools: 4 });
    check("oversized later page: no throw, tool_count truncated to 4",
      r.tool_count === 4 && r.tool_list_pages === 2, r);
    check("oversized later page: tool_list_complete=false", r.tool_list_complete === false, r);
    check("oversized later page: C2 fails truncated at 4 tools bound",
      crit(r, "C2").pass === false && /pagination incomplete: tool bound reached.*truncated at 4 tools bound/.test(crit(r, "C2").evidence), crit(r, "C2"));
    const c9Bytes = Number(crit(r, "C9").evidence.split("payload ")[1].split(" bytes")[0]);
    check("oversized later page: C9 sums full payload across 2 pages (>400000 bytes)",
      crit(r, "C9").pass === false && c9Bytes > 400000 && /across 2 pages/.test(crit(r, "C9").evidence), crit(r, "C9"));
  },
);

// 4d. Bound normalization: finite numbers floor to a positive integer (minimum 1).
await withMock(
  () => ({ tools: [goodTool("bound_half_a"), goodTool("bound_half_b")] }),
  async ({ url }) => {
    const r = await auditServer(url, { toolsListMaxTools: 0.5 });
    check("bound normalization: 0.5 tools budget is 1",
      r.tool_count === 1 && r.tool_list_complete === false && /truncated at 1 tools bound/.test(crit(r, "C2").evidence), r);
  },
);
await withMock(
  (cursor) => {
    const n = cursor === undefined ? 1 : Number(String(cursor).split("-")[1]);
    return { tools: [goodTool("bound_pages_" + n)], nextCursor: "page-" + (n + 1) };
  },
  async ({ url, calls }) => {
    const r = await auditServer(url, { toolsListMaxPages: 2.9 });
    check("bound normalization: 2.9 pages budget is 2",
      calls.length === 2 && r.tool_list_pages === 2 && r.tool_count === 2 && r.tool_list_complete === false, r);
  },
);
await withMock(
  () => ({ tools: [goodTool("bound_zero_a"), goodTool("bound_zero_b")] }),
  async ({ url }) => {
    const r = await auditServer(url, { toolsListMaxTools: 0 });
    check("bound normalization: 0 tools budget is 1",
      r.tool_count === 1 && r.tool_list_complete === false && /truncated at 1 tools bound/.test(crit(r, "C2").evidence), r);
  },
);

// 5a. Invalid cursor: pagination incomplete, no further fetch.
await withMock(
  () => ({ tools: [goodTool("invalid_cursor_lookup")], nextCursor: 42 }),
  async ({ url, calls }) => {
    const r = await auditServer(url);
    check("invalid cursor: no second fetch, C2 fails incomplete",
      calls.length === 1 && crit(r, "C2").pass === false &&
      /pagination incomplete: invalid nextCursor/.test(crit(r, "C2").evidence) && r.tool_list_complete === false,
      crit(r, "C2"));
  },
);

// 5b. Later page without result.tools[]: pagination incomplete.
await withMock(
  (cursor) => cursor === undefined
    ? { tools: [goodTool("first_page_lookup")], nextCursor: "p2" }
    : { nextCursor: "p3" },
  async ({ url }) => {
    const r = await auditServer(url);
    check("later page failure: C2 fails incomplete",
      crit(r, "C2").pass === false &&
      /pagination incomplete: later tools\/list page failed/.test(crit(r, "C2").evidence) && r.tool_list_complete === false,
      crit(r, "C2"));
  },
);

// 6. Non-paginating server: behavior and evidence unchanged.
await withMock(
  () => ({ tools: [goodTool("plain_alpha"), goodTool("plain_beta")] }),
  async ({ url, calls }) => {
    const r = await auditServer(url);
    check("single page: 10/10 grade A, one fetch", r.passes === 10 && r.grade === "A" && calls.length === 1, r);
    check("single page: tool_list_pages=1 and complete", r.tool_list_pages === 1 && r.tool_list_complete === true, r);
    check("single page: C2 evidence unchanged", crit(r, "C2").evidence === "2 tools", crit(r, "C2"));
    check("single page: C9 evidence unchanged",
      /^decoded tools\/list result payload \d+ bytes$/.test(crit(r, "C9").evidence), crit(r, "C9"));
  },
);

console.log("\n" + passed + " checks passed — tools/list pagination");
