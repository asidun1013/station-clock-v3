'use strict';
// Appearance is local to this document. It does not read the timetable or call the provider.
(() => {
  const $=s=>document.querySelector(s);
  const root=document.documentElement;
  const NS='http://www.w3.org/2000/svg';
  const skins=[
    {id:'ice',title:'冰川玻璃',dial:'冰晶',wall:'冰蓝',color:'#deebff',accent:'#095ec5',edge:'#ffffff',inside:'#e2efff'},
    {id:'night',title:'暗夜机械',dial:'机械',wall:'夜航',color:'#0c1429',accent:'#99f0e5',edge:'#617688',inside:'#111e2e'},
    {id:'cream',title:'奶油复古',dial:'罗马',wall:'暖纹',color:'#f5e6c7',accent:'#74502e',edge:'#bd9155',inside:'#fff4d5'},
    {id:'dusk',title:'日落珐琅',dial:'珐琅',wall:'晚霞',color:'#ffcfbc',accent:'#9d374b',edge:'#bc6665',inside:'#ffe1be'}
  ];
  const lookup=id=>skins.find(s=>s.id===id);
  const lines=(count,draw)=>Array.from({length:count},(_,i)=>draw(i)).join('');
  const turned=(n,angle,body)=>lines(n,i=>'<g transform="rotate('+(360*i/n+angle)+' 220 220)">'+body(i)+'</g>');
  const gradient=(id,colors)=>'<linearGradient id="'+id+'" x1="0" x2=".8" y1="0" y2="1">'+
    colors.map((c,i)=>'<stop offset="'+(i/(colors.length-1))+'" stop-color="'+c+'"/>').join('')+'</linearGradient>';
  const circle=(r,fill,stroke='none',width=1)=>'<circle cx="220" cy="220" r="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'"/>';
  const ring=(r,stroke,width=1)=>circle(r,'none',stroke,width);
  const polygon=(n,r,angle=0)=>lines(n,i=>{
    const a=(360*i/n+angle-90)*Math.PI/180;
    return (i?'L':'M')+(220+Math.cos(a)*r).toFixed(2)+' '+(220+Math.sin(a)*r).toFixed(2);
  })+'Z';
  const art=(id,s)=>'<g class="watch-art '+id+'">'+s+'</g>';
  $('#face defs').insertAdjacentHTML('beforeend',
    gradient('steel',['#d7e8fa','#5a7086','#112036','#8797a7','#333e52','#122033','#738698'])+
    gradient('brass',['#6b421c','#e9bd6d','#fff0bc','#a06b35','#ffd897','#846032','#fff4b6'])+
    gradient('rouge',['#fffbdc','#f6ada0','#b64459','#f58b75','#8a2d49','#ffd5b2'])+
    gradient('dusk-sky',['#fff1d9','#ffeedb','#ffdabe','#ffba9c'])+
    '<radialGradient id="pearl" cx=".42" cy=".36" r=".67">'+
    '<stop stop-color="#fffdf1"/><stop offset=".82" stop-color="#fff2d3"/><stop offset="1" stop-color="#e0bd76"/></radialGradient>'+
    '<radialGradient id="black-metal" cx=".42" cy=".29" r=".75">'+
    '<stop stop-color="#2c4355"/><stop offset=".8" stop-color="#101b2b"/><stop offset="1" stop-color="#060c18"/></radialGradient>'+
    '<clipPath id="enamel-window"><circle cx="220" cy="220" r="102"/></clipPath>');
  const mechanical=
    '<path d="'+polygon(16,219,11.25)+'" fill="url(#steel)" stroke="#050c16" stroke-width="3"/>'+
    circle(208,'#0b121d','#b9c9de',1.5)+
    turned(120,0,i=>'<path d="M220 13v6" stroke="'+(i%2?'#4e697d':'#a4bdcb')+'" stroke-width="2.3"/>')+
    circle(200,'url(#black-metal)','#060b18',4)+ring(155,'#596e80',1.8)+ring(151,'#0c1a27',4)+
    turned(8,22.5,()=>'<circle cx="220" cy="11" r="5.8" fill="#0b1222" stroke="#bbccd4"/>'+
      '<path d="M217 13l6-4" stroke="#abc3d2" stroke-width="1.7"/>')+
    '<g opacity=".45">'+turned(24,0,()=>'<path d="M220 115l18 21-18 44-18-44Z" fill="#25394c" stroke="#496275" stroke-width="1"/>')+'</g>'+
    circle(74,'#142334','#40586d',1)+ring(68,'#07131f',4)+
    turned(36,0,()=>'<path d="M220 157v4" stroke="#668692" stroke-width="2.3"/>')+
    circle(55,'url(#black-metal)','#334e5c',1.5)+
    '<path d="M143 138A112 112 0 0 1 297 138" stroke="#83e1d3" opacity=".58" fill="none" stroke-width="2"/>'+
    '<path d="M120 393A199 199 0 0 1 55 110" stroke="#7fa4c9" opacity=".35" fill="none" stroke-width="2"/>';
  const vintage=
    circle(218,'url(#brass)','#85582c',2)+ring(213,'#fff0bd',1.5)+ring(209,'#98612e',3)+
    turned(120,0,()=>'<circle cx="220" cy="13" r="2.6" fill="#fff2be" stroke="#b58043" stroke-width="1"/>')+
    circle(202,'url(#pearl)','#b78b47',3)+ring(196,'#ac8546',1)+ring(184,'#ac8546',1)+ring(147,'#c59c59',1)+
    ring(143,'#ddbd79',.8)+ring(102,'#ddba76',1.7)+ring(96,'#d1aa66',.7)+
    '<g stroke="#d8b975" stroke-width="1.3" fill="none" opacity=".76">'+
    turned(24,0,()=>'<path d="M220 220Q198 147 220 124Q242 147 220 220Z"/>')+'</g>'+
    circle(37,'#fbefd0','#c99c56',1)+ring(32,'#d1a96d',1);
  const enamel=
    '<rect x="3" y="3" width="434" height="434" rx="136" fill="url(#rouge)" stroke="#8d3741" stroke-width="3"/>'+
    '<rect x="11" y="11" width="418" height="418" rx="130" fill="#9c3a46" stroke="#fff0ca" stroke-width="2"/>'+
    turned(4,0,()=>'<path d="M44 72Q55 44 83 40Q59 55 44 72Z" fill="#ffbe94"/><circle cx="61" cy="63" r="5" fill="#ffcc9c"/>')+
    circle(205,'url(#dusk-sky)','#ffc8a4',5)+ring(199,'#ae5144',1.3)+ring(152,'#d27665',1)+
    '<g clip-path="url(#enamel-window)"><path d="M103 108h234v228H103Z" fill="#ffcfaa"/>'+
    '<circle cx="241" cy="203" r="63" fill="#fff5cc"/>'+
    '<path d="M108 206Q150 183 190 216T295 207T340 210V345H105Z" fill="#ffae83"/>'+
    '<path d="M105 225Q156 203 220 229T340 214V350H105Z" fill="#e78070"/>'+
    '<path d="M100 252Q160 220 226 261T337 237V350H100Z" fill="#b94759"/>'+
    '<path d="M140 247l46 4M208 264H304M175 278h61M204 292h63" stroke="#ffddb0" stroke-width="2.7" stroke-linecap="round"/></g>'+
    ring(103,'#c97863',2)+ring(105,'#fff9dc',1)+
    '<path d="M47 100Q95 11 202 22" stroke="white" stroke-opacity=".7" stroke-width="4" fill="none"/>';
  $('#casing').insertAdjacentHTML('beforeend',art('night',mechanical)+art('cream',vintage)+art('dusk',enamel));
  $('#index-design').innerHTML=
    art('night',turned(12,0,i=>'<path d="'+(i===0?'M210 25H230L220 47Z':'M215 25H225L223 44H217Z')+
      '" fill="#a2f9eb" stroke="#0a201e" stroke-width="1.5"/>'))+
    art('cream',turned(12,0,()=>'<path d="M220 35l4 7-4 7-4-7Z" fill="#89501f"/>'))+
    art('dusk',turned(12,0,i=>i%3===0?'<path d="M220 23Q236 34 220 47Q204 34 220 23Z" fill="#a64041" stroke="#fff3cf" stroke-width="2"/>':
      '<circle cx="220" cy="32" r="5.8" fill="#cc6351" stroke="#fff3cf" stroke-width="2"/>'));
  $('#hub').insertAdjacentHTML('beforeend',
    art('night',circle(16,'url(#steel)','#071522',2)+circle(10,'#102128','#82dcce',1.5)+
      '<path d="M215 224l10-8" stroke="#b2cbd9" stroke-width="3" stroke-linecap="round"/>')+
    art('cream',circle(15,'url(#brass)','#784722',1.8)+circle(8,'#682d20','#ffe2a3',1.8))+
    art('dusk',circle(16,'url(#rouge)','#fff3dd',2)+circle(9,'#852539','#ffcd9d',2)));

  // Tiles are schematic material samples with no timetable data.
  function miniature(s) {
    if(s.id==='night') return '<path d="'+polygon(12,213,15)+'" fill="#111d2f" stroke="url(#steel)" stroke-width="26"/>'+
      ring(116,'#577b8a',10)+turned(12,0,()=>'<path d="M220 48v55" stroke="#91f3dc" stroke-width="15"/>')+circle(47,'#204450','#b5ede9',7);
    if(s.id==='cream') return circle(210,'#fff3ce','url(#brass)',20)+ring(179,'#955b28',6)+
      turned(12,0,()=>'<path d="M220 60l14 35-14 10-14-10Z" fill="#956238"/>')+ring(86,'#bd8e4f',5)+circle(32,'#a26330');
    if(s.id==='dusk') return '<rect x="6" y="6" width="428" height="428" rx="136" fill="url(#rouge)"/>'+
      circle(187,'#ffdbab','#ffe0c3',7)+circle(101,'#ff966b')+'<path d="M120 230Q165 195 219 232T321 221Q288 370 153 293Z" fill="#bc4052"/>'+
      turned(12,0,()=>'<circle cx="220" cy="68" r="10" fill="#a93547"/>');
    return circle(209,'url(#dome)','#ffffff',16)+ring(181,'#8baad7',6)+
      turned(12,0,()=>'<path d="M220 72v30" stroke="#154995" stroke-width="14" stroke-linecap="round"/>')+
      circle(66,'#a5cdff','#f7fbff',9)+circle(25,'#2f6089');
  }
  function button(where,role,name,skin,fn){
    const button=document.createElement('button');
    button.type='button';
    button.dataset[role]=skin.id;
    const swatch=document.createElement('span');
    swatch.className='sample '+skin.id;
    if(role!=='paper') {
      const v=document.createElementNS(NS,'svg');
      v.setAttribute('viewBox','-6 -6 452 452');
      v.setAttribute('aria-hidden','true');
      v.innerHTML=miniature(skin);
      swatch.append(v);
    }
    button.append(swatch,document.createTextNode(name));
    button.addEventListener('click',()=>fn(skin.id));
    $(where).append(button);
  }
  const feedback=(msg,bad=false)=>{
    $('#feedback').textContent=msg;
    $('#feedback').classList.toggle('problem',bad);
  };
  const pressed=(selector,on)=>$(selector).setAttribute('aria-pressed',String(on));
  const media={wall:{revision:0},watch:{revision:0}};
  const photoOn=target=>$('#'+target+'-picture').width>0;
  function sync() {
    const {theme,wall,dial,markings}=root.dataset;
    const whole=theme===wall && theme===dial && markings==='numbers' && !photoOn('wall') && !photoOn('watch');
    for(const {id} of skins){
      pressed('[data-template="'+id+'"]',whole && theme===id);
      pressed('[data-paper="'+id+'"]',wall===id && !photoOn('wall'));
      pressed('[data-model="'+id+'"]',dial===id);
    }
    for(const id of ['light','dark']) pressed('#'+id,!photoOn('wall') && wall===id);
    for(const id of ['minimal','numbers']) pressed('#'+id,markings===id);
    for(const id of ['wall','watch']){
      const on=photoOn(id);
      root.classList.toggle(id+'-photo',on);
      $('#remove-'+id).hidden=!on;
      $('#choose-'+id).textContent=(on?'更换':'选择')+'本地'+(id==='wall'?'背景':'表盘')+'图';
    }
    root.classList.toggle('custom',wall==='custom' && !photoOn('wall'));
    root.dataset.tone=photoOn('wall')?'light':root.dataset.ink;
  }
  function forget(target){
    media[target].revision++;
    const canvas=$('#'+target+'-picture');
    canvas.width=0;
    canvas.height=0;
    $('#file-'+target).value='';
  }
  function paint(hex,id){
    forget('wall');
    const channels=hex.slice(1).match(/../g).map(byte=>{
      const v=parseInt(byte,16)/255;
      return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
    });
    const y=channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
    root.dataset.ink=y>.179?'light':'dark';
    root.style.setProperty('--paper',hex);
    root.dataset.wall=id;
    sync();
  }
  const roman=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  function face(id){
    root.dataset.dial=id;
    $('#numerals').querySelectorAll('text').forEach((label,i)=>{
      label.textContent=id==='cream'?roman[i]:String(i||12);
    });
    sync();
  }
  function theme(id){
    const skin=lookup(id);
    forget('watch');
    root.dataset.theme=id;
    root.dataset.markings='numbers';
    paint(skin.color,id);
    face(id);
    feedback('已应用「'+skin.title+'」。');
  }
  for(const s of skins){
    button('#sets','template',s.title,s,theme);
    button('#papers','paper',s.wall,s,id=>{
      paint(s.color,id);feedback('已更换为「'+s.wall+'」背景。');
    });
    button('#faces','model',s.dial,s,id=>{
      face(id);feedback('已更换为「'+s.dial+'」表盘。');
    });
  }
  for(const name of ['light','dark']) $('#'+name).addEventListener('click',()=>{
    paint(name==='light'?'#deebff':'#0c1429',name);feedback('已切换纯色背景。');
  });
  const userColor=()=>{paint($('#custom').value,'custom');feedback('已使用自选纯色。');};
  $('#custom').addEventListener('input',userColor);
  $('#custom').addEventListener('change',userColor);
  for(const name of ['numbers','minimal']) $('#'+name).addEventListener('click',()=>{
    root.dataset.markings=name;sync();feedback('已切换刻度，发车时刻不变。');
  });
  $('#reset').addEventListener('click',()=>{
    $('#custom').value='#ffe4cc';
    theme('ice');
    feedback('已恢复冰川玻璃，已清除本页图片。');
    $('.sheet-scroll').scrollTop=0;
  });

  // Parse the raster header before allocating a bitmap. Extension, MIME and
  // signature must agree. Neither a filename nor raw file bytes enter the DOM.
  const invalid='文件内容无效或格式不符，请换一张 JPEG、PNG 或 WebP。';
  const tooBig='图片分辨率过高，请使用长边不超过 8192、总像素不超过 2400 万的图片。';
  function dimensions(bytes,type){
    const b=new Uint8Array(bytes),v=new DataView(bytes);
    const chars=(i,n)=>String.fromCharCode(...b.subarray(i,i+n));
    if(type==='png' && chars(0,8)==='\x89PNG\r\n\x1a\n' && chars(12,4)==='IHDR')
      return [v.getUint32(16),v.getUint32(20)];
    if(type==='jpeg' && b[0]===255 && b[1]===216){
      let p=2;
      while(p+8<b.length && b[p]===255){
        while(b[p]===255) p++;
        const marker=b[p++];
        if(marker===0xda || marker===0xd9) break;
        const size=v.getUint16(p);
        if(size<2 || p+size>b.length) break;
        if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker))
          return [v.getUint16(p+5),v.getUint16(p+3)];
        p+=size;
      }
    }
    if(type==='webp' && chars(0,4)==='RIFF' && chars(8,4)==='WEBP' && v.getUint32(4,true)+8===b.length){
      const tag=chars(12,4);
      if(tag==='VP8X') return [1+(v.getUint32(24,true)&0xffffff),1+b[27]+256*b[28]+65536*b[29]];
      if(tag==='VP8 ') return [v.getUint16(26,true)&0x3fff,v.getUint16(28,true)&0x3fff];
      if(tag==='VP8L' && b[20]===47){
        const packed=v.getUint32(21,true);
        return [1+(packed&0x3fff),1+((packed>>>14)&0x3fff)];
      }
    }
    return [0,0];
  }
  function bounds(w,h) {
    if(!w || !h) throw new Error(invalid);
    if(Math.max(w,h)>8192 || w*h>24000000) throw new Error(tooBig);
  }
  async function picture(file,target) {
    const slot=media[target], ticket=++slot.revision;
    const kind=target==='watch'?'表盘':'背景';
    const busy=()=>ticket!==slot.revision;
    let bitmap;
    try {
      const ext=/\.(png|jpe?g|webp)$/i.exec(file.name)?.[1].toLowerCase().replace('jpg','jpeg');
      if(!ext || file.type && file.type!=='image/'+ext) throw new Error(invalid);
      if(file.size>8*1024*1024) throw new Error('图片超过 8 MiB，请选择较小的文件。');
      if(file.size<24) throw new Error(invalid);
      feedback('正在本地处理'+kind+'图…');
      const bytes=await file.arrayBuffer();
      if(busy()) return;
      bounds(...dimensions(bytes,ext));
      bitmap=await createImageBitmap(new Blob([bytes],{type:'image/'+ext}));
      if(busy()) return;
      bounds(bitmap.width,bitmap.height);
      const cap=target==='watch'?960:1600;
      const ratio=Math.min(1,cap/Math.max(bitmap.width,bitmap.height));
      const stage=document.createElement('canvas');
      stage.width=Math.max(1,Math.round(bitmap.width*ratio));
      stage.height=Math.max(1,Math.round(bitmap.height*ratio));
      const pen=stage.getContext('2d',{alpha:false});
      pen.fillStyle='#eef4fd';pen.fillRect(0,0,stage.width,stage.height);
      pen.imageSmoothingQuality='high';
      pen.drawImage(bitmap,0,0,stage.width,stage.height);
      const targetCanvas=$('#'+target+'-picture');
      targetCanvas.width=stage.width;targetCanvas.height=stage.height;
      targetCanvas.getContext('2d').drawImage(stage,0,0);
      stage.width=0;stage.height=0;
      sync();
      feedback(kind+'图已在本地应用，刷新页面即清除。');
    } catch(error) {
      if(!busy()) feedback([invalid,tooBig].includes(error.message) || error.message.startsWith('图片超过')?
        error.message:'无法解析这张图片，请换一张。原有设置已保留。',true);
    } finally {
      bitmap?.close();
    }
  }
  for(const dest of ['watch','wall']){
    const input=$('#file-'+dest);
    $('#choose-'+dest).addEventListener('click',()=>input.click());
    input.addEventListener('change',()=>{
      const file=input.files[0];
      input.value='';
      if(file) void picture(file,dest);
    });
    $('#remove-'+dest).addEventListener('click',()=>{
      forget(dest);
      sync();
      feedback('本页已移除所选图片。');
      $('#choose-'+dest).focus({preventScroll:true});
    });
  }
  window.addEventListener('pagehide',()=>{
    forget('wall');forget('watch');sync();
    feedback('图片只在本页处理，离开页面即清除。');
  });
  paint('#deebff','ice');
  face('ice');
})();
