'use strict';
// The oracle reads the standalone inputs only. No import or invocation of UI code.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const input = name => fs.readFileSync(path.join(root, name), 'utf8');
const fixture = JSON.parse(input('inputs/synthetic-schedule.json'));
const stops = Object.fromEntries(fixture.stops.map(s => [s.id, s]));
const url = pathToFileURL(path.join(root, 'index.html')).href;
const out = path.join(root, process.argv.includes('--record') ? 'evidence' : 'replay');
fs.mkdirSync(out, {recursive:true});
const log = {
  utc:new Date().toISOString(), node:process.version,
  playwright:require('playwright/package.json').version,
  sha256:{}, checks:[], pages:{}, errors:[]
};
for (const file of ['index.html','style.css','bus.svg','dial.js','themes.css','themes.js','qa/art.cjs','examples/synthetic-harbor.png','qa/preview.cjs','qa/record.cjs','app.js','schedule.js',
    'inputs/synthetic-schedule.json','inputs/card-wireframe.svg','qa/verify.cjs','qa/sync.cjs']) {
  log.sha256[file] = crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
}
const equal = assert.deepStrictEqual;
function passed(id, steps, expected, actual, evidence, raw = {}) {
  log.checks.push({id, steps, expected, actual, evidence, raw});
  console.log('PASS',id,actual);
}
function report() {
  fs.writeFileSync(path.join(out,'run.json'),JSON.stringify(log,null,2)+'\n');
  const lines = [
    '# 车站时刻卡 V3 · 浏览器实测', '',
    log.errors.length ? '**未通过**' : '**通过 ' + log.checks.length + ' 项自动检查**',
    '', '运行时间 ' + log.utc + ' · Chromium ' + log.browser + ' · Node ' + log.node +
      ' · Playwright ' + log.playwright, '',
    '全新浏览器上下文，网络离线，直接打开 file:///…/index.html。自动测试视口与坐标均为 CSS px，设备像素比 1，C6 单独以设备像素比 2 模拟移动触摸。每行按编号对应 rubric.md。预期来自输入 JSON、线框与需求，实测来自页面 DOM、浏览器布局、时钟与截图。', '',
    '|条款|复现步骤|独立预期|实际|同目录证据|',
    '|---|---|---|---|---|',
    ...log.checks.map(c => '|' + [c.id, c.steps, c.expected, c.actual, c.evidence].join('|') + '|'),
    '', '原始记录见 run.json。checks 中的 raw 保存逐卡数据、坐标或动画计算值，pages 保存帧样本计数、页面状态变化及模拟请求事件。C1 从 12 时刻线计算屏幕角度，时标和分针分别与输入数据的小时角、分钟角比对。C4 与 T4 是指定文字与纯底或图片遮罩的对比度抽查，非整站无障碍认证。边界按左、上、右、下排列。计时采用页面 performance.now()，表中四舍五入为毫秒。', '',
    '交付文件与视觉复核另见题包 evidence/review.md。重跑只生成本次机器记录和截图，目检结论不会自动更新。', ...log.errors
  ];
  fs.writeFileSync(path.join(out,'QA-12218-V3.md'),lines.join('\n')+'\n');
}

// Runs before the first script on the page. Observe the displayed list independently
// from the mock provider's event trace, including every rendered loading frame.
function observe() {
  const state = window.audit = {events:[], changes:[], samples:0, leaks:[]};
  addEventListener('timetable', e => state.events.push({...e.detail, at:performance.now()}));
  let last;
  function sample(frame) {
    const el = document.querySelector('#list');
    if (!el) return;
    const busy = el.getAttribute('aria-busy') === 'true';
    const station = document.querySelector('#name').textContent;
    const text = el.textContent.trim();
    const n = el.querySelectorAll('.skeleton').length;
    const clockLabels=Array.from(document.querySelectorAll('.badge text'),el=>el.textContent);
    const key = [busy,station,text,n,clockLabels.join(',')].join('/');
    if (last !== key) {
      state.changes.push({at:performance.now(),busy,station,text,n,clockLabels});
      last = key;
    }
    if (busy && station) {
      if (frame) state.samples++;
      if (clockLabels.length || document.querySelector('#hands > *') ||
          /\d\d:\d\d/.test(document.querySelector('#legend').textContent) ||
          document.querySelector('#departure').textContent || document.querySelector('#journey-route').textContent ||
          text || el.children.length !== n || !n || el.querySelector('time,.route,.trip,.notice,svg text')) {
        state.leaks.push({at:performance.now(),text,n,clockLabels});
      }
    }
  }
  new MutationObserver(() => sample(false)).observe(document, {
    attributes:true,attributeFilter:['aria-busy'],childList:true,subtree:true,characterData:true
  });
  function tick() { sample(true); requestAnimationFrame(tick); }
  requestAnimationFrame(tick);
}

let browser;
const failures = [];
async function open(label,width,height,motion='no-preference',options={}) {
  const p = await browser.newPage({viewport:{width,height}, deviceScaleFactor:1,
    offline:true, reducedMotion:motion, locale:'zh-CN',...options});
  p.setDefaultTimeout(6500);
  const files = [];
  p.on('request', r => {
    if (!r.url().startsWith('file:')) failures.push('Non-file request: '+r.url().split(':')[0]);
    files.push(r.url().split('/').pop());
  });
  p.on('requestfailed', r => failures.push('Resource failed: '+r.url().split('/').pop()));
  p.on('pageerror',e=>failures.push(e.message));
  p.on('console',m=>{if(m.type()==='error') failures.push(m.text());});
  await p.addInitScript(observe);
  await p.goto(url);
  const info = log.pages[label] = {width,height,motion,files,options};
  p.finish = async () => {
    Object.assign(info,await p.evaluate(()=>window.audit));
    equal(info.leaks,[]);
    assert(info.samples > 0);
    await p.close();
  };
  return p;
}
const clickStop = (p,id) => p.locator('[data-stop="'+id+'"]').click();
const select = (p,field,value) => p.locator('#'+field).selectOption(value);
const snap = (p,name) => p.screenshot({path:path.join(out,name+'.png'),fullPage:true});
const wait = p => p.waitForSelector('#list[aria-busy=false]');
async function display(p) {
  return p.evaluate(() => {
    const $ = s=>document.querySelector(s);
    const all = s=>Array.from(document.querySelectorAll(s));
    const bounds = el=>{
      const r=el.getBoundingClientRect();
      return [r.left,r.top,r.right,r.bottom];
    };
    return {
      station:$('#name').innerText, active:all('#stops [aria-pressed=true]').map(el=>el.dataset.stop),
      busy:$('#list').getAttribute('aria-busy'), status:$('#status').innerText,
      needles:all('.minute').length, marks:all('.badge text').map(el=>el.textContent),
      handCount:all('#hour,#pointer').length, clockState:$('#face').dataset.state,
      stationCode:$('#station-code').textContent,
      skeletons:all('.skeleton').length, text:$('#list').innerText.trim(),
      rows:all('.trip').map(card=>({
        route:card.querySelector('.route').innerText,
        to:card.querySelector('h3').innerText,
        bay:card.querySelector('p').innerText,
        time:card.querySelector('time').innerText
      })),
      boxes:all('.card').map(bounds), overflow:document.documentElement.scrollWidth-innerWidth,
      clipped:all('#stops button,.card,h3,.route,time,.destination p,select').filter(el=>
        el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1).map(el=>el.tagName),
      typeSizes:['h1','#name','#status'].map(s=>parseFloat(getComputedStyle($(s)).fontSize)),
      view:innerWidth, notice:$('.notice h3')?.innerText, retry:!!$('.notice button')
    };
  });
}
function layout(d,id) {
  equal(d.stationCode,id);equal(d.active,[id]);equal(d.station,stops[id].name);
  equal(d.overflow,0);equal(d.clipped,[]);
  assert(d.typeSizes[0]>d.typeSizes[1] && d.typeSizes[1]>d.typeSizes[2]);
  for(let i=1;i<d.boxes.length;i++) equal(d.boxes[i][1]-d.boxes[i-1][3],12);
  for(const [l,t,r,b] of d.boxes) {
    assert(l>=0 && r<=d.view && b-t===92);
    if (d.view<1140) equal(l,d.view-r);
    else assert(l>=20 && d.view-r>=20 && l<d.view*.33);
    equal(r-l,Math.min(680,d.view-(d.view<=650?24:40)));
  }
}
async function loading(p,id) {
  const d = await display(p);
  layout(d,id);
  equal(d.marks,[]);equal(d.needles,0);equal(d.handCount,0);equal(d.clockState,'loading');
  equal(d.busy,'true');equal(d.status,'查询中…');
  equal(d.text,'');equal(d.rows,[]);equal(d.skeletons,stops[id].trips.length);
  equal(d.boxes.length,d.skeletons);
  equal(await p.locator('.skeleton[aria-hidden=true] svg').count(),d.skeletons);
  return d;
}
function expected(id) {
  return stops[id].trips.map(row=>({...row,bay:row.bay+' 号站台'}));
}
function checkResult(d,id) {
  layout(d,id); equal(d.busy,'false');equal(d.skeletons,0);
  equal(d.clockState,'ready');equal(d.needles,stops[id].trips.length);equal(d.handCount,2);
  equal(d.marks,stops[id].trips.map(row=>row.time));
  equal(d.rows,expected(id)); equal(d.status,d.rows.length+' 个班次');
  equal(d.boxes.length,d.rows.length); equal(d.notice,undefined);
}
async function success(p,id) {
  await wait(p);
  const d = await display(p);
  checkResult(d,id);
  return d;
}
function delta(a,b) {
  const diff = Math.max(...a.boxes.flat().map((x,i)=>Math.abs(x-b.boxes.flat()[i])));
  assert(diff<=2);
  return diff;
}
function times(rows) { return rows.map(r=>r.time).join('、'); }
async function duration(p,speed) {
  const changes = await p.evaluate(()=>window.audit.changes.slice(-2));
  equal(changes.map(c=>c.busy),[true,false]);
  const ms=changes[1].at-changes[0].at;
  const target=fixture.delayMs[speed];
  assert(ms >= target-30 && ms <= target+300, 'DOM busy duration '+ms+' vs '+target);
  return ms;
}

