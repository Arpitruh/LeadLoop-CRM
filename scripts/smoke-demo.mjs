import assert from "node:assert/strict";
// This test creates and then removes a fictional demo workspace. Use a disposable local DB.
const url = new URL(process.env.SMOKE_BASE_URL || "http://127.0.0.1:3000");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "Demo smoke must run locally");
const origin = url.origin;
const request = (path, opts = {}) =>
  fetch(origin + path, { ...opts, redirect: "manual", signal: AbortSignal.timeout(15000) });
for (const [path, expected] of [
  ["/api/health/live", 200],
  ["/api/health/ready", 200],
  ["/api/v1/leads", 401],
  ["/login", 200],
]) {
  const r = await request(path);
  assert.equal(r.status, expected, path);
  console.log("PASS", path, r.status);
}
const demo = await request("/api/demo", { method: "POST", headers: { origin } });
assert.equal(demo.status, 201, await demo.text());
const cookie = demo.headers.get("set-cookie").split(";")[0];
console.log("PASS demo create");
try {
  for (const [path, needle] of [
    ["/dashboard", "Dashboard"],
    ["/board", "pipeline"],
    ["/leads", "Leads"],
    ["/settings", "Settings"],
    ["/reports", "Reports"],
    ["/automations", "New lead follow-up (sample)"],
    ["/communications", "Follow-up draft"],
    ["/revenue", "QUOTE-DEMO-001"],
    ["/intelligence", "CRM intelligence"],
    ["/billing", "Plans &amp; billing"],
    ["/audit", "DEMO_INITIALIZED"],
    ["/integrations", "Integration marketplace"],
    ["/monitoring", "Enterprise monitoring"],
    ["/mobile", "Install LeadLoop"],
    ["/team", "Custom roles"],
  ]) {
    const r = await request(path, { headers: { cookie } });
    const body = await r.text();
    assert.equal(r.status, 200, path);
    assert.ok(body.toLowerCase().includes(needle.toLowerCase()), `${path} missing ${needle}`);
    console.log("PASS", path, r.status);
  }
  const b = await request("/api/v1/billing", {
    method: "POST",
    headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ kind: "checkout" }),
  });
  assert.equal(b.status, 403);
  console.log("PASS demo checkout blocked");
  const role = await request("/api/v1/team/roles", {
    method: "POST",
    headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ name: "Demo forbidden", capabilities: ["readAll"] }),
  });
  assert.equal(role.status, 403);
  console.log("PASS demo role mutation blocked");
  for (const [path, body] of [
    [
      "/api/v1/communications/whatsapp",
      { leadId: "demo", body: "blocked", requestId: "8b641a5f-42c2-4e1a-9b7a-32bbfade5078" },
    ],
    ["/api/v1/communications/sync", { kind: "gmail" }],
    [
      "/api/v1/communications/whatsapp/consent",
      { leadId: "demo", optedIn: true, source: "Test fixture" },
    ],
  ]) {
    const r = await request(path, {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, 403);
    console.log("PASS demo external provider blocked", path);
  }
  const assistant = async (body) =>
    request("/api/v1/intelligence/assistant", {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const overview = await assistant({ action: "overview" });
  assert.equal(overview.status, 200);
  const data = (await overview.json()).data;
  assert.equal(data.openCount, 9);
  assert.equal(data.leads.length, 9);
  assert.ok(data.forecast.length);
  console.log("PASS demo sales forecast and ranking");
  const sampleLead = data.leads.find((l) => l.title === "Website redesign");
  assert.ok(sampleLead);
  const detail = await assistant({ action: "lead", leadId: sampleLead.id });
  assert.equal(detail.status, 200);
  const detailData = (await detail.json()).data;
  assert.equal(detailData.conversation.count, 3);
  assert.ok(detailData.draft);
  console.log("PASS demo conversation and local draft");
  const ai = await assistant({ action: "lead", leadId: sampleLead.id, generate: "draft" });
  assert.equal(ai.status, 403);
  console.log("PASS demo AI generation blocked");
  const now = new Date(),
    from = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10),
    to = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const reportFilters = { from, to, dateBasis: "created", groupBy: "source" };
  const reportReq = async (format) =>
    request("/api/v1/reports/custom", {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify({ filters: reportFilters, format }),
    });
  const report = await reportReq("json");
  assert.equal(report.status, 200);
  assert.equal((await report.json()).data.summary.leads, 14);
  console.log("PASS demo custom report");
  const exportReport = await reportReq("csv");
  assert.equal(exportReport.status, 403);
  console.log("PASS demo report export blocked");
  const integrations = await request("/api/v1/integrations/webhooks", { headers: { cookie } });
  assert.equal(integrations.status, 200);
  const integrationData = (await integrations.json()).data;
  assert.equal(integrationData.endpoints.length, 1);
  assert.equal(integrationData.deliveries.length, 2);
  assert.ok(!JSON.stringify(integrationData).includes("secretCipher"));
  console.log("PASS demo integration catalog and logs");
  const integrationMutation = await request("/api/v1/integrations/webhooks", {
    method: "POST",
    headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ action: "test", id: integrationData.endpoints[0].id }),
  });
  assert.equal(integrationMutation.status, 403);
  console.log("PASS demo webhook test blocked");
  const push = await request("/api/v1/mobile/push", { headers: { cookie } });
  assert.equal(push.status, 403);
  console.log("PASS demo push settings blocked");
  const monitor = await request("/api/v1/monitoring", { headers: { cookie } });
  assert.equal(monitor.status, 200);
  assert.equal(monitor.headers.get("cache-control"), "no-store");
  const metrics = (await monitor.json()).data;
  assert.equal(metrics.summary.requests, 60);
  assert.equal(metrics.summary.serverErrors, 1);
  assert.equal(metrics.summary.clientErrors, 3);
  assert.equal(metrics.routes.length, 4);
  assert.equal(metrics.demo, true);
  console.log("PASS demo monitoring aggregates");
  const catalog = await request("/api/v1/communications/whatsapp/templates", {
    headers: { cookie },
  });
  assert.equal(catalog.status, 403);
  console.log("PASS demo template catalog blocked");
} finally {
  const r = await request("/api/demo", { method: "DELETE", headers: { cookie, origin } });
  assert.equal(r.status, 200);
  console.log("PASS demo end");
}
