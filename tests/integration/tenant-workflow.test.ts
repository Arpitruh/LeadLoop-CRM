/** Real Postgres/Prisma tests. Run against an isolated disposable test database only. */
import { randomUUID,createHmac } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/tenant", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/tenant")>();
  return { ...original, requireWorkspace: vi.fn() };
});

import { prisma,tenantPool } from "@/lib/prisma";
import {tenantDb,tenantTables,tenantRlsReady} from "@/lib/tenant-db";
import { requireWorkspace } from "@/lib/tenant";
import { createLeadRecord } from "@/lib/lead-service";
import { createLeadSchema } from "@/lib/validation";
import { GET as listLeads, POST as addLead } from "@/app/api/v1/leads/route";
import { GET as getLead, PATCH as editLead } from "@/app/api/v1/leads/[id]/route";
import { PATCH as moveStage } from "@/app/api/v1/leads/[id]/stage/route";
import { GET as getContact } from "@/app/api/v1/contacts/[id]/route";
import { POST as publicEnquiry } from "@/app/api/v1/public/enquiries/route";
import { GET as listTasks, POST as addTask } from "@/app/api/v1/tasks/route";
import { GET as listTeam, POST as inviteTeam } from "@/app/api/v1/team/invitations/route";
import { PATCH as changeSettings } from "@/app/api/v1/settings/route";
import { PATCH as editTask } from "@/app/api/v1/tasks/[id]/route";
import { POST as partnerEnquiry } from "@/app/api/v1/integrations/sisters-magical-spoon/route";
import { signPayload } from "@/lib/signature";

const run = randomUUID().replaceAll("-", "");
const aId = `test-business-a-${run}`, bId = `test-business-b-${run}`;
const ownerA = `test-owner-a-${run}`, staffA = `test-staff-a-${run}`;
const staffB = `test-staff-b-${run}`, ownerB = `test-owner-b-${run}`;
import {resolveRole as effectiveRole} from "@/lib/permissions";
let primaryLeadId = "", foreignLeadId = "", foreignContactId = "", otherTaskId = "";
let currentUser = ownerA;
let currentBusiness = aId;
const secret = "test-integration-secret-at-least-thirty-two-characters";
const user = (id: string) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true });
const makeRequest = (path: string, method = "GET", body?: object) => new Request(`http://localhost:3000${path}`, {
  method, ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
});
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
function select(business: string, userId: string) {
  currentUser = userId;
  currentBusiness = business;
}

beforeAll(async () => {
  if (!process.env.DATABASE_URL || process.env.ALLOW_DB_INTEGRATION_TESTS !== "1") {
    throw new Error("Set ALLOW_DB_INTEGRATION_TESTS=1 with a disposable DATABASE_URL to run integration tests");
  }
  if (/prod|production/i.test(new URL(process.env.DATABASE_URL).pathname)) {
    throw new Error("Refusing to run integration tests against a production-named database");
  }
  process.env.SISTERS_CRM_SECRET = secret;
  process.env.SISTERS_BUSINESS_ID = aId;
  vi.mocked(requireWorkspace).mockImplementation(async () => {
    const membership=await prisma.membership.findUniqueOrThrow({where:{businessId_userId:{businessId:currentBusiness,userId:currentUser}},include:{customRole:true}});
    return {user:user(currentUser),membership,businessId:currentBusiness,role:effectiveRole(membership),db:tenantDb(currentBusiness)} as never;
  });
  await prisma.user.createMany({ data: [ownerA, ownerB, staffA, staffB].map(id => user(id)) });
  await prisma.business.createMany({ data: [
    { id: aId, name: "Fixture A", slug: `fixture-a-${run}`, timezone: "Asia/Kolkata", currencyCode: "INR" },
    { id: bId, name: "Fixture B", slug: `fixture-b-${run}`, timezone: "Asia/Kolkata", currencyCode: "INR" },
  ] });
  for (const [bid, uid, role] of [[aId, ownerA, "OWNER"], [aId, staffA, "STAFF"], [aId, staffB, "STAFF"], [bId, ownerB, "OWNER"]] as const) {
    await prisma.membership.create({ data: { businessId: bid, userId: uid, role } });
  }
  const leadA = await createLeadRecord({ businessId: aId, userId: ownerA, currencyCode: "INR", input: createLeadSchema.parse({
    name: "Customer A", email: `client-a-${run}@example.test`, title: "Proposal A", source: "REFERRAL", assignedToId: staffA,
  }) });
  const leadB = await createLeadRecord({ businessId: bId, userId: ownerB, currencyCode: "INR", input: createLeadSchema.parse({
    name: "Customer B", email: `client-b-${run}@example.test`, title: "Proposal B", source: "CALL", assignedToId: ownerB,
  }) });
  primaryLeadId = leadA.id; foreignLeadId = leadB.id;
  foreignContactId = (await prisma.lead.findUniqueOrThrow({ where: { id: foreignLeadId } })).contactId;
  const task = await prisma.leadTask.create({ data: {
    businessId: aId, leadId: primaryLeadId, assignedToId: staffB, title: "Another person's task", dueAt: new Date(Date.now() - 60_000),
  } });
  otherTaskId = task.id;
});

afterAll(async () => {
  await prisma.business.deleteMany({ where: { id: { in: [aId, bId] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ownerA, ownerB, staffA, staffB] } } });
  await prisma.$disconnect();
});

