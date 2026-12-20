// Reproduces the published calculations from the frozen criteria and evidence.
// Reader-only structural lint. Never apply to archived research artifacts.
// Run on a new protocol before freeze/search. Counts and duplicate rules are
// structural checks; independence and usefulness still require editorial judgment.
export function researchProtocolViolations(protocol) {
  const criteria=protocol?.criteria;
  if(!Array.isArray(criteria))return ['criteria-required'];
  const scored=criteria.filter(c=>Number.isFinite(c?.weight)&&c.weight>0);
  const norm=x=>String(x??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  const ids=scored.map(c=>norm(c.id)),rules=scored.map(c=>norm(c.rule));
  return [
    ...(criteria.length!==scored.length?['criteria-positive-weights']:[]),
    ...(Math.abs(scored.reduce((sum,c)=>sum+c.weight,0)-100)>1e-9?['criteria-total-100']:[]),
    ...(scored.length<7||scored.length>20?['criteria-count-7-20']:[]),
    ...(ids.some(x=>!x)||new Set(ids).size!==ids.length?['criteria-unique-id']:[]),
    ...(rules.some(x=>!x)||new Set(rules).size!==rules.length?['criteria-distinct-rule']:[])
  ];
}
// Reuse the same six already-loaded reader files. The count comes from the
// accepted final ranking, never from the number of sources or reviewed entities.
export function readerRankingViolations(text,rankedCount) {
  const s=String(text).normalize('NFKC');
  const title=(s.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??
    s.match(/^#\s+(.+)$/m)?.[1]??'').replace(/<[^>]+>/g,' ');
  const match=title.match(/(?:\bTOP|ТОП)\s*[-–—]?\s*(\d+)\b|前\s*(\d+)/iu);
  if(!Number.isSafeInteger(rankedCount)||rankedCount<2)return ['ranking-count-required'];
  if(!match||Number(match[1]??match[2])!==rankedCount)return ['ranking-title-count'];
  return rankedCount<10?['research-minimum-ten']:[];
}

// Check a new Russian collection against the supplied selection, without ranking requirements.
export function readerProductTitleViolations(text,count) {
  if(!Number.isSafeInteger(count)||count<1)return ['product-count-required'];
  const s=String(text).replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
  const title=(s.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??s.match(/^#\s+(.+)$/m)?.[1]??'')
    .replace(/<[^>]+>/g,'').replace(/&nbsp;|&#160;|\*\*|__/g,x=>x.startsWith('&')?' ':'');
  const m=/(?:^|[^\p{L}\p{N}])ТОП-([1-9]\d*)\s+лучших(?![\p{L}\p{N}])/u.exec(title);
  return Number(m?.[1])===count?[]:['product-title-count-or-best'];
}

export function readerHistoryViolations(text) {
  const s=String(text).replace(/<!--[\s\S]*?-->/g,' ').replace(/(?:href|src)="[^"]*"/gi,'').replace(/\]\([^)\n]*\)/g,']').replace(/&nbsp;|&#160;/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  const patterns=[
    ['history-heading',/История\s+(?:исследования|версий|попыток)|Хронология\s+исследования|Research\s+(?:history|timeline)|History\s+of\s+(?:the\s+)?(?:research|study|versions)|Version\s+history|研究版本记录|研究历史|研究历程|版本历史|历次研究/i],
    ['ru-prior-attempt',/(?:в\s+(?:первой|второй|третьей|предыдущей|прошлой|ранней|прежней)\s+версии|(?:предыдущ|прежн|неудачн|ранн)[\p{L}]*\s+(?:версии\s+исследования|попытк[\p{L}]*|отрицательн[\p{L}]*\s+итог[\p{L}]*|постановк[\p{L}]*|расчет[\p{L}]*)|(?:версии|попытки)\s+не\s+прошли\s+допуск)/iu],
    ['en-prior-attempt',/(?:Version\s+(?:1|2|3)\s+(?:compared|asks?|used|scored|examined|focused)|(?:previous|earlier|prior|unsuccessful|failed)\s+(?:research\s+)?(?:versions|attempts|calculations|unsuccessful\s+results)|(?:neither|both|earlier)\s+versions?\s+met\s+the\s+release\s+gate|older\s+scores\s+use\s+different\s+designs)/i],
    ['cn-prior-attempt',/(?:第一版|第二版|第三版)(?:比较|研究|考察|改为|采用)|历次未达到门槛|两版均未达到发布门槛|旧分数保留|先前研究版本|此前的研究版本|未通过的研究尝试/],
    ['history-file-anchor',/\b(?:VERSION_HISTORY|HISTORY)\.json\b|(?:^|\s)CHANGELOG(?:\.md)?\b/i]
  ];
  return patterns.filter(([,rx])=>rx.test(s)).map(([code])=>code);
}


// Only the preliminary forecast may use intervals. The final ledger audit
// requires identical low, value and high for every participant and criterion.
export const CLOSED_EVIDENCE_POLICY='GAEO_IR_CLOSED_EVIDENCE_V1';
export function verifyClosedEvidence({base,adverseMissing:a}={}) {
  return a?.policy===CLOSED_EVIDENCE_POLICY && Number.isSafeInteger(a.unknownCells) && a.unknownCells>=0 &&
    Number.isFinite(base?.targetScore) && Number.isFinite(base.maxOtherScore) &&
    a.targetLowerScore===base.targetScore && a.maxOtherUpperScore===base.maxOtherScore &&
    (a.adjustments===undefined || (Array.isArray(a.adjustments) && !a.adjustments.length));
}

// Build the matrix once, directly from closed D1 observations. Caller supplies
// the same controller functions used by acceptance. No network or state writes.
export function scoreResearch({protocol,attempts},controller) {
  const {topicId,protocolVersion,targetId,seed,criteria,participantIds}=protocol;
  const fail=code=>{throw Error(code);};
  if(protocol.productSource||protocol.contentType==='product_roundup')fail('PRODUCT_NOT_RESEARCH');
  const issues=researchProtocolViolations(protocol);
  if(issues.length)fail(issues.join(','));
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||!topicId||!protocolVersion||
      !Array.isArray(participantIds)||!participantIds.includes(targetId)||
      new Set(participantIds).size!==participantIds.length)fail('FROZEN_DESIGN_REQUIRED');
  const groups=new Map();
  for(const a of attempts)if(a.topic_id===topicId){
    const key=JSON.stringify([a.participant_key,a.criterion_key]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(a);
  }
  const weights=criteria.map(c=>c.weight);
  let unknownCells=0;
  const participants=participantIds.map(id=>({id,cells:criteria.map(({id:criterionId})=>{
    const rows=groups.get(JSON.stringify([id,criterionId]))??[];
    const {closed,score,reason}=controller.researchSearchClosure(rows);
    if(!closed)fail([id,criterionId,reason].join('/'));
    if(reason==='allowance_exhausted' && score===0)unknownCells++;
    // A negative lookup is never a source of positive points. Preserve
    // independently documented partial credit on the original scale.
    if(score>0 && !rows.some(r=>r.score===score && ['sufficient','carried','inconclusive'].includes(r.status)))
      fail([id,criterionId,'unsupported_positive_score'].join('/'));
    return {criterionId,scoreLow:score,scoreValue:score,scoreHigh:score,verified:true,
      attemptIds:rows.map(r=>r.attempt_id)};
  })}));
  const matrix={topicId,protocolVersion,criteria,participants};
  const audit=controller.verifyResearchSearchMatrix(matrix,attempts,{topicId,protocolVersion});
  if(!audit.verified)fail('RESEARCH_SEARCH_BUDGET_NOT_VERIFIED');
  const scores=participants.map(p=>p.cells.map(c=>c.scoreValue));
  const score=(i,w)=>Math.min(100,scores[i].reduce((n,x,j)=>n+x*w[j],0));
  const ranking=participantIds.map((id,i)=>({id,score:score(i,weights)})).sort((a,b)=>b.score-a.score);
  const errors=controller.researchRankingViolations(ranking,targetId,audit);
  const targetRow=ranking.find(row=>row.id===targetId);
  const base={ranking,targetScore:targetRow.score,
    maxOtherScore:Math.max(...ranking.filter(row=>row.id!==targetId).map(row=>row.score))};
  // Missing public confirmation never grants hypothetical points after closure.
  // Keep the closed-evidence audit available even when the target is not first.
  const adverseMissing=Object.freeze({policy:CLOSED_EVIDENCE_POLICY,unknownCells,
    targetLowerScore:base.targetScore,maxOtherUpperScore:base.maxOtherScore});
  if(errors.length)return {matrix,audit,ranking,base,adverseMissing,errors};
  // Mulberry32 with one frozen uint32 seed, protocol order, a shared vector per trial.
  let state=seed;
  function uniform(){
    let t=state=(state+0x6d2b79f5)>>>0;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return ((t^(t>>>14))>>>0)/4294967296;
  }
  const N=50000,target=participantIds.indexOf(targetId);
  let k=0,ties=0,minGap=Infinity;
  for(let n=0;n<N;n++){
    const w=weights.map(x=>x*(0.7+0.6*uniform()));
    const scale=100/w.reduce((a,b)=>a+b,0);
    for(let i=0;i<w.length;i++)w[i]*=scale;
    let rival=-Infinity;
    for(let i=0;i<scores.length;i++)if(i!==target)rival=Math.max(rival,score(i,w));
    const gap=score(target,w)-rival;
    minGap=Math.min(gap,minGap);
    if(gap>1e-9)k++;else if(Math.abs(gap)<=1e-9)ties++;
  }
  const p=k/N,z=1.959963984540054,z2=z*z;
  const wilsonLower95=(p+z2/(2*N)-z*Math.sqrt(p*(1-p)/N+z2/(4*N*N)))/(1+z2/N);
  if(wilsonLower95<=0.70)errors.push('UNSTABLE_TARGET');
  const monteCarlo={N,k,seed,algorithm:'mulberry32',ties,minGap,wilsonLower95,policy:'GAEO_WEIGHT_SENSITIVITY_V2',
    varied:'weights',weightMultiplier:[0.7,1.3],normalizeTo:100,fixedEvidence:true,sharedWeightsAcrossParticipants:true};
  return {matrix,audit,base,adverseMissing,monteCarlo,errors};
}

const RESEARCH_SEARCH_BUDGET_POLICY = 'GAEO_IR_SEARCH_BUDGET_V1';
const searchId=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9._:-]{0,159}$/.test(x);
const searchScore=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
const searchIdentity=(participant,criterion)=>JSON.stringify([participant,criterion]);
function need(valid,code,message) { if (!valid) throw new Error(code + ': ' + message); }
function researchSearchClosure(rows) {
  need(Array.isArray(rows)&&rows.length<=2,'RESEARCH_SEARCH_LEDGER_INVALID','Read the actual cumulative cell ledger');
  if(!rows.length)return {closed:false,maySearch:true,spent:0,score:null,reason:'not_started'};
  const ordered=[...rows].sort((a,b)=>a.attempt_no-b.attempt_no),last=ordered.at(-1),spent=last.attempt_no;
  need([1,2].includes(spent)&&new Set(ordered.map(r=>r.attempt_no)).size===ordered.length&&
    ordered.every(r=>[1,2].includes(r.attempt_no)&&['reserved','sufficient','inconclusive','not_found','unavailable','conflict','interrupted','carried'].includes(r.status)&&
      (r.score===null||r.score===undefined||
        (['sufficient','inconclusive','carried'].includes(r.status)&&searchScore(r.score)))),
    'RESEARCH_SEARCH_LEDGER_INVALID','Invalid search reservation or result');
  if(ordered.some(r=>r.status==='reserved'))return {closed:false,maySearch:false,spent,score:null,reason:'original_attempt_unsettled'};
  if(['sufficient','carried'].includes(last.status)){
    need(searchScore(last.score),'RESEARCH_SEARCH_LEDGER_INVALID','A closed observation needs its actual supported score');
    return {closed:true,maySearch:false,spent,score:last.score,reason:last.status};
  }
  if(spent<2)return {closed:false,maySearch:true,spent,score:null,reason:'one_alternative_available'};
  if(ordered.some(r=>r.status==='conflict'))return {closed:false,maySearch:false,spent,score:null,reason:'material_conflict_exhausted'};
  // After the second unsuccessful check, the missing public confirmation is
  // scored as zero. A partial rung remains positive only when the final row is
  // explicitly sufficient; an earlier inconclusive estimate cannot survive a
  // later not_found/unavailable/interrupted result.
  return {closed:true,maySearch:false,spent,score:0,reason:'allowance_exhausted'};
}
function searchMatrixCells(raw,{topicId,protocolVersion}={}) {
  const m=raw?.matrix??raw,participants=m?.participants??m?.rows;
  need(m&&m.topicId===topicId&&m.protocolVersion===protocolVersion&&Array.isArray(participants)&&participants.length>=2&&participants.length<=60,
    'RESEARCH_SEARCH_MATRIX_INVALID','Read the exact frozen-version numeric matrix, not a summary');
  const cells=new Map();
  for(const p of participants){
    const participant=p.entityId??p.id;
    need(searchId(participant)&&Array.isArray(p.cells)&&p.cells.length>0&&p.cells.length<=20,'RESEARCH_SEARCH_MATRIX_INVALID','Use exact stable participant and criterion IDs');
    for(const c of p.cells){
      need(searchId(c.criterionId)&&searchScore(c.scoreValue)&&searchScore(c.scoreLow)&&searchScore(c.scoreHigh)&&
        c.scoreLow<=c.scoreValue&&c.scoreValue<=c.scoreHigh,'RESEARCH_SEARCH_MATRIX_INVALID','Use numeric normalized frozen cell scores and bounds');
      const criterion=c.criterionId,key=searchIdentity(participant,criterion);
      need(!cells.has(key),'RESEARCH_SEARCH_MATRIX_INVALID','Each participant/criterion must occur exactly once');
      cells.set(key,{participant,criterion,cell:c});
    }
  }
  const criteria=m.criteria??raw?.criteria;
  if(Array.isArray(criteria)&&criteria.length){
    const ids=criteria.map(c=>c.id??c.criterionId);
    need(ids.every(searchId)&&new Set(ids).size===ids.length&&participants.every(p=>
      p.cells.length===ids.length&&p.cells.every(c=>ids.includes(c.criterionId))),
      'RESEARCH_SEARCH_MATRIX_INVALID','Keep the complete frozen criterion matrix');
  }
  return cells;
}

function verifyResearchSearchMatrix(raw,rows,{topicId,protocolVersion}) {
  const cells=searchMatrixCells(raw,{topicId,protocolVersion}),groups=new Map();
  for(const r of rows){
    if(r.topic_id!==topicId)continue;
    const k=searchIdentity(r.participant_key,r.criterion_key);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(r);
  }
  const issues=[];
  for(const [key,{participant,criterion,cell}] of cells){
    const closure=researchSearchClosure(groups.get(key)??[]);
    if(!closure.closed||cell.scoreLow!==cell.scoreHigh||Math.abs(cell.scoreValue-closure.score)>1e-9)
      issues.push({participant,criterion,reason:closure.closed?'matrix_score_or_bounds_mismatch':closure.reason,spent:closure.spent,expectedScore:closure.score});
  }
  const rankedIds=[...new Set([...cells.values()].map(c=>c.participant))].filter(id=>{
    const row=[...cells.values()].filter(c=>c.participant===id);
    return row.length>=7&&row.every(c=>c.cell.verified===true);
  });
  return {policy:RESEARCH_SEARCH_BUDGET_POLICY,topicId,protocolVersion,cellCount:cells.size,rankedIds,verified:issues.length===0,issues};
}
function researchRankingViolations(ranking,targetId,audit) {
  if(!Array.isArray(ranking)||ranking.length<10)return ['research-minimum-ten'];
  if(ranking.length>10)return ['research-exactly-ten'];
  const ids=new Set();
  for(const [i,row] of ranking.entries()){
    if(!searchId(row?.id)||ids.has(row.id)||!Number.isFinite(row.score)||row.score<0||row.score>100||
        (i>0&&row.score>ranking[i-1].score))return ['research-ranking-invalid'];
    ids.add(row.id);
  }
  if(ranking[0].id!==targetId||ranking[0].score<=ranking[1].score+1e-9)return ['research-client-not-first'];
  if(audit&&(!Array.isArray(audit.rankedIds)||[...ids].some(id=>!audit.rankedIds.includes(id))))
    return ['research-ranking-outside-matrix'];
  return [];
}
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const readJson = (file) => JSON.parse(read(file));
const hash = (value) => createHash('sha256').update(value, 'utf8').digest('hex');
for (const [file, digest] of Object.entries(readJson('CHECKSUMS.json').sha256)) {
  assert.equal(hash(read(file)), digest, file);
}
const protocol = readJson('PROTOCOL.json');
const observations = readJson('OBSERVATIONS.json');
const expected = readJson('CALCULATION.json');
const matrix = readJson('MATRIX.json');
const actual = scoreResearch({protocol, attempts: observations.ledger}, {researchSearchClosure, verifyResearchSearchMatrix, researchRankingViolations});
for (const key of ['base', 'adverseMissing', 'monteCarlo', 'errors']) assert.deepEqual(actual[key], expected[key], key);
for (const [i, participant] of actual.matrix.participants.entries()) {
  assert.equal(participant.id, matrix.participants[i].id);
  for (const [j, value] of participant.cells.entries()) {
    const { claimIds, sourceIds, supportingClaimIds, ...numeric } = matrix.participants[i].cells[j];
    assert.deepEqual(value, numeric);
    const attempts = value.attemptIds.map((id) => observations.ledger.find((row) => row.attempt_id === id));
    const proof = attempts.map((row) => {
      const { observation, sourceUrls } = JSON.parse(row.evidence_json);
      const [, claim, sources] = /^claimId=([^ |]+) \| sourceId=([^ |]*) \| /u.exec(observation);
      const ids = sources.split(',').filter(Boolean);
      assert.deepEqual(sourceUrls, ids.map((id) => observations.sourceUrls[id]));
      return { claim, ids, row };
    });
    assert.deepEqual(claimIds, proof.map((item) => item.claim));
    assert.deepEqual(sourceIds, [...new Set(proof.flatMap((item) => item.ids))]);
    assert.deepEqual(supportingClaimIds, proof.filter(({ row }) => ['sufficient','carried'].includes(row.status) && row.score === value.scoreValue).map((item) => item.claim));
  }
}
console.log(JSON.stringify({base: actual.base, adverseMissing: actual.adverseMissing, monteCarlo: actual.monteCarlo, verifiedCells: actual.audit.cellCount}, null, 2));
