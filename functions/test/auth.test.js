// Access-control tests for the two HTTP functions. No network and no Firebase
// project: firebase-admin and fetch are replaced with fakes, and every email
// and token here is synthetic.
// Run with: npm test   (from functions/)
const test = require("node:test");
const assert = require("node:assert/strict");

// Token string -> what verifyIdToken resolves with. Unknown tokens reject.
const TOKENS = {
  "good-token": { email: "tech@northwind.example", email_verified: true },
  "mixed-case-token": { email: "Tech@Northwind.EXAMPLE", email_verified: true },
  "unverified-token": { email: "tech@northwind.example", email_verified: false },
  "outsider-token": { email: "someone@example.org", email_verified: true },
  // Ends with the allowed domain as text but is a different domain.
  "lookalike-token": { email: "someone@notnorthwind.example", email_verified: true },
};

const fakeAdmin = {
  initializeApp() {},
  auth: () => ({
    verifyIdToken: async (token) => {
      if (!TOKENS[token]) throw new Error("bad token");
      return TOKENS[token];
    },
  }),
};
require.cache[require.resolve("firebase-admin")] = {
  id: require.resolve("firebase-admin"),
  filename: require.resolve("firebase-admin"),
  loaded: true,
  exports: fakeAdmin,
};

process.env.ANTHROPIC_API_KEY = "test-placeholder-not-a-key";
process.env.ALLOWED_DOMAIN = "northwind.example";
const { generateProposal, extractProposalData } = require("../index.js");

// Counts upstream model calls so a test can prove a rejected caller never reaches the paid API.
let upstreamCalls = 0;
global.fetch = async () => {
  upstreamCalls += 1;
  return {
    ok: true,
    status: 200,
    json: async () => ({
      stop_reason: "end_turn",
      content: [
        { type: "text", text: "Sample proposal" },
        { type: "tool_use", name: "fill_proposal_form", input: { proposalType: "custom", fields: [], checkboxes: [], warnings: [] } },
      ],
    }),
  };
};

function call(fn, { token, body, method = "POST" }) {
  return new Promise((resolve, reject) => {
    const headers = { "content-type": "application/json" };
    if (token) headers.authorization = "Bearer " + token;
    const req = { method, headers, body, get: (name) => headers[name.toLowerCase()], header: (name) => headers[name.toLowerCase()] };
    const res = {
      statusCode: 200,
      setHeader() {},
      getHeader() {},
      set() { return res; },
      on() {},
      status(code) { res.statusCode = code; return res; },
      json(payload) { resolve({ status: res.statusCode, body: payload }); return res; },
      end() { resolve({ status: res.statusCode, body: null }); },
    };
    Promise.resolve(fn(req, res)).catch(reject);
  });
}

const proposalBody = { prompt: "TYPE:Custom / One-Off" };
const extractBody = {
  sourceText: "Replace two call boxes with two new intercoms at the main entrance.",
  formSchema: [{ id: "cu-site", proposalType: "custom", label: "Site", inputType: "text" }],
};

for (const [name, fn, body] of [
  ["generateProposal", generateProposal, proposalBody],
  ["extractProposalData", extractProposalData, extractBody],
]) {
  test(`${name}: rejects a request with no token`, async () => {
    upstreamCalls = 0;
    const out = await call(fn, { body });
    assert.equal(out.status, 401);
    assert.equal(upstreamCalls, 0);
  });

  test(`${name}: rejects an invalid token`, async () => {
    upstreamCalls = 0;
    const out = await call(fn, { token: "forged", body });
    assert.equal(out.status, 401);
    assert.equal(upstreamCalls, 0);
  });

  test(`${name}: rejects another domain, a lookalike domain, and an unverified email`, async () => {
    for (const token of ["outsider-token", "lookalike-token", "unverified-token"]) {
      upstreamCalls = 0;
      const out = await call(fn, { token, body });
      assert.equal(out.status, 403, token);
      assert.equal(upstreamCalls, 0, token);
    }
  });

  test(`${name}: denies everyone when ALLOWED_DOMAIN is unset`, async () => {
    upstreamCalls = 0;
    process.env.ALLOWED_DOMAIN = "";
    try {
      const out = await call(fn, { token: "good-token", body });
      assert.equal(out.status, 403);
      assert.equal(upstreamCalls, 0);
    } finally {
      process.env.ALLOWED_DOMAIN = "northwind.example";
    }
  });

  test(`${name}: allows a verified account on the allowed domain, any letter case`, async () => {
    for (const token of ["good-token", "mixed-case-token"]) {
      upstreamCalls = 0;
      const out = await call(fn, { token, body });
      assert.equal(out.status, 200, token);
      assert.equal(upstreamCalls, 1, token);
    }
  });
}

test("generateProposal: returns only the text blocks of the model reply", async () => {
  const out = await call(generateProposal, { token: "good-token", body: proposalBody });
  assert.deepEqual(out.body, { text: "Sample proposal" });
});