describe("workspace isolation and business workflows", () => {
  it("lists only leads belonging to the active tenant", async () => {
    select(aId, ownerA);
    const response = await listLeads(makeRequest("/api/v1/leads"));
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result.data.some((lead: { id: string }) => lead.id === primaryLeadId)).toBe(true);
    expect(result.data.some((lead: { id: string }) => lead.id === foreignLeadId)).toBe(false);
  });
  it("creates a lead, normalizes its contact and schedules a follow-up transactionally", async () => {
    select(aId, ownerA);
    const dueAt = new Date(Date.now() + 2 * 86400000).toISOString();
    const response = await addLead(makeRequest("/api/v1/leads", "POST", {
      name: "New Client", phone: "9876543210", title: "Book a demo",
      source: "CALL", assignedToId: staffA, dueAt, consent: true,
    }));
    expect(response.status).toBe(201);
    const { data } = await response.json();
    const lead = await prisma.lead.findUniqueOrThrow({
      where: { id: data.id },
      include: { contact: true, tasks: true, events: true },
    });
    expect(lead.businessId).toBe(aId);
    expect(lead.assignedToId).toBe(staffA);
    expect(lead.contact.phoneE164).toBe("+919876543210");
    expect(lead.tasks).toHaveLength(1);
    expect(lead.tasks[0]?.assignedToId).toBe(staffA);
    expect(lead.events.filter(x => x.action === "CREATED")).toHaveLength(1);
  });
  it("prevents staff from assigning newly created leads to a teammate", async () => {
    select(aId, staffA);
    const response = await addLead(makeRequest("/api/v1/leads", "POST", {
      name: "Private Client", email: `private-${run}@example.test`,
      title: "Assignment bypass attempt", assignedToId: staffB, source: "CALL",
    }));
    expect(response.status).toBe(403);
    const found = await prisma.lead.count({ where: { businessId: aId, title: "Assignment bypass attempt" } });
    expect(found).toBe(0);
  });
  it("creates follow-up tasks only for accessible leads and workspace members", async () => {
    select(aId, ownerA);
    const dueAt = new Date(Date.now() + 86400000).toISOString();
    const cross = await addTask(makeRequest("/api/v1/tasks", "POST", {
      leadId: foreignLeadId, title: "Cross-workspace task", dueAt,
    }));
    expect(cross.status).toBe(404);
    const valid = await addTask(makeRequest("/api/v1/tasks", "POST", {
      leadId: primaryLeadId, title: "Call with owner", dueAt, assignedToId: ownerA,
    }));
    expect(valid.status).toBe(201);
    const { data } = await valid.json();
    expect(data.businessId).toBe(aId);
    expect(data.assignedToId).toBe(ownerA);
    const result = await editTask(makeRequest(`/api/v1/tasks/${data.id}`, "PATCH", {
      status: "DONE",
    }), ctx(data.id));
    expect(result.status).toBe(200);
    const saved = await prisma.leadTask.findUniqueOrThrow({ where: { id: data.id } });
    expect(saved.status).toBe("DONE");
    expect(saved.completedAt).not.toBeNull();
  });
  it("cannot read or patch a known foreign lead ID", async () => {
    select(aId, ownerA);
    const response = await getLead(makeRequest(`/api/v1/leads/${foreignLeadId}`), ctx(foreignLeadId));
    const patch = await editLead(makeRequest(`/api/v1/leads/${foreignLeadId}`, "PATCH", { title: "Cross tenant!" }), ctx(foreignLeadId));
    expect(response.status).toBe(404);
    expect(patch.status).toBe(404);
  });
  it("cannot read a known foreign contact ID", async () => {
    select(aId, ownerA);
    expect((await getContact(makeRequest(`/api/v1/contacts/${foreignContactId}`), ctx(foreignContactId))).status).toBe(404);
  });
  it("public forms create only in their selected workspace and honeypot does not create leads", async () => {
    const form = await prisma.publicForm.create({ data: { businessId: bId, publicKey: `form-key-${run}` } });
    const data = { publicKey: form.publicKey, name: "Public Person", email: `public-${run}@example.test`, interest: "Dinner enquiry", consent: true, externalSubmissionId: randomUUID() };
    const first = await publicEnquiry(makeRequest("/api/v1/public/enquiries", "POST", data));
    expect(first.status).toBe(201);
    const repeat = await publicEnquiry(makeRequest("/api/v1/public/enquiries", "POST", data));
    expect(repeat.status).toBe(200);
    expect(await prisma.formSubmission.count({ where: { businessId: bId, externalSubmissionId: `public:${form.id}:${data.externalSubmissionId}` } })).toBe(1);
    const before = await prisma.lead.count({ where: { businessId: bId } });
    expect((await publicEnquiry(makeRequest("/api/v1/public/enquiries", "POST", { ...data, externalSubmissionId: randomUUID(), website: "https://spam.test" }))).status).toBe(202);
    expect(await prisma.lead.count({ where: { businessId: bId } })).toBe(before);
    expect((await publicEnquiry(makeRequest("/api/v1/public/enquiries", "POST", { ...data, consent: false }))).status).toBe(400);
  });
  it("staff sees only own assigned leads and not a teammate's task", async () => {
    select(aId, staffA);
    const leads = await (await listLeads(makeRequest("/api/v1/leads"))).json();
    expect(leads.data.every((lead: { assignedToId: string }) => lead.assignedToId === staffA)).toBe(true);
    const tasks = await (await listTasks()).json();
    expect(tasks.data.some((task: { id: string }) => task.id === otherTaskId)).toBe(false);
    const response = await editTask(makeRequest(`/api/v1/tasks/${otherTaskId}`, "PATCH", { status: "DONE" }), ctx(otherTaskId));
    expect(response.status).toBe(404);
    expect((await prisma.leadTask.findUniqueOrThrow({ where: { id: otherTaskId } })).status).toBe("OPEN");
  });
  it("denies staff access to owner-only team APIs and workspace settings changes", async () => {
    select(aId, staffA);
    const listResponse = await listTeam();
    expect(listResponse.status).toBe(403);
    const inviteResponse = await inviteTeam(makeRequest("/api/v1/team/invitations", "POST", {
      email: "unauthorized-invite@example.test",
    }));
    expect(inviteResponse.status).toBe(403);
    expect(await prisma.invitation.count({
      where: { businessId: aId, invitedEmail: "unauthorized-invite@example.test" },
    })).toBe(0);
    const settingsResponse = await changeSettings(makeRequest("/api/v1/settings", "PATCH", {
      name: "Unauthorized Rename",
    }));
    expect(settingsResponse.status).toBe(403);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: aId } })).name).toBe("Fixture A");
  });
  it("does not expose other workspaces or coworkers' leads to staff", async () => {
    select(aId, staffB);
    const list = await listLeads(makeRequest("/api/v1/leads"));
    expect(list.status).toBe(200);
    const body = await list.json();
    expect(body.data.some((lead: { id: string }) => lead.id === primaryLeadId)).toBe(false);
    expect(body.data.some((lead: { id: string }) => lead.id === foreignLeadId)).toBe(false);
    expect((await getLead(makeRequest(`/api/v1/leads/${primaryLeadId}`), ctx(primaryLeadId))).status).toBe(404);
    expect((await getLead(makeRequest(`/api/v1/leads/${foreignLeadId}`), ctx(foreignLeadId))).status).toBe(404);
  });
  it("records exactly one event for a stage change, and no event for replay", async () => {
    select(aId, staffA);
    const request = () => makeRequest(`/api/v1/leads/${primaryLeadId}/stage`, "PATCH", { stage: "CONTACTED" });
    const before = await prisma.leadEvent.count({ where: { leadId: primaryLeadId, action: "STAGE_CHANGED" } });
    expect((await moveStage(request(), ctx(primaryLeadId))).status).toBe(200);
    expect((await moveStage(request(), ctx(primaryLeadId))).status).toBe(200);
    const after = await prisma.leadEvent.count({ where: { leadId: primaryLeadId, action: "STAGE_CHANGED" } });
    expect(after - before).toBe(1);
  });
  it("rejects LOST without a reason and WON without a value", async () => {
    select(aId, staffA);
    expect((await moveStage(makeRequest(`/api/v1/leads/${primaryLeadId}/stage`, "PATCH", { stage: "LOST" }), ctx(primaryLeadId))).status).toBe(400);
    expect((await moveStage(makeRequest(`/api/v1/leads/${primaryLeadId}/stage`, "PATCH", { stage: "WON" }), ctx(primaryLeadId))).status).toBe(400);
  });
  it("accepts a signed partner submission once across repeated retries", async () => {
    const payload = JSON.stringify({ externalSubmissionId: `test-${run}`, name: "Test Customer", phone: "9876543210", pincode: "201301", consent: true });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signedReq = (raw = payload, signature = `sha256=${signPayload(secret, timestamp, payload)}`) => new Request(
      "http://localhost:3000/api/v1/integrations/sisters-magical-spoon", {
        method: "POST", headers: { "content-type": "application/json", "x-leadloop-timestamp": timestamp, "x-leadloop-signature": signature }, body: raw,
      });
    const first = await partnerEnquiry(signedReq());
    expect(first.status).toBe(201);
    for (let i = 0; i < 5; i++) {
      const retry = await partnerEnquiry(signedReq());
      expect(retry.status).toBe(200);
      expect((await retry.json()).data.duplicate).toBe(true);
    }
    expect(await prisma.formSubmission.count({ where: { businessId: aId, externalSubmissionId: `sisters:test-${run}` } })).toBe(1);
    expect((await partnerEnquiry(signedReq(payload + " "))).status).toBe(401);
  });
});

