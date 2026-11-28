import assert from 'node:assert/strict';
// This test creates and then removes a fictional demo workspace. Use a disposable local DB.
const url=new URL(process.env.SMOKE_BASE_URL||'http://127.0.0.1:3000');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname),'Demo smoke must run locally');
const origin=url.origin;
const request=(path,opts={})=>fetch(origin+path,{...opts,redirect:'manual',signal:AbortSignal.timeout(15000)});
for(const [path,expected] of [['/api/health/live',200],['/api/health/ready',200],['/api/v1/leads',401],['/login',200]]) {const r=await request(path); assert.equal(r.status,expected,path); console.log('PASS',path,r.status);}
const demo=await request('/api/demo',{method:'POST',headers:{origin}}); assert.equal(demo.status,201,await demo.text()); const cookie=demo.headers.get('set-cookie').split(';')[0]; console.log('PASS demo create');
try {
for(const [path,needle] of [['/dashboard','Dashboard'],['/board','pipeline'],['/leads','Leads'],['/settings','Settings'],['/reports','Reports'],['/automations','New lead follow-up (sample)'],['/communications','Follow-up draft'],['/revenue','QUOTE-DEMO-001'],['/intelligence','CRM intelligence'],['/billing','Plans &amp; billing'],['/audit','DEMO_INITIALIZED'],['/team','Custom roles']]){const r=await request(path,{headers:{cookie}}); const body=await r.text(); assert.equal(r.status,200,path); assert.ok(body.toLowerCase().includes(needle.toLowerCase()),`${path} missing ${needle}`);console.log('PASS',path,r.status);}
const b=await request('/api/v1/billing',{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify({kind:'checkout'})});assert.equal(b.status,403);console.log('PASS demo checkout blocked');
const role=await request('/api/v1/team/roles',{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify({name:'Demo forbidden',capabilities:['readAll']})});assert.equal(role.status,403);console.log('PASS demo role mutation blocked');
for(const [path,body] of [['/api/v1/communications/whatsapp',{leadId:'demo',body:'blocked',requestId:'8b641a5f-42c2-4e1a-9b7a-32bbfade5078'}],['/api/v1/communications/sync',{kind:'gmail'}]]){const r=await request(path,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,403);console.log('PASS demo external provider blocked',path);}
} finally {const r=await request('/api/demo',{method:'DELETE',headers:{cookie,origin}});assert.equal(r.status,200);console.log('PASS demo end');}
