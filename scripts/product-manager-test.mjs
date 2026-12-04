import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {core} from './product-manager-snapshot.mjs';
const c=await core(), now=Date.parse('2026-10-25T12:00:00Z');
const observed_at=new Date(now).toISOString();
const entry=(code='p',sport='Baseball',extra={})=>({Code:code,sport,DisplayName:'2026 Topps Example '+sport,year:'2026',manufacturer:'Topps',...extra});
const source=entries=>({ok:true,entries,observed_at});
const snapshot=(cv=[entry()],d1=[{...entry(),code:'p',row_count:10}],prv=[entry('p','Baseball',{row_count:3})])=>({schema:1,cv:source(cv),d1:source(d1),prv:source(prv),cv_facts:{'Baseball|p':{state:'ok',rows:10,parallels:1,invalid_rows:0,observed_at}},prv_facts:{}});
const inventory=s=>c.pmInventory_(s,now);

test('actual counts stay separate; positive counts do not imply Complete',()=>{const r=inventory(snapshot())[0];assert.equal(r.cv_count,10);assert.equal(r.prv_count,3);assert.equal(r.cv_source,'D1');assert.equal(r.cv_status,'Not Verified');assert.equal(r.prv_status,'Not Verified');assert.equal(r.cv_json_count,10);assert.equal(r.cv_parallel_count,1);});
test('all six tabs normalize sports including current D1 full-name values',()=>{for(const [raw,expected]of [['MLB','Baseball'],['WNBA','Basketball'],['2025 Topps Football','Football'],['NHL','Hockey'],['soccer','Soccer'],['Racing','Other'],['','Other'],['Football Soccer','Other']])assert.equal(c.pmSport_(raw),expected);assert.equal(c.PM_SPORTS.length,6);});
test('reliable same-code same-sport records merge; different sports remain separate',()=>{const s=snapshot([entry('p'),entry('p','Hockey')],[],[]);assert.equal(inventory(s).length,2);assert.equal(inventory(snapshot()).length,1);});
test('unique exact name/year/sport match preserves differing source IDs',()=>{const s=snapshot();s.d1.entries[0].Code='alternate';s.d1.entries[0].code='alternate';const r=inventory(s)[0];assert.equal(inventory(s).length,1);assert.match(r.identity_match,/Unique exact/);assert.equal(r.refs.d1[0].code,'alternate');});
test('ambiguous exact matches and fuzzy similarities do not merge',()=>{const s=snapshot([entry('a'),entry('b')],[{...entry('c'),row_count:3}],[]);assert.equal(inventory(s).length,3);assert.ok(inventory(s).every(r=>r.issues.some(i=>i.kind==='identity')));const f=snapshot([entry('a')],[{...entry('b','Baseball',{DisplayName:'2026 Topps Examples Baseball'}),row_count:3}],[]);assert.equal(inventory(f).length,2);});
test('source duplicates are retained in details and not summed',()=>{const s=snapshot();s.d1.entries.push({...s.d1.entries[0],row_count:20});const r=inventory(s)[0];assert.equal(r.refs.d1.length,2);assert.equal(r.d1_count,null);assert.equal(r.cv_count,10);assert.equal(r.cv_status,'Sync Issue');});
test('JSON-only and D1-only products flag known source absence',()=>{assert.equal(inventory(snapshot([entry()],[],[]))[0].cv_status,'Sync Issue');assert.equal(inventory(snapshot([],[{...entry(),row_count:10}],[]))[0].cv_status,'Sync Issue');});
test('outages preserve records but cannot claim source absence',()=>{const s=snapshot([entry()],[],[]);s.d1.ok=false;s.d1.error='Unreachable';const r=inventory(s)[0];assert.equal(r.cv_status,'Not Verified');assert.ok(r.issues.some(i=>i.kind==='source'));});
test('stale inventories cannot establish missing source or authoritative D1 count',()=>{const s=snapshot();s.d1.observed_at='2026-01-01';const r=inventory(s)[0];assert.equal(r.cv_source,'JSON');assert.ok(r.issues.some(i=>i.kind==='stale'));});
test('known absent CV and PRV-only products remain visible',()=>{const r=inventory(snapshot([],[],[entry('p','Baseball',{row_count:3})]))[0];assert.equal(r.cv_status,'Missing');assert.equal(r.cv_count,0);assert.equal(r.prv_count,3);});
test('unknown JSON counts remain null; no invented one-row defaults',()=>{const s=snapshot();s.cv_facts={};s.d1={ok:false,entries:[],error:'Not configured'};const r=inventory(s)[0];assert.equal(r.cv_count,null);assert.equal(r.cv_status,'Not Verified');});
test('count differences require scope review rather than automatically claiming sync failure',()=>{const s=snapshot();s.d1.entries[0].row_count=11;const r=inventory(s)[0];assert.equal(r.cv_status,'Not Verified');assert.ok(r.issues.some(i=>i.kind==='count_review'));assert.equal(r.d1_count,11);assert.equal(r.cv_json_count,10);});
test('PRV published row flags cause Partial, not false Complete',()=>{const s=snapshot();s.prv_facts['Baseball|p']={state:'ok',rows:3,flagged_records:1};assert.equal(inventory(s)[0].prv_status,'Partial');});
test('PRV known empty stays Missing even if no published file; populated missing file is Sync Issue',()=>{const s=snapshot();s.prv.entries[0].row_count=0;s.prv_facts['Baseball|p']={state:'missing',error:'HTTP 404'};assert.equal(inventory(s)[0].prv_status,'Missing');s.prv.entries[0].row_count=3;assert.equal(inventory(s)[0].prv_status,'Sync Issue');});
test('invalid JSON/identity and count disagreement are surfaced',()=>{const s=snapshot();s.cv_facts['Baseball|p']={state:'invalid',error:'Invalid JSON'};assert.equal(inventory(s)[0].cv_status,'Sync Issue');s.prv_facts['Baseball|p']={state:'ok',rows:2,flagged_records:0};assert.equal(inventory(s)[0].prv_status,'Sync Issue');assert.equal(c.pmCvFact_({rows:[],meta:{code:'wrong'}},'p','url',observed_at).state,'invalid');});
test('transient file failures do not masquerade as a missing dataset',()=>{const s=snapshot();s.cv_facts['Baseball|p']={state:'unavailable',error:'HTTP 429'};s.prv_facts['Baseball|p']={state:'unavailable',error:'HTTP 503'};const r=inventory(s)[0];assert.equal(r.cv_status,'Not Verified');assert.equal(r.prv_status,'Not Verified');});
test('structural checks count actual arrays, distinguishing parallel definitions',()=>{const f=c.pmCvFact_({rows:[{player:'A'},{card_no:'2'},{}],parallels:[{}]},'p','url',observed_at);assert.equal(f.rows,3);assert.equal(f.parallels,1);assert.equal(f.invalid_rows,1);});
test('server paging, search, filters, and sorts work within sport',()=>{const entries=Array.from({length:85},(_,i)=>entry('p'+i,'Baseball',{DisplayName:'2026 Example '+String(i).padStart(2,'0'),year:i<40?'2026':'2025'}));entries.push(entry('h','Hockey'));const s=snapshot(entries,[],[]);const p=c.pmPage_(s,{sport:'Baseball',page:2,sort:'product'},now);assert.equal(p.rows.length,40);assert.equal(p.rows[0].code,'p40');assert.equal(p.total,85);assert.equal(p.sports.find(x=>x.sport==='Hockey').count,1);assert.equal(c.pmPage_(s,{year:'2026'},now).total,40);assert.equal(c.pmPage_(s,{q:'p81'},now).total,1);assert.equal(c.pmPage_(s,{manufacturer:'Topps',filter:'sync'},now).total,85);assert.equal(c.pmPage_(s,{cv_status:'Missing'},now).total,0);assert.equal(c.pmPage_(s,{sort:'product',direction:'desc'},now).rows[0].code,'p84');assert.equal(c.pmPage_(s,{sport:'Other'},now).total,0);});
test('invalid inputs are rejected, including injectable sorts and oversized filters',()=>{for(const b of [{sport:'evil'},{sort:'DROP TABLE cards'},{q:'x'.repeat(151)},{page:-1},{page:1.5},{direction:'other'},{cv_status:'invented'},{filter:'sql'}])assert.throws(()=>c.pmInput_(b));});
test('authorization precedes private file/cache/network reads; SQL cannot be supplied by clients',async()=>{let accesses=0;const x=await core();x.requireOperatorKey_=()=>{throw Error('Invalid operator key.');};x.CacheService={getScriptCache(){accesses++;}};vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);assert.throws(()=>x.pmList_({key:'wrong'}),/Invalid operator/);assert.throws(()=>x.pmDetail_({key:'wrong',id:'p'}),/Invalid operator/);assert.equal(accesses,0);assert.throws(()=>x.pmPath_('../secret.json'));assert.throws(()=>x.pmPath_('https://evil.test/data.json'));assert.equal(x.pmPath_('reviewed/baseball-001.json'),'reviewed/baseball-001.json');x.PropertiesService={getScriptProperties:()=>({getProperty:()=> 'test-only'})};assert.throws(()=>x.pmD1Query_('DELETE FROM cards',[]),/not allowed/);});
test('Product Manager 2.0 avoids credentials, unsafe HTML and GET access to inventory',async()=>{const js=await fs.readFile(new URL('../command-center/product-manager-v2/product-manager.js',import.meta.url),'utf8');assert.doesNotMatch(js,/CM_PM_D1_READ_TOKEN|Bearer|localStorage\.setItem|innerHTML/);assert.match(js,/cache:'no-store'/);const old=await fs.readFile(new URL('../command-center/product-manager/index.html',import.meta.url),'utf8');assert.match(old,/product-manager-v2\//);assert.doesNotMatch(old,/<script/);const backend=await fs.readFile(new URL('../command-center/operator-backend/Code.gs',import.meta.url),'utf8');const get=backend.slice(backend.indexOf('function doGet'),backend.indexOf('function doPost'));assert.doesNotMatch(get,/productManagerList|productManagerDetail/);});

test('search includes alternate matched source IDs and original manufacturer names',()=>{const s=snapshot();s.prv.entries[0].Code='PRV-alias';s.prv.entries[0].manufacturer='OriginalMaker';const p=c.pmPage_(s,{q:'PRV-alias'},now);assert.equal(p.total,1);assert.equal(c.pmPage_(s,{q:'OriginalMaker'},now).total,1);assert.equal(Object.hasOwn(p.rows[0],'search_text'),false);});
test('malformed catalog records remain inspectable without aborting the catalog',()=>{const s=snapshot([null,'bad',entry()],[],[]);const a=inventory(s);assert.equal(a.length,3);assert.equal(a.filter(r=>r.issues.some(i=>/Malformed/.test(i.message))).length,2);});
test('D1 SQL counts cards only, retains zero-card products, pages, and finds orphan groups',async()=>{const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE products(code TEXT,sport TEXT,displayName TEXT,manufacturer TEXT,product TEXT,PRIMARY KEY(code,sport));CREATE TABLE cards(rowid INTEGER PRIMARY KEY,code TEXT,sport TEXT,type TEXT);CREATE INDEX idx_cards_code ON cards(code,sport);INSERT INTO products VALUES('p','baseball','P','Topps','P'),('z','baseball','Z','Topps','Z');INSERT INTO cards(code,sport,type)VALUES('p','baseball','card'),('p','baseball','card'),('p','baseball','product'),('p','baseball','other'),('orphan','hockey','card');");const rows=db.prepare(x.PM_D1_PRODUCTS_SQL).all(500,0);assert.equal(rows.length,2);assert.equal(rows[0].row_count,2);assert.equal(rows[0].raw_row_count,4);assert.equal(rows[0].product_rows,1);assert.equal(rows[0].other_rows,1);assert.equal(rows[1].row_count,0);assert.equal(db.prepare(x.PM_D1_PRODUCTS_SQL).all(1,1)[0].code,'z');const orphan=db.prepare(x.PM_D1_ORPHANS_SQL).all();assert.equal(orphan[0].code,'orphan');assert.equal(orphan[0].row_count,1);db.close();});
test('bounded and forced refresh hydrate JSON without D1 budget approval',async()=>{
  const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);
  let stored=JSON.stringify({schema:1,cv_facts:{},prv_facts:{}}),writes=0;const requests=[];const cache=new Map();
  x.CacheService={getScriptCache:()=>({get:k=>cache.get(k)||null,getAll:keys=>Object.fromEntries(keys.filter(k=>cache.has(k)).map(k=>[k,cache.get(k)])),putAll:obj=>Object.entries(obj).forEach(([k,v])=>cache.set(k,v)),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})};
  const properties=new Map([['CM_PM_INVENTORY_SHEET_ID','private-derived-file']]);x.PropertiesService={getScriptProperties:()=>({getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,v),deleteProperty:k=>properties.delete(k)})};
  x.pmStorage_=id=>{assert.equal(id,'private-derived-file');assert.equal(held,false);return{read:()=>stored,write:value=>{stored=value;writes++;}};};
  let held=false;x.LockService={getScriptLock:()=>({tryLock:()=>{assert.equal(held,false);held=true;return true;},releaseLock(){held=false;}})};
  x.UrlFetchApp={fetch:(url,options)=>{requests.push({url,options});assert.equal(held,false);assert.equal(options.method,undefined);let body;if(url===x.PM_CV_URL)body={index:[entry()],generated_at:'cv1'};else if(url===x.PM_PRV_URL)body={index:[entry('p','Baseball',{file:'p.json',row_count:1})],source_revision:'prv1'};else if(url===x.PM_CV_BASE+'baseball.json')body={product_map:{p:'s.json'}};else if(url===x.PM_CV_BASE+'s.json')body={products:{p:{rows:[{player:'A'}],parallels:[]}}};else if(url===x.PM_PRV_BASE+'p.json')body={meta:{code:'p'},rows:[{set_name:'Base',issues:[]}],source_revision:'prv1'};else throw Error('Unexpected source URL '+url);return{getResponseCode:()=>200,getContentText:()=>JSON.stringify(body)};}};
  const r=x.productManagerRefresh();assert.equal(r.ok,true);assert.equal(writes,1);const data=JSON.parse(stored);assert.equal(data.cv_facts['Baseball|p'].rows,1);assert.equal(data.prv_facts['Baseball|p'].rows,1);assert.equal(data.d1.ok,false);assert.match(data.d1.error,/budget approval/);assert.equal(data.progress.cv_files_remaining,0);assert.equal(x.productManagerRefresh().unchanged,true);assert.equal(writes,1);assert.equal(requests.length,5);
  assert.equal(x.productManagerRefresh({triggerUid:'test'}).unchanged,true,'trigger events do not bypass refresh intervals');
  assert.equal(x.productManagerRefreshNow().ok,true);assert.equal(writes,2);assert.equal(requests.length,7,'owner refresh immediately checks both indexes without repeating unchanged shard scans');
});
test('re-reading cache after eviction falls back to the private snapshot without losing records',async()=>{const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);let reads=0;x.CacheService={getScriptCache:()=>({get:()=>JSON.stringify({version:'evicted',parts:2}),getAll:()=>({}),putAll(){},put(){}})};x.PropertiesService={getScriptProperties:()=>({getProperty:()=> 'private-file'})};x.pmStorage_=()=>({read:()=>{reads++;return JSON.stringify(snapshot());}});assert.equal(x.pmReadSnapshot_().cv.entries.length,1);assert.equal(reads,1);});
test('Other sports retain distinct identities even when codes/names overlap',()=>{const name='2026 Example';const s=snapshot([entry('same','Golf',{DisplayName:name}),entry('same','Racing',{DisplayName:name})],[],[]);const a=inventory(s);assert.equal(a.length,2);assert.ok(a.every(r=>r.sport==='Other'));assert.notEqual(a[0].id,a[1].id);assert.equal(c.pmPage_(s,{sport:'Other'},now).total,2);});
test('contradictory PRV availability metadata is a sync issue',()=>{const s=snapshot();s.prv.entries[0].status='empty';assert.equal(inventory(s)[0].prv_status,'Sync Issue');});
test('private cache commits atomically, rejects unrelated workbooks, and stores inert Unicode chunks',async()=>{
  const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);
  let fail=false;
  function sheet(name,values=[]){return{name,values,getName:()=>name,getMaxRows:()=>1000,clearContents(){this.values=[];},getRange(row,col,nr=1,nc=1){const self=this;return{getValues:()=>Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>self.values[row-1+i]?.[col-1+j]??'')),getValue:()=>self.values[row-1]?.[col-1]??'',setNumberFormat(){return this;},setValues(rows){if(fail&&name==='PM Cache B')throw Error('Interrupted write');for(let i=0;i<nr;i++){self.values[row-1+i]??=[];for(let j=0;j<nc;j++)self.values[row-1+i][col-1+j]=rows[i][j];}return this;}};}};}
  const sheets={'PM Cache Manifest':sheet('PM Cache Manifest',[['PM Cache A',1]]),'PM Cache A':sheet('PM Cache A',[['pm:old']]),'PM Cache B':sheet('PM Cache B')};
  x.SpreadsheetApp={openById:()=>({getSheetByName:n=>sheets[n]}),flush(){}};const store=x.pmStorage_('cache');assert.equal(store.read(),'old');fail=true;assert.throws(()=>store.write('new'),/Interrupted/);assert.equal(store.read(),'old');fail=false;const value='x'.repeat(29999)+'😀=IMPORTDATA("example")';store.write(value);assert.equal(store.read(),value);assert.equal(sheets['PM Cache A'].values[0][0],'pm:old');assert.ok(sheets['PM Cache B'].values.every(r=>r[0].startsWith('pm:')));assert.equal(x.pmChunks_(value,30000).join(''),value);x.SpreadsheetApp.openById=()=>({getSheetByName:()=>null});assert.throws(()=>x.pmStorage_('source-sheet'),/refusing access/);
});
test('new publications resume unfinished jobs and do not turn old PRV counts into false sync errors',async()=>{const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);const jobs=x.pmResumeJobs_([{url:'b',old:true}],[{url:'a'},{url:'b',updated:true},{url:'c'}],j=>j.url);assert.deepEqual(Array.from(jobs,j=>j.url),['b','a','c']);assert.equal(jobs[0].updated,true);const s=snapshot();s.prv.revision='new';s.prv_facts['Baseball|p']={state:'ok',rows:2,flagged_records:1,revision:'old'};const r=inventory(s)[0];assert.equal(r.prv_status,'Not Verified');assert.ok(r.issues.some(i=>i.kind==='stale'));});
test('complete source failure produces an unavailable state, never a fake empty catalog',()=>{assert.throws(()=>c.pmPage_({cv:{ok:false,entries:[]},d1:{ok:false,entries:[]},prv:{ok:false,entries:[]}},{}),/Inventory unavailable/);});
test('D1 scans require today approval and remain off during all 288 timer fires',async()=>{
 const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);
 x.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})};
 const props=new Map();x.PropertiesService={getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v)})};
 const s={d1_checked_at:'2026-10-23T00:00:00Z',d1:{ok:false,error:'D1 returned HTTP 503.'}};
 for(let n=0;n<288;n++)assert.equal(x.pmD1Due_(s,Date.parse('2026-10-25T00:00:00Z')+n*300000),false);
 props.set('CM_PM_D1_SCAN_APPROVED_UTC_DAY','2026-10-24');assert.equal(x.pmD1Due_(s,now),false);
 props.set('CM_PM_D1_SCAN_APPROVED_UTC_DAY','2026-10-25');assert.equal(x.pmClaimD1Scan_(s,now),true);
 // Intentionally leave the old snapshot unchanged, modeling query/cache failure.
 for(let n=1;n<144;n++)assert.equal(x.pmClaimD1Scan_(s,now+n*300000),false);
 assert.equal(x.pmD1Due_(s,now+86400000),false,'approval expires next UTC day');
});
test('healthy D1 counts retain daily spacing even with approval',async()=>{
 const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);
 x.PropertiesService={getScriptProperties:()=>({getProperty:k=>k==='CM_PM_D1_SCAN_APPROVED_UTC_DAY'?'2026-10-25':null})};
 assert.equal(x.pmD1Due_({d1_checked_at:observed_at,d1:{ok:true}},now),false);
});

