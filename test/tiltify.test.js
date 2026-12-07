import assert from "node:assert/strict";
import test from "node:test";
import { liveFundraiser, resetTiltifyCache } from "../server/tiltify.js";

const campaign = {
  id: "camp-1",
  amount_raised: { value: "5975.00", currency: "USD" },
  total_amount_raised: { value: "5975.00", currency: "USD" },
  goal: { value: "10000", currency: "USD" },
};

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("Tiltify client credentials, refresh, override, and fallback", async () => {
  const original = globalThis.fetch;
  try {
    resetTiltifyCache();
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), method: init?.method || "GET" });
      if (String(url).endsWith("/oauth/token")) {
        const sent = JSON.parse(init.body);
        assert.equal(sent.grant_type, "client_credentials");
        assert.equal(sent.scope, "public");
        assert.equal(sent.client_secret, "client-secret");
        return jsonResponse(200, { access_token: "token-a", expires_in: 7200, token_type: "bearer" });
      }
      assert.equal(init.headers.Authorization, "Bearer token-a");
      if (String(url).endsWith("/campaigns/camp-1")) return jsonResponse(200, { data: campaign });
      if (String(url).includes("/donations")) {
        return jsonResponse(200, { data: [{ id: "don-1", donor_name: "Ada", amount: { value: "25.00" } }] });
      }
      return jsonResponse(404, {});
    };
    const live = await liveFundraiser({
      clientId: "client-id",
      clientSecret: "client-secret",
      campaignId: "camp-1",
    });
    assert.equal(live.source, "tiltify");
    assert.equal(live.raised, 5975);
    assert.equal(live.goal, 10000);
    assert.deepEqual(live.donations, [{ id: "don-1", name: "Ada", amount: 25 }]);
    assert.equal(JSON.stringify(live).includes("client-secret"), false);
    const again = await liveFundraiser({
      clientId: "client-id",
      clientSecret: "client-secret",
      campaignId: "camp-1",
    });
    assert.equal(again.raised, 5975);
    assert.equal(calls.length, 3);

    resetTiltifyCache();
    let tokens = 0;
    globalThis.fetch = async (url) => {
      if (String(url).endsWith("/oauth/token")) {
        tokens += 1;
        return jsonResponse(200, { access_token: `token-${tokens}`, expires_in: 7200 });
      }
      if (tokens === 1) return jsonResponse(401, {});
      if (String(url).endsWith("/campaigns/camp-1")) return jsonResponse(200, { data: campaign });
      return jsonResponse(200, { data: [] });
    };
    const refreshed = await liveFundraiser({ clientId: "id", clientSecret: "secret", campaignId: "camp-1" });
    assert.equal(refreshed.source, "tiltify");
    assert.equal(refreshed.raised, 5975);
    assert.equal(tokens, 2);

    resetTiltifyCache();
    const staticCalls = [];
    globalThis.fetch = async (url, init) => {
      staticCalls.push(String(url));
      assert.equal(init.headers.Authorization, "Bearer static-token");
      if (String(url).includes("/donations")) return jsonResponse(200, { data: [] });
      return jsonResponse(200, { data: campaign });
    };
    const overridden = await liveFundraiser({ token: "static-token", campaignId: "camp-1" });
    assert.equal(overridden.raised, 5975);
    assert.equal(staticCalls.some((url) => url.endsWith("/oauth/token")), false);

    resetTiltifyCache();
    let called = false;
    globalThis.fetch = async () => {
      called = true;
      return jsonResponse(500, {});
    };
    const missing = await liveFundraiser({});
    assert.equal(missing.source, "fallback");
    assert.equal(missing.raised, 0);
    assert.equal(missing.reason, "no_token");
    assert.equal(called, false);
  } finally {
    globalThis.fetch = original;
    resetTiltifyCache();
  }
});