// Read actual geometric primitives from a separate SVG document, without app CSS.
let wireframe;
async function readWireframe() {
  const p=await browser.newPage({viewport:{width:680,height:208},offline:true});
  await p.goto(pathToFileURL(path.join(root,'inputs/card-wireframe.svg')).href);
  wireframe=await p.evaluate(()=>{
    const read=(id,top)=>Array.from(document.querySelectorAll('#'+id+' rect'),el=>{
      const r=el.getBoundingClientRect();
      return [r.x,r.y-top,r.width,r.height];
    });
    return {wide:read('wide',0),compact:read('compact',116)};
  });
  equal(wireframe.wide.length,4);
  equal(wireframe.compact.length,4);
  await p.close();
}

async function keyboard() {
  const p=await open('keyboard',1024,900);
  const key=name=>p.keyboard.press(name);
  const focus=()=>p.evaluate(()=>document.activeElement.dataset.stop || document.activeElement.id);
  equal(await p.getByRole('heading',{level:1}).innerText(),'车站时刻卡');
  assert((await p.locator('header p').innerText()).includes('虚构'));
  equal(await p.getByRole('status').count(),1);
  equal(await p.getByRole('combobox',{name:'等待时长'}).count(),1);
  equal(await p.getByRole('combobox',{name:'响应场景'}).count(),1);
  equal(await p.getByRole('button',{name:'刷新当前车站'}).count(),1);
  await key('Tab'); equal(await focus(),'A');
  await key('Tab'); equal(await focus(),'B');
  await key('Enter'); const busy=await loading(p,'B');
  const outline=await p.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle);
  assert(outline!=='none');
  await p.waitForTimeout(320); // Let the 180 ms selection transition settle.
  await snap(p,'keyboard');
  await key('Tab'); equal(await focus(),'C');
  await key('Tab'); equal(await focus(),'reload');
  await key('Space'); await loading(p,'B');
  const result=await success(p,'B');
  const starts=await p.evaluate(()=>window.audit.events.filter(e=>e.phase==='start').map(e=>e.stop));
  equal(starts,['A','B','B']);
  for(let i=0;i<stops.B.trips.length;i++){
    await key('Tab');
    equal(await p.locator('.choose').nth(i).evaluate(el=>el===document.activeElement),true);
  }
  await key('Enter');
  await settled(p);
  equal(await focus(),'back');
  await inspectDial(p,'B',1,true);
  await key('ArrowLeft');await inspectDial(p,'B',0,true);
  await key('ArrowRight');await inspectDial(p,'B',1,true);
  await key('Escape');await settled(p);
  equal(await p.locator('.choose').nth(1).evaluate(el=>el===document.activeElement),true);
  await inspectDial(p,'B',1);
  await key('Tab');equal(await focus(),'speed');
  await key('Tab');equal(await focus(),'scenario');
  passed('V3','Tab 到 B，Enter 选站，Tab 到刷新，空格查询，Tab 选班次回车，左右键切换、Esc 返回，再到设置',
    '可见焦点、控件可命名，忙碌状态与隐藏骨架，键盘可操作',
    '焦点样式 '+outline+'，启动顺序 '+starts.join(' → ')+'，状态区和设置通过',
    'keyboard.png、run.json → keyboard',{busy,result,outline,starts});
  await p.finish();
}

// Check the SVG clip geometry against the supplied stand-alone wireframe at both endpoints.
async function shape(p) {
  const result=await p.locator('.skeleton').first().evaluate(card=>{
    const svg=card.querySelector('svg');
    const box=card.getBoundingClientRect();
    const origin=svg.getBoundingClientRect();
    const slots=Array.from(svg.querySelectorAll('clipPath rect'),el=>{
      const b=el.getBBox();
      return [b.x+origin.left-box.left, b.y+origin.top-box.top,b.width,b.height];
    });
    const light=svg.querySelector('.shine');
    const style=getComputedStyle(light);
    return {slots,gradient:svg.querySelectorAll('linearGradient stop').length,
      fill:light.getAttribute('fill'), animation:style.animationName, period:style.animationDuration,
      tx: new DOMMatrix(style.transform).m41, display:style.display,
      reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
      running:svg.getAnimations({subtree:true}).length};
  });
  const width=p.viewportSize().width;
  const narrow=width<=500;
  const target=structuredClone(narrow ? wireframe.compact : wireframe.wide);
  if(narrow) target[3][0]+=width-320;
  equal(result.slots,target);equal(result.gradient,3);equal(result.fill,'url(#light-0)');
  return result;
}

// Decode two actual PNG screenshots in a browser canvas. Count pixels that changed
// within the card only. This catches CSS animations that run outside the clipping mask.
async function pixels(p,a,b,rect) {
  return p.evaluate(async ([srcA,srcB,[x,y,right,bottom]])=>{
    const canvas=document.createElement('canvas');
    canvas.width=right-x; canvas.height=bottom-y;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    async function read(src) {
      const img=new Image();
      img.src='data:image/png;base64,'+src;
      await img.decode();
      ctx.drawImage(img,-x,-y);
      return ctx.getImageData(0,0,canvas.width,canvas.height).data;
    }
    const f=await read(srcA), g=await read(srcB);
    let changed=0;
    for(let i=0;i<f.length;i+=4) if(Math.abs(f[i]-g[i])>4) changed++;
    return changed;
  },[a.toString('base64'),b.toString('base64'),rect]);
}


