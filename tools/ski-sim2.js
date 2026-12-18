// 验证新玩法：跳台起飞 + 板角落地判定。复刻 index.html 核心逻辑。
const H=540;
const GAP_MAX=560, GAP_HEAL_COIN=3, GAP_HEAL_FLIP=25, GAP_HEAL_MOUNT=40;
const GAP_LAND_PERFECT=14, GAP_LAND_FAIL=35;
const RAMP_PERIOD=900, RAMP_LEN=170, RAMP_H=54, RAMP_TOP=0.72, LAUNCH_VY=-16, LAUNCH_PITCH=-30;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
function rampSeed(idx){ return Math.abs(Math.sin(idx*91.7)*43758.5453)%1; }
function rampInfo(x){ const idx=Math.floor(x/RAMP_PERIOD), local=x-idx*RAMP_PERIOD, start=260+rampSeed(idx)*200, t=(local-start)/RAMP_LEN; return {on:t>=0&&t<=1,idx,t,start}; }
function rampHeight(x){ const r=rampInfo(x); if(!r.on)return 0; if(r.t<=RAMP_TOP){const u=r.t/RAMP_TOP;return RAMP_H*(u*u);} const u=(r.t-RAMP_TOP)/(1-RAMP_TOP);return RAMP_H*(1-u); }
function terrainY(x){ return H*0.66+34*Math.sin(x*0.0042)+22*Math.sin(x*0.0113+1.7)+10*Math.sin(x*0.023+0.5)+rampHeight(x); }
function slopeDeg(x){ return Math.atan2(terrainY(x+6)-terrainY(x-6),12)*180/Math.PI; }

// profile: {name, react: 落地前调板角的积极度 0..1, flip: 是否空翻}
function simulate(seed, prof, frames=60*90){
  let s=seed>>>0; const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};
  let cameraX=0,speed=4.2,distance=0,coinCount=0,spawnX=700,animalX=1500;
  let invuln=0,shield=0,boost=0,bonusM=0,holding=false,tick=0,lastLaunchIdx=-1;
  let gap=320;
  let player={x:230,y:terrainY(0),vy:0,grounded:true,rot:0,pitch:0,bigAir:false};
  const stats={launches:0,landPerfect:0,landOk:0,landFail:0,flips:0,hits:0,coins:0};
  for(let f=0;f<frames;f++){
    tick++;
    if(boost>0)boost--;
    speed=Math.min(4.2+distance*0.006,9.5)+(boost>0?1.6:0);
    cameraX+=speed; distance=Math.floor(cameraX/40)+bonusM;
    const worldX=cameraX+player.x;
    // 自动驾驶：模拟玩家在空中的调板角行为
    if(!player.grounded){
      // react: 把 pitch 往落地坡面角度靠拢
      if(prof.react>0){
        const target=slopeDeg(worldX);
        player.pitch+=clamp(target-player.pitch,-2.2*prof.react,2.2*prof.react);
      }
      player.vy+=0.55;
      if(player.pitch<-14) player.vy-=0.05*Math.min(1,(-player.pitch-14)/40);
      player.y+=player.vy;
      if(prof.flip) player.rot+=11;
      const g=terrainY(worldX);
      if(player.y>=g){
        player.y=g; player.grounded=true;
        const sl=slopeDeg(worldX);
        if(player.rot>=300){ bonusM+=5; gap=Math.min(GAP_MAX,gap+GAP_HEAL_FLIP); stats.flips++; }
        else if(player.bigAir){
          const diff=Math.abs(player.pitch-sl);
          if(diff<=22){ gap=Math.min(GAP_MAX,gap+GAP_LAND_PERFECT);stats.landPerfect++; }
          else if(diff<=48){ stats.landOk++; }
          else { gap-=GAP_LAND_FAIL; invuln=45;stats.landFail++; if(gap<=0)return finish('landFail'); }
        }
        player.rot=0;player.bigAir=false;player.pitch=sl;
      }
    } else {
      player.y=terrainY(worldX);
      player.pitch+=(slopeDeg(worldX)-player.pitch)*0.25;
      const ri=rampInfo(worldX);
      if(ri.on&&Math.abs(ri.t-RAMP_TOP)<0.07&&lastLaunchIdx!==ri.idx){
        lastLaunchIdx=ri.idx; player.vy=LAUNCH_VY;player.grounded=false;
        player.pitch=LAUNCH_PITCH;player.bigAir=true;stats.launches++;
      }
    }
    if(invuln>0)invuln--;
    if(shield>0){shield--;if(shield===0)gap=Math.min(GAP_MAX,gap+GAP_HEAL_MOUNT);}
    // 生成障碍（复刻逻辑）
    while(spawnX<cameraX+960+200){
      const r=rnd();
      const type=r<0.34?'rock':r<0.62?'tree':'mound';
      const h=type==='rock'?26:type==='tree'?74:12, w=type==='rock'?38:type==='tree'?30:44;
      const sy=terrainY(spawnX), ol=spawnX-cameraX, ot=sy-h;
      const pl=player.x-15, pt=player.y-44, pw=30, ph=44;
      if(pl<ol+w&&pl+pw>ol&&pt<ot+h&&pt+ph>ot){
        if(shield>0||invuln>0){}
        else{ invuln=60;gap-=120;stats.hits++;if(gap<=0)return finish('hit'); }
      }
      spawnX+=240+rnd()*220;
    }
    // 动物
    while(animalX<cameraX+960+200){ const sy=terrainY(animalX),al=animalX-cameraX;
      const pl=player.x-15,pt=player.y-44,pw=30,ph=44;
      if(pl<al+56&&pl+pw>al&&pt<sy-40+40&&pt+ph>sy-40){shield=360;boost=300;}
      animalX+=1400+rnd()*900;
    }
    gap-=0.11;
    if(gap<=0)return finish('natural');
  }
  return finish('timeout');
  function finish(reason){ return {reason,distance,seconds:+(tick/60).toFixed(1),gap:Math.round(gap),...stats}; }
}
function avg(a){return a.reduce((s,x)=>s+x,0)/a.length;}
const profiles={
  '不调板角':{react:0,flip:false},
  '落地调平':{react:1,flip:false},
  '调平+空翻':{react:1,flip:true},
};
for(const [name,pf] of Object.entries(profiles)){
  const runs=[];for(let i=0;i<20;i++)runs.push(simulate(1000+i*7919,pf));
  console.log(name, JSON.stringify({
    avgSec:+avg(runs.map(x=>x.seconds)).toFixed(1),
    avgDist:Math.round(avg(runs.map(x=>x.distance))),
    launches:+avg(runs.map(x=>x.launches)).toFixed(1),
    perfect:+avg(runs.map(x=>x.landPerfect)).toFixed(1),
    ok:+avg(runs.map(x=>x.landOk)).toFixed(1),
    fail:+avg(runs.map(x=>x.landFail)).toFixed(1),
    flips:+avg(runs.map(x=>x.flips)).toFixed(1),
    hits:+avg(runs.map(x=>x.hits)).toFixed(1),
    dieFail:runs.filter(x=>x.reason==='landFail').length,
  }));
}
