import { campaign, tiltifyCampaign } from "./campaign.js";

const GOAL_TTL_MS = 20_000;
const TOKEN_SKEW_MS = 60_000;
const TOKEN_URL = "https://v5api.tiltify.com/oauth/token";

let goalCache = { at: 0, value: null };
let goalFlight = null;
let tokenCache = { token: "", expiresAt: 0 };
let tokenFlight = null;

function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function emptyTotal(reason) {
  return {
    goal: campaign.goal,
    raised: 0,
    source: "fallback",
    reason,
    donations: [],
  };
}

function optionsFrom(input) {
  if (typeof input === "string") return { token: input };
  return input || {};
}

export function resetTiltifyCache() {
  goalCache = { at: 0, value: null };
  goalFlight = null;
  tokenCache = { token: "", expiresAt: 0 };
  tokenFlight = null;
}

async function requestToken(clientId, clientSecret) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
      scope: "public",
    }),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`Tiltify token ${res.status}`);
  const body = await res.json();
  const token = String(body.access_token || "");
  if (!token) throw new Error("Tiltify token missing");
  const ttlSec = Number(body.expires_in);
  const ttlMs = (Number.isFinite(ttlSec) && ttlSec > 0 ? ttlSec : 7200) * 1000;
  tokenCache = { token, expiresAt: Date.now() + ttlMs };
  return token;
}

function accessToken(clientId, clientSecret, force) {
  if (force) {
    tokenCache = { token: "", expiresAt: 0 };
    tokenFlight = null;
  }
  if (tokenCache.token && Date.now() < tokenCache.expiresAt - TOKEN_SKEW_MS) {
    return Promise.resolve(tokenCache.token);
  }
  if (!tokenFlight) {
    tokenFlight = requestToken(clientId, clientSecret).finally(() => {
      tokenFlight = null;
    });
  }
  return tokenFlight;
}

async function getJson(url, token) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(4000),
  });
  if (res.status === 401) return { unauthorized: true };
  if (res.status === 404) return { missing: true };
  if (!res.ok) throw new Error(`Tiltify ${res.status}`);
  return { body: await res.json() };
}

async function authedGet(url, getToken) {
  let result = await getJson(url, await getToken(false));
  if (result.unauthorized) result = await getJson(url, await getToken(true));
  return result;
}

function donationsFrom(body) {
  return (body?.data || [])
    .map((row) => ({
      id: String(row.id || ""),
      name: String(row.donor_name || "Someone"),
      amount: money(row.amount?.value) || 0,
    }))
    .filter((row) => row.id);
}

async function loadCampaign(getToken, campaignId) {
  if (campaignId) {
    const direct = await authedGet(`https://v5api.tiltify.com/api/public/campaigns/${campaignId}`, getToken);
    if (direct.unauthorized) return { unauthorized: true };
    if (direct.body?.data?.id) return { found: direct.body.data };
  }
  const bySlug = await authedGet(
    `https://v5api.tiltify.com/api/public/campaigns/by/slugs/${tiltifyCampaign.user}/${tiltifyCampaign.slug}`,
    getToken
  );
  if (bySlug.unauthorized) return { unauthorized: true };
  if (bySlug.body?.data?.id) return { found: bySlug.body.data };
  const team = await authedGet(
    `https://v5api.tiltify.com/api/public/team_campaigns/by/slugs/${tiltifyCampaign.user}/${tiltifyCampaign.slug}`,
    getToken
  );
  if (team.unauthorized) return { unauthorized: true };
  if (team.body?.data?.id) return { found: team.body.data };
  return { missing: true };
}

async function readLive(opts) {
  const override = String(opts.token || "");
  const clientId = String(opts.clientId || "");
  const clientSecret = String(opts.clientSecret || "");
  const campaignId = String(opts.campaignId || "");
  if (!override && !(clientId && clientSecret)) return emptyTotal("no_token");

  const getToken = (force) => {
    if (override) return Promise.resolve(override);
    return accessToken(clientId, clientSecret, force);
  };

  const loaded = await loadCampaign(getToken, campaignId);
  if (loaded.unauthorized) return emptyTotal("unauthorized");
  if (!loaded.found?.id) return emptyTotal("not_found");
  const found = loaded.found;
  const raised = money(found.amount_raised?.value ?? found.total_amount_raised?.value);
  const goal = money(found.goal?.value) ?? campaign.goal;
  let donations = [];
  try {
    const listed = await authedGet(
      `https://v5api.tiltify.com/api/public/campaigns/${found.id}/donations?limit=20`,
      getToken
    );
    if (!listed.unauthorized && !listed.missing) donations = donationsFrom(listed.body);
  } catch {
    donations = [];
  }
  const value = {
    goal,
    raised: raised == null ? 0 : raised,
    source: "tiltify",
    reason: "",
    donations,
  };
  goalCache = { at: Date.now(), value };
  return value;
}

export async function liveFundraiser(input = {}) {
  const opts = optionsFrom(input);
  if (goalCache.value && Date.now() - goalCache.at < GOAL_TTL_MS) return goalCache.value;
  if (!goalFlight) {
    goalFlight = readLive(opts).finally(() => {
      goalFlight = null;
    });
  }
  return goalFlight;
}