test('D1 attempt persistence failures abort before any SQL and lock is released',async()=>{
 const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);
 let released=0,queries=0;const props=new Map([['CM_PM_D1_SCAN_APPROVED_UTC_DAY','2026-10-25']]);
 x.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){released++;}})};
 x.PropertiesService={getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty(){throw Error('Property write failed');}})};
 x.pmD1Inventory_=()=>{queries++;};
 assert.throws(()=>{if(x.pmClaimD1Scan_({},now))x.pmD1Inventory_();},/Property write failed/);
 assert.equal(queries,0);assert.equal(released,1);
 x.PropertiesService={getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty(){}})};
 assert.throws(()=>{if(x.pmClaimD1Scan_({},now))x.pmD1Inventory_();},/could not be verified/);
 assert.equal(queries,0);assert.equal(released,2);
});
test('owner budget status reads cached progress without scanning or approving D1',async()=>{
 const x=await core();vm.runInContext(await fs.readFile(new URL('../command-center/operator-backend/ProductManager.gs',import.meta.url),'utf8'),x);
 x.PropertiesService={getScriptProperties:()=>({getProperty:()=>null,setProperty(){throw Error('Status must not write properties');}})};
 x.pmReadSnapshot_=()=>({progress:{cv_files_remaining:0,prv_files_remaining:67},generated_at:observed_at});
 x.pmD1Inventory_=()=>{throw Error('Status must not scan D1');};x.productManagerRefresh=()=>{throw Error('Status must not refresh');};
 x.ScriptApp={getProjectTriggers:()=>[{getHandlerFunction:()=> 'productManagerRefresh'}]};x.Logger={log(){}};
 const r=x.productManagerReadBudgetStatus();assert.equal(r.approved_today,false);assert.equal(r.refresh_triggers,1);assert.equal(r.progress.prv_files_remaining,67);
});

