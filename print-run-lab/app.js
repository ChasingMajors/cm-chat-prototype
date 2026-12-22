import {applyFinestReference,finestConfigs,referenceSource} from './finest-reference.js';
import {readPdf} from './pdf-reader.js';
import {parseChecklist,parseOdds,matchFamilies,calculate,anchorProfile,csv,parseRatio} from './engine.js';
import {createOperatorClient} from '../command-center/operator-client.js';
import {loadCatalog,loadPublished} from './published-projects.js';
import {sanitizeProject} from './project-schema.js';
import {accountForCards,validationFingerprint,isValidated,baseFamilyOf} from './card-accounting.js';
import {ENGINE_SHA256} from './model-version.js';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const influence=n=>n===null||n===undefined?'—':Number(n).toLocaleString(undefined,{maximumSignificantDigits:4});
const KEEP_UPPER=new Set(['RC','SP','SSP','HTA','FDI','MLB','NBA','NFL','NIL','WNBA','UEFA','MLS','NHL','GPK','USA','UK','EA','SE','VB','TV','II','III','IV','PSA','BGS','SGC','1/1','WBC','F1','NBL']);
const SMALL=new Set(['of','the','in','to','and','a','an','on','at','for','by','vs']);
const tc=s=>{s=String(s??'');if(!s||/[a-z]/.test(s)||!/[A-Z]/.test(s))return s;return s.split(/(\s+|-|\/)/).map((w,i)=>{if(!/[A-Z]/.test(w)||KEEP_UPPER.has(w)||/\d/.test(w))return w;const l=w.toLowerCase();return i>0&&SMALL.has(l)?l:l.charAt(0).toUpperCase()+l.slice(1);}).join('');};
const whole=n=>n===null||n===undefined||!Number.isFinite(Number(n))?'—':Math.round(Number(n)).toLocaleString();
const compact=n=>{n=Number(n);if(!Number.isFinite(n))return '—';return n>=1e6?(n/1e6).toFixed(n>=1e7?1:2).replace(/\.0+$/,'')+'M':n>=1e5?Math.round(n/1e3)+'K':Math.round(n).toLocaleString();};
const fmt=n=>n===null||n===undefined?'—':Number(n).toLocaleString(undefined,{maximumFractionDigits:1});
let project={version:1,title:'',families:[],formats:[],rows:[],packTotals:[],allowScenario:false,robustWeights:false,roundingWeights:false,formatConfigs:{},aliases:[],oddsBlocking:false,sources:{},warnings:[]};let fit;let busy=false;let resultPage=0;
const operator=createOperatorClient();
let owner={authorized:false,publish:false},authEpoch=0,loadSequence=0,catalog=[],drafts=[],frozenSnapshot=null,lastPublic=null,selectedEntry=null,editBase=null,pendingPublish=null,pendingDraft=null;
const canEdit=()=>owner.authorized&&!frozenSnapshot&&!pendingPublish;
// Section edit locks: tables stay read-only until the owner clicks that section's Edit. One section at a time;
// Cancel restores the project as it was when Edit was clicked.
let locks={families:false,odds:false,anchors:false},lockSnapshot=null,packEdit=new Set();
const unlocked=k=>canEdit()&&locks[k];
function resetLocks(){locks={families:false,odds:false,anchors:false};lockSnapshot=null;packEdit=new Set();}
const FORMAT_CHOICES=['Hobby','Jumbo / HTA','Breaker\'s Delight','Sapphire','Mega Box','Value Box','Hanger','Blaster','Fat Pack','First Day Issue'];
function guessFormat(raw){const s=String(raw).toUpperCase();return /BREAKER|DELIGHT/.test(s)?'Breaker\'s Delight':/FIRST DAY|\bFDI\b/.test(s)?'First Day Issue':/SAPPHIRE/.test(s)?'Sapphire':/\bHTA\b|JUMBO/.test(s)?'Jumbo / HTA':/MEGA/.test(s)?'Mega Box':/VALUE/.test(s)?'Value Box':/HANGER/.test(s)?'Hanger':/BLASTER/.test(s)?'Blaster':/FAT PACK/.test(s)?'Fat Pack':/HOBBY/.test(s)?'Hobby':null;}
const BRAND_WORDS=/\b(?:topps|bowman)\b/gi,squash=s=>String(s).replace(BRAND_WORDS,' ').replace(/\bcards?\b/gi,' ').replace(/\s+/g,' ').trim().toLowerCase();
// Suggest odds-name → section links for unmatched rows whose name starts with a section name minus brand words.
function aliasSuggestions(){const out=new Map();for(const r of project.rows){if(r.familyId)continue;const name=squash(r.name);const hits=project.families.map(f=>({f,k:squash(f.name)})).filter(x=>x.k&&(name===x.k||name.startsWith(x.k+' ')));if(!hits.length)continue;const top=Math.max(...hits.map(x=>x.k.length)),best=hits.filter(x=>x.k.length===top);if(best.length!==1)continue;const need=best[0].k.split(' ').length,real=r.name.trim().split(/\s+/);let n=0,end=0;for(;end<real.length&&n<need;end++)if(!/^(?:topps|bowman|cards?)$/i.test(real[end]))n++;const from=real.slice(0,end).join(' ');if(!(project.aliases||[]).some(a=>a.from.toLowerCase()===from.toLowerCase()))out.set(from.toLowerCase(),{from,to:best[0].f.id,name:best[0].f.name,rows:(out.get(from.toLowerCase())?.rows||0)+1});}return [...out.values()];}
const PENDING_KEY='cm_print_run_pending_publish_v1';
function savePending(){try{if(pendingPublish)sessionStorage.setItem(PENDING_KEY,JSON.stringify({...pendingPublish,draft:pendingDraft}));else sessionStorage.removeItem(PENDING_KEY);}catch{}}
// A publish that did not go live gives the submitted edits back (the owner may have browsed other products meanwhile).
function restoreFailedDraft(message){const draft=pendingDraft;pendingPublish=null;pendingDraft=null;savePending();
 if(draft&&JSON.stringify(sanitizeProject(project))!==draft){try{project=JSON.parse(draft);frozenSnapshot=null;resultPage=0;message+=' Your unpublished edits were restored.';}catch{}}
 notice(message);render();}