// Read transformed geometry from the browser. Angles are measured from twelve,
// clockwise. Do not use internal data-angle values or the reference renderer.
async function settled(p) {
  // A timer alone can expire while Chromium is still compositing the last turn.
  // Ignore intentionally repeating route/halo effects, wait for CSS transitions
  // and then read the final screen geometry. A stalled transition must fail.
  if(await p.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  await p.waitForFunction(()=>!document.getAnimations().some(a=>
    a instanceof CSSTransition && (a.pending || a.playState==='running')),null,{timeout:2200});
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
}
async function inspectDial(p,id,index=0,detail=false) {
  await settled(p);
  const reading=await p.evaluate(()=>{
    const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
    const face=$('#face').getBoundingClientRect();
    const center=new DOMPoint(220,220).matrixTransform($('#face').getScreenCTM());
    const origin={x:center.x,y:center.y};
    const north=new DOMPoint(220,23).matrixTransform($('#indices line').getScreenCTM());
    const azimuth=(x,y)=>Math.atan2(x-origin.x,origin.y-y)*180/Math.PI;
    const twelve=azimuth(north.x,north.y);
    const angle=(x,y)=>(azimuth(x,y)-twelve+360)%360;
    const endpoint=(el,x,y)=>{
      const point=new DOMPoint(x,y).matrixTransform(el.getScreenCTM());
      return angle(point.x,point.y);
    };
    const lineAngle=el=>endpoint(el,el.x2.baseVal.value,el.y2.baseVal.value);
    const hand=$('#hour rect');
    const form=selector=>all(selector).find(n=>getComputedStyle(n).display!=='none');
    const profile=form('#hour path'),tip=form('#pointer path');
    const tipAngle=path=>{ const point=path.getPointAtLength(0);return endpoint(path,point.x,point.y); };
    const badges=all('.badge').map(node=>{
      const r=node.querySelector('rect').getBoundingClientRect();
      const t=node.querySelector('text');
      const box=t.getBoundingClientRect();
      return {
        label:t.textContent,active:node.classList.contains('picked'),
        angle:angle(r.x+r.width/2,r.y+r.height/2),
        color:getComputedStyle(node.querySelector('rect')).stroke,
        fill:getComputedStyle(node.querySelector('rect')).fill,
        bounds:[r.left,r.top,r.right,r.bottom],
        visible:t.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
          box.width>0 && box.left>=r.left && box.right<=r.right &&
          box.top>=r.top-2 && box.bottom<=r.bottom+2
      };
    });
    return {
      badges,twelve,marks:all('.hour-mark line').map(line=>({
        angle:lineAngle(line),color:getComputedStyle(line).stroke
      })),
      focused:$('#scene').classList.contains('focused'),
      detailData:['journey-route','departure','origin','terminus','platform','order'].map(id=>$('#'+id).textContent),
      faceBounds:[face.x,face.y,face.width,face.height],center:origin,viewport:innerWidth,
      overflow:document.documentElement.scrollWidth-innerWidth,
      legend:$('#legend').textContent,
      model:document.documentElement.dataset.dial,
      hour:profile?tipAngle(profile):endpoint(hand,hand.x.baseVal.value+hand.width.baseVal.value/2,hand.y.baseVal.value),
      arrow:tip?tipAngle(tip):lineAngle($('#pointer line')),
      minute:lineAngle($('#pointer line')),
      scan:getComputedStyle($('#scan')).display,
      pointer:getComputedStyle($('#pointer line')).stroke,
      rays:all('.minute line').map(line=>({
        angle:lineAngle(line),color:getComputedStyle(line).stroke,opacity:getComputedStyle(line).opacity
      })),
      selected:all('.choose').map(button=>button.getAttribute('aria-pressed')),
      colors:all('.route').map(node=>getComputedStyle(node).getPropertyValue('--signal').trim()),
      highlights:all('.route').map(node=>getComputedStyle(node).getPropertyValue('--bright').trim()),
      station:$('#station-code').innerText,
      active:all('#stops button[aria-pressed="true"]').map(button=>button.dataset.stop),
      tickCount:all('#indices line').length
    };
  });
  const rows=stops[id].trips;
  const expectedAngles=rows.map(row=>{
    const [hh,mm]=row.time.split(':').map(Number);
    return {time:row.time,hour:((hh%12)*60+mm)/720*360,minute:mm/60*360};
  });
  const errors=[];
  function matchAngle(value,target) {
    const diff=Math.abs(value-target);
    const error=Math.min(diff,360-diff);
    assert(error<=.25,'measured '+value+' expected '+target);
    errors.push(error);
  }
  equal(reading.focused,detail);equal(reading.overflow,0);
  if(detail) {
    const row=rows[index];
    equal(reading.detailData,[row.route,row.time,stops[id].name,row.to,row.bay+' 号站台',
      '第 '+(index+1)+' / '+rows.length+' 班']);
    assert(reading.center.x>=reading.viewport*.85 && reading.center.x<=reading.viewport*.96);
    assert(reading.faceBounds[0]+reading.faceBounds[2]>reading.viewport);
  } else {
    matchAngle(reading.twelve,0);
    assert(reading.faceBounds[0]>=0 && reading.faceBounds[0]+reading.faceBounds[2]<=reading.viewport);
  }
  equal(reading.marks.length,rows.length);
  equal(reading.station,id);equal(reading.active,[id]);equal(reading.scan,'none');
  equal(reading.tickCount,60);
  equal(reading.badges.map(b=>b.label),rows.map(row=>row.time));
  equal(reading.rays.length,rows.length);
  equal(reading.legend,rows[index].route+' · '+rows[index].time);
  equal(reading.selected,rows.map((_,i)=>String(i===index)));
  equal(new Set(reading.colors).size,rows.length);
  matchAngle(reading.hour,expectedAngles[index].hour);
  matchAngle(reading.minute,expectedAngles[index].minute);
  matchAngle(reading.arrow,expectedAngles[index].minute);
  for(let i=0;i<rows.length;i++) {
    const m=reading.badges[i],ray=reading.rays[i];
    const rgb='rgb('+reading.colors[i].slice(1).match(/../g).map(h=>parseInt(h,16)).join(', ')+')';
    const lineRGB=reading.model==='night'?'rgb('+reading.highlights[i].slice(1).match(/../g).map(h=>parseInt(h,16)).join(', ')+')':rgb;
    equal(m.active,i===index); equal(m.visible,!detail || i===index);equal(ray.color,lineRGB);
    equal(reading.marks[i].color,lineRGB);matchAngle(reading.marks[i].angle,expectedAngles[i].hour);
    equal(i===index?m.fill:m.color,rgb);
    if(i===index) equal(reading.pointer,lineRGB);
    else assert(Number(ray.opacity)>0);
    matchAngle(m.angle,expectedAngles[i].minute);
    matchAngle(ray.angle,expectedAngles[i].minute);
    const [l,t,r,b]=m.bounds;
    if(m.visible) assert(l>=0 && r<=reading.viewport,JSON.stringify(m));
    if(detail) continue;
    for(const other of reading.badges.slice(i+1)){
      const [x,y,u,v]=other.bounds;
      assert(r<=x || u<=l || b<=y || v<=t,'Overlapping time labels');
    }
  }
  return {id,index,expectedAngles,reading,maxError:Math.max(...errors)};
}

async function clocks() {
  const p=await open('clock',1280,900);
  await success(p,'A');
  await select(p,'speed','fast');
  const cases=[];
  for(const [width,height] of [[1280,860],[320,800]]) {
    await p.setViewportSize({width,height});
    for(const id of ['A','B','C']) {
      await clickStop(p,id);
      await loading(p,id);
      await success(p,id);
      await p.waitForTimeout(450);
      await inspectDial(p,id,0);
      for(let i=0;i<stops[id].trips.length;i++){
        await p.locator('.choose').nth(i).click();
        await p.mouse.move(0,0);
        const focused=await inspectDial(p,id,i,true);
        if(width===1280 && id==='A' && i===1) await snap(p,'detail-0814');
        if(width===320 && id==='C' && i===3) await snap(p,'detail-0842');
        await p.locator('#back').click();
        const home=await inspectDial(p,id,i);
        checkResult(await display(p),id);
        cases.push({width,id,i,home,focused});
        if(width===1280 && id==='A' && i===1) await snap(p,'clock-0814');
        if(width===320 && id==='C' && i===3) await snap(p,'clock-0842');
      }
      await p.locator('.badge').first().click();
      await inspectDial(p,id,0,true);
      await p.keyboard.press('Escape');
      await inspectDial(p,id,0);
    }
  }
  const max=Math.max(...cases.flatMap(x=>[x.home.maxError,x.focused.maxError]));
  passed('C1','1280、320 宽分别切 A/B/C，每站逐张选班次并返回，再点钟面时间并按 Esc',
    '9 条×2 宽度，时分针、时标角差 ≤0.25°，首页时间标签互不重叠，详情选择及方向正确',
    cases.length+' 组双层读数，最大角差 '+max.toFixed(4)+'°，卡片与表盘双向选择通过',
    'clock-0814.png、detail-0842.png、run.json → C1',cases);
  await p.finish();
}

// Anchor node identity before any trip is selected. Sample actual composited
// transforms in viewport coordinates, including the first frame after scrolling.
async function travel(p) {
  return p.evaluate(()=>{
    const $=s=>document.querySelector(s);
    const box=$('#face').getBoundingClientRect();
    return {t:performance.now(),x:box.x+box.width/2,y:box.y+box.height/2,width:box.width,
      alpha:Number(getComputedStyle($('#detail')).opacity),scroll:scrollY,
      same:window.keep.every(n=>n===document.getElementById(n.id)),
      active:$('#scene').classList.contains('focused'),overflow:document.documentElement.scrollWidth-innerWidth};
  });
}

// Record inside the browser, before the input event. Delayed automation callbacks
// cannot discard frames already seen by requestAnimationFrame.
function armMotion({kind,home,away}) {
  const clock=document.querySelector('#face'),dial=document.querySelector('.dial');
  const back=document.querySelector('#back'),card=document.querySelectorAll('.choose')[2];
  const detail=document.querySelector('#detail');
  const log=window.motionLog={kind,frames:[],events:[],edges:[],complete:false};
  const measure=()=>{
    const r=clock.getBoundingClientRect();
    return {t:performance.now(),x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,
      alpha:Number(getComputedStyle(detail).opacity),scroll:scrollY,
      active:document.querySelector('#scene').classList.contains('focused'),
      same:window.keep.every(n=>n===document.getElementById(n.id)),
      overflow:document.documentElement.scrollWidth-innerWidth};
  };
  const ctrl=new AbortController();
  const options={signal:ctrl.signal};
  let running=false,stopped=0,interrupts=0,peak=0;
  for(const name of ['transitionrun','transitionstart','transitionend','transitioncancel']){
    dial.addEventListener(name,e=>{
      if(e.propertyName==='transform' && e.target===dial)
        log.events.push({name,t:performance.now(),elapsed:e.elapsedTime});
    },options);
  }
  document.addEventListener('click',e=>{
    if(e.target.closest('#back,.choose')===null)return;
    log.edges.push({before:measure()});
    if(!running){running=true;requestAnimationFrame(tick);}
  },{capture:true,signal:ctrl.signal});
  window.addEventListener('click',e=>{
    if(!e.target.closest('#back,.choose'))return;
    log.edges.at(-1).after=measure();
  },options);
  function tick(){
    const f=measure();log.frames.push(f);
    if(kind==='interrupt' && interrupts<5){
      const range=away.width-home.width;
      if(f.active && f.width>home.width+.46*range && f.width<away.width){
        peak=f.width;interrupts++;back.click();
      }else if(!f.active && f.width<peak-.12*range && f.width>home.width){
        interrupts++;card.click();
      }
    }
    const active=document.getAnimations().some(a=>a instanceof CSSTransition &&
      (a.pending || a.playState==='running'));
    const target=kind==='forward';
    if(f.active===target && !active && log.events.some(e=>e.name==='transitionend'))stopped++;
    else stopped=0;
    if(stopped>=2 || f.t-log.edges[0].before.t>5500){
      log.complete=stopped>=2;log.finished=true;log.interrupts=interrupts;
      ctrl.abort();return;
    }
    requestAnimationFrame(tick);
  }
}
async function collectMotion(p,kind,home,away) {
  await p.evaluate(armMotion,{kind,home,away});
  if(kind==='forward')await p.locator('.choose').nth(2).click();
  if(kind==='reverse')await p.locator('#back').click();
  if(kind==='interrupt')await p.keyboard.press('Enter');
  await p.waitForFunction(()=>window.motionLog.finished,null,{timeout:8000});
  const sample=await p.evaluate(()=>window.motionLog);
  assert(sample.complete,'Motion did not finish '+JSON.stringify(sample.events));
  assert(sample.frames.every(f=>f.same && f.overflow===0));
  for(const edge of sample.edges) {
    assert(edge.before.same && edge.after.same && edge.before.active!==edge.after.active);
    for(const k of ['x','y','width','alpha']) {
      const step=Math.abs(edge.after[k]-edge.before[k]);
      assert(step<=(k==='alpha'?.002:1),'Jump on '+kind+' '+k+' '+JSON.stringify(edge));
    }
  }
  return sample;
}
function verifyPath(sample,home,away) {
  const range=away.width-home.width;
  const moving=sample.frames.filter(f=>f.width>home.width && f.width<away.width);
  assert(moving.length>=2,'No intermediate frames on '+sample.kind);
  assert(moving.some(f=>f.x>home.x && f.x<away.x && f.width>home.width+.15*range && f.width<away.width-.15*range));
  assert(sample.events.some(e=>e.name==='transitionstart'));
  assert(sample.events.some(e=>e.name==='transitionend'));
  for(const f of sample.frames) {
    const progress=(f.width-home.width)/range;
    assert(progress>=-.002 && progress<=1.002);
    for(const k of ['x','y']){
      const expect=home[k]+(away[k]-home[k])*progress;
      assert(Math.abs(expect-f[k])<=1,'Translation left the scale path '+JSON.stringify(f));
    }
  }
  if(sample.kind==='interrupt'){
    equal(sample.interrupts,5);equal(sample.edges.length,6);
    assert(sample.events.filter(e=>e.name==='transitioncancel').length>=5);
    for(const edge of sample.edges.slice(1))
      assert(edge.before.width>home.width && edge.before.width<away.width);
  } else {
    equal(sample.edges.length,1);
    const sign=sample.kind==='forward'?1:-1;
    const seq=[sample.edges[0].before,...sample.frames];
    for(let i=1;i<seq.length;i++) {
      assert((seq[i].width-seq[i-1].width)*sign>=-.05,'Unexpected reversal');
      assert((seq[i].alpha-seq[i-1].alpha)*sign>=-.001,'Text opacity reversed');
    }
    assert(seq.some(f=>f.alpha>0 && f.alpha<1),'Missing text fade');
    const final=sample.kind==='forward'?away:home;
    for(const k of ['x','y','width','alpha','scroll']) equal(seq.at(-1)[k],final[k]);
  }
  sample.intermediate=moving.length;
  const midpoint=home.width+range/2;
  return moving.reduce((best,f)=>Math.abs(f.width-midpoint)<Math.abs(best.width-midpoint)?f:best);
}
async function continuity(){
  const p=await open('continuity',390,740);
  await success(p,'A');
  await p.evaluate(()=>{
    window.keep=['face','hands','hour','pointer','indices','scale','hub'].map(id=>document.getElementById(id));
    window.scrollTo(0,135);
  });
  await settled(p);
  const before=await travel(p);
  equal(before.scroll,135);
  const forward=await collectMotion(p,'forward',before);
  const full=await travel(p);
  const chosen=await inspectDial(p,'A',2,true);
  assert(full.width>before.width && full.x>before.x);equal(full.alpha,1);
  const middle=verifyPath(forward,before,full);
  const reverse=await collectMotion(p,'reverse',before,full);
  const reversing=verifyPath(reverse,before,full);
  assert(reversing.width>before.width && reversing.width<full.width);
  const after=await travel(p);
  for(const key of ['x','y','width','alpha','scroll']) equal(after[key],before[key]);
  const interrupted=await collectMotion(p,'interrupt',before,full);
  verifyPath(interrupted,before,full);
  const restored=await travel(p);
  for(const key of ['x','y','width','alpha','scroll'])equal(restored[key],before[key]);
  const frames=[before,middle,full,reversing,after,restored];
  // Also drive the keyboard directly. Event delivery can be fast or slow.
  for(let i=0;i<3;i++){
    await p.keyboard.press('Enter');const go=await travel(p);equal(go.active,true);
    await p.keyboard.press('Escape');const back=await travel(p);equal(back.active,false);
    frames.push(go,back);
  }
  await inspectDial(p,'A',2);
  await p.locator('.choose').nth(0).click();
  await settled(p);
  await p.locator('#next').click();await p.locator('#previous').click();await p.locator('#next').click();
  const switched=await inspectDial(p,'A',1,true);
  frames.push(await travel(p));
  assert(frames.every(f=>f.same && !f.overflow));
  await p.evaluate(()=>{
    const button=document.querySelector('#play'), field=document.querySelector('#departure');
    window.playback=[];
    button.addEventListener('click',()=>window.playback.push({type:'click',t:performance.now()}));
    new MutationObserver(()=>window.playback.push({type:'change',value:field.textContent,t:performance.now()}))
      .observe(field,{childList:true});
  });
  await p.locator('#play').click();
  await p.waitForFunction(time=>document.querySelector('#departure').textContent===time,stops.A.trips[2].time);

  await inspectDial(p,'A',2,true);
  await p.locator('#play').click();
  equal(await p.locator('#play').getAttribute('aria-pressed'),'false');
  await p.waitForTimeout(4320);
  const playback=await p.evaluate(()=>window.playback);
  equal(playback.map(e=>e.type),['click','change','click']);
  const interval=playback[1].t-playback[0].t;
  assert(interval>=4170 && interval<=4500);
  await inspectDial(p,'A',2,true);
  await p.locator('#back').click();
  await inspectDial(p,'A',2);
  passed('C3','390×740 下滚后逐帧记录进退，运动中反转 5 次，再操作三组回车和 Esc、切班、轮播和暂停',
    '原 SVG 与双针身份保持，存在平移、缩放、渐显和反向中间帧，返回还原位置，轮播到下一班',
    '表径 '+[before,middle,full,reversing,after].map(s=>s.width.toFixed(1)).join(' → ')+
      ' px，恢复滚动 '+after.scroll+' px，中间帧 '+forward.intermediate+' / '+reverse.intermediate+'，5 次中途反转，轮播 '+Math.round(interval)+' ms，暂停后未再变化',
    'StationClock-V3-motion.mp4、run.json → C3',{frames,forward,reverse,interrupted,chosen,switched,playback,interval});
  await p.finish();
}
async function appearance(){
  const p=await open('appearance',390,844,'reduce');
  await success(p,'A');
  const choose=async (tone,face)=>{
    await p.locator('#appearance').click();
    if(tone.startsWith('#')) {
      await p.locator('#custom').evaluate((e,color)=>{
        e.value=color;e.dispatchEvent(new Event('input',{bubbles:true}));
      },tone);
    } else await p.locator('#'+tone).click();
    await p.locator('#'+face).click();
    await p.locator('#done').click();
    await p.mouse.move(0,0);
    const data=await p.evaluate(()=>{
      const read=selector=>getComputedStyle(document.querySelector(selector));
      return {
        surface:read('body').backgroundColor,image:read('body').backgroundImage,
        primary:read('h1').color,secondary:read('.footnote').color,
        numbers:read('#numerals').display,
        selected:document.querySelector('#legend').textContent,
        overflow:document.documentElement.scrollWidth-innerWidth
      };
    });
    const y=values=>values.map(v=>v/255).reduce((s,x,i)=>s+
      [.2126,.7152,.0722][i]*(x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4)),0);
    const rgb=s=>s.match(/\d+/g).map(Number);
    const actual=rgb(data.surface);
    const expected=(tone==='dark'?'#0c1429':tone==='light'?'#deebff':tone)
      .slice(1).match(/../g).map(x=>parseInt(x,16));
    equal(actual,expected);equal(data.image,'none');equal(data.overflow,0);
    equal(data.numbers==='none',face==='minimal');
    const ratios=[data.primary,data.secondary].map(col=>{
      const ab=[y(actual),y(rgb(col))];
      return (Math.max(...ab)+.05)/(Math.min(...ab)+.05);
    });
    assert(Math.min(...ratios)>=4.5,'Background contrast '+tone+' '+ratios);
    return {tone,face,...data,ratios};
  };
  const cases=[];
  cases.push(await choose('dark','minimal'));
  await snap(p,'dark-home');
  await p.locator('.choose').nth(1).click();
  await snap(p,'dark-detail');
  cases.push(await choose('#ffe4cc','numbers'));
  await snap(p,'custom-detail');
  for(const hex of ['#757575','#777777','#180c48','#ffffff','#248523'])
    cases.push(await choose(hex,'minimal'));
  cases.push(await choose('light','numbers'));
  await inspectDial(p,'A',1,true);
  await p.locator('#back').click();
  await inspectDial(p,'A',1);
  const min=Math.min(...cases.flatMap(c=>c.ratios));
  equal(await p.evaluate(()=>window.audit.events.filter(e=>e.phase==='start').length),1);
  passed('C4','右上角外观切深色、极简，进入详情改自定义色，再恢复浅色、数字',
    '纯色由用户设置，两套刻度可互换，主标题和详情脚注对纯底对比度 ≥4.5，选择保持',
    cases.length+' 组配色及刻度，最低实测对比度 '+min.toFixed(3)+'，无新查询，保留 08:14',
    'dark-home.png、dark-detail.png、custom-detail.png、run.json → C4',cases);
  await p.finish();
}
async function fit(){
  const p=await open('fit',320,568,'reduce');
  await success(p,'A');
  const cases=[];
  const layouts=[[320,568],[360,640],[390,844],[430,932],[600,750],[650,640],[651,640],
    [768,1024],[480,320],[568,320],[650,375],[651,375],[740,360],[844,390],[896,414],
    [932,430],[1024,600],[1139,639],[1280,560],[900,640],[901,640],[1139,900],[1140,820],[1280,820],[1440,900]];
  for(const [width,height] of layouts){
    await p.setViewportSize({width,height});
    const home=await display(p);checkResult(home,'A');
    const visible=await p.evaluate(()=>{
      const bounds=s=>document.querySelector(s).getBoundingClientRect();
      const r=bounds('#face'), setting=bounds('#appearance'), labels=bounds('header p');
      return {left:r.x,right:r.right,top:r.top+scrollY,bottom:r.bottom+scrollY,gap:setting.x-labels.right};
    });
    assert(visible.left>=0 && visible.right<=width && visible.top>=0 && visible.bottom<=height && visible.gap>=0,JSON.stringify(visible));
    await p.locator('.choose').first().click();
    const detail=await inspectDial(p,'A',0,true);
    const positions=await p.evaluate(()=>{
      const box=selector=>{
        const r=document.querySelector(selector).getBoundingClientRect();
        return [r.left,r.top+scrollY,r.right,r.bottom+scrollY];
      };
      return {
        groups:['.detail-top','.journey-label','#departure','.itinerary','.journey-meta','.transport','.footnote'].map(box),
        label:box('.badge.picked rect'),settings:box('#appearance'),scene:box('#scene'),
        route:box('#terminus'),center:box('#face')
      };
    });
    const {groups,label,settings,scene,route,center}=positions;
    for(const [i,[l,t,r,b]] of groups.entries()) {
      assert(l>=0 && t>=0 && r<=width && b<=scene[3] && b<=height,JSON.stringify({width,height,i,positions}));
      if(i)assert(t>=groups[i-1][3],JSON.stringify({width,height,i,positions}));
    }
    for (const [l,t,r,b] of [label,settings]) {
      assert(l>=0 && t>=0 && r<=width && b<=height,JSON.stringify({width,height,positions}));
    }
    assert(scene[3]<=height && await p.evaluate(()=>scrollY===0),JSON.stringify({width,height,positions}));
    assert(label[0]>=settings[2] || label[2]<=settings[0] || label[1]>=settings[3] ||
      label[3]<=settings[1],JSON.stringify({width,height,positions}));
    assert(route[2]<center[0],JSON.stringify({width,height,positions}));
    if(width===844 && height===390) await snap(p,'landscape-detail');
    cases.push({width,height,visible,positions,angleError:detail.maxError});
    await p.locator('#back').click();
  }
  passed('C5','320×568 至 1440×900，含 480×320、844×390 横屏及布局分界点，逐个进入与返回',
    '首页整钟，详情只截钟缘，文字组无重叠，站名和按钮不被截断，页面无横向滚动',
    cases.length+' 组视口，详情单屏可见，边界与间距通过',
    'StationClock-V3-ice.png、StationClock-V3-desktop.png、landscape-detail.png、run.json → C5',cases);
  await p.finish();
}