test('Hermes-tracked new releases appear as their own rows and never duplicate existing products',()=>{
  const s=snapshot();s.hermes=[{Code:'new_one',DisplayName:'2026 Topps New One Baseball',sport:'Baseball',year:'2026',manufacturer:'Topps',stage:'announced',first_seen:observed_at,needs_count:0},
    {Code:'p',DisplayName:'2026 Topps Example Baseball',sport:'Baseball',year:'2026',stage:'checklist'},
    {Code:'other_code',DisplayName:'2026 Topps Example Baseball',sport:'Baseball',year:'2026',stage:'odds'}];
  const rows=inventory(s);assert.equal(rows.length,2);
  const n=rows.find(r=>r.code==='new_one');assert.equal(n.cv_status,'Missing');assert.equal(n.prv_status,'Missing');assert.equal(n.attention,false);assert.equal(n.hermes.stage,'announced');assert.ok(n.issues.some(i=>i.kind==='hermes'));
  const e=rows.find(r=>r.code==='p');assert.equal(e.hermes.stage,'odds');assert.equal(e.cv_count,10);
});
test('Hermes report needs its own key, sanitizes input, caps runs; the log needs the operator key',async()=>{
  const x=vm.createContext({console});const src=await fs.readFile(new URL('../command-center/operator-backend/HermesLog.gs',import.meta.url),'utf8');
  vm.runInContext(src,x);
  const crypto=await import('node:crypto');const key='k'.repeat(40);x.HERMES_REPORT_KEY_SHA256=crypto.createHash('sha256').update(key).digest('hex');
  x.Utilities={DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,t)=>[...crypto.createHash('sha256').update(t).digest()].map(b=>b>127?b-256:b)};
  let stored=null;x.hermesStorage_=()=>({read:()=>stored,write:t=>{stored=t;}});
  const cache=new Map();x.CacheService={getScriptCache:()=>({get:k=>cache.get(k)||null,put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})};
  x.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})};
  x.requireOperatorKey_=k=>{if(k!=='op')throw Error('Invalid operator key.');};
  assert.throws(()=>x.hermesReport_({hermes_key:'wrong'.repeat(8),run:{started_at:observed_at}}),/Invalid Hermes key/);
  const prod={code:'2026_topps_x_baseball',name:'2026 Topps X Baseball',sport:'Baseball',year:'2026',stage:'bogus',sources:[{name:'cc',url:'javascript:alert(1)'},{name:'cc',url:'https://www.checklistcenter.com/x/'}],checklist:{status:'found',url:'https://a.b/c.pdf'},needs:[{kind:'serial_review',text:'Check /50 vs 1/1'}]};
  for(let i=0;i<250;i++)x.hermesReport_({hermes_key:key,products:[prod,{code:'bad code!',name:'x'}],run:{started_at:new Date(now+i*6*3600e3).toISOString(),checks:[{source:'topps',status:'blocked',detail:'Cloudflare'}],events:[{code:prod.code,kind:'found',text:'Announced'}]}});
  const doc=JSON.parse(stored);assert.equal(doc.products.length,1);assert.equal(doc.products[0].stage,'announced');assert.equal(doc.products[0].sources.length,1);assert.equal(doc.runs.length,240);assert.equal(doc.runs[0].checks[0].status,'blocked');
  assert.throws(()=>x.hermesLog_({key:'nope'}),/Invalid operator key/);
  const log=x.hermesLog_({key:'op'});assert.equal(log.runs.length,40);assert.equal(log.products[0].needs[0].kind,'serial_review');
  assert.equal(x.hermesInventory_()[0].Code,'2026_topps_x_baseball');
});