function readOnly(id,lock){if(canEdit()&&(!lock||locks[lock]))return;for(const el of $(id).querySelectorAll('input,select,button')){if(el.tagName==='BUTTON'){el.remove();continue;}const span=document.createElement('span');span.textContent=el.tagName==='SELECT'?tc(el.selectedOptions[0]?.textContent||'—'):el.type==='checkbox'?(el.checked?'Yes':'No'):((el.dataset?.field==='name'||el.dataset?.formatName!==undefined)?tc(el.value||el.placeholder||'—'):(el.value||el.placeholder||'—'));el.replaceWith(span);}}
function permissions(){
  const edit=canEdit();for(const el of document.querySelectorAll('[data-owner-control]')){el.hidden=!edit;el.disabled=!edit||busy;}
  for(const id of ['robustWeights','roundingWeights'])$(id).closest('label').hidden=!edit;
  $('ownerSources').hidden=!edit;$('publishReview').hidden=!owner.authorized||!!frozenSnapshot&&!pendingPublish;$('ownerLogin').hidden=owner.authorized;$('logout').hidden=!owner.authorized;$('editProject').hidden=!owner.authorized||!frozenSnapshot;$('editProject').disabled=busy||!!pendingPublish;
  $('approvePublic').disabled=!edit;$('validated').disabled=!edit||busy;$('validated').checked=isValidated(project);
  $('publish').disabled=!edit||!owner.publish||busy||!fit?.valid||!!pendingPublish||!$('approvePublic').checked;
  $('publishStatus').hidden=!pendingPublish||!owner.authorized;
  const open=Object.keys(locks).find(k=>locks[k]);
  for(const el of document.querySelectorAll('[data-lock-edit]')){el.hidden=!edit||locks[el.dataset.lockEdit];el.disabled=busy||(!!open&&open!==el.dataset.lockEdit);}
  for(const el of document.querySelectorAll('[data-lock-done],[data-lock-cancel]')){const k=el.dataset.lockDone||el.dataset.lockCancel;el.hidden=!edit||!locks[k];el.disabled=busy;}
  for(const el of document.querySelectorAll('[data-lock]')){el.hidden=!edit||!locks[el.dataset.lock];el.disabled=!edit||busy||!locks[el.dataset.lock];}
  $('exportProject').disabled=!project.families.length;
  $('projects').disabled=busy;if($('example'))$('example').disabled=busy;$('refreshProjects').disabled=busy;
}
function rememberPublic(){lastPublic={project:structuredClone(project),snapshot:frozenSnapshot?structuredClone(frozenSnapshot):null,entry:selectedEntry?{...selectedEntry}:null};}
function lockOwner(message='Authoring locked. Public viewing and exports remain available.'){
  authEpoch++;loadSequence++;clearTimeout(publishPoll);operator.clear();owner={authorized:false,publish:false};pendingPublish=null;pendingDraft=null;$('ownerKey').value='';$('ownerSources').replaceChildren();$('approvePublic').checked=false;$('signIn').disabled=false;
  if(lastPublic){project=structuredClone(lastPublic.project);frozenSnapshot=lastPublic.snapshot?structuredClone(lastPublic.snapshot):null;selectedEntry=lastPublic.entry;}else{project={version:1,title:'',families:[],formats:[],rows:[],packTotals:[],aliases:[],sources:{},warnings:[],formatConfigs:{},allowScenario:false};frozenSnapshot=null;selectedEntry=null;}
  editBase=null;busy=false;render();$('authNotice').textContent=message;
}
async function authorizeAuthoring(){
  if(!canEdit())return false;const epoch=authEpoch;
  try{await operator.verify();return epoch===authEpoch&&canEdit();}catch(e){if(e.authRejected)lockOwner();notice(e.message);return false;}
}
function notice(message){$('notice').textContent=message;}
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function setBusy(value){busy=value;for(const id of ['example','checklist','odds','restore','openProject','save'])if($(id))$(id).disabled=value;permissions();}
function rematch(){project.rows=matchFamilies(project.rows,project.families,project.aliases);}
async function loadPdf(kind,buffer,name,sequence=loadSequence){
  const pages=await readPdf(buffer,(n,total)=>notice(`Reading ${name} · page ${n} of ${total}…`));
  if(sequence!==loadSequence)throw Error('Source load cancelled.');
  const parsed=kind==='checklist'?parseChecklist(pages):parseOdds(pages);
  if(kind==='checklist')project.families=parsed.families;
  else {project.formats=parsed.formats;project.rows=parsed.rows;project.packTotals=parsed.formats.map(()=>null);project.allowScenario=false;project.oddsBlocking=!!parsed.blocking;project.formatConfigs={};project.referenceSource='';}
  project.warnings=project.warnings.filter(w=>w.kind!==kind).concat(parsed.warnings.map(text=>({kind,text})));
  project.sources[kind]={name,pages};project.allowScenario=false;rematch();
}
function render(){
  if(!canEdit())resetLocks();
  $('workspace').hidden=!project.sources.checklist&&!project.sources.odds&&!project.families.length;
  if($('title'))$('title').value=project.title;
  $('referenceNote').textContent=project.referenceSource?project.referenceSource+'. Numbering and box configurations are reference inputs, separate from the PDFs.':'';
  if($('checklistName'))$('checklistName').textContent=project.sources.checklist?.name||'Base cards, inserts, autographs and variations';
  if($('oddsName'))$('oddsName').textContent=project.sources.odds?.name||'All pack formats, detected automatically';
  $('publicationNote').textContent=selectedEntry?(frozenSnapshot?'Viewing published revision ':'Editing a copy of revision ')+selectedEntry.revision_id+' · '+project.title+' · '+selectedEntry.published_at:project.title;
  $('counts').textContent=`${project.families.length} sections · ${project.rows.length} odds rows`;
  $('formatCount').textContent=`${project.formats.length} pack formats`;
  $('warnings').innerHTML=project.warnings.map(w=>`<p>${esc(w.kind)}: ${esc(w.text)}</p>`).join('')||'<p>No extraction warnings. Review section counts and matches before using estimates.</p>';
  $('sourceText').textContent=Object.entries(project.sources).map(([kind,source])=>`${kind.toUpperCase()}: ${source.name}\n`+source.pages.map(p=>`PAGE ${p.number}\n`+p.rows.map(r=>r.text).join('\n')).join('\n\n')).join('\n\n');
  $('families').innerHTML=project.families.map(f=>`<tr><td><input aria-label="Section name" data-family="${esc(f.id)}" data-field="name" value="${esc(f.name)}"></td><td><input aria-label="Section card count" type="number" min="1" step="1" data-family="${esc(f.id)}" data-field="count" value="${f.count}"><small> ${f.cards.length} extracted</small></td><td><button class="remove" data-remove-family="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">×</button></td></tr>`).join('');
  renderOdds();
  $('formats').innerHTML=project.formats.map((name,i)=>{
    const config=project.formatConfigs&&Object.hasOwn(project.formatConfigs,name)?project.formatConfigs[name]:{};
    const known=FORMAT_CHOICES.includes(name),guess=!known?guessFormat(name):null,entered=project.packTotals[i]!==null&&project.packTotals[i]!==undefined;
    const nameField=canEdit()?`<select data-format-choice="${i}" aria-label="Pack format ${i+1}">${FORMAT_CHOICES.map(c=>`<option ${c===name?'selected':''}>${esc(c)}</option>`).join('')}<option value="__other" ${known?'':'selected'}>Other…</option></select>${known?'':`<input data-format-name="${i}" aria-label="Custom pack format name ${i+1}" value="${esc(name)}">`}${guess&&!project.formats.includes(guess)?`<button data-format-use="${i}" data-format-guess="${esc(guess)}">Use “${esc(guess)}”</button>`:''}`:`<strong>${esc(tc(name))}</strong>`;
    const pack=packEdit.has(i)&&canEdit()?`<input id="pack${i}" data-pack-input="${i}" type="number" min="0" step="any" placeholder="Packs of this format" value="${project.packTotals[i]??''}"><span class="toolbar"><button data-pack-save="${i}">Save</button><button data-pack-cancel="${i}">Cancel</button></span>`
      :`<span class="pack-display">${entered?'Entered: '+fmt(project.packTotals[i])+' packs':'Estimated from anchors'}</span>${canEdit()?`<span class="toolbar"><button data-pack-edit="${i}">Edit Total Packs</button>${entered?`<button data-pack-revert="${i}">Revert to auto</button>`:''}</span>`:''}`;
    const src=/^Odds PDF column:/.test(config.source||'')?`<small>From odds PDF: ${esc(tc(config.source.replace(/^Odds PDF column:\s*/,'').split(' · ')[0]))}</small>`:'';
    const cfgLine=[config.cardsPerPack?`${config.cardsPerPack} card${config.cardsPerPack===1?'':'s'} per pack`:'',config.packsPerBox?`${config.packsPerBox} pack${config.packsPerBox===1?'':'s'} per box`:''].filter(Boolean).join(' · ');
    const cfg=canEdit()?`<div class="cfg-edit"><label>Cards per pack<input data-config="cardsPerPack" data-format-index="${i}" type="number" min="1" step="1" value="${config.cardsPerPack??''}" placeholder="Optional" aria-label="Cards per pack for ${esc(name)}"></label><label>Packs per box<input data-config="packsPerBox" data-format-index="${i}" type="number" min="1" step="1" value="${config.packsPerBox??''}" placeholder="Optional" aria-label="Packs per box for ${esc(name)}"></label></div>`:(cfgLine?`<small class="cfg">${cfgLine}</small>`:'');
    return `<div class="format-card">${canEdit()?`<label>Format ${nameField}</label>`:nameField}${src}<span id="estimate${i}" class="estimate"></span><span id="estNote${i}" class="est-note"></span>${pack}<span id="packWarn${i}" class="bad"></span>${cfg}<small id="configCheck${i}"></small>${canEdit()?`<button data-remove-format="${i}" class="quiet">Remove format</button>`:''}</div>`;
  }).join('');
  $('roundingWeights').checked=project.roundingWeights===true;
  $('robustWeights').checked=project.robustWeights===true;
  renderAliases();
  recalculate();
  readOnly('families','families');readOnly('formats');permissions();
}
function renderAliases(){
  // Alias targets are stable family IDs; the option value is the id and the
  // visible label is the current family name, so a rename never breaks the alias.
  $('aliasTo').innerHTML=project.families.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');
  $('aliasRows').innerHTML=(project.aliases||[]).map((a,i)=>{const fam=project.families.find(f=>f.id===a.to);return `<tr><td>${esc(a.from)}</td><td>${esc(fam?fam.name:'(section removed)')}</td><td><button class="remove" data-remove-alias="${i}" aria-label="Remove alias ${esc(a.from)}">×</button></td></tr>`;}).join('')||'<tr><td colspan="3">No aliases. Add one when an odds row name does not match its checklist section.</td></tr>';
  const unmatched=project.rows.some(r=>!r.familyId),sugg=aliasSuggestions();
  if($('aliasPanel'))$('aliasPanel').hidden=!unmatched&&!(project.aliases||[]).length;
  if($('aliasSuggest'))$('aliasSuggest').innerHTML=sugg.length?'<p>Suggested links for unmatched rows:</p>'+sugg.map(s=>`<p>“${esc(s.from)}” → ${esc(s.name)} <small>(${s.rows} row${s.rows===1?'':'s'})</small> <button data-accept-alias="${esc(s.from)}" data-accept-to="${esc(s.to)}" data-lock="odds" hidden>Accept</button></p>`).join(''):'';
  readOnly('aliasRows','odds');
}
function renderOdds(){
  $('oddsHead').innerHTML='<tr><th>Parallel</th><th>Checklist section</th><th>Copies/card</th><th>Anchor</th>'+project.formats.map(f=>`<th>${esc(tc(f))}</th>`).join('')+'<th></th></tr>';
  const term=$('oddsFilter').value.toLowerCase();
  $('oddsRows').innerHTML=project.rows.filter(r=>r.name.toLowerCase().includes(term)).map(r=>`<tr><td><input data-row="${esc(r.id)}" data-field="name" value="${esc(r.name)}" aria-label="Parallel name">${r.eligible?`<br><small>Eligible: ${esc(r.eligible)} cards (overrides section count)</small>`:''}${r.referenceBoxOdds?.length?`<br><small>Box odds (reference only): ${esc(r.referenceBoxOdds.join(', '))}</small>`:''}</td><td><select aria-label="Checklist section for ${esc(r.name)}" data-row="${esc(r.id)}" data-field="familyId"><option value="">Unmatched</option>${project.families.map(f=>`<option value="${esc(f.id)}" ${f.id===r.familyId?'selected':''}>${esc(f.name)}</option>`).join('')}</select>${!r.familyId&&r.ambiguous?'<br><span class="bad">Ambiguous name — assign a section or add an alias.</span>':''}</td><td><input type="number" min="1" step="1" aria-label="Copies per card for ${esc(r.name)}" data-row="${esc(r.id)}" data-field="serial" value="${r.serial??''}"></td><td><input type="checkbox" data-row="${esc(r.id)}" data-field="anchor" ${r.anchor?'checked':''} aria-label="Use ${esc(r.name)} as anchor"></td>${r.odds.map((o,i)=>`<td><input data-row="${esc(r.id)}" data-odd="${i}" value="${esc(o)}" aria-label="${esc(project.formats[i])} odds for ${esc(r.name)}"></td>`).join('')}<td><button class="remove" data-remove-row="${esc(r.id)}" aria-label="Remove odds row">×</button></td></tr>`).join('');
  readOnly('oddsRows','odds');
}
// Formats the anchors cannot separate: a format that solved to the zero boundary shares every one of its anchors with
// other unpinned formats (usually at a fixed odds ratio), so the odds cannot split production between them.
function inseparable(){
  const out=new Map();if(!fit?.formatChecks)return out;
  const rate=o=>{try{return parseRatio(o);}catch{return null;}};
  const anchors=project.rows.filter(r=>r.anchor&&r.serial>0);
  const has=(r,i)=>{const v=rate(r.odds[i]);return v!==null&&v>0;};
  const pinned=i=>project.packTotals[i]!==null&&project.packTotals[i]!==undefined||anchors.some(r=>has(r,i)&&r.odds.every((_,j)=>j===i||!has(r,j)));
  fit.formatChecks.forEach((c,z)=>{
    if(!c.boundaryZero)return;
    const mine=anchors.filter(r=>has(r,z));
    const partners=project.formats.map((f,j)=>j).filter(j=>j!==z&&!pinned(j)&&mine.some(r=>has(r,j)));
    if(!partners.length)return;
    const main=partners.reduce((a,b)=>mine.filter(r=>has(r,b)).length>mine.filter(r=>has(r,a)).length?b:a);
    const ratios=mine.filter(r=>has(r,main)).map(r=>rate(r.odds[main])/rate(r.odds[z])).sort((a,b)=>a-b);
    const ratio=ratios.length?ratios[ratios.length>>1]:null,fixed=ratios.length>=2&&ratios[ratios.length-1]/ratios[0]<=1.15;
    out.set(z,{partners,main,ratio,fixed,spread:ratios.length?[ratios[0],ratios[ratios.length-1]]:null});
    for(const j of partners){const e=out.get(j)||{sharesWith:[]};if(e.sharesWith){e.sharesWith.push(z);out.set(j,e);}}
  });
  return out;
}
let validationStale=false;
function recalculate(){
  fit=frozenSnapshot?structuredClone(frozenSnapshot):calculate(project);
  // Any edit to what was validated (pack makeup, odds, sections, base section) clears the mark.
  if(!frozenSnapshot&&project.validation&&!isValidated(project)){delete project.validation;validationStale=true;}
  project.formats.forEach((_,i)=>{const el=$(`estimate${i}`),note=$(`estNote${i}`);if(!el)return;const c=fit.formatChecks?.[i];
    if(!fit.packTotals){el.textContent='Not estimated yet';if(note)note.textContent='Needs a numbered parallel sold only in this format, or a known pack total.';return;}
    el.textContent=c?.boundaryZero?'Not determinable':`${whole(fit.packTotals[i])} packs`;
    const cap=el.parentElement?.querySelector?.('.pack-display');if(cap)cap.hidden=!!c?.boundaryZero&&project.packTotals[i]==null;
    if(note)note.textContent=c?.boundaryZero?'Not pinned by the anchors. See Needs review.':[c?.boxes!=null?`About ${whole(c.boxes)} boxes`:'',project.packTotals[i]!=null?'Entered by you':''].filter(Boolean).join(' · ');});
  const split=inseparable();
  split.forEach((v,i)=>{const el=$(`estNote${i}`);if(!el)return;
    if(v.partners)el.textContent=v.fixed?`Can’t be split from ${v.partners.map(j=>tc(project.formats[j])).join(', ')}. See Needs review.`:'Its anchors disagree. See Needs review.';
    else el.textContent=(el.textContent?el.textContent+' · ':'')+`May include ${v.sharesWith.map(j=>tc(project.formats[j])).join(', ')} production`;});
  fit.formatChecks.forEach((check,i)=>{const el=$(`configCheck${i}`);if(el)el.textContent=check.cardsPerPack?`Listed odds account for about ${fmt(check.listedCardsPerPack)} of ${check.cardsPerPack} cards per pack.`:'';});
  const auto=!frozenSnapshot&&project.packTotals.some(v=>v!==null&&v!==undefined)?calculate({...project,packTotals:project.packTotals.map(()=>null)}):null;
  project.formats.forEach((_,i)=>{const el=$(`packWarn${i}`);if(!el)return;const e=project.packTotals[i],a=auto?.hasEstimate?auto.packTotals?.[i]:null;el.textContent=e!=null&&a>0&&Math.abs(e/a-1)>0.10?`Entered total differs from the anchors' ${fmt(a)} packs by ${fmt(Math.abs(e/a-1)*100)}%. Check for a typo.`:'';});
  const unmatched=project.rows.filter(r=>!r.familyId).length;
  const status=$('fitStatus');
  status.className='fit-status'+(fit.provisional||!fit.hasEstimate?' warning':'');
  status.textContent=fit.errors.length?fit.errors.join(' '):!project.formats.length?'Upload the odds PDF to detect pack formats.':!fit.fullRank?'The available anchors do not determine every pack format. Enter a known pack total or add an independent numbered anchor to resolve the allocation.':!fit.converged?'The numerical fit could not be resolved. Review the selected anchors or enter a known pack total.':`${fit.methodUsed==='median'||fit.methodUsed==='experimental-fit'?`Estimated from ${fit.usedAnchors} numbered parallel${fit.usedAnchors===1?'':'s'}`:'Estimated from the pack totals you entered'}${fit.methodUsed==='median'&&fit.enabledAnchors>fit.usedAnchors?` (${fit.enabledAnchors-fit.usedAnchors} enabled anchor${fit.enabledAnchors-fit.usedAnchors===1?'':'s'} excluded as infeasible — see step 03)`:''}. ${fit.conflicts.length?`${fit.conflicts.length} anchor${fit.conflicts.length===1?' differs':'s differ'} from the estimate by more than 5%.`:fit.derivedIssues?`${fit.derivedIssues} row${fit.derivedIssues>1?'s':''} could not produce a finite estimate and ${fit.derivedIssues>1?'are':'is'} flagged below; agreement cannot be assessed.`:'The anchors agree within 5%.'}`;
  if(fit.hasEstimate&&!fit.wellConditioned)status.textContent+=' Pack allocation is sensitive to small odds changes; treat these estimates with extra caution.';
  if(!fit.robustConverged)status.textContent+=' Automatic weight refinement reached its iteration limit; the displayed fit is provisional.';
  if(unmatched)status.textContent+=` ${unmatched} odds row${unmatched===1?' needs':'s need'} a checklist link for a per-card estimate.`;
  const ambiguous=project.rows.filter(r=>!r.familyId&&r.ambiguous).length;
  if(ambiguous)status.textContent+=` ${ambiguous} of those have ambiguous names; assign a section or add a name alias in step 02.`;
  if(fit.rowIssues.length)status.textContent+=` ${fit.rowIssues.length} invalid odds rows are marked individually; other estimates remain available.`;
  $('anchors').innerHTML=project.rows.filter(r=>r.serial>0).map(r=>{
    const d=fit.diagnostics.find(d=>d.id===r.id),family=project.families.find(f=>f.id===r.familyId),profile=anchorProfile(r,family);
    const known=(r.eligible??family?.count)*r.serial;
    return `<tr><td><strong>${esc(tc(r.name))}</strong><br><small>${esc(profile.kind)}</small></td><td>${Number.isFinite(known)?fmt(known):'Match section'}</td><td>${fmt(d?.predicted)}</td><td class="adv">${fmt(d?.impliedEligible)}</td><td class="${d?.error>0.05?'bad':'good'}">${d?.error!==null&&d?.error!==undefined?fmt(d.error*100)+'%':'—'}</td><td class="adv"><input type="number" min="0" max="1000" step="any" data-anchor-weight="${esc(r.id)}" value="${r.weight??''}" placeholder="${profile.defaultWeight}" aria-label="Anchor weight for ${esc(r.name)}"><small>Default ${profile.defaultWeight}${r.weight!==null&&r.weight!==undefined?' · custom':''}</small></td><td class="adv">${influence(d?.precisionFactor)}</td><td class="adv">${influence(d?.effectiveWeight)}${d?.downweighted?'<br><span class="bad">Auto reduced</span>':''}${d?.participation==='excluded-from-median'?'<br><span class="bad">Excluded: infeasible implied pool</span>':''}</td><td class="adv"><input data-anchor-note="${esc(r.id)}" value="${esc(r.weightNote||'')}" maxlength="2000" placeholder="Why you trust or question these odds" aria-label="Source concern for ${esc(r.name)}"></td><td><input type="checkbox" data-anchor="${esc(r.id)}" ${r.anchor?'checked':''} aria-label="Use anchor ${esc(r.name)}"></td></tr>`;
  }).join('')||'<tr><td colspan="11">No numbered parallels yet. Add a serial number (Copies/card) to at least three parallels in the odds table.</td></tr>';
  $('exportAnchors').disabled=!fit.hasEstimate;
  readOnly('oddsRows','odds');readOnly('anchors','anchors');permissions();
  renderResults();renderSummary();renderBase();
}
// Base print run (owner method): cards printed minus every non-base card, over the base set. Preview only: PRV uses it
// when the project is marked Validated; otherwise the pack-odds base is listed as a minimum.
const BASE_WHY={no_estimate:'No pack totals yet, so nothing can be counted.',
  missing_pack_makeup:'Cards per pack is missing for: ',no_base_set:'No base section found. Pick it below.',
  doesnt_fit:'The odds sheet already accounts for (nearly) every card in the pack, so there is no leftover base to count. The base row’s own pack odds are its print run, and PRV lists that figure as an estimate (not “At least”).',
  uncalibrated_packs:'This product has several formats, so its pack totals come from the experimental fit, which can be far off (base would absorb every pack-count error). To use card accounting, enter the pack total for every format in the pack formats step. Still needed: ',
  inconsistent:'The cards left over are fewer than the odds sheet’s own 1:1 base line guarantees. Cards per pack, odds or section links are off somewhere.'};