async function touch() {
  const p=await open('touch',390,844,'no-preference',{isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const support=await p.evaluate(()=>({touches:navigator.maxTouchPoints,dpr:devicePixelRatio,
    width:innerWidth,height:innerHeight}));
  assert(support.touches>0 && support.dpr===2 && support.width===390);
  const loaded=await loading(p,'A');
  const ready=await success(p,'A');delta(loaded,ready);
  await settled(p);await p.waitForTimeout(380);
  await p.screenshot({path:path.join(out,'touch-home.png')});
  await p.locator('.badge').nth(1).tap();
  const selected=await inspectDial(p,'A',1,true);
  await p.screenshot({path:path.join(out,'touch-detail.png')});
  await p.locator('#next').tap();
  await inspectDial(p,'A',2,true);
  await p.locator('#back').tap();
  await inspectDial(p,'A',2);
  await p.locator('[data-stop=B]').tap();await loading(p,'B');
  await success(p,'B');await settled(p);await p.waitForTimeout(390);
  await p.locator('.choose').first().tap();
  const second=await inspectDial(p,'B',0,true);
  await p.locator('#back').tap();
  await inspectDial(p,'B',0);
  passed('C6','移动视口 390×844，DPR 2，触摸模拟，轻触第二枚时间标签、下一班、返回、B 站和首卡',
    '整钟标签和卡片都能直接触摸，先进入 A 第二班，再到第三班，换站后进入 B 首班，返回仍保留选择',
    '触摸顺序 '+[stops.A.trips[1],stops.A.trips[2],stops.B.trips[0]].map(t=>t.time).join(' → ')+
      '，无横向滚动，A 边差 '+delta(loaded,ready)+' px',
    'touch-home.png、touch-detail.png、run.json → C6',{support,selected,second});
  await p.finish();
}

const families=['ice','night','cream','dusk'];
const panel=async (p,actions)=>{
  await p.locator('#appearance').click();
  await p.waitForSelector('dialog[open]');
  for(const key of actions)await p.locator(key).click();
  await p.locator('#done').click();
  await p.mouse.move(0,0);
};
const chooseTheme=(p,id)=>panel(p,['[data-template="'+id+'"]']);
async function themeState(p) {
  return p.evaluate(()=>{
    const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
    const css=s=>getComputedStyle($(s));
    const visible=s=>all(s).filter(n=>getComputedStyle(n).display!=='none');
    const shape=s=>visible(s)[0]?.getAttribute('d')||'bar';
    const box=el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]};
    const [left,top,right,bottom]=box($('#scene'));
    const screens=all($('#scene').classList.contains('focused')?
      '#departure,#terminus,#origin,.journey-meta,.transport,.detail-top,.footnote,#appearance':
      'header,.summary,#board,#appearance,#stops,.controls');
    const outside=screens.filter(el=>{
      const b=box(el);return b[0]<left-1 || b[1]<top-1 || b[2]>right+1 || b[3]>bottom+1;
    }).map(n=>n.tagName+'.'+n.id);
    return {
      theme:document.documentElement.dataset.theme,wall:document.documentElement.dataset.wall,
      dial:document.documentElement.dataset.dial,markings:document.documentElement.dataset.markings,
      casing:visible('#casing>.watch-art').map(el=>el.getAttribute('class')),
      visibleWall:visible('#wallpaper svg>g').map(el=>el.getAttribute('class')),
      paper:css('body').backgroundColor,minute:shape('#pointer path'),hour:shape('#hour path'),
      hourMarks:visible('#index-design>.watch-art').map(n=>n.getAttribute('class')),
      ringRadius:css('.dial').borderTopLeftRadius,buttons:css('.route').borderTopLeftRadius,
      surface:css('.card').backgroundImage,ticks:css('#indices line').strokeWidth,
      numerals:all('#numerals text').map(n=>n.textContent),outside,
      same:!window.parts || window.parts.every(n=>n===document.getElementById(n.id)),
      starts:window.audit.events.filter(e=>e.phase==='start').length,
      shift:document.documentElement.scrollWidth-innerWidth,
      running:document.getAnimations().filter(a=>a.playState==='running').length,
      appearanceRequest:$('#sets button[aria-pressed=true]')?.dataset.template
    };
  });
}
function checkCombination(d,theme,wall,dial) {
  equal([d.theme,d.wall,d.dial],[theme,wall,dial]);
  equal(d.visibleWall,wall==='ice'?[]:['wall-'+wall]);
  equal(d.casing,['watch-art '+dial]);equal(d.outside,[]);
  equal(d.numerals[0],dial==='cream'?'XII':'12');
  equal(d.hourMarks,dial==='ice'?[]:['watch-art '+dial]);
  equal(d.same,true);equal(d.shift,0);equal(d.running,0);
}
async function templates(){
  const p=await open('templates',390,844,'reduce');
  await success(p,'A');
  await select(p,'speed','fast');
  const shapes=[],cases=[];
  for(const family of families) {
    const prior=await themeState(p);
    await chooseTheme(p,family);
    const actual=await themeState(p);
    checkCombination(actual,family,family,family);
    equal(actual.appearanceRequest,family);equal(actual.starts,prior.starts);
    shapes.push(actual);
    for(const [width,height,id] of [[320,650,'C'],[390,844,'A'],[768,900,'B'],[1280,820,'C']]) {
      await p.setViewportSize({width,height});
      await clickStop(p,id);const before=await loading(p,id);
      const after=await success(p,id);const difference=delta(before,after);
      await inspectDial(p,id,0);
      const details=[];
      await p.evaluate(()=>{window.parts=['face','scale','pointer','hour','hands'].map(id=>document.getElementById(id));});
      for(let i=0;i<stops[id].trips.length;i++){
        await p.locator('.choose').nth(i).click();
        const picked=await inspectDial(p,id,i,true);
        const observed=await themeState(p);
        checkCombination(observed,family,family,family);
        await p.locator('#back').click();
        const home=await inspectDial(p,id,i);
        details.push({i,angles:picked.expectedAngles[i],maxError:Math.max(picked.maxError,home.maxError),
          minute:picked.reading.minute,hour:picked.reading.hour,departure:picked.reading.detailData[1]});
      }
      await p.evaluate(()=>{window.parts=null;});
      cases.push({family,width,height,id,difference,details,boxes:[before.boxes,after.boxes]});
    }
  }
  for(const field of ['casing','minute','hour','hourMarks','buttons','paper','ticks']){
    equal(new Set(shapes.map(s=>JSON.stringify(s[field]))).size,4,'Not four visible variants for '+field);
  }
  const all=cases.flatMap(c=>c.details);
  passed('T1','四套主题分别选用，320、390、768、1280 宽查询 C、A、B、C，逐卡进入和返回',
    '四种表圈、刻度、指针轮廓、控件及背景有别，覆盖每班时间，边差 ≤2 px，角差 ≤0.25°',
    cases.length+' 组布局，'+all.length+' 次双层核对，最大角差 '+Math.max(...all.map(d=>d.maxError)).toFixed(5)+
      '°，最大边差 '+Math.max(...cases.map(c=>c.difference))+' px',
    'StationClock-V3-themes.png、run.json → T1',{shapes,cases});
  await p.finish();
}
async function mix(){
  const p=await open('mix',390,844,'reduce');
  await success(p,'A');
  await p.locator('.choose').nth(1).click();
  await p.evaluate(()=>{window.parts=['face','scale','pointer','hour','hands'].map(id=>document.getElementById(id));});
  await chooseTheme(p,'cream');
  const combos=[];
  for(const wall of families)for(const dial of families){
    await panel(p,['[data-paper="'+wall+'"]','[data-model="'+dial+'"]']);
    const got=await themeState(p);
    checkCombination(got,'cream',wall,dial);
    equal(got.starts,1);
    const read=await inspectDial(p,'A',1,true);
    combos.push({wall,dial,got,clock:[read.reading.hour,read.reading.minute],error:read.maxError});
  }
  await p.locator('#appearance').click();
  await snap(p,'settings');
  await p.locator('#reset').click();await p.locator('#done').click();
  const reset=await themeState(p);checkCombination(reset,'ice','ice','ice');
  equal(reset.starts,1);await inspectDial(p,'A',1,true);
  await p.locator('#back').click();await inspectDial(p,'A',1);
  await select(p,'speed','slow');await p.locator('#reload').click();await loading(p,'A');
  await chooseTheme(p,'night');
  await loading(p,'A');
  equal(await p.evaluate(()=>window.audit.events.filter(e=>e.phase==='start').length),2);
  await success(p,'A');await inspectDial(p,'A',0);
  passed('T2','A 第二班详情混搭 4×4 背景与表盘，重置，慢档加载中再套用机械主题',
    '16 组独立搭配均不改变时间，不重建钟或发起查询，重置还原冰川，加载期间不显示班次',
    combos.length+' 组，保留 08:14，主题与重置额外发起 0 次请求，加载期切换通过',
    'settings.png、run.json → T2',{combos,reset});
  await p.finish();
}

