'use strict';
// Independent supplemental check of C5 + T2 across all control/surface/face combinations.
// All interactions go through the actual buttons. Use the standalone JSON for expected values.
const crypto=require('node:crypto');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
const {pathToFileURL}=require('url'),path=require('path');
const root=path.resolve(__dirname,'..');
const out=path.join(root,process.argv.includes('--record')?'evidence':'replay');
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const utc=new Date().toISOString();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
 try{
 const p=await browser.newPage({offline:true,viewport:{width:320,height:568},locale:'zh-CN',reducedMotion:'reduce'});
 const outside=[],errors=[];
 p.on('request',r=>{if(!r.url().startsWith('file:'))outside.push(r.url().split(':')[0])});p.on('pageerror',e=>errors.push(e.message));
 const input=JSON.parse(fs.readFileSync(path.join(root,'inputs/synthetic-schedule.json'),'utf8'));
 const expected=input.stops[0].trips[1];
 await p.addInitScript(()=>{window.starts=0;addEventListener('timetable',e=>{if(e.detail.phase==='start')window.starts++})});
 await p.goto(pathToFileURL(path.join(root,'index.html')).href);
 await p.waitForSelector('.trip');await p.locator('.choose').nth(1).click();
 const matrix=[];
 for(const [width,height] of [[320,568],[480,320],[568,320],[844,390],[1280,900]]){
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    const results=await p.evaluate(()=>{
      const $=s=>document.querySelector(s);
      const frozen=['#face','#hour','#pointer','#hub'].map($);
      const chosen=$('.badge.picked');
      const values=[];
      const family=['ice','night','cream','dusk'];
      const press=s=>$(s).click();
      const viewport=el=>{
        const r=el.getBoundingClientRect();
        return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && r.width>0 && r.height>0;
      };
      const pointerAngle=()=>{
        const center=new DOMPoint(220,220).matrixTransform($('#scale').getScreenCTM());
        function a(el){
          const v=new DOMPoint(220,45).matrixTransform(el.getScreenCTM());
          return Math.atan2(v.x-center.x,center.y-v.y)*180/Math.PI;
        }
        const base=a($('#scale'));
        return ['#hour','#pointer'].map(s=>(a($(s))-base+360)%360);
      };
      for (const base of family) for(const wallpaper of family) for(const model of family){
        press('#appearance');press('[data-template="'+base+'"]');press('[data-paper="'+wallpaper+'"]');press('[data-model="'+model+'"]');
        const pane=$('.sheet-scroll'),{theme,wall,dial}=document.documentElement.dataset;
        const panel=viewport($('#themes'))&&viewport($('#done'))&&viewport($('#reset'))&&pane.scrollWidth<=pane.clientWidth;
        press('#done');
        const item={base,wallpaper,model,settings:theme===base&&wall===wallpaper&&dial===model,panel,
          view:['#back','#appearance','#departure','#origin','#terminus','#journey-route','#platform','#order','#play','#previous','#next','.badge.picked text','.footnote'].every(s=>viewport($(s))),
          time:$('#departure').innerText,readings:pointerAngle(),selected:chosen===$('.badge.picked'),retained:frozen.every(el=>el===document.getElementById(el.id)),
          overflow:document.documentElement.scrollWidth-innerWidth,requests:window.starts,animations:document.getAnimations().filter(a=>a.playState==='running').length};
        values.push(item);
      }
      return values;
    });
    const [hh,mm]=expected.time.split(':').map(Number);
    const fail=results.filter(v=>!(v.settings && v.panel && v.view && v.selected && v.retained && v.time===expected.time &&
       v.overflow===0 && v.requests===1 && v.animations===0 && Math.abs(v.readings[0]-(hh%12*30+mm*.5))<=.25 && Math.abs(v.readings[1]-mm*6)<=.25));
    console.log(width,height,'passes',results.length-fail.length,'failed',fail.length,fail.slice(0,2));
    matrix.push({width,height,results,fail});
 }
 const metadata={utc,browser:browser.version(),clock:expected.time,
    sha256:hash('qa/combinations.cjs'),inputSHA256:hash('inputs/synthetic-schedule.json')};
 fs.writeFileSync(path.join(out,'combinations.json'),JSON.stringify({metadata,matrix,outside,errors},null,2)+'\n');
 assert(matrix.every(c=>c.results.length===64&&c.fail.length===0)&&!outside.length&&!errors.length);
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
