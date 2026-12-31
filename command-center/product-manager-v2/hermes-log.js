// Hermes running log for Product Manager 2.0: what Hermes found, what it published, and what needs the owner.
(function(root) {
  'use strict';
  const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined&&value!==null)n.textContent=value;if(cls)n.className=cls;return n;};
  const when=v=>Date.parse(v)?new Date(v).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'—';
  const ago=v=>{const ms=Date.now()-Date.parse(v);if(!Number.isFinite(ms))return '—';const h=Math.round(ms/3600000);return h<1?'under an hour ago':h<48?h+' h ago':Math.round(h/24)+' days ago';};
  const num=n=>Number.isInteger(n)?n.toLocaleString():'—';
  const STAGE={announced:'Announced',checklist:'Checklist found',cv_published:'In CV',odds:'Odds found',prl_published:'In Print Run Lab',prv_published:'PRV published',prv_held:'PRV held',done:'Done'};
  const STEP={missing:'—',found:'Found',downloaded:'Downloaded',published:'Published',verified:'Verified',held:'Held',failed:'Failed',not_applicable:'N/A',waiting:'Waiting',ready:'Ready: click Update PRV',draft:'Draft: needs your input'};
  const NEED={serial_review:'Serial review',name_conflict:'Name conflict',blocked:'Blocked',failed:'Failed',check:'Check'};
  const chip=(text,kind)=>el('span',text,'badge '+(kind||''));
  const stepKind=s=>({published:'complete',verified:'complete',downloaded:'complete',found:'partial',held:'sync-issue',failed:'sync-issue',not_applicable:'missing',waiting:'missing',ready:'partial',draft:'partial'}[s]||'missing');
  function cell(step,extra){const td=el('td');td.append(chip(STEP[step?.status]||'—',stepKind(step?.status)));if(extra)td.append(el('div',extra,'more'));return td;}
  function needsAll(data){
    const out=[];
    for(const p of data.products||[])for(const n of p.needs||[])out.push({product:p.name,code:p.code,...n});
    const last=(data.runs||[])[0];
    for(const c of last?.checks||[])if(c.status==='blocked'||c.status==='error')out.push({product:c.source,kind:c.status==='blocked'?'blocked':'failed',text:c.detail||('Source '+c.status)});
    return out;
  }
  // Compact card for the inventory page.
  function summary(target,data,open){
    const last=(data.runs||[])[0], needs=needsAll(data);
    const card=el('section',undefined,'panel hermes-card');
    const head=el('div',undefined,'hermes-head');
    head.append(el('h2','Hermes'),el('span',last?'Last check '+ago(last.finished_at||last.started_at):'No checks reported yet','more'));
    const stats=el('div',undefined,'hermes-stats');
    const tracked=(data.products||[]).length, waitingCl=(data.products||[]).filter(p=>!['found','downloaded','published','verified'].includes(p.checklist?.status)).length,
      waitingOdds=(data.products||[]).filter(p=>p.odds?.status!=='not_applicable'&&!['found','downloaded','published','verified'].includes(p.odds?.status)).length;
    for(const [label,n] of [['Tracked new releases',tracked],['Waiting for checklist',waitingCl],['Waiting for odds',waitingOdds],['Needs you',needs.length]]){
      const m=el('div',undefined,'metric'+(label==='Needs you'&&n?' alert':''));m.append(el('strong',num(n)),el('span',label));stats.append(m);
    }
    const sources=el('div',undefined,'hermes-sources');
    for(const c of last?.checks||[])sources.append(chip(c.source+(c.status==='ok'?'':' · '+c.status),c.status==='ok'?'complete':c.status==='skipped'?'missing':'sync-issue'));
    const go=el('button','Open Hermes log','primary');go.type='button';go.onclick=open;
    card.append(head,stats,sources,go);target.replaceChildren(card);
  }
  // Live status: what Hermes is doing right now (worker -> publisher /v1/live, refreshed every 10 s).
  const LIVE_URL='https://cm-cv-publisher-production.johndownard.workers.dev/v1/live';
  const TONE={active:'partial',waiting:'missing',error:'sync-issue',ok:'complete'};
  const agoS=v=>{const s=Math.round((Date.now()-Date.parse(v))/1000);if(!Number.isFinite(s))return '—';return s<60?s+' s ago':s<3600?Math.round(s/60)+' min ago':Math.round(s/3600)+' h ago';};
  function workerLine(live){
    const w=live.worker||{},age=(Date.now()-Date.parse(live.generated_at))/1000,next=Date.parse(w.next_check_at||'');
    const stale=!Number.isFinite(age)||age>Math.max(420,Number.isFinite(next)?(next-Date.parse(live.generated_at))/1000+180:0);
    const line=el('div',undefined,'hermes-worker'+(stale?' stale':''));
    line.append(el('span','','hermes-dot'+(stale?' bad':w.state==='working'?' busy':'')));
    line.append(el('strong',stale?'Hermes worker not reporting':w.state==='working'?'Hermes is working':'Hermes is idle'));
    line.append(el('span',stale?' · last report '+agoS(live.generated_at)+'. It may be stopped; tell Kiro.':
      w.state==='working'&&w.current?' · '+(w.current.product||'')+' · updated '+agoS(live.generated_at):
      ' · next check '+(Number.isFinite(next)?(next>Date.now()?'in '+Math.max(1,Math.round((next-Date.now())/60000))+' min':'now'):'soon')+' · updated '+agoS(live.generated_at),'more'));
    return line;
  }
  const PRV_STAGE={MANUAL_QUEUED:'Queued',MANUAL_PREPARING:'Preparing',CREATING:'Committing to GitHub',GITHUB_READY:'Committing to GitHub',REF_ADVANCING:'Committing to GitHub',WAITING_CI:'Waiting for GitHub CI and the live site',VERIFIED:'Published',FAILED:'Failed (rolled back)'};
  function prvSection(prv){
    const box=el('div',undefined,'hermes-prv');if(!prv)return box;
    const failed=prv.result==='ERROR';
    const head=el('div',undefined,'hermes-worker'+(failed?' stale':''));
    head.append(el('span','','hermes-dot'+(failed?' bad':prv.job_state&&!['VERIFIED','FAILED'].includes(prv.job_state)?' busy':'')));
    head.append(el('strong',failed?'PRV runner failed':'PRV runner'));
    const bits=['last run '+agoS(prv.last_run)];
    if(prv.job&&prv.job_state)bits.push('job: '+(PRV_STAGE[prv.job_state]||prv.job_state));
    else if(prv.result==='NOTHING_READY')bits.push('nothing new was ready');
    bits.push('runs every '+(prv.every_hours||6)+' h and after each CV publish');
    head.append(el('span',' · '+bits.join(' · '),'more'));box.append(head);
    if(failed&&prv.error)box.append(el('div','Reason: '+prv.error,'more hermes-alert'));
    if(prv.submitted?.length)box.append(el('div','Publishing to PRV: '+prv.submitted.join(', '),'more'));
    if(prv.held?.length){const ul=el('ul',undefined,'hermes-needs');for(const h of prv.held){const li=el('li');li.append(chip('PRV held','sync-issue'),el('strong',' '+h.name+' '),el('span',h.reason||''));ul.append(li);}box.append(ul);}
    box.append(el('div',[prv.waiting_on_odds+' waiting on an odds PDF',prv.odds_need_review+' odds PDFs need review',prv.insufficient_anchors+' without enough numbered parallels'].join(' · '),'more'));
    return box;
  }
  function liveTable(live){
    const items=(live.items||[]).filter(i=>i.tone!=='ok'),done=(live.items||[]).filter(i=>i.tone==='ok').slice(0,8);
    const wrap=el('div');
    const mk=(list,title)=>{
      if(!list.length)return;
      wrap.append(el('h4',title,'hermes-live-sub'));
      const tw=el('div',undefined,'table-wrap'),t=el('table'),hr=el('tr');
      for(const h of ['Product','Status','What is happening','Since','Next'])hr.append(el('th',h));
      const th=el('thead');th.append(hr);const tb=el('tbody');
      for(const i of list){
        const tr=el('tr',undefined,'hermes-live-'+(i.tone||''));
        const name=el('td');name.append(el('strong',i.name||i.code));if(i.source)name.append(el('div','Source: '+i.source,'more'));
        const st=el('td');st.append(chip(i.label||i.stage,TONE[i.tone]||'missing'));
        const what=el('td',i.detail||'');
        if(i.failed_at){what.append(el('div','Failed at: '+i.failed_at+(i.rolled_back===true?' · rolled back (nothing partial in CV)':i.rolled_back===false?' · nothing was published':''),'more hermes-alert'));}
        tr.append(name,st,what,el('td',agoS(i.since)),el('td',i.next||(i.tone==='active'?'Working':i.tone==='waiting'?'Automatic':'—'),'more'));
        tb.append(tr);
      }
      t.append(th,tb);tw.append(t);wrap.append(tw);
    };
    mk(items,items.length?'In progress and problems ('+items.length+')':'');
    if(!items.length)wrap.append(el('p','Nothing is in progress and nothing has failed.','more'));
    mk(done,'Recently finished');
    return wrap;
  }
  function startLive(section,onItems){
    clearInterval(startLive.timer);
    const load=async()=>{
      if(!section.isConnected){clearInterval(startLive.timer);return;}
      try{
        const r=await fetch(LIVE_URL+'?t='+Date.now(),{cache:'no-store'});const live=await r.json();
        if(!live.ok)throw new Error(live.error||'no status');
        section.replaceChildren(el('h3','Live'),workerLine(live),liveTable(live),prvSection(live.prv));onItems?.(live.items||[]);
      }catch(e){section.replaceChildren(el('h3','Live'),el('p','Live status unavailable ('+e.message+'). Retrying.','more hermes-alert'));}
    };
    load();startLive.timer=setInterval(()=>{load();loadInbox();},10000);
  }
  // Online inbox: links and Update CV requests from any device (publisher /v1/inbox; key saved per device).
  const INBOX_URL='https://cm-cv-publisher-production.johndownard.workers.dev/v1/inbox';
  const KEY_NAME='hermesInboxKey';
  const getKey=()=>{try{return localStorage.getItem(KEY_NAME)||'';}catch{return '';}};
  const setKey=k=>{try{k?localStorage.setItem(KEY_NAME,k):localStorage.removeItem(KEY_NAME);}catch{}};
  async function inboxPost(body){
    const key=getKey();if(!key)throw new Error('Enter your Hermes inbox key first');
    const r=await fetch(INBOX_URL,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({key,...body})});
    const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok){if(d.error==='KEY_REQUIRED')throw new Error('The inbox key was not accepted');throw new Error(d.error||('HTTP '+r.status));}
    return d;
  }
  const REQ_STATE={pending:['Waiting for Hermes','missing'],claimed:['Hermes picked it up','partial'],running:['Hermes is working','partial'],done:['Done','complete'],failed:['Not done','sync-issue']};
  function inboxSection(){
    // Collapsed on page load; the summary shows how many requests are still open.
    const box=el('details',undefined,'panel hermes-section hermes-inbox'),sum=el('summary'),title=el('h3','Inbox');sum.append(title);box.append(sum);inboxSection.title=title;
    box.append(el('p','Paste checklist or odds PDF links (Topps CDN, Sanity, topps.com, checklistcenter.com), one per line. Hermes files each one in its product folder, then publishes CV (and PRV when odds are ready). Works from any device.','more'));
    const keyRow=el('div',undefined,'hermes-key');
    const drawKey=()=>{keyRow.replaceChildren();
      if(getKey()){const c=el('button','Change key');c.type='button';c.onclick=()=>{setKey('');drawKey();};keyRow.append(el('span','Inbox key saved on this device. ','more'),c);}
      else{const i=el('input');i.type='password';i.placeholder='Hermes inbox key';i.autocomplete='off';const b=el('button','Save key','primary');b.type='button';b.onclick=()=>{if(i.value.trim()){setKey(i.value.trim());drawKey();}};keyRow.append(i,b);}};
    drawKey();
    const ta=el('textarea');ta.rows=3;ta.placeholder='https://cdn.sanity.io/files/…/checklist.pdf';
    const add=el('button','Add links','primary');add.type='button';const msg=el('div','','more');
    add.onclick=async()=>{const links=ta.value.split(/\s+/).map(x=>x.trim()).filter(Boolean);if(!links.length)return;add.disabled=true;msg.textContent='Sending…';
      try{const d=await inboxPost({action:'add_links',links});const bad=d.added.filter(a=>a.error);msg.textContent=(d.added.length-bad.length)+' added'+(bad.length?'; not added: '+bad.map(a=>a.link+' ('+(a.error==='HOST_NOT_ALLOWED'?'site not allowed':'not a link')+')').join(', '):'')+'. Hermes picks them up within a minute.';ta.value='';loadInbox();}
      catch(e){msg.textContent=e.message;}finally{add.disabled=false;}};
    const list=el('div',undefined,'hermes-inbox-list');
    box.append(keyRow,ta,add,msg,list);inboxSection.list=list;return box;
  }
  async function loadInbox(){
    const list=inboxSection.list;if(!list||!list.isConnected)return;
    try{const d=await (await fetch(INBOX_URL+'?t='+Date.now(),{cache:'no-store'})).json();const reqs=(d.requests||[]).slice(0,15);
      const open=(d.requests||[]).filter(r=>['pending','claimed','running'].includes(r.state)).length;if(inboxSection.title)inboxSection.title.textContent='Inbox'+(open?' ('+open+' in progress)':'');
      if(!reqs.length){list.replaceChildren(el('p','No links or requests yet.','more'));return;}
      const tw=el('div',undefined,'table-wrap'),t=el('table'),hr=el('tr');for(const h of ['Request','Status','Result','When'])hr.append(el('th',h));
      const th=el('thead');th.append(hr);const tb=el('tbody');
      for(const r of reqs){const tr=el('tr'),[label,tone]=REQ_STATE[r.state]||[r.state,'missing'];const st=el('td');st.append(chip(label,tone));
        tr.append(el('td',(r.kind==='run_cv'?'Update CV · ':r.kind==='run_prv'?'Update PRV · ':'Link · ')+r.label),st,el('td',r.result?.note||''),el('td',agoS(r.updated||r.created)));tb.append(tr);}
      t.append(th,tb);tw.append(t);list.replaceChildren(tw);
    }catch(e){list.replaceChildren(el('p','Inbox status unavailable ('+e.message+').','more hermes-alert'));}
  }
  async function requestRun(code,btn,action='run_product'){
    if(!getKey()){alert('Enter your Hermes inbox key in the Inbox panel first.');return;}
    const label=btn.textContent;btn.textContent='Sending…';
    try{await inboxPost({action,code});btn.textContent='Requested ✓';loadInbox();}catch(e){btn.textContent=label;alert(e.message);}
  }
  // Full log view.
  function render(target,data,{openProduct}={}){
    const wrap=el('div');
    const last=(data.runs||[])[0];
    wrap.append(el('p',last?'Last check '+when(last.finished_at||last.started_at)+' · '+ago(last.finished_at||last.started_at)+'. Hermes checks every 6 hours and covers 2025 and 2025-26 releases onward.':'Hermes has not reported a check yet.','workspace-note'));
    const ls=el('section',undefined,'panel hermes-section hermes-live');ls.append(el('h3','Live'),el('p','Loading live status…','more'));
    const stageCells=new Map();const ib=inboxSection();
    // Needs you
    const needs=needsAll(data), ns=el('section',undefined,'panel hermes-section');
    ns.append(el('h3','Needs you'+(needs.length?' ('+needs.length+')':'')));
    if(!needs.length)ns.append(el('p','Nothing needs you right now.','more'));
    else{const ul=el('ul',undefined,'hermes-needs');for(const n of needs){const li=el('li');li.append(chip(NEED[n.kind]||'Check',n.kind==='blocked'||n.kind==='failed'?'sync-issue':'partial'),el('strong',' '+n.product+' '),el('span',n.text));ul.append(li);}ns.append(ul);}
    // Pipeline
    const ps=el('section',undefined,'panel hermes-section');
    ps.append(el('h3','Tracked new releases ('+(data.products||[]).length+')'));
    const tw=el('div',undefined,'table-wrap'), t=el('table'), head=el('tr');
    for(const h of ['Product','Stage','Checklist','CV JSON','CV D1','Odds','Print Run Lab','PRV','Tracked since'])head.append(el('th',h));
    const thead=el('thead');thead.append(head);const tb=el('tbody');
    const order=Object.keys(STAGE);
    const rows=[...(data.products||[])].sort((a,b)=>(b.needs?.length||0)-(a.needs?.length||0)||order.indexOf(a.stage)-order.indexOf(b.stage)||String(b.first_seen).localeCompare(String(a.first_seen)));
    for(const p of rows){
      const tr=el('tr'), name=el('td'), a=el('a',p.name);a.href='#';a.onclick=e=>{e.preventDefault();openProduct?.(p);};
      name.append(a,el('div',[p.manufacturer,p.release_date?'Release '+p.release_date:''].filter(Boolean).join(' · '),'more'));
      if(p.folder){
        // Opens the product's PRV Source Library folder in Finder via the Mac mini's CM Folder Opener helper.
        const f=el('a','Open folder','hermes-folder');f.href='cmfolder://open?path='+encodeURIComponent(p.folder);f.title=p.folder+' (opens in Finder on the Mac mini)';
        name.append(f);
      }
      if(p.cv?.status!=='published'){
        // Starts a single-product CV run on the Mac mini (run_product.py via the CM Folder Opener helper).
        const u=el('a','Update CV','hermes-folder hermes-run');u.href='#';u.title='Publish this product to CV now (works from any device)';
        u.onclick=e=>{e.preventDefault();requestRun(p.code,u);};
        name.append(u);
      }
      if(p.prl?.status==='published'&&p.manufacturer!=='Panini'){
        // Publishes PRV from the product's published Print Run Lab project (only from here, never from Print Run Lab itself).
        const v=el('a','Update PRV','hermes-folder hermes-run');v.href='#';v.title='Publish PRV from this product\'s published Print Run Lab project (assumed serials and unstable estimates are held)';
        v.onclick=e=>{e.preventDefault();if(confirm('Publish PRV for '+p.name+' from its Print Run Lab project?'))requestRun(p.code,v,'run_prv');};
        name.append(v);
      }
      if(p.needs?.length)name.append(el('div',p.needs.map(n=>NEED[n.kind]||'Check').join(', '),'more hermes-alert'));
      const st=el('td');st.append(chip(STAGE[p.stage]||p.stage,p.stage==='prv_held'?'sync-issue':p.stage==='prv_published'||p.stage==='done'?'complete':'partial'));stageCells.set(p.code,{cell:st,base:st.innerHTML});
      const cvj=el('td',num(p.cv?.json_count),'count'), cvd=el('td',num(p.cv?.d1_count),'count');
      tr.append(name,st,cell(p.checklist),cvj,cvd,cell(p.odds),cell(p.prl),cell(p.prv,p.prv?.reason||''),el('td',when(p.first_seen)));
      tb.append(tr);
    }
    t.append(thead,tb);tw.append(t);ps.append(tw);
    if(!rows.length)ps.append(el('p','No new releases tracked yet.','more'));
    // Runs
    const rs=el('section',undefined,'panel hermes-section');
    rs.append(el('h3','Check history'));
    for(const r of data.runs||[]){
      const d=el('details',undefined,'hermes-run'), s=el('summary');
      s.append(el('strong',when(r.finished_at||r.started_at)),el('span',' '+(r.summary||((r.events||[]).length+' updates')),'more'));
      for(const c of r.checks||[])if(c.status!=='ok')s.append(chip(c.source+' · '+c.status,'sync-issue'));
      d.append(s);
      const ul=el('ul');
      for(const c of r.checks||[])ul.append(el('li',c.source+': '+c.status+(c.detail?' · '+c.detail:'')+(Number.isInteger(c.pages)?' · '+c.pages+' pages':'')));
      for(const e of r.events||[])ul.append(el('li',(e.product?e.product+': ':'')+e.text));
      d.append(ul);rs.append(d);
    }
    if(!(data.runs||[]).length)rs.append(el('p','No checks reported yet.','more'));
    wrap.append(ls,ib,ns,ps,rs);target.replaceChildren(wrap);loadInbox();
    startLive(ls,items=>{for(const [code,c] of stageCells){const i=items.find(x=>x.code===code&&x.tone!=='ok');
      if(i){c.cell.replaceChildren(chip(i.label||i.stage,TONE[i.tone]||'missing'),el('div',agoS(i.since),'more'));}else c.cell.innerHTML=c.base;}});
  }
  root.PMHermes=Object.freeze({summary,render});
})(globalThis);