async function canvasInfo(p) {
  return p.evaluate(()=>{
    const canvas=dest=>{
      const el=document.getElementById(dest+'-picture');
      const {width,height}=el;
      const visible=el.checkVisibility({opacityProperty:true,visibilityProperty:true});
      const input=document.getElementById('file-'+dest);
      let sample=[];
      if(width && height) {
        const ctx=el.getContext('2d');
        for(let i=1;i<6;i++)sample.push([...ctx.getImageData(width*i/6,height*i/6,1,1).data]);
      }
      return {width,height,visible,sample,files:input.files.length};
    };
    return {wall:canvas('wall'),watch:canvas('watch'),
      starts:window.audit.events.filter(e=>e.phase==='start').length,
      kept:!window.parts || window.parts.every(n=>n===document.getElementById(n.id)),
      overflow:document.documentElement.scrollWidth-innerWidth,
      fileRefs:[...document.querySelectorAll('[src],[href]')].filter(el=>
        (el.getAttribute('src')||el.getAttribute('href')||'').startsWith('blob:')).length};
  });
}
async function loadLocal(p,dest,src,valid) {
  await p.evaluate(()=>{
    window.fileChanged=false;
    const el=document.getElementById('feedback');
    const m=new MutationObserver(()=>{
      if(!el.textContent.startsWith('正在')){window.fileChanged=true;m.disconnect();}
    });
    m.observe(el,{childList:true,characterData:true,subtree:true});
  });
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#choose-'+dest).click()]);
  await chooser.setFiles(src);
  await p.waitForFunction(()=>window.fileChanged);
  const msg=await p.locator('#feedback').innerText();
  equal((await p.locator('#feedback').getAttribute('class')||'').includes('problem'),!valid,msg);
  const info=await canvasInfo(p);
  equal(info.starts,1);equal(info.kept,true);equal(info.overflow,0);equal(info.fileRefs,0);
  equal(info[dest].files,0);
  if(valid){
    const item=info[dest],limit=dest==='wall'?1600:960;
    assert(item.visible && item.width>0 && item.height>0 && Math.max(item.width,item.height)<=limit,msg);
  } else assert(msg.length>5 && !msg.includes(src.name));
  return {dest,name:src.name,msg,info};
}
function luminance(rgb){
  return rgb.slice(0,3).map(x=>x/255).reduce((sum,v,i)=>sum+
    [.2126,.7152,.0722][i]*(v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)),0);
}
function contrast(a,b) {
  const la=luminance(a),lb=luminance(b);
  return (Math.max(la,lb)+.05)/(Math.min(la,lb)+.05);
}
async function photoContrast(p){
  const data=await p.evaluate(()=>{
    const css=s=>getComputedStyle(document.querySelector(s));
    const rgb=s=>s.match(/[\d.]+/g).map(Number);
    const veil=getComputedStyle(document.querySelector('#wallpaper'),'::after');
    return {overlay:rgb(veil.backgroundColor),heads:['h1','.footnote','#departure','.tip','#status'].map(s=>rgb(css(s).color)),
      labels:[...document.querySelectorAll('.badge')].map(g=>[
        rgb(getComputedStyle(g.querySelector('rect')).fill),rgb(getComputedStyle(g.querySelector('text')).fill)]),
      radius:document.querySelector('.inlay-veil').r.baseVal.value,
      dialVeil:Number(css('.inlay-veil').fillOpacity),visible:css('#watch-inlay').display!=='none'};
  });
  const [r,g,b,alpha]=data.overlay;
  assert(alpha>=.69 && data.dialVeil>=.65 && data.visible && data.radius<=107);
  const darkest=[r*alpha,g*alpha,b*alpha];
  const ratios=[...data.heads.map(color=>contrast(color,darkest)),...data.labels.map(([a,b])=>contrast(a,b))];
  assert(Math.min(...ratios)>=4.5,JSON.stringify({data,ratios}));
  return {data,ratios};
}
async function pictures() {
  const p=await open('images',390,844,'reduce');
  await success(p,'A');
  const pictures=await require('./art.cjs')(p);
  const real=(type)=>({name:'harbor.'+type,mimeType:'image/'+type,buffer:Buffer.from(pictures[type],'base64')});
  const fixture={name:'synthetic-harbor.png',mimeType:'image/png',buffer:fs.readFileSync(path.join(root,'examples/synthetic-harbor.png'))};
  await p.evaluate(()=>{window.parts=['face','scale','pointer','hour','hands'].map(id=>document.getElementById(id));});
  await p.locator('#appearance').click();
  const valid=[];
  for(const type of ['jpeg','webp','png']){
    const check=await loadLocal(p,'wall',type==='png'?fixture:real(type),true);
    const image=check.info.wall;
    equal([image.width,image.height],[1600,1280]);
    assert(new Set(image.sample.map(pixel=>pixel.join(','))).size>=3);valid.push(check);
  }
  const watch=await loadLocal(p,'watch',real('webp'),true);
  equal([watch.info.watch.width,watch.info.watch.height],[960,768]);
  await p.locator('#done').click();
  await inspectDial(p,'A',0);
  const contrastChecks=[];
  for(const id of families) {
    await panel(p,['[data-model="'+id+'"]']);
    const after=await canvasInfo(p);
    equal(after.watch,watch.info.watch);equal(after.wall,watch.info.wall);
    contrastChecks.push({id,...await photoContrast(p)});
    await inspectDial(p,'A',0);
  }
  await panel(p,['[data-model="ice"]']);
  await p.locator('.choose').nth(1).click();
  await inspectDial(p,'A',1,true);
  await p.locator('#appearance').click();
  await loadLocal(p,'watch',fixture,true);await loadLocal(p,'wall',real('jpeg'),true);
  await p.locator('#done').click();
  await inspectDial(p,'A',1,true);
  const after=await canvasInfo(p);
  equal(after.starts,1);equal(after.kept,true);
  await snap(p,'picture-detail');
  passed('T3','打开真实文件选择器，分别选本题 JPEG、WebP、PNG，切 4 种表盘，详情中再换两张图片',
    '长边实际缩至 1600 / 960，画布有像素，清空文件选择，页面图与表盘图独立，留在 08:14，不重发请求',
    '三种格式均可用，页面 1600×1280，表盘 960×768，原 SVG 与班次保留',
    'StationClock-V3-picture.png、picture-detail.png、run.json → T3',{valid,watch,after});
  const ratio=Math.min(...contrastChecks.flatMap(c=>c.ratios));
  passed('T4','用最暗源像素计算页面浅色遮罩底线，复核图层、时标底色与文字颜色，切四表盘',
    '主、副文字和时标文字对比均 ≥4.5∶1，表内图片只在半径 107 以内且位于刻度及指针下层',
    '对比度下界 '+ratio.toFixed(3)+'，四表盘均保留遮罩和正确角度',
    'run.json → T4、StationClock-V3-picture.png',contrastChecks);
  await p.locator('#appearance').click();
  const header=Buffer.from(fixture.buffer.subarray(0,33));
  const large=Buffer.from(header);large.writeUInt32BE(9000,16);
  const many=Buffer.from(header);many.writeUInt32BE(6000,16);many.writeUInt32BE(5000,20);
  const fake=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>');
  const bad=[
    ['vector.svg','image/svg+xml',fake],['plain.exe','application/octet-stream',Buffer.from('invalid data')],
    ['mismatch.png','image/png',fake],['wrong.jpg','image/png',fixture.buffer],['empty.webp','image/webp',Buffer.alloc(0)],
    ['huge.png','image/png',Buffer.alloc(8*1024*1024+1)],['wide.png','image/png',large],
    ['pixels.png','image/png',many],['broken.png','image/png',header]
  ];
  const rejected=[];
  for(const [i,[name,mimeType,buffer]] of bad.entries()) {
    const got=await loadLocal(p,i%2?'watch':'wall',{name,mimeType,buffer},false);
    equal(got.info.wall,after.wall);equal(got.info.watch,after.watch);
    rejected.push({name,message:got.msg});
    if(i===bad.length-1) await snap(p,'invalid-image');
  }
  assert(rejected.at(-1).message.includes('解析'));
  await p.locator('#remove-wall').click();
  const one=await canvasInfo(p);equal(one.watch,after.watch);equal(one.wall.width,0);
  await p.locator('#remove-watch').click();
  const cleared=await canvasInfo(p);
  equal(cleared.watch.width,0);equal(cleared.wall.width,0);
  await loadLocal(p,'wall',fixture,true);
  await loadLocal(p,'watch',real('jpeg'),true);
  await p.locator('#reset').click();
  const reset=await canvasInfo(p);
  equal(reset.watch.width,0);equal(reset.wall.width,0);
  // Reset in the same task that started a valid asynchronous image read.
  // A late completion must not put discarded pixels back on the page.
  await p.evaluate(async base64=>{
    const bytes=Uint8Array.from(atob(base64),v=>v.charCodeAt(0));
    const file=new File([bytes],'late.png',{type:'image/png'});
    const transfer=new DataTransfer();transfer.items.add(file);
    for(const dest of ['wall','watch']){
      const input=document.querySelector('#file-'+dest);
      input.files=transfer.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    document.querySelector('#reset').click();
    await file.arrayBuffer();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  },pictures.png);
  const duringRead=await canvasInfo(p);
  equal(duringRead.watch.width,0);equal(duringRead.wall.width,0);
  await p.locator('#done').click();await inspectDial(p,'A',1,true);
  passed('T5','分别送入 SVG、非图片、伪装扩展、MIME 不一致、空文件、超限和损坏图片，再单独移除及全部重置',
    '所有异常均有可读提示，旧图像素及班次不被替换，清除及重置后对应画布尺寸归零',
    rejected.length+' 个反例通过，原图保留，单独移除、重置和读取中取消有效',
    'invalid-image.png、run.json → T5',{rejected,one,cleared,reset,duringRead});
  await p.locator('#appearance').click();await loadLocal(p,'wall',fixture,true);
  await loadLocal(p,'watch',real('webp'),true);await p.locator('#done').click();
  const storage=await p.context().storageState({indexedDB:true});
  equal(storage.cookies,[]);equal(storage.origins,[]);
  await p.reload();await loading(p,'A');
  const fresh=await canvasInfo(p);
  equal(fresh.wall.width,0);equal(fresh.watch.width,0);
  await success(p,'A');
  const files=log.pages.images.files;
  assert(files.every(file=>['index.html','style.css','themes.css','themes.js','schedule.js','app.js','dial.js','bus.svg'].includes(file)));
  passed('T6','换图后检查浏览器存储及资源请求，重新加载本地入口',
    '无页面外资源、Cookie 或持久化图片，重载清空图片，只读本地运行文件',
    '0 个外部请求、0 项站点存储，重载后两张画布宽度均为 0',
    'run.json → T6、pages.images',{storage,fresh,files});
  await p.finish();
}

async function optics(){
  const p=await open('optics',1280,900);
  const gear=async()=>p.evaluate(()=>({
    scan:getComputedStyle(document.querySelector('#scan')).transform,
    route:getComputedStyle(document.querySelector('.travel')).strokeDashoffset,
    halo:getComputedStyle(document.querySelector('#stops [aria-pressed=true] b'),'::before').opacity
  }));
  await loading(p,'A');
  const initial=await gear();
  await p.waitForTimeout(270);
  const moving=await gear();
  assert(initial.scan!==moving.scan && initial.route!==moving.route && initial.halo!==moving.halo);
  await success(p,'A');
  await p.waitForTimeout(530);
  const lens=await p.locator('.card').first().evaluate(el=>({
    backdrop:getComputedStyle(el).backdropFilter,
    surface:getComputedStyle(el).backgroundImage,
    map:document.querySelector('#edgeMap').getAttribute('href').startsWith('data:image/png')
  }));
  assert(lens.map && lens.backdrop.includes('refraction') && lens.surface.includes('rgba'));
  // Toggle only the shared displacement filter, applied to both bevel and backdrop.
  const area=await p.locator('#list').boundingBox();
  const a=await p.locator('#list').screenshot();
  await p.locator('feDisplacementMap').evaluate(node=>node.setAttribute('scale','0'));
  await p.waitForTimeout(180);
  const b=await p.locator('#list').screenshot();
  const changed=await pixels(p,a,b,[0,0,area.width,area.height]);
  assert(changed>100,'No visible optical displacement: '+changed);
  passed('V5','普通模式取样轨道、光环、加载弧。仅在测试副本关掉卡片折射，比较列表',
    '三者均运动，半透明背景存在，折射影响超过 100 个像素',
    '三种动效已观测，移除位移后列表变化 '+changed+' 像素',
    'run.json → V5、StationClock-V3-motion.mp4',{initial,moving,lens,changed});
  await p.finish();
}

async function desktop() {
  const p=await open('desktop',1280,900);
  const before=await loading(p,'A');
  equal(await p.locator('#speed').inputValue(),'medium');
  equal(await p.locator('#scenario').inputValue(),'normal');
  equal(await p.locator('header img').evaluate(img=>img.naturalWidth>0),true);
  const after=await success(p,'A');
  const ms=await duration(p,'medium');
  await p.waitForTimeout(460);
  await snap(p,'desktop-result');
  passed('F1','1280×900 离线首开','A 正常，默认 1400 ms，'+times(stops.A.trips),
    after.station+'，'+times(after.rows)+'，'+Math.round(ms)+' ms','desktop-result.png',{before,after,ms});

  await select(p,'speed','slow');
  await p.locator('#reload').click();
  const skeleton=await loading(p,'A');
  await p.waitForTimeout(375);
  const s1=await shape(p);
  await p.waitForTimeout(140);
  const s2=await shape(p);
  const img1=await snap(p,'desktop-loading');
  await p.waitForTimeout(310);
  const img2=await snap(p,'desktop-loading-2');
  const changed=await pixels(p,img1,img2,skeleton.boxes[0]);
  equal(s1.animation,'sweep');equal(s1.period,'1.4s');equal(s1.reduced,false);
  assert(s1.running>0 && s2.tx>s1.tx && changed>100);
  const done=await success(p,'A');
  await p.waitForTimeout(460);
  await snap(p,'desktop-slow-result');
  const slowMs=await duration(p,'slow');
  equal(await p.locator('.shine').count(),0);
  passed('V1','慢档刷新 A，截取等待中两帧','SVG 四占位与线框一致，渐变左向右，周期 1.4 s，完毕移除',
    '首卡位移 '+Math.round(s2.tx-s1.tx)+' px，变化 '+changed+' 像素，已移除',
    'desktop-loading.png、desktop-loading-2.png',{s1,s2,changed});
  passed('Q1','比较 A 加载前后同序卡片','680×92，最大边差 ≤2 px，无横向溢出',
    '最大边差 '+Math.max(delta(before,after),delta(skeleton,done))+' px，溢出 0 px',
    'desktop-loading.png、desktop-slow-result.png',{skeleton,done});
  await select(p,'speed','fast');
  equal((await display(p)).busy,'false');
  await clickStop(p,'B');
  const b0=await loading(p,'B');
  const b=await success(p,'B');
  const fastMs=await duration(p,'fast');
  const started=await p.evaluate(()=>window.audit.events.filter(e=>e.phase==='start').map(e=>e.ms));
  equal(started,[fixture.delayMs.medium,fixture.delayMs.slow,fixture.delayMs.fast]);
  delta(b0,b);
  await p.waitForTimeout(460);
  await snap(p,'desktop-B');
  passed('Q2','切换快档，再点 B，结合前两次 A','快 / 中 / 慢 400 / 1400 / 3600 ms，各允许 −30 至 +300 ms',
    [fastMs,ms,slowMs].map(Math.round).join(' / ')+' ms','run.json → desktop.changes',{fastMs,ms,slowMs,started});
  passed('F2','按输入逐字段比对 B','橘灯街口，2 条，'+times(stops.B.trips),
    b.station+'，'+b.rows.length+' 条，'+times(b.rows),'desktop-B.png',{b0,b});

  await select(p,'scenario','empty');
  await loading(p,'B');await wait(p);
  const empty=await display(p);
  layout(empty,'B');equal(empty.notice,'暂无班次');equal(empty.rows,[]);
  equal(empty.skeletons,0);equal(empty.retry,false);equal(empty.status,'0 个班次');
  equal(empty.handCount,0);equal(empty.marks,[]);equal(empty.needles,0);equal(empty.clockState,'empty');
  await snap(p,'empty');
  passed('F3','B 切空列表','暂无班次，0 条，无重试',empty.notice+'，0 条，无重试','empty.png',empty);
  await select(p,'scenario','failure');
  await loading(p,'B');await wait(p);
  const error=await display(p);
  layout(error,'B');equal(error.notice,'查询失败');equal(error.retry,true);
  equal(error.rows,[]);equal(error.skeletons,0);
  equal(error.handCount,0);equal(error.marks,[]);equal(error.needles,0);equal(error.clockState,'error');
  await snap(p,'failure');
  await p.getByRole('button',{name:'重试'}).press('Enter');
  const retry=await loading(p,'B');
  const recovered=await success(p,'B');
  equal(await p.locator('#scenario').inputValue(),'failure');
  await p.waitForTimeout(460);
  await inspectDial(p,'B',0);
  await snap(p,'retry');
  passed('F4','B 切失败，键盘按 Enter 重试','失败无卡，重试须先回骨架再恢复原站',
    error.notice+' → '+retry.skeletons+' 张骨架 → '+recovered.station+' '+times(recovered.rows),
    'failure.png、retry.png',{error,retry,recovered});
  await p.locator('#reload').click();
  await wait(p);
  equal((await display(p)).notice,'查询失败');
  await select(p,'scenario','normal');
  const reset=await success(p,'B');
  passed('F5','重试成功后刷新，再切正常','刷新重置失败序列，切正常可恢复',
    '再次失败 → '+reset.station+' 正常','run.json → desktop.changes',reset);
  await p.finish();
}

async function mobile() {
  const p=await open('narrow',320,800);
  const start=await loading(p,'A');
  const slots=await shape(p);
  await p.waitForTimeout(400);
  await snap(p,'narrow-loading');
  const result=await success(p,'A');
  await p.waitForTimeout(460);
  await snap(p,'narrow-result');
  passed('Q3','320×800 首开，核对线框与结果','296×92，最大边差 ≤2 px，页面溢出 0',
    '最大边差 '+delta(start,result)+' px，溢出 '+result.overflow+' px','narrow-loading.png、narrow-result.png',
    {slots,start,result});
  await select(p,'speed','fast');
  const cases=[];
  for(const width of [320,360,390,500,501,650,651,768,1139,1140,1440]) {
    await p.setViewportSize({width,height:960});
    await clickStop(p,'C');
    const a=await loading(p,'C');
    const b=await success(p,'C');
    cases.push({width,diff:delta(a,b),a,b});
    if(width===390) {await p.waitForTimeout(460);await snap(p,'mobile-C');}
  }
  passed('F6','依次以 320、360、390、500、501、650、651、768、1139、1140、1440 px 查询 C',
    '星屿花园，4 条，'+times(stops.C.trips)+'，无横溢，最大边差 ≤2 px',
    '11 个宽度均为 '+times(cases[0].b.rows)+'，溢出 0，最大边差 '+Math.max(...cases.map(c=>c.diff))+' px',
    'mobile-C.png、run.json → F6',cases);
  await p.finish();
}

async function motion() {
  const p=await open('reduced',390,844,'reduce');
  await success(p,'A');
  await select(p,'speed','slow');
  await clickStop(p,'A');
  const d=await loading(p,'A');
  const v1=await shape(p);
  const a=await snap(p,'reduced');
  await p.waitForTimeout(420);
  const v2=await shape(p);
  const b=await snap(p,'reduced-2');
  const changed=await pixels(p,a,b,d.boxes[0]);
  for(const v of [v1,v2]) {
    equal(v.reduced,true);equal(v.animation,'none');equal(v.running,0);equal(v.display,'none');
  }
  equal(changed,0);
  const background=await pixels(p,a,b,[0,0,390,844]);
  equal(background,0);
  const idle=await p.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length);
  equal(idle,0);
  await p.emulateMedia({reducedMotion:'no-preference'});
  const resumed=await shape(p);
  equal(resumed.animation,'sweep');equal(resumed.running,1);
  await p.emulateMedia({reducedMotion:'reduce'});
  const stopped=await shape(p);
  equal(stopped.animation,'none');equal(stopped.running,0);
  const result=await success(p,'A');
  delta(d,result);
  const ms=await duration(p,'slow');
  passed('V2','390×844 开启减少动态，慢档查询 A','静态骨架，animation-name 为 none，仍能出结果',
    '动画 '+v2.animation+'，首卡两帧变化 '+changed+' 像素，切回静态后共 '+Math.round(ms)+' ms，成功返回 '+result.rows.length+' 条',
    'reduced.png、reduced-2.png',{v1,v2,changed,d,result,resumed,stopped,ms});
  await p.locator('.choose').nth(2).click();
  const staticDetail=await inspectDial(p,'A',2,true);
  equal(await p.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length),0);
  await p.locator('#back').click();
  const staticDial=await inspectDial(p,'A',2);
  equal(await p.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length),0);
  passed('C2','减少动态模式下观察站序和钟面两帧，选第三班',
    '背景、扫光和过渡全停，指针直接到达 08:31','运行中动画 0，视口帧差 0，指针即时对齐',
    'reduced.png、reduced-2.png、run.json → C2',{background,idle,staticDial,staticDetail});
  await p.finish();
}

