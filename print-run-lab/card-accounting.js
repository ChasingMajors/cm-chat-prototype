// Card accounting (owner method, Dec 2026). Reads the engine's calculate() output; it is NOT part of the engine,
// so the engine hash, published revisions and the publishing backend are unaffected.
//
// Every card printed is a card on the checklist, so:
//   cards printed = sum over formats of packs x cards per pack (formatConfigs[format].cardsPerPack)
//   non-base      = every result row except the base row: serial-numbered (with a set size) -> cards x serial;
//                   otherwise its pack-odds total. Base parallels, variations, inserts, autographs, relics all count.
//   base cards    = cards printed - non-base;      per base card = base cards / base set size
// Topps lists base as 1:1 even when a pack holds several base cards, so the pack-odds base value can only
// undercount. When this can't be worked out, that value is reported as a minimum.
// status: ok | no_estimate | missing_pack_makeup | no_base_set | doesnt_fit (under 3% left: base is ~all numbered)
//         | uncalibrated_packs (pack totals from the experimental fit: base would absorb every pack-count error)
//         | inconsistent (the remainder is below what the odds sheet's own 1:1 base line guarantees: pack makeup or odds are off)
import {parseRatio} from './engine.js';
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const BASE_NAMES=new Set(['base','base card','base cards','base set','base set cards']);
export const CARD_ACCOUNTING_VERSION='card-accounting/1';
// Fingerprint of what the owner validates: sections (name, size, class), odds rows (section link, odds, serials,
// anchors), formats, pack makeup, entered pack totals and the base section choice. Not crypto: change detection only.
function fnv(str,seed){let h=seed>>>0;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h.toString(16).padStart(8,'0');}
export function validationFingerprint(project){
  const cfg=project.formatConfigs||{};
  const canon=JSON.stringify({
    families:(project.families||[]).map(f=>[f.id,f.name,f.count,f.sectionKind||null]),
    rows:(project.rows||[]).map(r=>[r.id,r.name,r.familyId,r.odds,r.eligible??null,r.serial??null,!!r.anchor,r.weight??null]),
    formats:project.formats||[],packs:(project.formats||[]).map(f=>[cfg[f]?.cardsPerPack??null,cfg[f]?.packsPerBox??null]),
    packTotals:project.packTotals||[],base:project.baseFamilyId??null,method:project.method??null});
  return fnv(canon,2166136261)+fnv(canon,2654435761);
}
export function isValidated(project){
  return project?.validation?.validated===true&&project.validation.fingerprint===validationFingerprint(project);
}
export function baseFamilyOf(project){
  const fams=project.families||[];
  if(project.baseFamilyId){const f=fams.find(x=>x.id===project.baseFamilyId);if(f)return f;}
  const named=fams.filter(f=>f.count>0&&BASE_NAMES.has(norm(f.name)));
  if(named.length)return named[0];
  return fams.filter(f=>f.count>0&&/^base\b/.test(norm(f.name))).sort((a,b)=>a.name.length-b.name.length)[0]||null;
}
export function accountForCards(project,calc){
  const formats=project.formats||[],packs=calc?.packTotals;
  if(!calc?.hasEstimate||!packs)return {version:CARD_ACCOUNTING_VERSION,status:'no_estimate'};
  const cfg=project.formatConfigs||{},results=calc.results||[];
  const fam=baseFamilyOf(project);
  // The base row: named Base, or named after the base section. When the owner picked the base section, otherwise the
  // unnumbered 1:1 row in it with the most copies (e.g. Bowman Sapphire's "Chrome Prospects Sapphire").
  // Only a row at 1:1 or better in every format can be base; a 1:3 Refractor is a parallel.
  // Base is in every pack of every format, so the row must be 1:1 or better in EVERY format of the product. A parallel
  // sold in one format only (Chrome's Mega Box X-Fractor at 1:1, '-' elsewhere) is not base.
  const everyPack=r=>{const row=(project.rows||[]).find(x=>x.id===r.id);const odds=(row?.odds||[]).map(o=>{try{return parseRatio(o);}catch{return null;}});
    return odds.length>=formats.length&&odds.length>0&&odds.every(v=>v!==null&&v>=1);};
  const inFam=fam&&project.baseFamilyId===fam.id?results.filter(r=>!r.serial&&r.familyId===fam.id&&Number.isFinite(r.perCard)&&everyPack(r)):[];
  const baseRow=results.find(r=>!r.serial&&(BASE_NAMES.has(norm(r.name))||(fam&&r.familyId===fam.id&&norm(r.name)===norm(fam.name))))
    ||(inFam.length?inFam.reduce((a,b)=>b.perCard>a.perCard?b:a):null);
  const common={version:CARD_ACCOUNTING_VERSION,baseRowId:baseRow?.id??null,baseFamilyId:fam?.id??null,baseFamilyName:fam?.name??null,
    baseSetSize:fam?.count??null,perBaseCardOdds:baseRow?.perCard??null};
  if(!['median','entered'].includes(calc.methodUsed))return {...common,status:'uncalibrated_packs',methodUsed:calc.methodUsed};
  const missing=formats.filter(f=>!(Number(cfg[f]?.cardsPerPack)>0));
  if(missing.length)return {...common,status:'missing_pack_makeup',missingFormats:missing};
  if(!fam)return {...common,status:'no_base_set'};
  const cardsPrinted=formats.reduce((s,f,i)=>s+packs[i]*Number(cfg[f].cardsPerPack),0);
  const lines=[],notCounted=[],otherOneToOne=[];
  for(const r of results){
    if(r===baseRow)continue;
    if(r.serial&&r.count>0){lines.push({id:r.id,name:r.name,kind:r.kind,cards:r.count*r.serial,how:'serial'});continue;}
    if(Number.isFinite(r.total)&&r.total>=0){
      lines.push({id:r.id,name:r.name,kind:r.kind,cards:r.total,how:'odds'});
      const row=(project.rows||[]).find(x=>x.id===r.id);
      if(!r.serial&&row&&(row.odds||[]).some(o=>{try{const p=parseRatio(o);return p!==null&&p>=1;}catch{return false;}}))otherOneToOne.push(r.name);
    }else notCounted.push(r.name);
  }
  const nonBaseCards=lines.reduce((s,l)=>s+l.cards,0),baseCards=cardsPrinted-nonBaseCards;
  const byKind={};for(const l of lines){const k=(l.kind||'Other')+(l.how==='serial'?' (numbered)':' (pack odds)');byKind[k]=(byKind[k]||0)+l.cards;}
  const out={...common,cardsPrinted,nonBaseCards,baseCards,byKind,lines,notCounted,otherOneToOne,
    basePerPack:formats.length===1&&packs[0]>0?baseCards/packs[0]*1:null};
  // Nothing (or almost nothing) left over: the odds sheet already lists every card in the pack, base included
  // (e.g. Tier One: base Tier 1 at 1:34). The base row's pack-odds value is then the estimate, not a minimum.
  if(!(baseCards>0)||baseCards<0.03*cardsPrinted)return {...out,status:'doesnt_fit',oddsCoverPack:true};
  if(baseRow&&Number.isFinite(baseRow.total)&&baseCards<baseRow.total*0.999)return {...out,status:'inconsistent',baseCardsFromOdds:baseRow.total};
  return {...out,status:'ok',perBaseCard:baseCards/fam.count};
}
