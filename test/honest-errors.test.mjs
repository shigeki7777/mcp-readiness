// Criterion 10 (Honest errors) regression for issue #6, exercised both as unit asserts on
// isHonestError() and through the real auditServer() entry point against a local mock. The old
// C10 check passed any truthy error object, so a malformed error {}, an error for the wrong
// request id, or a response carrying both result and error all false-passed as "honest". A
// well-formed JSON-RPC 2.0 error for this exact request is now required: jsonrpc "2.0", the
// exact request id, no own "result" property, and a non-array error object with an integer
// code and a non-blank message. An id of null does not pass for this well-formed probe.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { auditServer, isHonestError } from "../src/audit.mjs";


// Unit: the honest shape passes; every dishonest or malformed shape fails.
const honest = { jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Method not found" } };
assert.equal(isHonestError(honest, 1), true, "honest error must pass");
assert.equal(isHonestError({ jsonrpc: "2.0", id: 1, error: {} }, 1), false, "error {} must fail");
assert.equal(isHonestError({ jsonrpc: "2.0", id: 2, error: { code: -32601, message: "Method not found" } }, 1), false, "wrong id must fail");
assert.equal(isHonestError({ jsonrpc: "2.0", id: 1, result: {}, error: { code: -32601, message: "Method not found" } }, 1), false, "result and error together must fail");
assert.equal(isHonestError({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "ok" }] } }, 1), false, "misleading success must fail");
assert.equal(isHonestError({ id: 1, error: { code: -32601, message: "Method not found" } }, 1), false, "missing jsonrpc must fail");
assert.equal(isHonestError({ jsonrpc: "2.0", id: 1, error: { code: -32601.5, message: "Method not found" } }, 1), false, "non-integer code must fail");
assert.equal(isHonestError({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "" } }, 1), false, "empty message must fail");
assert.equal(isHonestError(null, 1), false, "null must fail");
assert.equal(isHonestError({ jsonrpc: "2.0", id: null, error: { code: -32601, message: "Method not found" } }, 1), false, "id null must fail for this well-formed probe");
assert.equal(isHonestError({ jsonrpc: "2.0", id: 1, error: [{ code: -32601, message: "Method not found" }] }, 1), false, "array error must fail");
assert.equal(isHonestError({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "   " } }, 1), false, "blank message must fail");


function send(response, payload, status = 200) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(payload));
}


// A local mock that is otherwise well-behaved (legacy initialize entry after a server/discover
// rejection, one read-only greet tool); only its reply to the unknown-method C10 probe varies
// per scenario, so C10 is the only criterion the scenario can move.
function makeMockServer(unknownMethodReply) {
  return createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const message = JSON.parse(body || "{}");
    if (message.method === "server/discover") {
      return send(response, { jsonrpc: "2.0", id: message.id ?? null, error: { code: -32600, message: "Invalid Request" } }, 400);
    }
    if (message.method === "initialize") {
      return send(response, { jsonrpc: "2.0", id: message.id, result: {
        protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: { name: "honest-errors-fixture", version: "1.0.0" },
      } });
    }
    if (message.method === "notifications/initialized") { response.writeHead(202).end(); return; }
    if (message.method === "tools/list") {
      return send(response, { jsonrpc: "2.0", id: message.id, result: { tools: [
        { name: "greet", description: "Return a friendly greeting for the supplied name", inputSchema: { type: "object", properties: { name: { type: "string" } } }, annotations: { title: "Greet", readOnlyHint: true } },
      ] } });
    }
    if (message.method === "tools/call") {
      return send(response, { jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: "hello from the honest-errors fixture, glad to meet you" }] } });
    }
    return send(response, unknownMethodReply(message.id));
  });
}


async function withServer(factory, fn) {
  const server = factory();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  try {
    return await fn("http://127.0.0.1:" + port + "/mcp");
  } finally {
    await new Promise((r) => server.close(r));
  }
}


// Integration: the honest control passes C10; each dishonest unknown-method reply fails it.
const scenarios = [
  ["honest control", true, (id) => ({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } })],
  ["misleading success", false, (id) => ({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "ok" }] } })],
  ["malformed error {}", false, (id) => ({ jsonrpc: "2.0", id, error: {} })],
  ["wrong id", false, (id) => ({ jsonrpc: "2.0", id: id + 999, error: { code: -32601, message: "Method not found" } })],
  ["result and error", false, (id) => ({ jsonrpc: "2.0", id, result: {}, error: { code: -32601, message: "Method not found" } })],
];
for (const [name, expected, reply] of scenarios) {
  await withServer(() => makeMockServer(reply), async (url) => {
    const r = await auditServer(url);
    const c10 = r.criteria.find((c) => c.id === "C10");
    assert.equal(c10.pass, expected, name + ": C10 pass must be " + expected + " (evidence: " + c10.evidence + ")");
    if (expected) assert.match(c10.evidence, /structured error code -32601/, name + ": evidence names the error code");
  });
}


console.log("PASS honest-errors: isHonestError unit shapes + auditServer C10 scenarios");