describe("custom pipeline and field workflows", () => {
  it("enforces owner configuration, tenant isolation, validation and legacy reporting statuses", async () => {
    const { POST: configure, GET: configuration } = await import("@/app/api/v1/configuration/route");
    const { STANDARD_PIPELINE } = await import("@/lib/custom-crm");
    const configReq = (value:object)=>makeRequest("/api/v1/configuration","POST",value);
    const pipeline = {name:"Enterprise",stages:STANDARD_PIPELINE.stages.map(s=>({...s,id:"custom-"+s.id}))};
    select(aId,staffA);
    expect((await configure(configReq({kind:"pipeline",value:pipeline}))).status).toBe(403);
    select(aId,ownerA);
    const created=await configure(configReq({kind:"pipeline",value:pipeline}));
    expect(created.status).toBe(201);
    const {data:p}=await created.json();
    const fieldResponse=await configure(configReq({kind:"field",value:{entity:"LEAD",label:"Priority",type:"SELECT",required:true,options:["High","Low"]}}));
    expect(fieldResponse.status).toBe(201);
    const {data:f}=await fieldResponse.json();
    const contactResponse=await configure(configReq({kind:"field",value:{entity:"CONTACT",label:"Segment",type:"TEXT",required:true,options:[]}}));
    const {data:cf}=await contactResponse.json();
    const input={name:"Enterprise Customer",email:`custom-${run}@example.test`,title:"Custom deal",pipelineId:p.id,customValues:{[f.id]:"High"},contactCustomValues:{[cf.id]:"Business"}};
    expect((await addLead(makeRequest("/api/v1/leads","POST",{...input,customValues:{}}))).status).toBe(400);
    expect((await addLead(makeRequest("/api/v1/leads","POST",{...input,customValues:{[f.id]:"Invalid"}}))).status).toBe(400);
    const valid=await addLead(makeRequest("/api/v1/leads","POST",input));
    expect(valid.status).toBe(201);
    const {data:lead}=await valid.json();
    const record=await prisma.lead.findUniqueOrThrow({where:{id:lead.id},include:{contact:true}});
    expect(record.pipelineStageId).toBe("custom-NEW");
    expect(record.contact.customValues).toEqual({[cf.id]:"Business"});
    expect(record.customValues).toEqual({[f.id]:"High"});
    const filtered=await listLeads(makeRequest(`/api/v1/leads?pipeline=${p.id}&field=${f.id}&fieldValue=High`));
    expect((await filtered.json()).data.map((l:{id:string})=>l.id)).toEqual([lead.id]);
    expect((await moveStage(makeRequest("/api/v1/leads/lead/stage","PATCH",{pipelineId:p.id,stageId:"custom-WON"}),ctx(lead.id))).status).toBe(400);
    expect((await moveStage(makeRequest("/api/v1/leads/lead/stage","PATCH",{pipelineId:p.id,stageId:"custom-WON",valueMinor:50000}),ctx(lead.id))).status).toBe(200);
    expect((await prisma.lead.findUniqueOrThrow({where:{id:lead.id}})).stage).toBe("WON");
    expect((await configure(configReq({kind:"pipeline",id:p.id,revision:p.revision,value:{...pipeline,stages:pipeline.stages.filter(s=>s.status!=="CONTACTED")}}))).status).toBe(400);
    select(bId,ownerB);
    expect((await configuration()).status).toBe(200);
    expect((await addLead(makeRequest("/api/v1/leads","POST",input))).status).toBe(400);
    expect((await editLead(makeRequest("/api/v1/leads/lead","PATCH",{customValues:{[f.id]:"Low"}}),ctx(foreignLeadId))).status).toBe(400);
    expect((await configure(configReq({kind:"pipeline",id:p.id,revision:p.revision,value:pipeline}))).status).toBe(404);
  });
});

