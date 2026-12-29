'use strict';
// A hand-authored, synthetic coastal illustration for local picture tests.
// No text, photographs, remote assets, audio or external fonts are used.
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
async function draw(p) {
  return p.evaluate(()=>{
    const c=document.createElement('canvas');
    c.width=1920;c.height=1536;
    const x=c.getContext('2d');
    const linear=(from,to,palette)=>{
      const g=x.createLinearGradient(0,from,0,to);
      palette.forEach((v,i)=>g.addColorStop(i/(palette.length-1),v));
      return g;
    };
    const shape=(d,color)=>{x.fillStyle=color;x.fill(new Path2D(d));};
    const line=(d,color,w)=>{
      x.lineCap='round';x.lineJoin='round';x.lineWidth=w;
      x.strokeStyle=color;x.stroke(new Path2D(d));
    };
    const dot=(cx,cy,r,color)=>{
      x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.fillStyle=color;x.fill();
    };
    x.fillStyle=linear(0,870,['#216cb8','#64bcdd','#ffe7b7']);x.fillRect(0,0,c.width,c.height);
    dot(880,596,252,'#fff0a539');dot(880,596,206,'#fff0a568');dot(880,596,168,'#ffe898');
    for(const [u,v,s] of [[430,421,1],[1150,311,.62],[788,285,.44],[1477,508,1.3],[242,182,.72]]){
      x.save();x.translate(u,v);x.scale(s,s);
      shape('M-186 4Q-150-51-95-36Q-12-152 71-44Q112-63 145-17Q200-26 219 4Z','#fff5dfbb');
      line('M-173 24H72M146 24H194','#fff9eb83',7);x.restore();
    }
    for(const [u,v,s] of [[910,316,.85],[826,373,.57],[1010,273,.44]]){
      x.save();x.translate(u,v);x.scale(s,s);line('M-60-12Q-25-23 0 2Q21-29 54-28','#064769',8);x.restore();
    }
    shape('M0 640L334 394 504 526 640 498 914 667 1000 648 1165 560 1300 596 1705 365 1920 420V917H0Z','#799fbb');
    shape('M0 738L248 638 410 533 570 685 660 618 974 770 1362 623 1440 671 1622 518 1920 610V940H0Z','#477f91');
    x.fillStyle=linear(760,1536,['#54c4c3','#0586a3','#034777']);x.fillRect(0,758,1920,778);
    for(let i=0;i<106;i++){
      const u=960+Math.sin(i*19.32)*890,v=762+((i*109)%705);
      const width=22+((i*47)%140);
      line('M'+u+' '+v+'h'+width,i%2?'#d4fff76b':'#084c8370',2+i%7);
    }
    for(let i=0;i<20;i++){
      const u=815+Math.cos(i*1.31)*60, v=770+i*14;
      line('M'+u+' '+v+'h'+(155-i*5),'#fff4b4af',10-i*.3);
    }
    shape('M0 632Q96 582 210 644T428 698L648 788 702 832H0Z','#215d68');
    shape('M1920 610L1730 540 1490 717 1304 749 1221 701 1088 761 970 812 945 859H1920Z','#174d60');
    shape('M1920 722L1698 642 1550 730 1392 814 1163 785 1017 853 1370 922H1920Z','#0e3758');
    // Signal tower and lighthouse, both on the fictional headland.
    x.save();x.translate(1150,756);
    shape('M-79 0L-41-294 42-294 84 0Z','#fff8e7');
    shape('M5 0L9-288H42L84 0Z','#efd3b2');
    shape('M-69-75L-60-143H64L73-75ZM-53-211L-43-279H43L54-211Z','#df4e3b');
    shape('M-63-284H63V-302H-63ZM-44-304V-374H44V-304Z','#123e5c');
    shape('M-31-315V-360H31V-315Z','#ffdf77');
    shape('M-68-370L0-418 68-370Z','#cf4237');
    line('M0-418V-450M-69-316H69M-69-316V-290M69-316V-290','#153b54',7);
    shape('M-16 0V-35A16 16 0 0 1 16-35V0Z','#103653');x.restore();
    x.save();x.translate(846,1120);
    shape('M-159 0H138L91 49H-116Z','#f8ebca');shape('M-159 0H138L118 20H-145Z','#ce483b');
    line('M0 0V-287','#15385c',7);
    shape('M-12-277Q-111-158-143-24L-12-18Z','#fff7db');
    shape('M12-233L107-45 12-26Z','#ffbd70');
    line('M-155 58H92M-67 76H141','#dff8f4c4',7);
    x.restore();
    shape('M0 985Q236 1179 446 1256T802 1536H0Z','#0f4659');
    shape('M1920 920Q1508 1110 1420 1230T1056 1536H1920Z','#153951');
    for(let i=0;i<28;i++){
      const u=(i%2?562:1390)+Math.sin(i*4.7)*187,v=1357+Math.cos(i*2.2)*106;
      dot(u,v,24+(17*i)%55,['#205d5c','#367667','#133851'][i%3]);
    }
    return Object.fromEntries(['png','jpeg','webp'].map(type=>[type,c.toDataURL('image/'+type,.92).split(',')[1]]));
  });
}
module.exports=draw;
if(require.main===module)(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const p=await b.newPage({offline:true});
    const raw=await draw(p);
    const dest=path.resolve(__dirname,'..',process.argv.includes('--record')?'examples':'replay');
    fs.mkdirSync(dest,{recursive:true});
    fs.writeFileSync(path.join(dest,'synthetic-harbor.png'),Buffer.from(raw.png,'base64'));
  } finally {await b.close();}
})();
