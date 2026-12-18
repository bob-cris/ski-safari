// 忠实复刻 index.html 核心逻辑，验证 P0 第1条（正面操作回补雪崩距离）的效果
const W = 960, H = 540;
const GAP_MAX = 560, HEAL_COIN = 3, HEAL_FLIP = 25, HEAL_MOUNT = 40;
function terrainY(x){
  return H*0.66 + 34*Math.sin(x*0.0042) + 22*Math.sin(x*0.0113+1.7) + 10*Math.sin(x*0.023+0.5);
}
function overlap(px,py,pw,ph,ox,oy,ow,oh){
  return px<ox+ow && px+pw>ox && py<oy+oh && py+ph>oy;
}

function simulate(seedVal, profile, useHeal){
  let seed = seedVal >>> 0;
  const rnd = () => { seed = (seed*1664525+1013904223)>>>0; return seed/4294967296; };
  let cameraX=0, speed=4.2, distance=0, bonusM=0, spawnX=700, animalX=1500;
  let invuln=0, shield=0, boost=0, holding=false;
  let gap = 320;
  let player = { x:230, y:terrainY(0), vy:0, grounded:true, rot:0 };
  let obstacles=[], coins=[], animals=[];
  let hits=0, coinCount=0, mounts=0, flips=0, visibleAt=null, lastHitFrame=-1e9;
  const heal = n => { if(useHeal) gap = Math.min(GAP_MAX, gap+n); };
  const mk = (reason,f) => ({ frames:f, distance, seconds:f/60, hits, coins:coinCount,
    mounts, flips, visibleAt, visibleSec: visibleAt===null?null:visibleAt/60,
    gapEnd: gap, reason });

  for(let f=0; f<30000; f++){
    // ---- AI 输入（模拟不同水平玩家）----
    if(player.grounded){
      let nearest=null, nd=1e9;
      for(const o of obstacles){ const d=(o.x-cameraX)-player.x; if(d>=-5 && d<nd){ nd=d; nearest=o; } }
      if(nearest && nd>=profile.window[0] && nd<=profile.window[1] && rnd()>profile.miss){
        player.vy=-11.8; player.grounded=false; player.rot=0; holding=!!profile.flip;
      }
    }
    // ---- 游戏 update ----
    if(boost>0) boost--;
    speed = Math.min(4.2+distance*0.006, 9.5) + (boost>0?1.6:0);
    cameraX += speed;
    distance = Math.floor(cameraX/40) + bonusM;

    if(!player.grounded){
      player.vy += 0.55; player.y += player.vy;
      if(holding) player.rot += 11;
      const g = terrainY(cameraX+player.x);
      if(player.y >= g){
        player.y=g; player.grounded=true; player.vy=0;
        if(player.rot>=300){ bonusM+=5; flips++; heal(HEAL_FLIP); }
        player.rot=0; holding=false;
      }
    } else {
      player.y = terrainY(cameraX+player.x);
    }

    if(invuln>0) invuln--;
    if(shield>0){ shield--; if(shield===0) heal(HEAL_MOUNT); }

    while(spawnX < cameraX+W+200){
      const r=rnd();
      if(r<0.34) obstacles.push({x:spawnX,w:38,h:26});
      else if(r<0.62) obstacles.push({x:spawnX,w:30,h:74});
      else obstacles.push({x:spawnX,w:44,h:12});
      const n=3+Math.floor(rnd()*3);
      for(let i=0;i<n;i++){
        const cx=spawnX-20+i*34;
        const cy=terrainY(cx)-46-Math.sin(Math.PI*(i/(n-1||1)))*26;
        coins.push({x:cx,y:cy,taken:false});
      }
      spawnX += 240 + rnd()*220;
    }
    while(animalX < cameraX+W+200){
      animals.push({x:animalX,w:56,h:40});
      animalX += 1400 + rnd()*900;
    }

    const pl=player.x-15, pt=player.y-44;
    for(const o of obstacles){
      const sy=terrainY(o.x), ol=o.x-cameraX, ot=sy-o.h;
      if(overlap(pl,pt,30,44,ol,ot,o.w,o.h)){
        if(shield>0||invuln>0) o.hit=true;
        else { invuln=60; gap-=120; hits++; lastHitFrame=f; if(gap<=0) break; }
      }
    }
    obstacles=obstacles.filter(o=>!o.hit && o.x-cameraX>-120);
    if(gap<=0) return mk('hit',f);

    for(const a of animals){
      const sy=terrainY(a.x), al=a.x-cameraX;
      if(overlap(pl,pt,30,44,al,sy-a.h,a.w,a.h)){ a.got=true; shield=360; boost=300; mounts++; }
    }
    animals=animals.filter(a=>!a.got && a.x-cameraX>-120);

    for(const c of coins){
      if(c.taken) continue;
      const cl=c.x-cameraX;
      if(Math.abs(cl-player.x)<26 && Math.abs(c.y-player.y+22)<30){ c.taken=true; coinCount++; heal(HEAL_COIN); }
    }
    coins=coins.filter(c=>!c.taken && c.x-cameraX>-80);

    gap -= 0.11;
    if(visibleAt===null && player.x-Math.max(gap,0)>0) visibleAt=f;
    if(gap<=0) return mk(f-lastHitFrame<120?'hit':'natural', f);
  }
  return mk('timeout',30000);
}

const profiles = {
  novice:  { window:[30,70],  miss:0.25, flip:false },
  skilled: { window:[80,120], miss:0.06, flip:true  },
  expert:  { window:[92,116], miss:0.00, flip:true  },
};

function avg(a){ return a.reduce((s,x)=>s+x,0)/a.length; }
function report(useHeal){
  const label=useHeal?'改后（回补机制）':'改前（无回补）';
  console.log('== '+label+' ==');
  for(const [name,pf] of Object.entries(profiles)){
    const runs=[];
    for(let i=0;i<15;i++) runs.push(simulate(1000+i*7919, pf, useHeal));
    console.log(name.padEnd(8),
      '存活', avg(runs.map(x=>x.seconds)).toFixed(1).padStart(5)+'s',
      '距离', Math.round(avg(runs.map(x=>x.distance))).toString().padStart(4)+'m',
      '空翻', avg(runs.map(x=>x.flips)).toFixed(0).padStart(2),
      '金币', Math.round(avg(runs.map(x=>x.coins))).toString().padStart(3),
      '撞击', avg(runs.map(x=>x.hits)).toFixed(1));
  }
}
report(false);
report(true);