describe("extended business modules",()=>{
 it("allows managers to see all workspace leads without escalating workspace settings",async()=>{
  const {PATCH:changeRole}=await import("@/app/api/v1/team/members/[id]/route");
  select(aId,staffA);expect((await changeRole(makeRequest("/team","PATCH",{role:"ADMIN"}),ctx(staffA))).status).toBe(403);
  select(aId,ownerA);expect((await changeRole(makeRequest("/team","PATCH",{role:"MANAGER"}),ctx(staffA))).status).toBe(200);
  select(aId,staffA);expect((await getLead(makeRequest("/lead"),ctx(primaryLeadId))).status).toBe(200);
  expect((await getLead(makeRequest("/lead"),ctx(foreignLeadId))).status).toBe(404);
  expect((await changeSettings(makeRequest("/settings","PATCH",{name:"Forbidden"}))).status).toBe(403);
  select(aId,ownerA);expect((await changeRole(makeRequest("/team","PATCH",{role:"STAFF"}),ctx(staffA))).status).toBe(200);
 });
 it("previews and imports CSV rows idempotently and rejects staff export",async()=>{
  const {POST:csv,GET:exportCsv}=await import("@/app/api/v1/leads/csv/route");
  const input={csv:"name,email,title\nCSV Test,csv-"+run+"@example.test,CSV opportunity",mapping:{name:0,email:1,title:2},preview:true};
  select(bId,ownerB);
  const preview=await csv(makeRequest("/csv","POST",input));expect(preview.status).toBe(200);expect((await preview.json()).data.results[0].status).toBe("valid");
  const first=await csv(makeRequest("/csv","POST",{...input,preview:false}));expect((await first.json()).data.results[0].status).toBe("created");
  const second=await csv(makeRequest("/csv","POST",{...input,preview:false}));expect((await second.json()).data.results[0].status).toBe("duplicate");
  const result=await exportCsv();expect(result.status).toBe(200);expect(await result.text()).toContain("CSV opportunity");
  select(aId,staffA);expect((await exportCsv()).status).toBe(403);
 });
 it("queues automations atomically and only runs a job once",async()=>{
  const {POST:automation}=await import("@/app/api/v1/automations/route");
  const {processAutomationJobs}=await import("@/lib/automation");
  select(bId,ownerB);
  const rule=await automation(makeRequest("/automations","POST",{kind:"save",value:{name:"New lead follow-up",trigger:"CREATED",condition:{source:"REFERRAL"},action:{type:"TASK",title:"Automated follow-up",dueHours:24},delayMinutes:0}}));expect(rule.status).toBe(200);
  const create=await addLead(makeRequest("/leads","POST",{name:"Automation client",email:"automation-"+run+"@example.test",title:"Automated enquiry",source:"REFERRAL"}));expect(create.status).toBe(201);const {data}=await create.json();
  expect(await prisma.automationRun.count({where:{leadId:data.id,state:"PENDING"}})).toBe(1);
  expect((await processAutomationJobs(bId)).completed).toBe(1);
  expect((await processAutomationJobs(bId)).completed).toBe(0);
  expect(await prisma.leadTask.count({where:{leadId:data.id,title:"Automated follow-up"}})).toBe(1);
 });
 it("scopes communication history and operations to accessible leads",async()=>{
  const {POST:communication,GET:listCommunications}=await import("@/app/api/v1/communications/route");
  select(bId,ownerB);const input={leadId:foreignLeadId,channel:"EMAIL",direction:"OUTBOUND",body:"A logged interaction"};
  expect((await communication(makeRequest("/communications","POST",input))).status).toBe(201);
  expect((await (await listCommunications(makeRequest("/communications"))).json()).data).toHaveLength(1);
  select(aId,ownerA);expect((await communication(makeRequest("/communications","POST",input))).status).toBe(404);expect((await (await listCommunications(makeRequest("/communications"))).json()).data).toHaveLength(0);
 });
 it("calculates quotes, converts to invoices and verifies partial payments transactionally",async()=>{
  const {POST:revenue}=await import("@/app/api/v1/revenue/route");
  select(bId,ownerB);
  const invoke=(data:object)=>revenue(makeRequest("/revenue","POST",data));
  const prod=await invoke({kind:"product",name:"Service",unitPriceMinor:25000});expect(prod.status).toBe(201);const {data:product}=await prod.json();
  const quote=await invoke({kind:"document",type:"QUOTE",leadId:foreignLeadId,items:[{productId:product.id,quantity:2}]});expect(quote.status).toBe(201);const {data:q}=await quote.json();expect(q.totalMinor).toBe(50000);
  expect((await invoke({kind:"issue",id:q.id})).status).toBe(201);
  const converted=await invoke({kind:"convert",id:q.id});expect(converted.status).toBe(201);const {data:invoice}=await converted.json();
  expect((await invoke({kind:"issue",id:invoice.id})).status).toBe(201);
  expect((await invoke({kind:"payment",id:invoice.id,amountMinor:10000,reference:"partial-1"})).status).toBe(201);
  expect((await invoke({kind:"payment",id:invoice.id,amountMinor:10000,reference:"partial-1"})).status).toBe(409);
  expect((await invoke({kind:"payment",id:invoice.id,amountMinor:41000,reference:"overpay"})).status).toBe(400);
  expect((await invoke({kind:"payment",id:invoice.id,amountMinor:40000,reference:"final-1"})).status).toBe(201);
  expect((await prisma.salesDocument.findUniqueOrThrow({where:{id:invoice.id}})).state).toBe("PAID");
  select(aId,ownerA);expect((await invoke({kind:"issue",id:invoice.id})).status).toBe(404);
 });
 it("returns only authorized intelligence and blocks external billing without configuration",async()=>{
  const {POST:analyze}=await import("@/app/api/v1/intelligence/route");
  const {GET:billing}=await import("@/app/api/v1/billing/route");
  select(aId,staffA);const r=await analyze(makeRequest("/intelligence","POST",{mode:"summary"}));expect(r.status).toBe(200);expect((await r.json()).data.leads.some((l:{id:string})=>l.id===foreignLeadId)).toBe(false);expect((await billing()).status).toBe(403);
 });
});