async function race() {
  const p=await open('race',1280,900);
  await success(p,'A');
  await select(p,'speed','slow');
  await clickStop(p,'A');
  await loading(p,'A');
  const aId=await p.evaluate(()=>window.audit.events.at(-1).id);
  await p.waitForTimeout(170);
  await select(p,'speed','fast');
  await clickStop(p,'B');
  const b0=await loading(p,'B');
  const fast=await success(p,'B');
  await p.waitForTimeout(520);
  const firstClock=await inspectDial(p,'B');
  const firstImage=await snap(p,'race-B-first');
  // Wait for positive evidence of an actual late provider return, not a fixed pause alone.
  await p.waitForFunction(id=>window.audit.events.some(e=>e.id===id && e.phase==='return'),aId);
  await p.waitForTimeout(180);
  const late=await display(p);
  checkResult(late,'B');equal(late,fast);
  const lastClock=await inspectDial(p,'B');
  equal(firstClock,lastClock);
  const lastImage=await snap(p,'race-after-A');
  const listArea=[...fast.boxes[0].slice(0,2),...fast.boxes.at(-1).slice(2)];
  const listChanges=await pixels(p,firstImage,lastImage,listArea);
  equal(listChanges,0);
  const events=await p.evaluate(id=>window.audit.events.filter(e=>e.id>=id),aId);
  equal(events.map(e=>e.stop+'-'+e.phase),
    ['A-start','A-cancel','B-start','B-return','B-commit','A-return','A-discard']);
  const elapsed=events[5].at-events[4].at;
  assert(elapsed>2000);
  assert(events[5].at-events[0].at>=fixture.delayMs.slow-30);
  assert(events[3].at-events[2].at>=fixture.delayMs.fast-30);
  const changes=await p.evaluate(()=>window.audit.changes);
  equal(changes.at(-1).station,stops.B.name);
  equal(changes.filter(c=>c.at>=events[4].at && !c.busy).length,1);
  assert(changes.at(-1).at<events[5].at);
  passed('F7','A 慢档开始后约 170 ms 改快并点 B，等 A 返回后再取样',
    '取消 A，B 先完成，A 晚到被舍弃，始终保留 B 的 2 条',
    'A 比 B 提交晚 '+Math.round(elapsed)+' ms 返回，已丢弃，仍为 '+late.station+' '+times(late.rows)+'，列表帧差 0，钟面一致',
    'race-B-first.png、race-after-A.png',{events,b0,fast,late,changes,firstClock,lastClock,listArea,listChanges});
  // Also cover a stale error even when the old and new stop identifiers coincide.
  await select(p,'speed','medium');
  await select(p,'scenario','failure');
  const obsolete=await p.evaluate(()=>window.audit.events.at(-1).id);
  await select(p,'speed','fast');
  await select(p,'scenario','normal');
  const first=await success(p,'B');
  await p.waitForFunction(id=>window.audit.events.some(e=>e.id===id && e.phase==='discard'),obsolete);
  const last=await display(p);
  equal(last,first);
  await inspectDial(p,'B');
  passed('F8','B 中档失败尚未返回时切快档正常，等旧错误返回',
    '同站旧错误不能替换新结果','保留 B 的 2 条，无错误提示','run.json → race.events',{first,last});
  await p.finish();
}

