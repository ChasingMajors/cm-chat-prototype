import test from 'node:test';import assert from 'node:assert/strict';
import {sanitizeProject} from '../print-run-lab/project-schema.js';
import {calculate} from '../print-run-lab/engine.js';
import {accountForCards,baseFamilyOf,validationFingerprint,isValidated} from '../print-run-lab/card-accounting.js';
import {convert,CARD_ACCOUNTING_ID} from './print-run-lab-to-prv.mjs';
const row=(id,name,odds,extra={})=>({id,name,familyId:'b',odds,eligible:null,serial:null,anchor:false,page:1,...extra});
// One Hobby format. Two numbered anchors pin 1,000 packs (10 cards x /10 at 1:10, 5 cards x /20 at 1:10).
// 1,000 packs x 5 cards = 5,000 cards. Non-base: anchors 100 + 100, a 1:10 parallel (100) and a 1:20 insert (50).
// Base = 5,000 - 350 = 4,650 over a 100-card base set = 46.5 per card. The odds sheet's base 1:1 gives 10.
function project(opts={}){
  const p=raw(opts);
  if(opts.validated!==false)p.validation={validated:true,at:'2026-12-12',fingerprint:validationFingerprint(p)};
  return sanitizeProject(p);
}
function raw({cardsPerPack=5,withBaseRow=true}={}){
  return sanitizeProject({version:1,title:'Synthetic',formats:['Hobby'],packTotals:[null],aliases:[],sources:{},warnings:[],oddsBlocking:false,
    formatConfigs:cardsPerPack?{Hobby:{cardsPerPack,packsPerBox:10,source:'test'}}:{},
    families:[{id:'b',name:'BASE CARDS',count:100,cards:[],sectionKind:'Base'},{id:'i',name:'INSERT',count:10,cards:[],sectionKind:'Insert'},
      {id:'n1',name:'NUMBERED A',count:10,cards:[],sectionKind:'Insert'},{id:'n2',name:'NUMBERED B',count:5,cards:[],sectionKind:'Insert'}],
    rows:[...(withBaseRow?[row('base','BASE CARDS',['1:1'])]:[]),row('par','BASE CARDS REFRACTOR',['1:10']),row('ins','INSERT',['1:20'],{familyId:'i'}),
      row('a','NUMBERED A',['1:10'],{familyId:'n1',serial:10,anchor:true}),row('c','NUMBERED B',['1:10'],{familyId:'n2',serial:20,anchor:true})]});
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('base = cards printed minus every other card, over the base set',()=>{
  const p=project(),a=accountForCards(p,calculate(p));
  assert.equal(a.status,'ok');close(a.cardsPrinted,5000);close(a.nonBaseCards,350);close(a.baseCards,4650);close(a.perBaseCard,46.5);
  close(a.perBaseCardOdds,10);close(a.basePerPack,4.65);assert.equal(a.baseSetSize,100);assert.deepEqual(a.notCounted,[]);
});
test('numbered rows count as cards x serial, not their odds',()=>{
  const p=project(),a=accountForCards(p,calculate(p));
  assert.equal(a.lines.find(l=>l.id==='a').how,'serial');close(a.lines.find(l=>l.id==='a').cards,100);close(a.lines.find(l=>l.id==='c').cards,100);
});
test('with no base row on the odds sheet the base set still comes out of the remainder',()=>{
  const p=project({withBaseRow:false}),a=accountForCards(p,calculate(p));
  assert.equal(a.status,'ok');assert.equal(a.baseRowId,null);assert.equal(baseFamilyOf(p).id,'b');close(a.perBaseCard,46.5);
});
test('missing cards per pack: not worked out, and the odds base value becomes a minimum',()=>{
  const p=project({cardsPerPack:0}),a=accountForCards(p,calculate(p));
  assert.equal(a.status,'missing_pack_makeup');assert.deepEqual(a.missingFormats,['Hobby']);
  const est=convert(p).estimates.find(e=>e.row_id==='base');
  assert.equal(est.basis,'odds_minimum');close(est.copies_per_card,10);
});
test('a base set that is almost all numbered does not fit',()=>{
  const p=project(),c=calculate(p),a=accountForCards(p,{...c,packTotals:[72]});     // 72 packs x 5 = 360 cards: 10 left of 350 non-base
  assert.equal(a.status,'doesnt_fit');assert.equal(a.perBaseCard,undefined);
});
test('converter publishes the accounted base value through the stability rule, keeping the odds value',()=>{
  const est=convert(project()).estimates.find(e=>e.row_id==='base');
  assert.equal(est.basis,'card_accounting');close(est.copies_per_card,46.5);close(est.copies_per_card_odds,10);assert.equal(est.category,'Base');
});
test('converter adds a base record when the odds sheet has no base row',()=>{
  const est=convert(project({withBaseRow:false})).estimates.find(e=>e.row_id===CARD_ACCOUNTING_ID);
  assert.ok(est);assert.equal(est.basis,'card_accounting');assert.equal(est.family_id,'b');assert.equal(est.eligible_cards,100);close(est.copies_per_card,46.5);
});
test('engine output is unchanged by card accounting (published revisions keep their hash)',()=>{
  const p=project(),c=calculate(p);assert.equal(c.cardAccounting,undefined);close(c.results.find(r=>r.id==='base').perCard,10);
});
test('pack totals from the experimental fit are not used: base stays a minimum',()=>{
  const p=project(),c=calculate(p),a=accountForCards(p,{...c,methodUsed:'experimental-fit'});
  assert.equal(a.status,'uncalibrated_packs');
});
test('a remainder below the odds sheet\'s own 1:1 base is flagged inconsistent, not published',()=>{
  const p=project(),c=calculate(p);const base=c.results.find(r=>r.id==='base');
  const a=accountForCards(p,{...c,results:c.results.map(r=>r===base?{...r,total:4700}:r)});    // odds say 4,700 base cards; only 4,650 left
  assert.equal(a.status,'inconsistent');close(a.baseCardsFromOdds,4700);
});
test('only a validated project publishes the accounted base; unvalidated keeps the odds value as a minimum',()=>{
  const est=convert(project({validated:false})).estimates.find(e=>e.row_id==='base');
  assert.equal(est.basis,'odds_minimum');close(est.copies_per_card,10);
  assert.equal(convert(project({validated:false,withBaseRow:false})).estimates.find(e=>e.row_id===CARD_ACCOUNTING_ID),undefined);
});
test('editing pack makeup, odds or sections after validating makes the mark stale',()=>{
  const p=project();assert.ok(isValidated(p));
  for(const edit of [q=>q.formatConfigs.Hobby.cardsPerPack=6,q=>q.rows[1].odds=['1:11'],q=>q.families[0].count=101,q=>q.rows[2].familyId='b',q=>q.baseFamilyId='i']){
    const q=structuredClone(p);edit(q);assert.equal(isValidated(q),false);
    assert.equal(convert(sanitizeProject(q)).estimates.find(e=>e.row_id==='base')?.basis,'odds_minimum');
  }
});
test('validation mark and base section survive publishing; bad marks are refused',()=>{
  const p=project();const q=sanitizeProject({...structuredClone(p),baseFamilyId:'b'});
  assert.equal(q.baseFamilyId,'b');
  assert.deepEqual(sanitizeProject(structuredClone(p)).validation,p.validation);
  assert.throws(()=>sanitizeProject({...structuredClone(p),validation:{validated:true,at:'soon',fingerprint:'x'}}),/validation/);
  assert.throws(()=>sanitizeProject({...structuredClone(p),baseFamilyId:'nope'}),/Base section/);
});
test('the owner can pick the base section',()=>{
  const p=project();p.baseFamilyId='i';const a=accountForCards(p,calculate(p));assert.equal(a.baseFamilyId,'i');assert.equal(a.baseSetSize,10);
});
test('owner-picked base section: with no row named Base, its most common 1:1 row is the base row',()=>{
  const p=project();p.rows.find(r=>r.id==='base').name='CHROME PROSPECTS SAPPHIRE';p.baseFamilyId='b';
  const a=accountForCards(p,calculate(p));assert.equal(a.baseRowId,'base');close(a.perBaseCard,46.5);close(a.perBaseCardOdds,10);
});
test('a 1:3 parallel is never taken as the base row',()=>{
  const p=project({withBaseRow:false});p.baseFamilyId='b';const a=accountForCards(p,calculate(p));assert.equal(a.baseRowId,null);close(a.perBaseCard,46.5);
});
test('a 1:1 parallel sold in only one format is not the base row (Chrome Mega Box X-Fractor)',()=>{
  const p=raw();p.formats=['Hobby','Mega'];p.packTotals=[1000,100];p.formatConfigs.Mega={cardsPerPack:5,packsPerBox:6,source:'test'};
  p.rows=p.rows.filter(r=>r.id!=='base').map(r=>({...r,odds:[...r.odds,'-']}));p.rows.push(row('xf','BASE CARDS X-FRACTOR',['-','1:1']));p.baseFamilyId='b';
  const q=sanitizeProject(p),a=accountForCards(q,calculate(q));assert.equal(a.baseRowId,null);assert.ok(a.lines.some(l=>l.id==='xf'));
});
test('when the odds cover the whole pack, the base odds value is published as a plain estimate',()=>{
  const p=project(),c=calculate(p),a=accountForCards(p,{...c,packTotals:[72]});assert.equal(a.status,'doesnt_fit');assert.equal(a.oddsCoverPack,true);
});
