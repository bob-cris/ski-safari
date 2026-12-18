// 从 index.html 抽出真实的生成规则函数，验证分段关卡的四个性质
const fs = require('fs');
const html = fs.readFileSync('C:/Users/Administrator/Desktop/滑雪大冒险知识库/滑雪大冒险-原型/index.html', 'utf8');
const src = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// 抽出需要的纯函数定义（按函数边界切片）
function extract(name){
  const start = src.indexOf('function '+name+'(');
  if(start<0) throw new Error('not found: '+name);
  let i=src.indexOf('{',start), depth=0;
  for(;i<src.length;i++){
    if(src[i]==='{') depth++;
    else if(src[i]==='}'){ depth--; if(depth===0){ i++; break; } }
  }
  return src.slice(start,i);
}
function extractConst(name){
  const re = new RegExp('(?:const|let) '+name+'\\s*=[^;]+;','s');
  const m = src.match(re);
  if(!m) throw new Error('const not found: '+name);
  return m[0];
}

const consts = ['RAMP_PERIOD','RAMP_LEN','RAMP_H','RAMP_TOP','SECTION_LEN','SECTION_ORDER','MIN_OBSTACLE_GAP','PATTERN_SPEC']
  .map(extractConst).join('\n');
const funcs = ['rampSeed','rampInfo','rampHeight','sectionAt','effectivePattern','makeRng','inRampSafety','pickType','makeObstacle']
  .map(extract).join('\n');

// 在隔离作用域执行
const factory = new Function(consts+'\n'+funcs+'\nreturn {sectionAt,effectivePattern,makeRng,inRampSafety,pickType,makeObstacle,SECTION_LEN,PATTERN_SPEC,MIN_OBSTACLE_GAP,rampInfo,RAMP_LEN,RAMP_TOP};');
const G = factory();

// 复刻 spawnAhead 的循环（与 HTML 中逻辑一致），生成到指定世界距离
function generate(seed, untilWX){
  const rng=G.makeRng(seed);
  const obstacles=[], coins=[], animals=[];
  let spawnX=700, animalX=1500;
  const terrainY = x => H*0.66; // 金币弧高只影响 y，不影响间距/安全区判定
  const H=540;
  let guard=0;
  while(spawnX < untilWX && guard++<200000){
    if(G.inRampSafety(spawnX)){ spawnX+=90; continue; }
    const sec=G.sectionAt(spawnX);
    const pattern=G.effectivePattern(sec);
    const spec=G.PATTERN_SPEC[pattern];
    const tighten=1-Math.min(0.28, sec.cycle*0.08);
    let gap=(spec.gap[0]+rng()*(spec.gap[1]-spec.gap[0]))*tighten;
    gap=Math.max(G.MIN_OBSTACLE_GAP, gap);
    obstacles.push({...G.makeObstacle(spawnX, G.pickType(spec.types, rng)), section:sec.idx, pattern});
    const n=spec.coin[0]+Math.floor(rng()*(spec.coin[1]-spec.coin[0]+1));
    for(let i=0;i<n;i++) coins.push({x:spawnX-20+i*34});
    spawnX+=gap;
  }
  guard=0;
  while(animalX < untilWX && guard++<200000){
    if(G.inRampSafety(animalX)){ animalX+=120; continue; }
    animals.push({x:animalX});
    animalX+=1300+rng()*800;
  }
  return {obstacles,coins,animals};
}

console.log('=== 生成规则验证 ===\n');

// 1. 可复现性：同种子两次生成完全一致
const a=generate(12345, 12000), b=generate(12345, 12000);
const jsonA=JSON.stringify(a), jsonB=JSON.stringify(b);
console.log('1) 可复现性(同种子一致):', jsonA===jsonB ? 'PASS' : 'FAIL');

// 2. 不同种子产生不同关卡
const c=generate(99999, 12000);
console.log('2) 不同种子关卡不同:', JSON.stringify(a.obstacles.map(o=>o.type+':'+o.x))!==JSON.stringify(c.obstacles.map(o=>o.type+':'+o.x)) ? 'PASS' : 'FAIL');

// 3. 障碍最小间距 >= MIN_OBSTACLE_GAP
const xs=a.obstacles.map(o=>o.x);
let minGap=Infinity, violations=0;
for(let i=1;i<xs.length;i++){ const g=xs[i]-xs[i-1]; if(g<minGap) minGap=g; if(g<G.MIN_OBSTACLE_GAP-0.01) violations++; }
console.log('3) 障碍最小间距:', minGap.toFixed(1), '下限', G.MIN_OBSTACLE_GAP, violations===0?'PASS':'FAIL('+violations+'处)');

// 4. 跳台安全区无障碍
let inSafe=a.obstacles.filter(o=>G.inRampSafety(o.x)).length;
let inSafeA=a.animals.filter(o=>G.inRampSafety(o.x)).length;
console.log('4) 跳台安全区障碍数/坐骑数:', inSafe+'/'+inSafeA, (inSafe===0&&inSafeA===0)?'PASS':'FAIL');

// 5. 段落递进：统计每段障碍密度（障碍数/段长），应随轮次上升
const bySec={};
for(const o of a.obstacles){ bySec[o.section]=(bySec[o.section]||0)+1; }
const density=[];
for(let s=0;s<8;s++){
  const segStart=s*G.SECTION_LEN, segEnd=(s+1)*G.SECTION_LEN;
  if(segStart>=12000) break;
  const effEnd=Math.min(segEnd,12000);
  const count=a.obstacles.filter(o=>o.x>=segStart&&o.x<effEnd).length;
  const per1000=count/((effEnd-segStart)/1000);
  density.push({seg:s, count, per1000:+per1000.toFixed(1)});
}
console.log('5) 各段障碍密度(个/千世界单位):');
density.forEach(d=>console.log('     段'+d.seg+': '+d.count+' 个, '+d.per1000+'/k'));

// 6. 第一段(蓄势)应比高难段稀疏
const d0=density.find(d=>d.seg===0)?.per1000||0;
const later=density.filter(d=>d.seg>=6).map(d=>d.per1000);
const laterAvg=later.length?later.reduce((s,x)=>s+x,0)/later.length:0;
console.log('6) 首段稀疏('+d0+') vs 后期密集('+laterAvg.toFixed(1)+'):', laterAvg>d0?'PASS':'FAIL');
