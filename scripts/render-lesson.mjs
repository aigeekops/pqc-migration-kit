import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const fontPaths = [
  process.env.PQC_CJK_FONT, '/System/Library/Fonts/Hiragino Sans GB.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  'C:/Windows/Fonts/msyh.ttc'
].filter(Boolean);
const fontPath = fontPaths.find(path => existsSync(path));
if (!fontPath) throw new Error('Set PQC_CJK_FONT to an installed Chinese font file.');
GlobalFonts.registerFromPath(fontPath,'Hiragino Sans GB');
const {drawLesson,colors}=await import(pathToFileURL(join(root,'web','lesson-drawing.mjs')));
const {lessons,captionFor,secondsPerStep}=await import(pathToFileURL(join(root,'web','lesson-content.mjs')));
const width=1280, height=720, fps=24;
const total=12*secondsPerStep*fps;
const media=join(root,'web','media');
mkdirSync(media,{recursive:true});
const destination=join(media,'four-crypto-checks.mp4');
const temporary=join(media,'.four-crypto-checks.rendering.mp4');
const out=spawn('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',width+'x'+height,'-r',String(fps),'-i','-','-an','-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',temporary],{stdio:['pipe','ignore','inherit']});
const done=once(out,'exit');
const canvas=createCanvas(width,height), c=canvas.getContext('2d');
const base=createCanvas(width,height), back=base.getContext('2d');
const art=createCanvas(960,330);
const margin=68;
function text(ctx,content,x,y,size,color,bold=false) {
  ctx.font=(bold?'700 ':'400 ')+size+'px "Hiragino Sans GB", sans-serif';
  ctx.fillStyle=color;ctx.textBaseline='middle';ctx.textAlign='left';ctx.fillText(content,x,y);
}
function paintBackground(){
  back.fillStyle='#101a2d';back.fillRect(0,0,width,height);
  const sky=back.createRadialGradient(645,276,8,645,276,625);
  sky.addColorStop(0,'#26394d');sky.addColorStop(1,'#121e32');
  back.fillStyle=sky;back.beginPath();back.roundRect(margin,137,width-margin*2,323,13);back.fill();back.save();back.clip();
  back.fillStyle='#40516a';
  for(let y=150;y<461;y+=21)for(let x=79;x<1210;x+=21)back.fillRect(x,y,1.2,1.2);
  back.restore();
  back.strokeStyle='#35445d';back.lineWidth=1.8;back.strokeRect(margin,657,width-2*margin,1);
}
function paragraph(content,x,y,maxWidth) {
  c.font='400 26px "Hiragino Sans GB", sans-serif';
  let line='';
  const parts=content.match(/[A-Za-z0-9_.,-]+|./gu)||[];
  for(const token of parts){
    if (line && c.measureText(line+token).width>maxWidth) {text(c,line,x,y,26,'#d9e1ef');y+=39;line='';}
    line+=token;
  }
  if(line)text(c,line,x,y,26,'#d9e1ef');
}
paintBackground();
for(let frame=0;frame<total;frame++){
  const time=frame/fps,index=Math.floor(time/secondsPerStep),ch=Math.floor(index/3),step=index%3;
  const phase=(time%secondsPerStep)/secondsPerStep;
  const retry=ch===0&&step===2;
  const accent=colors[ch],scene=lessons[ch];
  c.drawImage(base,0,0);
  text(c,'极客行动   /   原理动画',margin,38,19,'#acbed5');
  text(c,scene.name,margin,96,48,'#f1f5ff',true);
  for(let i=0;i<4;i++){
    const start=842+i*95;
    c.fillStyle=i===ch?accent:'#33435a';c.fillRect(start,58,78,4);
    text(c,lessons[i].name.split(' ')[0],start,88,15,i===ch?'#f1f5ff':'#9cabc2');
  }
  text(c,scene.slate,margin+19,162,15,'#b0c2d8');
  drawLesson(art,ch,step,phase,retry?1:0,890,1);
  c.drawImage(art,(width-890)/2,147,890,306);
  text(c,retry?'握手的另一种回复':'第 '+(ch+1)+' 幕  /  步骤 '+(step+1)+' · 3',margin,492,19,accent,true);
  const [heading,copy]=captionFor(ch,step,retry?1:0);
  text(c,heading,margin,540,36,'#f5f8ff',true);
  paragraph(copy,margin,594,width-margin*2);
  c.fillStyle=accent;c.fillRect(margin,656,(width-2*margin)*(frame+1)/total,3);
  text(c,'四项验证怎样取证',margin,687,17,'#adbbcf');
  text(c,'依据  '+scene.links[0][0],850,687,16,'#adbbcf');
  if(!out.stdin.write(canvas.data()))await once(out.stdin,'drain');
}
out.stdin.end();
const [exitCode]=await done;
if(exitCode!==0)throw new Error('Video encoding failed');
renameSync(temporary,destination);
console.log('Rendered '+(total/fps)+' seconds at '+width+' x '+height+'.');