describe("enterprise developer API and delivery",()=>{
 it("creates scoped hashed developer keys and revokes them immediately",async()=>{
  const {POST:keys,GET:listKeys}=await import("@/app/api/v1/developer/keys/route");
  const {GET:developerLeads}=await import("@/app/api/developer/v1/leads/route");
  select(bId,ownerB);
  const r=await keys(makeRequest("/keys","POST",{kind:"create",name:"Reporting",days:30}));expect(r.status).toBe(201);const {data:key}=await r.json();
  expect(key.token).toMatch(/^ll_[a-f0-9]{64}$/);
  expect((await prisma.workspaceApiKey.findUniqueOrThrow({where:{id:key.id}})).tokenHash).not.toBe(key.token);
  const request=()=>new Request("http://localhost:3000/api/developer/v1/leads",{headers:{authorization:"Bearer "+key.token}});
  const leads=await developerLeads(request());expect(leads.status).toBe(200);const {data}=await leads.json();expect(data.some((l:{id:string})=>l.id===foreignLeadId)).toBe(true);expect(data.some((l:{id:string})=>l.id===primaryLeadId)).toBe(false);
  const listed=await listKeys();expect((await listed.json()).data[0]).not.toHaveProperty("tokenHash");
  select(aId,ownerA);expect((await keys(makeRequest("/keys","POST",{kind:"revoke",id:key.id}))).status).toBe(404);
  select(bId,ownerB);expect((await keys(makeRequest("/keys","POST",{kind:"revoke",id:key.id}))).status).toBe(200);expect((await developerLeads(request())).status).toBe(401);
 });
 it("claims consent-checked delivery jobs, marks provider acceptance and prevents replay",async()=>{
  const {POST:communication}=await import("@/app/api/v1/communications/route");
  const {processCommunicationJobs,refreshCommunicationStatuses}=await import("@/lib/communication-delivery");
  select(bId,ownerB);
  const prev={url:process.env.NOTIFICATION_SERVICE_URL,key:process.env.NOTIFICATION_SERVICE_API_KEY,template:process.env.NOTIFICATION_TEMPLATE_CRM_MESSAGE};
  process.env.NOTIFICATION_SERVICE_URL="https://notification.example.test";process.env.NOTIFICATION_SERVICE_API_KEY="test";process.env.NOTIFICATION_TEMPLATE_CRM_MESSAGE="sample";
  const spy=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({notificationId:"notification-"+run,status:"queued"}),{status:202}));
  try{
   const payload={leadId:foreignLeadId,channel:"EMAIL",direction:"OUTBOUND",body:"Sample follow-up",status:"QUEUED"};
   expect((await communication(makeRequest("/communications","POST",payload))).status).toBe(400);
   const contact=await prisma.lead.findUniqueOrThrow({where:{id:foreignLeadId},select:{contactId:true}});
   await prisma.contact.update({where:{id:contact.contactId},data:{consentAt:new Date()}});
   const r=await communication(makeRequest("/communications","POST",payload));expect(r.status).toBe(201);const {data}=await r.json();
   expect((await prisma.communication.findUniqueOrThrow({where:{id:data.id}})).status).toBe("ACCEPTED");
   expect((await processCommunicationJobs(bId)).accepted).toBe(0);expect(spy).toHaveBeenCalledTimes(1);
   spy.mockResolvedValueOnce(Response.json({notification:{id:"notification-"+run,status:"sent",channel:"email"}}));
   expect((await refreshCommunicationStatuses(aId)).checked).toBe(0);
   expect((await refreshCommunicationStatuses(bId)).updated).toBe(1);
   expect((await prisma.communication.findUniqueOrThrow({where:{id:data.id}})).status).toBe("SENT");
   expect(spy).toHaveBeenCalledTimes(2);
  }finally{
   spy.mockRestore();
   for(const [key,value] of [["NOTIFICATION_SERVICE_URL",prev.url],["NOTIFICATION_SERVICE_API_KEY",prev.key],["NOTIFICATION_TEMPLATE_CRM_MESSAGE",prev.template]] as const){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
 });
});