(async()=>{
  try {
    equal(fixture.fictional,true);
    equal(fixture.default,{stop:'A',speed:'medium',scenario:'normal'});
    equal(fixture.delayMs,{fast:400,medium:1400,slow:3600});
    equal(fixture.responses,{normal:['ok'],empty:['empty'],failure:['error','ok']});
    const copy = input('schedule.js').split('const schedule = ')[1].trim().slice(0,-1);
    equal(JSON.parse(copy),fixture);
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH || undefined});
    log.browser=browser.version();
    await readWireframe();
    await desktop();
    await mobile();
    await motion();
    await race();
    await keyboard();
    await clocks();
    await optics();
    await continuity();
    await appearance();
    await fit();
    await touch();
    await templates();
    await mix();
    await pictures();
    equal(failures,[]);
    const frames=Object.values(log.pages).reduce((sum,info)=>sum+info.samples,0);
    passed('F9','观察上述全部等待帧与列表变更，核查离线请求和控制台',
      '无等待期班次、无外部请求或页面错误，数据副本与输入一致',
      frames+' 个加载帧，泄漏 0，外部请求 0，错误 0，副本一致','run.json → pages、sha256');
  } catch(e) {
    log.errors.push(String(e.stack),...failures);
    console.error(e,...failures);process.exitCode=1;
  } finally {
    await browser?.close();
    report();
  }
})();
