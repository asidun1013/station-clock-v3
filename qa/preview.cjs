'use strict';
// Capture real Chromium frames through the local entry point, then lay out
// the PNGs on contact sheets. The originals remain inside evidence/.
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const out=path.join(root,process.argv.includes('--record')?'evidence':'replay');
const fixture=path.join(root,'examples','synthetic-harbor.png');
const url=pathToFileURL(path.join(root,'index.html')).href;
const preset=[['ice','冰川玻璃'],['night','暗夜机械'],['cream','奶油复古'],['dusk','日落珐琅']];
async function sheet(browser,file,rows,options={}) {
  const {width=595,columns=1,vertical=false}=options;
  const board=await browser.newPage({viewport:{width:columns*(vertical?width+42:width*2+58)+36,height:700},
    offline:true,deviceScaleFactor:1,locale:'zh-CN'});
  const image=src=>'<img width="'+width+'" src="data:image/png;base64,'+src.toString('base64')+'">';
  await board.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <style>
      *{box-sizing:border-box}
      body{margin:0;padding:18px;display:grid;grid-template-columns:repeat(${columns},1fr);
        background:#edf1f7;color:#111e36;font:600 22px system-ui,sans-serif}
      section{padding:10px 21px 28px}
      h2{display:flex;align-items:center;justify-content:space-between;line-height:1.4;margin:4px 3px 18px;font-size:${width<540?'26':'30'}px}
      small{font-size:${width<540?'18':'20'}px;font-weight:480;color:#455771}
      div{display:flex;flex-direction:${vertical?'column':'row'};gap:16px}
      img{display:block;height:auto;border-radius:${vertical?18:26}px;box-shadow:0 6px 15px #17336612}
    </style>`+rows.map(({label,hint,first,last})=>
    '<section><h2>'+label+'<small>'+hint+'</small></h2><div>'+image(first)+image(last)+'</div></section>').join(''));
  await board.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
  await board.screenshot({path:path.join(out,'StationClock-V3-'+file+'.png'),fullPage:true});
  await board.close();
}
async function capture(browser){
  fs.mkdirSync(out,{recursive:true});
  for(const [device,width,height,dpr] of [['phone',390,844,2],['desktop',1280,820,1]]){
    const phone=device==='phone';
    const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr,offline:true,locale:'zh-CN',
      hasTouch:phone,isMobile:phone});
    const pick=async s=>{if(phone)await p.locator(s).first().tap();else await p.locator(s).first().click();};
    const frame=async (name,stabilize=true)=>{
      if(stabilize){
        await p.mouse.move(0,0);
        await p.waitForFunction(()=>!document.getAnimations().some(a=>a instanceof CSSTransition && (a.pending || a.playState==='running')));
        await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      }
      return p.screenshot({path:path.join(out,device+'-'+name+'.png')});
    };
    const rows=[];
    await p.goto(url);
    await p.waitForSelector('.trip');
    await p.selectOption('#speed','slow');await pick('#reload');
    await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(440);
    await p.waitForSelector('.skeleton');
    const waiting=await frame('waiting',false);
    await p.waitForSelector('.trip');await p.waitForTimeout(400);
    const done=await frame('complete');
    await sheet(browser,device+'-loading',[{label:'查询状态',hint:'等待响应   /   返回班次',first:waiting,last:done}],
      phone?{}:{width:1280,vertical:true});
    await p.selectOption('#speed','medium');
    await p.evaluate(()=>scrollTo(0,0));
    for(const [id,label] of phone?preset:[preset[1]]){
      await pick('#appearance');await pick('[data-template="'+id+'"]');
      if(id==='ice')await frame('appearance');
      await pick('#done');
      const home=await frame(id+'-home');
      await pick('.choose');
      const detail=await frame(id+'-detail');
      const pair={label,hint:'整钟首页   /   班次详情',first:home,last:detail};
      await sheet(browser,phone?id:'desktop',[pair],phone?{}:{width:1280,vertical:true});
      if(phone)rows.push(pair);
      await pick('#back');
      await p.waitForFunction(()=>!document.getAnimations().some(a=>a instanceof CSSTransition && a.playState==='running'));
    }
    if(phone) {
      await sheet(browser,'themes',rows,{width:486,columns:2});
      await pick('#appearance');await pick('#reset');
      for(const dest of ['wall','watch']){
        await p.locator('#file-'+dest).setInputFiles(fixture);
        await p.waitForFunction(id=>document.getElementById(id+'-picture').width>0,dest);
      }
      await pick('#done');
      const picture=await frame('sample');
      await p.locator('.choose').nth(1).tap();
      const journey=await frame('sample-journey');
      await sheet(browser,'picture',[{label:'自定义图片',hint:'本地页面图与表盘图  ·  自制合成样图',first:picture,last:journey}]);
      await pick('#appearance');await pick('[data-model="night"]');await pick('[data-paper="dusk"]');
      await pick('#remove-watch');await pick('#done');await frame('mixed');
    }
    await p.close();
  }
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{await capture(b);}finally{await b.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
