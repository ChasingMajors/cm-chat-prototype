// Hermes running log for Product Manager 2.0: what Hermes found, what it published, and what needs the owner.
(function(root) {
  'use strict';
  const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined&&value!==null)n.textContent=value;if(cls)n.className=cls;return n;};
  const when=v=>Date.parse(v)?new Date(v).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'—';
  const ago=v=>{const ms=Date.now()-Date.parse(v);if(!Number.isFinite(ms))return '—';const h=Math.round(ms/3600000);return h<1?'under an hour ago':h<48?h+' h ago':Math.round(h/24)+' days ago';};
  const num=n=>Number.isInteger(n)?n.toLocaleString():'—';
  const STAGE={announced:'Announced',checklist:'Checklist found',cv_published:'In CV',odds:'Odds found',prl_published:'In Print Run Lab',prv_published:'PRV published',prv_held:'PRV held',done:'Done'};
  const STEP={missing:'—',found:'Found',downloaded:'Downloaded',published:'Published',verified:'Verified',held:'Held',failed:'Failed',not_applicable:'N/A',waiting:'Waiting'};
  const NEED={serial_review:'Serial review',name_conflict:'Name conflict',blocked:'Blocked',failed:'Failed',check:'Check'};
  const chip=(text,kind)=>el('span',text,'badge '+(kind||''));
  const stepKind=s=>({published:'complete',verified:'complete',downloaded:'complete',found:'partial',held:'sync-issue',failed:'sync-issue',not_applicable:'missing',waiting:'missing'}[s]||'missing');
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
  // Full log view.
  function render(target,data,{openProduct}={}){
    const wrap=el('div');
    const last=(data.runs||[])[0];
    wrap.append(el('p',last?'Last check '+when(last.finished_at||last.started_at)+' · '+ago(last.finished_at||last.started_at)+'. Hermes checks every 6 hours and covers 2025 and 2025-26 releases onward.':'Hermes has not reported a check yet.','workspace-note'));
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
        const u=el('a','Update CV','hermes-folder hermes-run');u.href='cmhermes://run?code='+encodeURIComponent(p.code);u.title='Publish this product to CV now from the checklist in its folder (Mac mini)';
        name.append(u);
      }
      if(p.needs?.length)name.append(el('div',p.needs.map(n=>NEED[n.kind]||'Check').join(', '),'more hermes-alert'));
      const st=el('td');st.append(chip(STAGE[p.stage]||p.stage,p.stage==='prv_held'?'sync-issue':p.stage==='prv_published'||p.stage==='done'?'complete':'partial'));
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
    wrap.append(ns,ps,rs);target.replaceChildren(wrap);
  }
  root.PMHermes=Object.freeze({summary,render});
})(globalThis);
