'use strict';
// Record actual Chrome composited frames. The presentation timestamps come from Chrome.
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const out=path.join(root,process.argv.includes('--record')?'evidence':'replay');
fs.mkdirSync(out,{recursive:true});
const staging=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'timetable-frames-'));
async function record(){
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--force-device-scale-factor=2']});
  const frames=[];
  try {
    const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,offline:true,locale:'zh-CN'});
    const cdp=await p.context().newCDPSession(p);
    cdp.on('Page.screencastFrame',event=>{
      void cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});
      const file=String(frames.length).padStart(5,'0')+'.jpg';
      const at=event.metadata.timestamp;
      fs.writeFileSync(path.join(staging,file),Buffer.from(event.data,'base64'));
      frames.push({at,file});
    });
    await p.goto(pathToFileURL(path.join(root,'index.html')).href);
    await p.waitForSelector('.trip');
    // Prepare the original sample locally before the recording. Playback uses
    // file input change events, identical to choosing this sample in the picker.
    await p.evaluate(base64=>{
      const bytes=Uint8Array.from(atob(base64),v=>v.charCodeAt(0));
      window.samplePicture=new File([bytes],'synthetic-harbor.png',{type:'image/png'});
    },fs.readFileSync(path.join(root,'examples','synthetic-harbor.png')).toString('base64'));
    await p.mouse.move(0,0);
    await p.evaluate(()=>document.querySelector('#reload').click());
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:91,maxWidth:780,maxHeight:1688,everyNthFrame:1});
    const timings=await p.evaluate(async()=>{
      const $=s=>document.querySelector(s),start=performance.now(),ticks=[];
      const at=async(ms,selector)=>{
        await new Promise(resolve=>setTimeout(resolve,Math.max(0,ms+start-performance.now())));
        if(selector)$(selector).click();
        ticks.push([selector,Math.round(performance.now()-start)]);
      };
      const outfit=async (ms,name)=>{
        await at(ms,'#appearance');await at(ms+290,'[data-template="'+name+'"]');
        await at(ms+640,'#done');
      };
      await at(2250,'.choose');
      await outfit(3500,'night');
      await at(4800,'#next');
      await at(5920,'#back');
      await outfit(7030,'cream');
      await at(8660,'.choose');
      await outfit(9910,'dusk');
      await at(11440,'#back');
      await at(12720,'#appearance');
      await at(12940,'#reset');
      for(const dest of ['wall','watch']){
        const transfer=new DataTransfer(),file=$('#file-'+dest);
        transfer.items.add(window.samplePicture);
        file.files=transfer.files;
        file.dispatchEvent(new Event('change',{bubbles:true}));
      }
      await at(13600);
      while(!$('#wall-picture').width || !$('#watch-picture').width){
        if(performance.now()-start>17800)throw Error('Image preparation timed out');
        await new Promise(resolve=>requestAnimationFrame(resolve));
      }
      const t=performance.now()-start;
      await at(t,'#done');await at(t+1050,'.choose');
      await at(t+2390,'#back');await at(t+3610);
      delete window.samplePicture;
      return ticks;
    });
    console.log(timings);
    await cdp.send('Page.stopScreencast');
  } finally {await b.close();}
  if(frames.length<20)throw Error('Insufficient capture frames');
  const spans=frames.map((frame,i)=>i+1<frames.length?frames[i+1].at-frame.at:.08);
  console.log('frames',frames.length,'seconds',frames.at(-1).at-frames[0].at,'longest interval',Math.max(...spans));
  fs.writeFileSync(path.join(staging,'timeline.txt'),frames.map((f,i)=>
    'file '+f.file+'\nduration '+Math.max(.001,spans[i]).toFixed(6)+'\n').join(''));
  execFileSync('ffmpeg',['-loglevel','error','-y','-f','concat','-safe','1','-i','timeline.txt',
    '-vf','fps=24','-c:v','libx264','-preset','fast','-crf','17','-pix_fmt','yuv420p','-an',
    '-movflags','+faststart',path.join(out,'StationClock-V3-motion.mp4')],{cwd:staging});
  for(const item of frames) fs.unlinkSync(path.join(staging,item.file));
  fs.unlinkSync(path.join(staging,'timeline.txt'));
  fs.rmdirSync(staging);
}
record().catch(err=>{ console.error(err);process.exitCode=1; });