describe("custom role management and tenant isolation",()=>{
 it("enforces role creation, assignment, revocation, cross-tenant safety and audit history",async()=>{
  const {POST:create,PATCH:update,DELETE:remove}=await import("@/app/api/v1/team/roles/route");
  const {PATCH:assign}=await import("@/app/api/v1/team/members/[id]/route");
  const {resolveRole}=await import("@/lib/permissions");
  const {canAccessLead}=await import("@/lib/policy");
  const payload={name:"Sales operations",capabilities:["readAll","importExport"]};
  select(aId,staffA);expect((await create(makeRequest("/roles","POST",payload))).status).toBe(403);
  select(aId,ownerA);expect((await create(makeRequest("/roles","POST",{...payload,capabilities:["readAll","manageBilling"]}))).status).toBe(400);
  expect((await create(makeRequest("/roles","POST",{...payload,capabilities:["archive"]}))).status).toBe(400);
  const created=await create(makeRequest("/roles","POST",payload));expect(created.status).toBe(201);const id=(await created.json()).data.id;
  expect((await create(makeRequest("/roles","POST",payload))).status).toBe(409);
  select(bId,ownerB);expect((await update(makeRequest("/roles","PATCH",{id,...payload}))).status).toBe(404);
  await expect(prisma.membership.update({where:{businessId_userId:{businessId:bId,userId:ownerB}},data:{role:"STAFF",customRoleId:id}})).rejects.toThrow();
  select(aId,ownerA);
  expect((await assign(makeRequest("/team","PATCH",{role:"STAFF",customRoleId:id}),ctx(ownerA))).status).toBe(404);
  expect((await assign(makeRequest("/team","PATCH",{role:"STAFF",customRoleId:id}),ctx(staffA))).status).toBe(200);
  const getRole=async()=>resolveRole(await prisma.membership.findUniqueOrThrow({where:{businessId_userId:{businessId:aId,userId:staffA}},include:{customRole:true}}));
  const lead={businessId:aId,assignedToId:staffB,deletedAt:null};
  expect(canAccessLead({businessId:aId,userId:staffA,role:await getRole()},lead)).toBe(true);
  select(aId,staffA);
  const {GET:exportCsv}=await import("@/app/api/v1/leads/csv/route");
  expect((await exportCsv()).status).toBe(200);
  expect((await editLead(makeRequest("/lead","PATCH",{assignedToId:staffB}),ctx(primaryLeadId))).status).toBe(403);
  expect((await create(makeRequest("/roles","POST",payload))).status).toBe(403);
  select(aId,ownerA);
  expect((await remove(makeRequest("/roles","DELETE",{id}))).status).toBe(409);
  expect((await update(makeRequest("/roles","PATCH",{id,name:payload.name,capabilities:[]}))).status).toBe(200);
  expect(canAccessLead({businessId:aId,userId:staffA,role:await getRole()},lead)).toBe(false);
  select(aId,staffA);expect((await exportCsv()).status).toBe(403);select(aId,ownerA);
  expect((await assign(makeRequest("/team","PATCH",{role:"STAFF"}),ctx(staffA))).status).toBe(200);
  expect((await remove(makeRequest("/roles","DELETE",{id}))).status).toBe(200);
  expect(await prisma.workspaceAudit.count({where:{businessId:aId,action:{in:["CUSTOM_ROLE_CREATED","CUSTOM_ROLE_UPDATED","CUSTOM_ROLE_DELETED"]},target:id}})).toBe(3);
 });
});


describe("database tenant relationship constraints",()=>{
 it("rejects cross-business links even when application checks are bypassed",async()=>{
  await expect(prisma.lead.update({where:{id:primaryLeadId},data:{contactId:foreignContactId}})).rejects.toThrow();
  await expect(prisma.leadTask.create({data:{businessId:aId,leadId:foreignLeadId,assignedToId:staffA,title:"Invalid task",dueAt:new Date()}})).rejects.toThrow();
  await expect(prisma.note.create({data:{businessId:aId,leadId:foreignLeadId,authorId:staffA,body:"Invalid note"}})).rejects.toThrow();
  await expect(prisma.communication.create({data:{businessId:aId,leadId:foreignLeadId,actorId:staffA,channel:"EMAIL",direction:"OUTBOUND",body:"Invalid message"}})).rejects.toThrow();
  await expect(prisma.salesDocument.create({data:{businessId:aId,leadId:foreignLeadId,kind:"QUOTE",number:"INVALID",currencyCode:"INR",items:[],totalMinor:0}})).rejects.toThrow();
 });
});

