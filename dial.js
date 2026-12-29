'use strict';
// Only successful responses pass rows into this view. The neutral ring has no time source.
const dial = (() => {
  const $ = selector => document.querySelector(selector);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attributes, label) => {
    const el = document.createElementNS(NS,tag);
    for(const [key,value] of Object.entries(attributes)) el.setAttribute(key,value);
    if(label !== undefined) el.textContent=label;
    return el;
  };
  const point = (angle,radius) => {
    const rad = (angle - 90) * Math.PI / 180;
    return [220 + radius * Math.cos(rad),220 + radius * Math.sin(rad)];
  };
  const rotate = a => 'rotate(' + a + ' 220 220)';
  const hands = $('#hands');
  for (let i=0; i<60; i++) {
    const major=i%5===0;
    $('#indices').append(svg('line', {
      x1:220, x2:220, y1:23, y2:major?38:29, transform:rotate(i*6),
      'stroke-linecap':'round', stroke:major?'#183568':'#3e638f',
      'stroke-opacity':major ? .92 : .7, 'stroke-width':major?4.5:2
    }));
    if(major) {
      const [x,y]=point(i*6,124);
      $('#numerals').append(svg('text',{x,y:y+8,'text-anchor':'middle'},i/5||12));
    }
  }

  let rows=[];
  function state(kind) {
    leave();
    rows=[];
    for (const id of ['journey-route','departure','origin','terminus','platform','order']) $('#'+id).textContent='';
    hands.replaceChildren();
    $('#face').dataset.state=kind;
    $('#legend').textContent=({loading:'正在查询',empty:'暂无班次',error:'查询失败'})[kind];
  }

  function show(data) {
    rows=data;
    $('#face').dataset.state='ready';
    const marks=svg('g',{'class':'hour-marks'});
    const needles=svg('g',{'class':'needles'});
    const labels=svg('g',{'class':'badges'});
    rows.forEach(({time},index)=>{
      const [hh,mm]=time.split(':').map(Number);
      const minute=mm*6;
      const dot=svg('g',{'class':'hour-mark color-'+index,transform:rotate((hh%12)*30+mm/2)});
      dot.append(svg('line',{x1:220,y1:-9,x2:220,y2:-1}));
      marks.append(dot);
      const [x,y]=point(minute,174);
      const needle=svg('g',{'class':'minute color-'+index,transform:rotate(minute)});
      needle.append(svg('line',{x1:220,y1:220,x2:220,y2:46}));
      const badge=svg('g',{'class':'badge color-'+index,transform:'translate('+x+' '+y+')'});
      const badgeBody=svg('g',{'class':'upright'});
      badgeBody.append(svg('rect',{x:-39,y:-18,width:78,height:36,rx:18}),
        svg('text',{'text-anchor':'middle',y:7},time),
        svg('rect',{'class':'hit',x:-40,y:-34,width:80,height:68}));
      badge.append(badgeBody);
      badge.addEventListener('click',()=>enter(index));
      needles.append(needle);
      labels.append(badge);
    });
    const short=svg('g',{id:'hour'});
    short.append(svg('rect',{x:214,y:127,width:12,height:105,rx:6,fill:'url(#needle)',stroke:'#fff','stroke-width':1.5}),
      svg('rect',{x:218.5,y:134,width:3,height:53,rx:1.5,fill:'#fff','fill-opacity':.82}));
    const pointer=svg('g',{id:'pointer'});
    pointer.append(svg('line',{x1:220,y1:220,x2:220,y2:46}));
    // Sculpted silhouettes share the same tip, pivot and transforms as the core hands.
    for(const [group,shapes] of [[pointer,{
      night:'M220 46 225 68 225 189 229 224 220 245 211 224 215 189 215 68Z',
      cream:'M220 46Q230 70 222 88L222 205 225 242 220 262 215 242 218 205 218 88Q210 70 220 46Z',
      dusk:'M220 46 227 71 223 121 223 217 229 237 220 247 211 237 217 217 217 121 213 71Z'
    }],[short,{
      night:'M220 127 232 146 229 207 235 223 220 239 205 223 211 207 208 146Z',
      cream:'M220 127 223 140C240 149 237 170 224 174L224 205 226 226 220 237 214 226 216 205 216 174C203 170 200 149 217 140Z',
      dusk:'M220 127Q243 155 230 189L224 211 230 229 220 243 210 229 216 211 210 189Q197 155 220 127Z'
    }]]) {
      for(const [name,d] of Object.entries(shapes)) group.insertBefore(svg('path',{d,'class':'watch-art '+name}),group.firstChild);
    }
    short.append(svg('circle',{cx:220,cy:157,r:7.2,'class':'watch-art cream',fill:'#f9edd2',stroke:'#8b633f','stroke-width':1.5}));
    pointer.append(svg('path',{d:'M220 66V184','class':'watch-art night',stroke:'#f5ffff','stroke-width':2}));
    pointer.append(svg('path',{d:'M220 58V188','class':'watch-art dusk',stroke:'#ffedc5','stroke-width':2}));
    hands.replaceChildren(marks,needles,pointer,short,labels);
    select(0);
  }

  function select(index) {
    if (!rows[index]) return;
    const row=rows[index];
    const [hours,minutes]=row.time.split(':').map(Number);
    const pointer=$('#pointer');
    const angle=minutes*6;
    const old=Number(pointer.dataset.angle ?? angle);
    const nearest=angle+Math.round((old-angle)/360)*360;
    pointer.dataset.angle=String(nearest);
    pointer.setAttribute('class','color-'+index);
    pointer.style.transform='rotate('+nearest+'deg)';
    $('#hour').style.transform='rotate('+((hours%12)*30+minutes/2)+'deg)';
    for(const selector of ['.minute','.badge','.trip','.hour-mark']) {
      document.querySelectorAll(selector).forEach((el,i)=>{
        el.classList.toggle('picked',i===index);
        if(selector==='.trip') el.querySelector('button').setAttribute('aria-pressed',String(i===index));
      });
    }
    $('#legend').textContent=row.route+' · '+row.time;
  }

  // A rounded rectangle's inward normal bends the pixels near its bevel.
  // Only the displacement texture is rasterized. The UI and its background remain live.
  const map=document.createElement('canvas');
  let previousWidth=0;
  function bevel(width) {
    if(width===previousWidth || width<1) return;
    previousWidth=width;
    map.width=width;
    map.height=92;
    const context=map.getContext('2d');
    const image=context.createImageData(width,92);
    for(let y=0;y<92;y++) {
      for(let x=0;x<width;x++) {
        const dx=x-Math.max(24,Math.min(width-25,x));
        const dy=y-Math.max(24,Math.min(67,y));
        const r=Math.hypot(dx,dy);
        const amount=r>10?Math.sin((r-10)/14*Math.PI*.82)*112/r:0;
        const offset=(y*width+x)*4;
        image.data[offset]=128-dx*amount;
        image.data[offset+1]=128-dy*amount;
        image.data[offset+3]=255;
      }
    }
    context.putImageData(image,0,0);
    $('#edgeMap').setAttribute('href',map.toDataURL());
  }
  const observer=new ResizeObserver(entries=>bevel(Math.round(entries[0].contentRect.width)));
  observer.observe($('#list'));

  // A single mounted SVG is shared by the list and the focused trip.
  // Apply the same rigid turn to the scale and hands. Text counter-rotates for reading.
  const scene=$('#scene'), detail=$('#detail'), mount=$('.mount');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let selected=0, timer=null, savedScroll=0;
  const inDetail=()=>scene.classList.contains('focused');

  function position() {
    if(!inDetail() || !rows[selected]) return;
    const a=mount.getBoundingClientRect(), s=scene.getBoundingClientRect();
    const w=s.width, h=s.height;
    const compact=matchMedia('(min-width:480px) and (max-height:639px) and (orientation:landscape)').matches;
    const radius=compact ? Math.min(.455*w,.459*h) : w<=650 ? Math.min(.557*w,.348*h) : Math.min(.49*w,.459*h);
    const goalX=w*(compact ? .918 : w<651 ? .925 : .904);
    const goalY=h*(compact ? .50 : w<651 ? .458 : .488);
    const [hour,min]=rows[selected].time.split(':').map(Number);
    const hourAngle=30*(hour%12)+min/2;
    const delta=((6*min-hourAngle+540)%360)-180;
    // Centre the shorter angular sector on the visible left of the dial.
    const turn=270-hourAngle-delta/2;
    const style=scene.style;
    $('#numerals').querySelectorAll('text').forEach((node,i)=>{
      const [x]=point(30*i+turn,124);
      node.classList.toggle('off-edge',goalX+(x-220+15)*radius/220>w);
    });
    style.setProperty('--shift-x',goalX+s.left-a.left-a.width/2+'px');
    style.setProperty('--shift-y',goalY+s.top-a.top-a.height/2+'px');
    style.setProperty('--zoom',String(2*radius/a.width));
    style.setProperty('--turn',turn+'deg');
  }

  function renderTrip() {
    const row=rows[selected];
    const index=selected;
    select(index);
    const journey=$('#journey');
    journey.className='color-'+index;
    $('#journey-route').textContent=row.route;
    $('#departure').textContent=row.time;
    $('#origin').textContent=$('#name').textContent;
    $('#terminus').textContent=row.to;
    $('#platform').textContent=row.bay+' 号站台';
    $('#order').textContent='第 '+(index+1)+' / '+rows.length+' 班';
    position();
  }

  function enter(index) {
    if(!rows[index] || inDetail()) return;
    savedScroll=window.scrollY;
    // Preserve the first frame even when entering from the bottom of a long list.
    scene.style.setProperty('--offset-y',-savedScroll+'px');
    scene.classList.add('focused');
    detail.inert=false;
    $('main').inert=true;
    window.scrollTo(0,0);
    selected=index;
    renderTrip();
    $('#back').focus({preventScroll:true});
  }

  function pause(){
    clearInterval(timer);
    timer=null;
    $('#play').textContent='自动轮播';
    $('#play').setAttribute('aria-pressed','false');
  }
  function step(direction) {
    if(!inDetail() || !rows.length) return;
    selected=(selected+direction+rows.length)%rows.length;
    renderTrip();
  }
  function leave() {
    if(!inDetail()) return;
    pause();
    scene.classList.remove('focused');
    scene.style.removeProperty('--offset-y');
    detail.inert=true;
    $('main').inert=false;
    window.scrollTo(0,savedScroll);
    document.querySelectorAll('.choose')[selected]?.focus({preventScroll:true});
  }
  $('#back').addEventListener('click',leave);
  $('#previous').addEventListener('click',()=>{pause();step(-1);});
  $('#next').addEventListener('click',()=>{pause();step(1);});
  $('#play').addEventListener('click',()=>{
    if(timer!==null) return pause();
    timer=setInterval(()=>step(1),4200);
    $('#play').textContent='暂停轮播';
    $('#play').setAttribute('aria-pressed','true');
  });
  document.addEventListener('keydown',event=>{
    if(!inDetail() || $('#themes').open) return;
    if(event.key==='Escape') leave();
    if(event.key==='ArrowRight' || event.key==='ArrowLeft') {
      pause();
      step(event.key==='ArrowRight'?1:-1);
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden) pause();});
  window.addEventListener('resize',position);
  reduce.addEventListener('change',pause);

  $('#appearance').addEventListener('click',()=>{
    pause();
    $('#themes').showModal();
    $('.sheet-scroll').scrollTop=0;
  });
  return {state,show,enter};
})();