function renderBase(){
  if(!$('baseBody'))return;
  const acc=fit?.hasEstimate?accountForCards(project,fit):{status:'no_estimate'};
  const ok=acc.status==='ok',val=isValidated(project);
  $('baseChip').className='chip '+(val?'ready':validationStale?'review':'unresolved');
  $('baseChip').textContent=val?`Validated ${project.validation.at}`:validationStale?'Edited since validation':'Not validated';
  const odds=acc.perBaseCardOdds;
  const publish=ok&&val?`PRV will list <strong>${whole(acc.perBaseCard)}</strong> copies of each base card.`
    :odds!=null&&acc.oddsCoverPack?`PRV will list <strong>${whole(odds)}</strong> copies of each base card, from the base row’s pack odds.`
    :odds!=null?`PRV will list <strong>at least ${whole(odds)}</strong> copies of each base card (pack odds alone)${ok?'. Check “I validated” to use the card-accounted '+whole(acc.perBaseCard)+' instead.':'.'}`
    :ok?`PRV won’t list a base print run until you check “I validated”. It would be ${whole(acc.perBaseCard)}.`:'PRV won’t list a base print run for this product.';
  const sel=canEdit()?`<label>Base section <select id="baseSection"><option value="">Automatic (${esc(tc(baseFamilyOf({...project,baseFamilyId:undefined})?.name||'none found'))})</option>${project.families.map(f=>`<option value="${esc(f.id)}"${project.baseFamilyId===f.id?' selected':''}>${esc(tc(f.name))} · ${f.count} cards</option>`).join('')}</select></label>`
    :`<small>Base section: ${esc(tc(acc.baseFamilyName||'—'))}${acc.baseSetSize?` · ${acc.baseSetSize} cards`:''}</small>`;
  let body='';
  if(ok||['doesnt_fit','inconsistent'].includes(acc.status)){
    const cfg=project.formatConfigs||{};
    const fm=project.formats.map((f,i)=>`<tr><td>${esc(tc(f))}</td><td>${whole(fit.packTotals[i])}</td><td>${cfg[f]?.cardsPerPack??'—'}</td><td>${whole(fit.packTotals[i]*(cfg[f]?.cardsPerPack||0))}</td></tr>`).join('');
    const groups=Object.entries(acc.byKind||{}).map(([k,v])=>`<tr><td>${esc(k)}</td><td colspan="3">${whole(v)}</td></tr>`).join('');
    body=`<div class="metrics"><div class="metric"><div class="v">${compact(acc.cardsPrinted)}</div><div class="l">Cards printed</div></div><div class="metric"><div class="v">${compact(acc.nonBaseCards)}</div><div class="l">Non-base cards</div></div><div class="metric"><div class="v">${compact(acc.baseCards)}</div><div class="l">Base cards</div></div><div class="metric"><div class="v${ok?'':' na'}">${ok?whole(acc.perBaseCard):'—'}</div><div class="l">Copies per base card · ${acc.baseSetSize} cards</div></div>${acc.basePerPack!=null?`<div class="metric"><div class="v">${fmt(acc.basePerPack)}</div><div class="l">Base cards per pack</div></div>`:''}<div class="metric"><div class="v${odds==null?' na':''}">${odds!=null?whole(odds):'—'}</div><div class="l">Pack odds alone (base 1:1)</div></div></div>
    <details><summary>The working</summary><div class="table-wrap"><table><thead><tr><th>Format</th><th>Packs</th><th>Cards per pack</th><th>Cards printed</th></tr></thead><tbody>${fm}</tbody><thead><tr><th>Non-base, by group</th><th colspan="3">Cards</th></tr></thead><tbody>${groups}</tbody></table></div>
    <p><small>Numbered rows count as cards in the set × serial number; other rows count their pack-odds total. The base row itself is left out.</small></p></details>`;
  }
  const why=acc.status==='ok'?'':BASE_WHY[acc.status]?`<p class="provisional">${esc(BASE_WHY[acc.status])}${acc.status==='missing_pack_makeup'?esc((acc.missingFormats||[]).map(tc).join(', '))+'. Add it in the pack formats step.':acc.status==='uncalibrated_packs'?esc(project.formats.filter((f,i)=>project.packTotals[i]==null).map(tc).join(', '))+'.':''}</p>`:'';
  const warn=[(acc.otherOneToOne||[]).length?`Other sets at 1:1 or better (${acc.otherOneToOne.length}): ${acc.otherOneToOne.slice(0,5).map(tc).join(', ')}${acc.otherOneToOne.length>5?'…':''}. If they run more than one per pack, the odds undercount them and base comes out high.`:'',
    (acc.notCounted||[]).length?`Rows with no copies to count (${acc.notCounted.length}): ${acc.notCounted.slice(0,5).map(tc).join(', ')}${acc.notCounted.length>5?'…':''}.`:'',
    project.rows.filter(r=>!r.familyId).length?`${project.rows.filter(r=>!r.familyId).length} odds rows aren’t linked to a checklist section; they count by their odds without a set size.`:''].filter(Boolean);
  $('baseBody').innerHTML=`<p>${publish}</p>${why}${body}${warn.length?`<ul class="base-warn">${warn.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>`:''}<div class="toolbar">${sel}</div>`;
  $('baseSection')?.addEventListener('change',e=>{if(!canEdit()||busy)return;if(e.target.value)project.baseFamilyId=e.target.value;else delete project.baseFamilyId;recalculate();});
  // Base print run standard for this revision, as PRV will publish it.
  if(selectedEntry&&frozenSnapshot&&$('baseStandard')){const val=isValidated(project);
    $('baseStandard').className='base-standard '+(val&&acc.status==='ok'?'ok':'pending');
    $('baseStandard').textContent=val&&acc.status==='ok'?`✓ Base print run: card accounting (validated ${project.validation.at}) · ${whole(acc.perBaseCard)} copies per base card. PRV lists this number.`
      :val?`Validated ${project.validation.at}, but the base print run can’t be worked out (${acc.status.replace(/_/g,' ')}). PRV lists the pack-odds base as a minimum.`
      :'Not validated yet: PRV lists the pack-odds base as a minimum (“At least”).';}
  else if($('baseStandard')){$('baseStandard').textContent='';}
  if($('validatedNote')){$('validatedNote').hidden=!validationStale;$('validatedNote').textContent='You edited this project after validating it. Check “I validated” again once you’re done.';}
}
function filteredResults(){const q=$('filter').value.toLowerCase().trim();return fit.results.filter(r=>!q||[r.name,r.family,...(project.families.find(f=>f.id===r.familyId)?.cards||[]).map(c=>c.id+' '+c.description)].some(v=>v.toLowerCase().includes(q)));}
function goto(target){const id={odds:'oddsRows',anchors:'anchors',production:'production',checklist:'families',aliases:'aliasPanel'}[target];const el=$(id);if(!el)return;let d=el.closest?.('details');while(d){d.open=true;d=d.parentElement?.closest?.('details');}if(target==='aliases'&&$('aliasPanel'))$('aliasPanel').open=true;el.scrollIntoView?.({behavior:'smooth',block:'start'});}
function issuesList(){
  const out=[];if(!fit)return out;
  for(const e of fit.errors||[])out.push({level:'err',text:e,go:'production',label:'Go to production'});
  const anchors=project.rows.filter(r=>r.anchor&&r.serial>0).length;
  if(project.formats.length&&anchors<3)out.push({level:'err',text:`Only ${anchors} numbered parallel${anchors===1?' is':'s are'} set as anchors.`,sub:'Add serial numbers to at least three parallels so production can be estimated.',go:'odds',label:'Add serials'});
  inseparable().forEach((v,i)=>{if(!v.partners)return;const f=tc(project.formats[i]),names=v.partners.map(j=>tc(project.formats[j])).join(', ');
    out.push(v.fixed?{level:'warn',text:`${f} can’t be estimated separately from ${names}.`,sub:'Their odds keep a fixed ratio, so the totals can’t be split. Enter a known pack total to separate them.',go:'production',label:'Enter pack total'}
      :{level:'warn',text:`${f} can’t be estimated: its anchors disagree.`,sub:`Their ${f} odds range from ${fmt(v.spread[0])}× to ${fmt(v.spread[1])}× the ${tc(project.formats[v.main])} odds. Check the parallels with large differences.`,go:'anchors',label:'Review anchors'});});
  (fit.formatChecks||[]).forEach((c,i)=>{if(c.boundaryZero&&!inseparable().has(i))out.push({level:'warn',text:`${tc(project.formats[i])} isn’t pinned by any anchor.`,sub:'Add a numbered parallel sold in this format, or enter a known pack total.',go:'production',label:'Go to production'});});
  const unmatched=project.rows.filter(r=>!r.familyId).length;
  if(unmatched){const sugg=aliasSuggestions().length;out.push({level:'warn',text:`${unmatched} odds row${unmatched===1?' isn’t':'s aren’t'} linked to a checklist section.`,sub:sugg?`${sugg} suggested link${sugg===1?'':'s'} available.`:'Link them so they get copies-per-card estimates.',go:'aliases',label:'Link sections'});}
  const off=(fit.diagnostics||[]).filter(d=>d.used&&d.error>0.05).length;
  if(off)out.push({level:'warn',text:`${off} anchor${off===1?' differs':'s differ'} from the estimate by more than 5%.`,sub:'A wrong serial number or odds row is the usual cause.',go:'anchors',label:'Review anchors'});
  if(fit.rowIssues?.length)out.push({level:'warn',text:`${fit.rowIssues.length} odds row${fit.rowIssues.length===1?' has':'s have'} invalid odds.`,go:'odds',label:'Review odds'});
  return out;
}
function renderSummary(){
  if(!$('summaryBody'))return;const issues=issuesList(),errs=issues.filter(i=>i.level==='err').length;
  const state=!fit?.hasEstimate?['unresolved','Can’t estimate yet']:issues.length||fit.provisional?['review','Review suggested']:['ready','Ready'];
  const split=inseparable();
  const cards=project.formats.map((f,i)=>{const t=fit?.packTotals?.[i],c=fit?.formatChecks?.[i],na=!fit?.hasEstimate||c?.boundaryZero||split.get(i)?.partners;
    return `<div class="metric"><div class="v${na?' na':''}">${na?'Not determinable':compact(t)}</div><div class="l">${esc(tc(f))} packs${!na&&c?.boxes!=null?` · about ${whole(c.boxes)} boxes`:''}</div></div>`;}).join('');
  const anchors=project.rows.filter(r=>r.anchor&&r.serial>0).length;
  $('summaryBody').innerHTML=`<div class="summary-head"><h2>${esc(project.title||'Untitled project')}</h2><span class="chip ${state[0]}">${state[1]}</span></div><div class="metrics">${cards}</div><div class="summary-foot">${project.families.length} checklist sections · ${project.rows.length} odds rows · ${anchors} numbered anchors${issues.length?` · <a href="#issuesPanel">${issues.length} to review</a>`:''}</div>`;
  if($('issuesPanel'))$('issuesPanel').hidden=!issues.length;
  if($('issueCount'))$('issueCount').textContent=issues.length?`${issues.length}`:'';
  if($('issues'))$('issues').innerHTML=issues.map(i=>`<li class="${i.level}"><span class="issue-text"><span>${esc(i.text)}${i.sub?`<small>${esc(i.sub)}</small>`:''}</span></span><button data-goto="${i.go}">${esc(i.label)}</button></li>`).join('');
}
function renderResults(){
  const cardView=$('view').value==='card';const q=$('filter').value.toLowerCase().trim();
  const list=filteredResults();let entries=list;
  if(cardView)entries=list.flatMap(r=>{const f=project.families.find(f=>f.id===r.familyId);if(!f||f.cards.length!==r.count)return [];return f.cards.filter(c=>!q||[r.name,r.family,c.id,c.description].some(v=>v.toLowerCase().includes(q))).map(card=>({r,card}));});
  const pages=Math.max(1,Math.ceil(entries.length/100));resultPage=Math.min(resultPage,pages-1);
  const visible=entries.slice(resultPage*100,(resultPage+1)*100);
  $('resultHead').innerHTML=cardView?'<tr><th>Card</th><th>Player / parallel</th>'+project.formats.map(f=>`<th>${esc(tc(f))}</th>`).join('')+'<th>Copies per card</th><th>Numbered</th></tr>':'<tr><th>Parallel</th><th>Cards</th>'+project.formats.map(f=>`<th>${esc(tc(f))}</th>`).join('')+'<th>Total copies</th><th>Per card</th><th>Numbered</th></tr>';
  $('results').innerHTML=visible.map(entry=>{
    if(cardView){const {r,card}=entry;return `<tr><td>${esc(card.id)}</td><td><strong>${esc(card.description)}</strong><br><small>${esc(tc(r.name))}</small></td>${project.formats.map((_,i)=>`<td>${fmt(r.byFormat?r.byFormat[i]/r.count:null)}</td>`).join('')}<td>${fmt(r.perCard)}</td><td>${r.serial?' /'+fmt(r.serial):'N/A'}</td></tr>`;}
    const r=entry;return `<tr><td><strong>${esc(tc(r.name))}</strong>${r.issue?`<br><span class="bad">${esc(r.issue)}</span>`:''}</td><td>${r.count??'—'}</td>${project.formats.map((_,i)=>`<td>${whole(r.byFormat?.[i])}</td>`).join('')}<td>${whole(r.total)}</td><td>${fmt(r.perCard)}</td><td>${r.serial?' /'+fmt(r.serial):'N/A'}</td></tr>`;
  }).join('')||`<tr><td colspan="20">No matching ${cardView?'card identities':'parallel rows'}. ${cardView?'Card view requires an extracted identity for every eligible card.':''}</td></tr>`;
  $('resultCount').textContent=`${entries.length.toLocaleString()} ${cardView?'cards':'parallels'}`;
  $('pageLabel').textContent=`Page ${resultPage+1} of ${pages}`;$('prevPage').disabled=resultPage===0;$('nextPage').disabled=resultPage>=pages-1;
  $('resultsStatus').className='fit-status'+(fit.provisional||!fit.hasEstimate?' warning':'');
  const split4=inseparable(),zero=[...split4.entries()].filter(([,v])=>v.partners);
  $('resultsStatus').textContent=(fit.hasEstimate&&zero.length?`Per-format columns for ${[...new Set(zero.flatMap(([z,v])=>[z,...v.partners]))].map(j=>tc(project.formats[j])).join(', ')} can’t be separated from each other. Total copies are still valid. `:'')+(fit.hasEstimate?(fit.provisional?'Estimates below are provisional. See Needs review at the top for what to check.':'Estimated print runs are shown below.'):'Print runs can’t be estimated yet. See Needs review at the top.');
  $('resultNote').textContent=(fit.hasEstimate?fit.assumptions+' Autograph/memorabilia eligibility can vary by parallel. Known numbering is separate from the estimated checklist average.':'An unresolved allocation cannot establish separate format copies; enter a known pack total or add an independent anchor above.')+(cardView?' Card view omits sections with incomplete identities or differing eligibility counts; per-subject values assume equal production.':'');
  $('export').disabled=!fit.valid;$('exportCards').disabled=!fit.valid;
}
$('example')?.addEventListener('click',async()=>{
  if(busy||pendingPublish)return;
  if(canEdit()&&project.families.length&&!confirm('Load the example? Save your local draft first if you want to keep edits.'))return;
  const sequence=++loadSequence;setBusy(true);const previous=project;
  try{
    project={version:1,title:'2025 Topps Finest Football',families:[],formats:[],rows:[],packTotals:[],allowScenario:false,robustWeights:false,roundingWeights:false,formatConfigs:{},aliases:[],oddsBlocking:false,sources:{},warnings:[]};
    for(const [kind,file]of [['checklist','2025-finest-checklist.pdf'],['odds','2025-finest-odds.pdf']]){
      const response=await fetch('./examples/'+file);if(!response.ok)throw Error(`Example unavailable (${response.status})`);
      await loadPdf(kind,await response.arrayBuffer(),file,sequence);
    }
    if(sequence!==loadSequence)return;project.rows=applyFinestReference(project.rows);project.formatConfigs=structuredClone(finestConfigs);project.referenceSource=referenceSource;frozenSnapshot=null;selectedEntry=null;editBase=null;$('approvePublic').checked=false;
    render();rememberPublic();notice('Topps Finest loaded from the original PDFs. Best-fit estimates are shown with base/insert anchors weighted above autograph/memorabilia anchors. Review adjustments in step 03.');
  }catch(e){if(sequence===loadSequence){project=previous;render();notice(e.message);}}finally{if(sequence===loadSequence)setBusy(false);}
});

$('oddsFilter').addEventListener('input',renderOdds);$('filter').addEventListener('input',()=>{resultPage=0;renderResults();});
$('view').addEventListener('change',()=>{resultPage=0;renderResults();});
$('prevPage').addEventListener('click',()=>{resultPage--;renderResults();});$('nextPage').addEventListener('click',()=>{resultPage++;renderResults();});
$('roundingWeights').addEventListener('change',e=>{if(!canEdit()||busy)return;project.roundingWeights=e.target.checked;recalculate();});
$('robustWeights').addEventListener('change',e=>{if(!canEdit()||busy)return;project.robustWeights=e.target.checked;recalculate();});
document.addEventListener('change',event=>{
  if(!canEdit()||busy)return;const el=event.target;
  if(el.dataset.family){const f=project.families.find(f=>f.id===el.dataset.family);if(el.dataset.field==='count'&&(!el.checkValidity()||Number(el.value)<1)){notice('Card counts must be positive whole numbers.');render();return;}f[el.dataset.field]=el.dataset.field==='count'?Number(el.value):el.value;renderOdds();recalculate();}
  if(el.dataset.row){const row=project.rows.find(r=>r.id===el.dataset.row);if(!row)return;
    if(el.dataset.odd!==undefined)row.odds[+el.dataset.odd]=el.value;
    else {const field=el.dataset.field;if(['serial','eligible'].includes(field)&&el.value!==''&&!el.checkValidity()){notice('Copies and eligible card counts must be positive whole numbers.');renderOdds();return;}row[field]=field==='anchor'?el.checked:['serial','eligible'].includes(field)?(el.value===''?null:Number(el.value)):el.value;if(field==='serial'){row.serialSource='Manually entered numbering';delete row.serialSourceUrl;}
      // A manual section choice is sticky: automatic rematching (including alias
      // edits) must not overwrite it. Choosing "Unmatched" clears the override
      // so auto-matching can resume for that row.
      if(field==='familyId'){if(el.value)row.familyIdManual=true;else delete row.familyIdManual;renderOdds();}}
    recalculate();
  }
  if(el.dataset.anchorWeight){const r=project.rows.find(r=>r.id===el.dataset.anchorWeight);if(!el.checkValidity()){notice('Use an anchor weight from 0 to 1000. The previous value was kept.');recalculate();return;}r.weight=el.value===''?null:Number(el.value);recalculate();}
  if(el.dataset.anchorNote){project.rows.find(r=>r.id===el.dataset.anchorNote).weightNote=el.value.slice(0,2000);}
  if(el.dataset.anchor){project.rows.find(r=>r.id===el.dataset.anchor).anchor=el.checked;renderOdds();recalculate();}
  if(el.dataset.config){if(!el.checkValidity()){notice('Box configuration values must be positive whole numbers.');render();return;}const name=project.formats[+el.dataset.formatIndex];const existing=project.formatConfigs&&Object.hasOwn(project.formatConfigs,name)?project.formatConfigs[name]:{};project.formatConfigs={...project.formatConfigs,[name]:{...existing,[el.dataset.config]:el.value===''?null:Number(el.value),source:/^Odds PDF column:/.test(existing.source||'')?existing.source.split(' · ')[0]+' · user-entered box configuration':'User-entered product configuration'}};recalculate();}
  if(el.dataset.formatName!==undefined){renameFormat(+el.dataset.formatName,el.value);}
  if(el.dataset.formatChoice!==undefined){const i=+el.dataset.formatChoice;if(el.value==='__other'){render();return;}renameFormat(i,el.value);}
});
function renameFormat(i,name){name=String(name||'').trim();if(!name||project.formats.some((f,j)=>j!==i&&f===name)){notice('Use a unique, nonempty pack format name.');render();return false;}
  const old=project.formats[i];if(old===name)return true;const cfg=project.formatConfigs&&Object.hasOwn(project.formatConfigs,old)?{...project.formatConfigs[old]}:{};
  if(!cfg.source)cfg.source='Odds PDF column: '+old;const next={...project.formatConfigs};delete next[old];next[name]=cfg;project.formatConfigs=next;project.formats[i]=name;render();return true;}
document.addEventListener('click',e=>{
  if(!canEdit()||busy)return;const t=e.target;
  const le=t.closest?.('[data-lock-edit]'),ld=t.closest?.('[data-lock-done]'),lc=t.closest?.('[data-lock-cancel]');
  if(le){const k=le.dataset.lockEdit;if(Object.values(locks).some(Boolean))return;lockSnapshot=structuredClone(project);locks[k]=true;render();return;}
  if(ld){locks[ld.dataset.lockDone]=false;lockSnapshot=null;render();return;}
  if(lc){if(lockSnapshot)project=lockSnapshot;locks[lc.dataset.lockCancel]=false;lockSnapshot=null;render();notice('Changes in that section were discarded.');return;}
  const pe=t.closest?.('[data-pack-edit]'),ps=t.closest?.('[data-pack-save]'),pc=t.closest?.('[data-pack-cancel]'),pr=t.closest?.('[data-pack-revert]');
  if(pe){packEdit.add(+pe.dataset.packEdit);render();return;}
  if(pc){packEdit.delete(+pc.dataset.packCancel);render();return;}
  if(pr){if(!confirm('Revert this pack total to the value implied by the anchors?'))return;project.packTotals[+pr.dataset.packRevert]=null;render();return;}
  if(ps){const i=+ps.dataset.packSave,input=$(`pack${i}`);if(!input||!input.checkValidity()||(input.value!==''&&!(Number(input.value)>=0))){notice('Pack totals must be nonnegative numbers. The previous value was kept.');return;}project.packTotals[i]=input.value===''?null:Number(input.value);packEdit.delete(i);render();return;}
  const fu=t.closest?.('[data-format-use]');if(fu){renameFormat(+fu.dataset.formatUse,fu.dataset.formatGuess);return;}
  const acc=t.closest?.('[data-accept-alias]');if(acc){if(!locks.odds)return;project.aliases=[...(project.aliases||[]),{from:acc.dataset.acceptAlias,to:acc.dataset.acceptTo}];rematch();render();notice(`Linked “${acc.dataset.acceptAlias}” rows to their checklist section.`);return;}
  const format=t.closest('[data-remove-format]');if(format){const i=+format.dataset.removeFormat;if(!confirm(`Remove the “${project.formats[i]}” format? Its odds column is deleted from every row.`))return;if(project.formatConfigs)delete project.formatConfigs[project.formats[i]];project.formats.splice(i,1);project.packTotals.splice(i,1);project.rows.forEach(r=>r.odds.splice(i,1));project.allowScenario=false;render();return;}
  const family=e.target.closest('[data-remove-family]');const row=e.target.closest('[data-remove-row]');
  if(family){const fid=family.dataset.removeFamily;project.families=project.families.filter(f=>f.id!==fid);project.rows.forEach(r=>{if(r.familyId===fid){r.familyId='';delete r.familyIdManual;}});if(project.aliases)project.aliases=project.aliases.filter(a=>a.to!==fid);render();}
  if(row){project.rows=project.rows.filter(r=>r.id!==row.dataset.removeRow);renderOdds();recalculate();}
  const alias=e.target.closest('[data-remove-alias]');
  if(alias){project.aliases.splice(+alias.dataset.removeAlias,1);rematch();render();}
});
$('addAlias').addEventListener('click',()=>{
  if(!canEdit()||busy)return;
  const from=$('aliasFrom').value.trim(),to=$('aliasTo').value;
  if(!from){notice('Enter the odds-name text the alias should match.');return;}
  if(!to){notice('Add a checklist section first, then choose it for the alias.');return;}
  project.aliases=[...(project.aliases||[]),{from,to}];$('aliasFrom').value='';rematch();render();notice(`Alias added: “${from}” → ${to}.`);
});
$('addFormat').addEventListener('click',()=>{if(!canEdit()||busy)return;project.formats.push('Format '+(project.formats.length+1));project.packTotals.push(null);project.rows.forEach(r=>r.odds.push('-'));project.allowScenario=false;render();});

$('addFamily').addEventListener('click',()=>{if(!canEdit()||busy)return;project.families.push({id:crypto.randomUUID(),name:'New section',count:1,cards:[],page:null});render();});
$('addOdds').addEventListener('click',()=>{if(!canEdit()||busy)return;project.rows.push({id:crypto.randomUUID(),name:'New parallel',familyId:'',odds:project.formats.map(()=>'-'),eligible:null,serial:null,anchor:false,page:null});$('oddsFilter').value='';renderOdds();recalculate();});

function bindOwnerSources(){
for(const kind of ['checklist','odds'])$(kind).addEventListener('change',async event=>{
  if(busy||!await authorizeAuthoring())return;const sequence=++loadSequence;const file=event.target.files[0];if(!file)return;if(file.size>30*1024*1024){notice("PDF exceeds 30 MB. Please use a smaller PDF.");return;}
  setBusy(true);
  try{await loadPdf(kind,await file.arrayBuffer(),file.name,sequence);if(sequence!==loadSequence)return;editBase=null;selectedEntry=null;render();notice(`${file.name} loaded. Review the extracted sections and odds.`);}catch(e){notice(`Could not read PDF: ${e.message}`);}finally{if(sequence===loadSequence)setBusy(false);event.target.value='';}
});
$('title').addEventListener('input',e=>{if(canEdit())project.title=e.target.value;});
$('openProject').addEventListener('click',()=>{if(canEdit())$('restore').click();});
$('save').addEventListener('click',()=>{if(!canEdit())return;const clean=JSON.parse(JSON.stringify(project,(k,v)=>k.startsWith('_')?undefined:v));download('print-run-project.json',JSON.stringify(clean,null,2),'application/json');notice('Project saved, including source text, edits and assumptions.');});
$('restore').addEventListener('change',async e=>{
  if(busy||!await authorizeAuthoring())return;const sequence=++loadSequence;const previous=project;
  try{const f=e.target.files[0];if(!f)return;if(f.size>30*1024*1024)throw Error('Project file exceeds 30 MB.');const p=JSON.parse(await f.text());if(sequence!==loadSequence)return;
    openProjectObject(p,'Project restored. Saved assumptions and edits are applied.');
  }catch(err){if(sequence!==loadSequence)return;project=previous;render();notice(`Could not open project: ${err.message}`);}finally{e.target.value='';}
});
}
function exportResults(cards){
  if(!fit.valid)return;
  const header=['Project','Status','Parallel','Section',...(cards?['Card number','Card description']:[]),'Eligible cards',...project.formats.map(f=>`${f} estimated copies${cards?" per card":""}`),'Estimated total parallel copies','Estimated average copies per card','Known copies per card','Source odds page','Assumption','Estimated packs by format','Estimated boxes by format','Anchor calculation ledger'];
  const data=[header];const status=fit.provisional?'PROVISIONAL — SOURCE DISAGREEMENTS / LIMITED SUPPORT':'PROVISIONAL — NOT YET CALIBRATED';
  const q=$('filter').value.toLowerCase().trim();
  for(const r of filteredResults()){
    const f=project.families.find(f=>f.id===r.familyId);
    if(cards && (!f||r.count!==f.cards.length)){continue;}
    const entries=cards?f.cards:[null];
    for(const card of entries){
      if(card&&q&&![r.name,r.family,card.id,card.description].some(v=>v.toLowerCase().includes(q)))continue;
      data.push([project.title,status,r.name,r.family,...(cards?[card.id,card.description]:[]),r.count,...(r.byFormat||[]).map(v=>cards?v/r.count:v),r.total,r.perCard,r.serial,r.page,fit.assumptions+' Average assumes equal production among eligible subjects; autograph/memorabilia parallel eligibility may differ from the checklist. Detected formats only.',project.formats.map((f,i)=>f+'='+fit.packTotals[i]).join('; '),fit.formatChecks.map(c=>c.format+'='+ (c.boxes??'unknown')).join('; '),'Export anchor-calculations.csv for configured and used weights, discrepancies, numbering sources and source notes.']);
    }
  }
  download(cards?'card-print-run-estimates.csv':'parallel-print-run-estimates.csv',csv(data),'text/csv;charset=utf-8');
  notice(cards?'Card CSV exported. Sections with missing card identities or eligibility overrides are omitted; use parallel CSV for those rows.':'Parallel CSV exported with estimate status and assumptions.');
}
const PARTICIPATION_LABEL={'median':'Used (fed format median)','solver':'Used (experimental fit)','excluded-from-median':'Excluded (infeasible implied pool)','entered':'Consistency check only (totals entered)','not-an-anchor':'Not used as anchor'};
$('exportAnchors').addEventListener('click',()=>{if(!fit.hasEstimate)return;download('anchor-calculations.csv',csv([['Anchor','Kind','Checklist count','Known copies per eligible card','Checklist-based copies','Estimated copies','Implied eligible cards','Relative discrepancy','Participation','Exclusion reason','Configured weight','Applied weight','Odds precision factor','Automatic reduction','Numbering source','Source concern','Method',...project.formats.map(f=>f+' packs')],...fit.diagnostics.map(d=>[d.name,d.kind,d.count,d.serial,d.total,d.predicted,d.impliedEligible,d.error,PARTICIPATION_LABEL[d.participation]||d.participation,d.participation==='excluded-from-median'?(d.exclusionReason||project.rows.find(r=>r.id===d.id)?._issue||'Infeasible implied pool'):'',d.weight,d.effectiveWeight,d.precisionFactor,d.downweighted,project.rows.find(r=>r.id===d.id)?.serialSource||'Assumed Superfractor /1 or manually entered',project.rows.find(r=>r.id===d.id)?.weightNote||'',fit.assumptions,...fit.packTotals])]),'text/csv;charset=utf-8');notice('Anchor calculations exported with participation, applied weights, discrepancies and pack totals.');});
$('export').addEventListener('click',()=>exportResults(false));$('exportCards').addEventListener('click',()=>exportResults(true));

async function refreshCatalog(){
  const sequence=++loadSequence;
  try{
    const next=await loadCatalog();if(sequence!==loadSequence)return;
    catalog=next.projects;
    // Newest year first, then sport, then product name; a disabled heading row starts each year.
    const yearOf=t=>+((/(\d{4})/.exec(t)||[])[1]||0),sportOf=t=>((/\b(Baseball|Basketball|Football|Soccer|Hockey|Racing|Formula 1|Golf|Tennis|Wrestling|WWE|UFC)\b/i.exec(t)||[])[1]||'Other');
    // Hermes drafts: products Hermes built from the official PDFs that need owner input (e.g. pack totals) before they can publish.
    // They sit in their year with the published projects, marked as drafts.
    drafts=[];try{const r=await fetch('../data/print-run-lab/drafts/index.json',{cache:'no-store'});if(r.ok){const d=await r.json();drafts=Array.isArray(d.drafts)?d.drafts.filter(x=>x&&typeof x.title==='string'&&typeof x.path==='string'&&/^[a-z0-9-]+\.json$/.test(x.path)&&!catalog.some(p=>p.title===x.title)):[];}}catch{}
    const items=[...catalog.map(p=>({title:p.title,value:p.id,label:p.title})),...drafts.map(d=>({title:d.title,value:'draft:'+d.path,label:d.title+' — Hermes draft, needs your input'}))];
    const sorted=items.sort((x,y)=>yearOf(y.title)-yearOf(x.title)||sportOf(x.title).localeCompare(sportOf(y.title))||x.title.localeCompare(y.title));
    const opts=[new Option('Choose a product','')];let lastYear=null;
    for(const p of sorted){const y=yearOf(p.title);if(y!==lastYear){const h=new Option('— '+(y||'Other')+' —','');h.disabled=true;opts.push(h);lastYear=y;}opts.push(new Option(p.label,p.value));}
    $('projects').replaceChildren(...opts);
    if(selectedEntry)$('projects').value=selectedEntry.id;
    $('catalogNotice').textContent=catalog.length?catalog.length+' published project'+(catalog.length===1?'':'s')+(drafts.length?', '+drafts.length+' Hermes draft'+(drafts.length===1?'':'s'):'')+'.':'No shared projects have been published yet. The Finest example is available above.';
    const requested=new URLSearchParams(location.search).get('project');if(requested&&!selectedEntry&&catalog.some(p=>p.id===requested))await selectPublished(requested);
  }catch(e){if(sequence===loadSequence)$('catalogNotice').textContent=e.message+' The current view was kept.';}
}
async function selectPublished(id){
  if(busy||!id)return;const entry=catalog.find(p=>p.id===id);if(!entry)return;
  if(canEdit()&&project.families.length&&!confirm('Switch projects? Save your local draft first if you want to keep edits.'))return;
  const sequence=++loadSequence;setBusy(true);
  try{const a=await loadPublished(entry);if(sequence!==loadSequence)return;project=a.project;frozenSnapshot=a.calculation;selectedEntry=entry;editBase=null;resultPage=0;$('approvePublic').checked=false;validationStale=false;render();rememberPublic();notice('Published revision loaded read-only. Estimates remain provisional.');}
  catch(e){if(sequence===loadSequence)notice(e.message);}finally{if(sequence===loadSequence)setBusy(false);}
}
// Validate a saved project object (a local file or a Hermes draft) and open it for editing. Throws on an unsupported file.
function openProjectObject(p,message){
    const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
    if(p.version!==1||!Array.isArray(p.families)||!Array.isArray(p.formats)||!p.formats.every(f=>typeof f==='string')||!Array.isArray(p.rows)||!isObj(p.sources)||!Array.isArray(p.warnings)||typeof p.allowScenario!=='boolean'||(p.oddsBlocking!==undefined&&typeof p.oddsBlocking!=='boolean')||(p.robustWeights!==undefined&&typeof p.robustWeights!=='boolean')||(p.roundingWeights!==undefined&&typeof p.roundingWeights!=='boolean'))throw Error('Unsupported project file.');
    const KINDS=['Base','Insert','Autograph / memorabilia'];
    if(!p.families.every(f=>typeof f.id==='string'&&typeof f.name==='string'&&Number.isInteger(f.count)&&f.count>0&&(f.sectionKind===undefined||f.sectionKind===null||KINDS.includes(f.sectionKind))&&Array.isArray(f.cards)&&f.cards.every(c=>typeof c.id==='string'&&typeof c.description==='string'))||!p.rows.every(r=>typeof r.id==='string'&&typeof r.name==='string'&&typeof r.anchor==='boolean'&&(r.familyIdManual===undefined||typeof r.familyIdManual==='boolean')&&(r.weight===undefined||r.weight===null||Number.isFinite(r.weight)&&r.weight>=0&&r.weight<=1000)&&(r.weightNote===undefined||typeof r.weightNote==='string'&&r.weightNote.length<=2000)&&(r.familyId===''||p.families.some(f=>f.id===r.familyId))&&Array.isArray(r.odds)&&r.odds.length===p.formats.length&&r.odds.every(o=>typeof o==='string')&&(r.referenceBoxOdds===undefined||Array.isArray(r.referenceBoxOdds)&&r.referenceBoxOdds.every(o=>typeof o==='string'))&&(r.serial===null||Number.isInteger(r.serial)&&r.serial>0)&&(r.eligible===null||Number.isInteger(r.eligible)&&r.eligible>0))||!Array.isArray(p.packTotals)||p.packTotals.length!==p.formats.length||!p.packTotals.every(v=>v===null||Number.isFinite(v)&&v>=0))throw Error('Invalid project data.');
    if(new Set(p.families.map(f=>f.id)).size!==p.families.length||new Set(p.rows.map(r=>r.id)).size!==p.rows.length)throw Error('Duplicate section or row identifiers.');
    if(!Object.values(p.sources).every(s=>typeof s.name==='string'&&Array.isArray(s.pages)&&s.pages.every(page=>Array.isArray(page.rows)&&page.rows.every(r=>typeof r.text==='string'))))throw Error('Invalid source text.');
    if(p.formatConfigs!==undefined&&(!isObj(p.formatConfigs)||!Object.entries(p.formatConfigs).every(([name,c])=>p.formats.includes(name)&&isObj(c)&&['cardsPerPack','packsPerBox'].every(k=>c[k]===undefined||c[k]===null||Number.isSafeInteger(c[k])&&c[k]>0)&&(c.source===undefined||typeof c.source==='string'))))throw Error('Invalid box configuration.');
    // Alias `to` is a stable family id; a legacy name-target is accepted and
    // migrated to its id below. Either must resolve to an existing family.
    if(p.aliases!==undefined&&(!Array.isArray(p.aliases)||!p.aliases.every(a=>isObj(a)&&typeof a.from==='string'&&a.from.trim()&&typeof a.to==='string'&&p.families.some(f=>f.id===a.to||f.name===a.to))))throw Error('Invalid name aliases (each needs a nonempty prefix and a target section that exists).');
    p.formatConfigs??={};p.aliases=(p.aliases||[]).map(a=>({...a,to:p.families.some(f=>f.id===a.to)?a.to:p.families.find(f=>f.name===a.to).id}));p.roundingWeights=p.roundingWeights===true;
    p.oddsBlocking=!!p.oddsBlocking;p.robustWeights=p.robustWeights===true;project=p;editBase=null;selectedEntry=null;frozenSnapshot=null;render();notice(message);
}
async function selectDraft(path){
  const d=drafts.find(x=>x.path===path);if(!d||busy)return;
  if(!owner.authorized){notice('Sign in as the owner to open Hermes drafts.');return;}
  if(project.families.length&&!confirm('Open this Hermes draft? Save your local draft first if you want to keep edits.'))return;
  frozenSnapshot=null;selectedEntry=null;if(!await authorizeAuthoring())return;const sequence=++loadSequence;setBusy(true);
  try{const r=await fetch('../data/print-run-lab/drafts/'+d.path,{cache:'no-store'});if(!r.ok)throw Error('Draft not available (HTTP '+r.status+').');
    const p=await r.json();if(sequence!==loadSequence)return;
    openProjectObject(p,'Hermes draft opened. '+(d.needs?d.needs+' ':'')+'Then publish.');}
  catch(e){if(sequence===loadSequence)notice('Could not open draft: '+e.message);}finally{if(sequence===loadSequence)setBusy(false);}
}
$('projects').addEventListener('change',e=>{const v=e.target.value;if(v.startsWith('draft:'))void selectDraft(v.slice(6));else void selectPublished(v);});
$('refreshProjects').addEventListener('click',()=>{if(!busy)void refreshCatalog();});
async function unlockOwner(value){
  if(busy)return;const epoch=++authEpoch;$('signIn').disabled=true;
  try{const caps=await operator.verify(value);if(epoch!==authEpoch)return;owner={authorized:caps.capabilities?.author===true,publish:caps.capabilities?.publish===true&&caps.model?.engine_sha256===ENGINE_SHA256};
    if(!owner.authorized)throw Error('Authoring was not authorized.');
    $('ownerKey').value='';$('ownerSources').replaceChildren($('ownerSourcesTemplate').content.cloneNode(true));bindOwnerSources();
    try{const saved=JSON.parse(sessionStorage.getItem(PENDING_KEY)||'null');if(saved&&/^[a-zA-Z0-9_-]{16,80}$/.test(saved.request_id)){pendingDraft=typeof saved.draft==='string'?saved.draft:pendingDraft;delete saved.draft;pendingPublish=saved;}}catch{}
    render();$('authNotice').textContent=owner.publish?'Owner authoring unlocked. Publish creates a provisional public revision.':'Owner authoring unlocked. Shared publishing requires the updated backend and its publishing setting.';
    if(pendingPublish)void checkPublication();
  }catch(err){if(epoch===authEpoch){owner={authorized:false,publish:false};$('authNotice').textContent=err.message;permissions();}}finally{if(epoch===authEpoch)$('signIn').disabled=false;}
}
$('ownerLogin').addEventListener('submit',e=>{e.preventDefault();void unlockOwner($('ownerKey').value);});
$('logout').addEventListener('click',()=>lockOwner());
$('editProject').addEventListener('click',()=>{if(!owner.authorized||!frozenSnapshot||busy||pendingPublish)return;editBase={id:selectedEntry.id,revision_id:selectedEntry.revision_id};project=structuredClone(project);frozenSnapshot=null;$('approvePublic').checked=false;render();notice('Editing a local copy. Publish will create a new shared revision; Save local draft only downloads a file.');});
$('approvePublic').addEventListener('change',permissions);
$('validated').addEventListener('change',e=>{if(!canEdit()||busy){e.target.checked=isValidated(project);return;}
  if(e.target.checked){project.validation={validated:true,at:new Date().toISOString().slice(0,10),fingerprint:validationFingerprint(project)};validationStale=false;}
  else delete project.validation;
  recalculate();});
$('exportProject').addEventListener('click',()=>{if(!project.families.length)return;const data=frozenSnapshot?{schema_version:1,project_id:selectedEntry.id,revision_id:selectedEntry.revision_id,published_at:selectedEntry.published_at,estimate_status:'provisional',calibration_status:'not-yet-calibrated',model:selectedEntry.model,project,calculation:frozenSnapshot}:project;download('print-run-project.json',JSON.stringify(data,(k,v)=>k.startsWith('_')?undefined:v,2),'application/json');notice('Project downloaded locally. No shared data was changed.');});
let publishPoll=null;
async function checkPublication(){
  if(!pendingPublish||!owner.authorized)return;const epoch=authEpoch,requestId=pendingPublish.request_id;
  try{const r=await operator.request('printRunPublishStatus',{request_id:requestId});if(epoch!==authEpoch||pendingPublish?.request_id!==requestId)return;const j=r.publication;
    if(j.state==='live_verified'){const matches=pendingDraft&&JSON.stringify(sanitizeProject(project))===pendingDraft;pendingPublish=null;pendingDraft=null;savePending();notice('Published and live-verified. Public readers can now open this revision.');await refreshCatalog();const entry=catalog.find(p=>p.id===j.project_id);if(entry&&matches){selectedEntry=entry;editBase={id:entry.id,revision_id:entry.revision_id};}render();return;}
    notice('Publication '+j.state.replaceAll('_',' ')+'. '+(j.message||'Check status before repeating Publish.'));
    if(['failed','superseded'].includes(j.state)){restoreFailedDraft('Publication '+j.state+'.');return;}
    const age=Date.now()-pendingPublish.started;
    if(j.state==='deployment_failed'||age>=45*60000){restoreFailedDraft(j.state==='deployment_failed'?'Publication did not deploy. Nothing changed for public readers; you can publish again.':'Publication status is still unknown after 45 minutes. Use Refresh to see whether it went live before publishing again.');return;}
    clearTimeout(publishPoll);publishPoll=setTimeout(()=>void checkPublication(),10000);   // keep checking until live or failed
  }catch(e){if(epoch!==authEpoch)return;if(e.authRejected){lockOwner();return;}notice(e.message+' Still checking; do not start a duplicate publication.');if(pendingPublish&&Date.now()-pendingPublish.started<45*60000){clearTimeout(publishPoll);publishPoll=setTimeout(()=>void checkPublication(),15000);}}
  permissions();
}
$('publishStatus').addEventListener('click',()=>{clearTimeout(publishPoll);void checkPublication();});
$('publish').addEventListener('click',async()=>{
  if(!canEdit()||!owner.publish||!fit?.valid||busy||pendingPublish||!$('approvePublic').checked)return;
  if(!await authorizeAuthoring())return;const epoch=authEpoch;
  let clean;try{clean=sanitizeProject(project);}catch(e){notice(e.message);return;}
  pendingPublish={request_id:crypto.randomUUID(),started:Date.now()};pendingDraft=JSON.stringify(clean);savePending();render();
  try{const r=await operator.request('publishPrintRunProject',{request_id:pendingPublish.request_id,project_id:editBase?.id||null,expected_revision:editBase?.revision_id||null,engine_sha256:ENGINE_SHA256,project:clean},120000);
    if(epoch!==authEpoch)return;notice('Publication '+r.publication.state.replaceAll('_',' ')+'. '+(r.publication.message||'Checking deployment…'));if(r.publication.state==='failed'){pendingPublish=null;savePending();render();}else await checkPublication();
  }catch(e){if(epoch!==authEpoch)return;if(e.authRejected){lockOwner();return;}if(e.requestRejected){pendingPublish=null;savePending();render();notice(e.message);return;}notice(e.message+' Use Check publication status before trying again.');permissions();}
});
render();void refreshCatalog();if(operator.hasKey())void unlockOwner();
document.addEventListener('click',e=>{const g=e.target?.closest?.('[data-goto]');if(g){e.preventDefault?.();goto(g.dataset.goto);}});
$('showAdvanced')?.addEventListener('change',e=>{document.documentElement?.classList?.toggle('show-adv',e.target.checked);});