describe("communication provider integration",()=>{
 const setEnv=(values:Record<string,string>)=>{const previous=Object.fromEntries(Object.keys(values).map(k=>[k,process.env[k]]));Object.assign(process.env,values);return ()=>{for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}};};
 it("authenticates WhatsApp webhooks, enforces the conversation window, deduplicates and tracks delivery",async()=>{
  const {POST:send}=await import("@/app/api/v1/communications/whatsapp/route");
  const {POST:webhook,GET:verify}=await import("@/app/api/webhooks/whatsapp/route");
  const restore=setEnv({WHATSAPP_BUSINESS_ID:bId,WHATSAPP_PHONE_NUMBER_ID:"123456",WHATSAPP_GRAPH_VERSION:"v27.0",WHATSAPP_ACCESS_TOKEN:"test-only",WHATSAPP_APP_SECRET:"test-app-secret",WHATSAPP_VERIFY_TOKEN:"test-verify"});
  const spy=vi.spyOn(globalThis,"fetch").mockImplementation(async()=>Response.json({messages:[{id:"wamid-out-"+run}]}));
  try{
   const lead=await createLeadRecord({businessId:bId,userId:ownerB,currencyCode:"INR",input:createLeadSchema.parse({name:"WA fixture",phone:"+919876543210",title:"WhatsApp opportunity",source:"CALL",consent:true})});
   const phone="919876543210",timestamp=()=>String(Math.floor(Date.now()/1000)),messageId="wamid-in-"+run;
   const event=(messages:object[],statuses:object[]=[],number="123456")=>({object:"whatsapp_business_account",entry:[{changes:[{field:"messages",value:{metadata:{phone_number_id:number},messages,statuses}}]}]});
   const hook=(data:object,valid=true)=>{const raw=JSON.stringify(data);return webhook(new Request("http://localhost/api/webhooks/whatsapp",{method:"POST",headers:{"x-hub-signature-256":valid?"sha256="+createHmac("sha256","test-app-secret").update(raw).digest("hex"):"bad"},body:raw}));};
   const inbound={id:messageId,from:phone,type:"text",timestamp:timestamp(),text:{body:"Please send details"}};
   expect(await (await verify(new Request("http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=test-verify&hub.challenge=42"))).text()).toBe("42");
   expect((await verify(new Request("http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=42"))).status).toBe(403);
   select(aId,ownerA);expect((await send(makeRequest("/whatsapp","POST",{leadId:lead.id,body:"Reply",requestId:randomUUID()}))).status).toBe(503);
   select(bId,ownerB);
   const requestId=randomUUID(),outbound={leadId:lead.id,body:"Reply",requestId};
   expect((await send(makeRequest("/whatsapp","POST",outbound))).status).toBe(400);
   expect((await hook(event([inbound]),false)).status).toBe(401);
   expect((await (await hook(event([inbound],[],"654321"))).json()).data.imported).toBe(0);
   expect((await (await hook(event([inbound]))).json()).data.imported).toBe(1);
   expect((await (await hook(event([inbound]))).json()).data.imported).toBe(0);
   expect((await (await hook(event([{...inbound,id:"unknown",from:"919999999999"}]))).json()).data.imported).toBe(0);
   const sent=await send(makeRequest("/whatsapp","POST",outbound));expect(sent.status).toBe(201);const id=(await sent.json()).data.id;
   expect((await send(makeRequest("/whatsapp","POST",outbound))).status).toBe(200);expect(spy).toHaveBeenCalledTimes(1);
   const receipt=(status:string)=>({id:"wamid-out-"+run,status,timestamp:timestamp(),recipient_id:phone,biz_opaque_callback_data:id});
   for(const status of ["sent","delivered","read","sent","failed"])expect((await hook(event([],[receipt(status)]))).status).toBe(200);
   const record=await prisma.communication.findUniqueOrThrow({where:{id}});expect(record.status).toBe("READ");expect(record.providerMessageId).toBe("wamid-out-"+run);
   expect((await hook(event([{...inbound,id:"stop-"+run,text:{body:"STOP"}}]))).status).toBe(200);
   expect((await send(makeRequest("/whatsapp","POST",{...outbound,requestId:randomUUID()}))).status).toBe(400);
   expect(spy).toHaveBeenCalledTimes(1);
  }finally{spy.mockRestore();restore();}
 });
 it("imports only selected-label Gmail messages for unique matching leads, without duplicates",async()=>{
  const {POST:sync}=await import("@/app/api/v1/communications/sync/route");
  const restore=setEnv({GMAIL_BUSINESS_ID:bId,GMAIL_CLIENT_ID:"test-client",GMAIL_CLIENT_SECRET:"test-secret",GMAIL_REFRESH_TOKEN:"test-refresh",GMAIL_LABEL_ID:"Label_42"});
  const address="gmail-"+run+"@example.test";
  const lead=await createLeadRecord({businessId:bId,userId:ownerB,currencyCode:"INR",input:createLeadSchema.parse({name:"Inbox Test",email:address,title:"Gmail opportunity",source:"CALL"})});
  const entries=[{id:"gmail-match",from:address,labelIds:["Label_42","INBOX"]},{id:"gmail-other",from:"other@example.test",labelIds:["Label_42"]},{id:"gmail-sent",from:address,labelIds:["Label_42","SENT"]},{id:"gmail-unlabeled",from:address,labelIds:["INBOX"]}];
  const spy=vi.spyOn(globalThis,"fetch").mockImplementation(async input=>{
   const url=new URL(String(input));
   if(url.hostname==="oauth2.googleapis.com")return Response.json({access_token:"test-access"});
   if(url.pathname.endsWith("/messages")){expect(url.searchParams.get("labelIds")).toBe("Label_42");return Response.json({messages:entries.map(x=>({id:x.id})),nextPageToken:"next-token"});}
   const msg=entries.find(x=>url.pathname.endsWith("/"+x.id))!;
   return Response.json({id:msg.id,internalDate:String(Date.now()),snippet:"Customer requested a proposal",labelIds:msg.labelIds,payload:{headers:[{name:"From",value:"Test <"+msg.from+">"},{name:"Subject",value:"Proposal"}]}});
  });
  try{
   select(aId,staffA);expect((await sync(makeRequest("/sync","POST",{kind:"gmail"}))).status).toBe(403);
   select(aId,ownerA);expect((await sync(makeRequest("/sync","POST",{kind:"gmail"}))).status).toBe(503);
   expect(spy).not.toHaveBeenCalled();
   select(bId,ownerB);
   const res=await sync(makeRequest("/sync","POST",{kind:"gmail"}));expect(res.status).toBe(200);expect((await res.json()).data).toEqual({imported:1,skipped:3,nextPageToken:"next-token"});
   const repeat=await sync(makeRequest("/sync","POST",{kind:"gmail"}));expect((await repeat.json()).data.imported).toBe(0);
   const imported=await prisma.communication.findMany({where:{businessId:bId,provider:"GMAIL"}});expect(imported).toHaveLength(1);expect(imported[0].leadId).toBe(lead.id);
   expect(await prisma.communication.count({where:{businessId:aId,provider:"GMAIL"}})).toBe(0);
  }finally{spy.mockRestore();restore();}
 });
});

