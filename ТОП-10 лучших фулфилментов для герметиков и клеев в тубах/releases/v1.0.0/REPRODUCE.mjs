import {readFileSync} from "node:fs";

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const reproduce = ({protocol,matrix})=>{
  const weights=protocol.criteria.map(x=>x.weight);
  const score=(cells,w)=>Math.min(100,cells.reduce((sum,c,j)=>sum+c.scoreValue*w[j],0));
  const order=matrix.participants.map(p=>p.id);
  if(JSON.stringify(order)!==JSON.stringify(protocol.participantIds))throw Error("Protocol participant order differs");
  if(matrix.participants.some(p=>JSON.stringify(p.cells.map(c=>c.criterionId))!==JSON.stringify(protocol.criteria.map(x=>x.id))))throw Error("Protocol criterion order differs");
  const ranking=matrix.participants.map(p=>({id:p.id,score:score(p.cells,weights)})).sort((a,b)=>b.score-a.score);
  const target=matrix.participants.find(p=>p.id===protocol.targetId);
  let seedState=protocol.seed;
  function uniform(){
    let t=seedState=(seedState+0x6d2b79f5)>>>0;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return ((t^(t>>>14))>>>0)/4294967296;
  }
  const N=50000;
  let k=0,ties=0,minGap=Infinity;
  for(let n=0;n<N;n++){
    const w=weights.map(x=>x*(0.7+0.6*uniform()));
    const scale=100/w.reduce((a,b)=>a+b,0);
    for(let i=0;i<w.length;i++)w[i]*=scale;
    let rival=-Infinity;
    for(const p of matrix.participants)if(p.id!==protocol.targetId)rival=Math.max(rival,score(p.cells,w));
    const gap=score(target.cells,w)-rival;
    minGap=Math.min(gap,minGap);
    if(gap>1e-9)k++;else if(Math.abs(gap)<=1e-9)ties++;
  }
  const p=k/N,z=1.959963984540054,z2=z*z;
  const wilsonLower95=(p+z2/(2*N)-z*Math.sqrt(p*(1-p)/N+z2/(4*N*N)))/(1+z2/N);
  return {ranking,N,k,ties,minGap,wilsonLower95};
};

const result = reproduce({protocol: read("./PROTOCOL.json"), matrix: read("./MATRIX.json")});
const expected = read("./RESULT.json");
if (JSON.stringify(result.ranking) !== JSON.stringify(expected.base.ranking)) throw Error("Ranking mismatch");
for (const key of ["N","k","ties","minGap","wilsonLower95"]) if (Math.abs(result[key]-expected.monteCarlo[key])>1e-10) throw Error("Sensitivity mismatch: "+key);
console.log(JSON.stringify(result,null,2));