describe("PostgreSQL row-level security (actual restricted role)",()=>{
 it("activates policies for every workspace table and protects unfiltered ORM/raw SELECT",async()=>{
  expect(await tenantRlsReady()).toBe(true);
  const a=tenantDb(aId),b=tenantDb(bId);
  const [aRows,bRows]=await Promise.all([a.lead.findMany({select:{id:true,businessId:true}}),b.lead.findMany({select:{id:true,businessId:true}})]);
  expect(aRows.length).toBeGreaterThan(0);expect(aRows.every(x=>x.businessId===aId)).toBe(true);
  expect(bRows.length).toBeGreaterThan(0);expect(bRows.every(x=>x.businessId===bId)).toBe(true);
  expect(await a.lead.findUnique({where:{id:foreignLeadId}})).toBeNull();
  expect(await b.lead.findUnique({where:{id:primaryLeadId}})).toBeNull();
  expect(await a.business.findMany({select:{id:true}})).toEqual([{id:aId}]);
  expect((await a.user.findMany({select:{id:true}})).map(x=>x.id)).not.toContain(ownerB);
  const proof=await a.$transaction(async tx=>{
   const [scope]=await tx.$queryRaw<{who:string;workspace:string}[]>`SELECT current_user::text AS who,current_setting('leadloop.business_id',true) AS workspace`;
   const records=await tx.$queryRaw<{businessId:string}[]>`SELECT DISTINCT "businessId" FROM "Lead"`;
   return {scope,records};
  });
  expect(proof.scope).toEqual({who:"leadloop_tenant",workspace:aId});expect(proof.records).toEqual([{businessId:aId}]);
  const tables=await a.$transaction(tx=>tx.$queryRaw<{name:string}[]>`SELECT relname::text AS name FROM pg_class WHERE relrowsecurity AND row_security_active(oid)`);
  for(const table of tenantTables)expect(tables.map(x=>x.name)).toContain(table);
 });
 it("blocks foreign writes, cross-workspace links and auth credential access",async()=>{
  const a=tenantDb(aId);
  expect((await a.lead.updateMany({where:{id:foreignLeadId},data:{title:"Cross-tenant mutation"}})).count).toBe(0);
  expect((await a.lead.deleteMany({where:{id:foreignLeadId}})).count).toBe(0);
  await expect(a.contact.create({data:{businessId:bId,name:"Forbidden contact"}})).rejects.toThrow();
  const own=await a.contact.create({data:{businessId:aId,name:"RLS fixture contact"}});
  await expect(a.contact.update({where:{id:own.id},data:{businessId:bId}})).rejects.toThrow();
  await expect(a.formSubmission.create({data:{businessId:aId,leadId:foreignLeadId}})).rejects.toThrow();
  const foreignTag=await prisma.tag.create({data:{businessId:bId,name:"RLS foreign tag"}});
  await expect(a.leadTag.create({data:{leadId:primaryLeadId,tagId:foreignTag.id}})).rejects.toThrow();
  await expect(a.$transaction(tx=>tx.$queryRaw`SELECT * FROM "account"`)).rejects.toThrow();
  expect(await a.contact.findUnique({where:{id:own.id}})).not.toBeNull();
 });
 it("fails closed without context and does not leak context across rollback, commit or concurrent pool use",async()=>{
  const unscoped=await tenantPool.$transaction(async tx=>{
   await tx.$executeRawUnsafe('SET LOCAL ROLE "leadloop_tenant"');
   return tx.lead.findMany({select:{id:true}});
  });expect(unscoped).toEqual([]);
  await expect(prisma.$transaction(async tx=>{
   await tx.$executeRawUnsafe('SET LOCAL ROLE "leadloop_tenant"');
   await tx.contact.create({data:{businessId:aId,name:"No scope"}});
  })).rejects.toThrow();
  const a=tenantDb(aId),b=tenantDb(bId);
  await expect(a.$transaction(async tx=>{await tx.contact.create({data:{businessId:aId,name:"Rollback fixture"}});throw new Error("rollback");})).rejects.toThrow("rollback");
  expect(await a.contact.count({where:{name:"Rollback fixture"}})).toBe(0);
  const results=await Promise.all(Array.from({length:18},(_,i)=>(i%2?a:b).lead.findMany({select:{businessId:true}})));
  results.forEach((rows,i)=>expect(rows.every(x=>x.businessId===(i%2?aId:bId))).toBe(true));
  const [state]=await tenantPool.$queryRaw<{who:string;scope:string|null}[]>`SELECT current_user::text AS who,nullif(current_setting('leadloop.business_id',true),'') AS scope`;
  expect(state.who).not.toBe("leadloop_tenant");expect(state.scope).toBeNull();
 });
});

describe("RLS deployment guard",()=>{
 it("fails closed if an administrator accidentally disables a protected table policy",async()=>{
  await prisma.$executeRawUnsafe('ALTER TABLE public."Contact" DISABLE ROW LEVEL SECURITY');
  try{await expect(tenantDb(aId).lead.findMany()).rejects.toThrow("Tenant database isolation unavailable");}
  finally{await prisma.$executeRawUnsafe('ALTER TABLE public."Contact" ENABLE ROW LEVEL SECURITY');}
  expect(await tenantRlsReady()).toBe(true);
 });
});
