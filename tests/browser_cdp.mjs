/**
 * Dependency-free browser check for v0.4, driving the real page over the Chrome DevTools Protocol.
 * - Serves the project from 127.0.0.1 (python http.server) and loads it by real URL.
 * - Launches Chrome headless with a throw-away profile; debugging port is bound to loopback only.
 * - Never touches a personal Chrome profile. Everything temporary is removed on exit.
 * Run: node tests/browser_cdp.mjs   (env: CHROME_PATH, EVIDENCE_DIR optional). Not part of `npm test`.
 * Drag/drop is exercised with script-dispatched DragEvents; that is NOT proof of real pointer dragging.
 * Clipped status messages and clipped ledger steps are FAILURES, not statistics.
 *
 * Visual regression hardening:
 * - [VIS:*] assertions read computed styles after finishing every finite animation/transition, so
 *   measurements are settled and deterministic (infinite animations such as the lamp blink only change
 *   opacity and are left running).
 * - [COV:*] assertions fail the run when the expected outcome, VOID, ledger and release states were not
 *   actually measured, so a visual check can never pass vacuously.
 * - The live src/bureau.css is hashed before and after every run (both modes, including failure paths).
 * - EVIDENCE_DIR must be absent or empty; existing evidence is never overwritten.
 * Negative control: NEGATIVE_CONTROL_CSS=<path to the backed-up broken CSS> serves that file in place of
 *   src/bureau.css through CDP Fetch interception only (no file on disk changes). Each navigation must be
 *   intercepted without error. The run passes only if the expected [VIS:*] failures occur and nothing else
 *   fails. Optional env: EXPECT_LIVE_CSS_SHA256, NEGATIVE_CONTROL_SHA256. The negative control runs only the
 *   original three viewports (NC_VIEWPORTS) with the original click, layout and screenshot code paths and
 *   none of the checks below, so its execution and acceptance rule are unchanged.
 * Layout containment (UX-01..UX-04, not in negative-control mode): [VIS:desk-contained],
 *   [VIS:record-contained], [VIS:panel-overflow], [VIS:text-readable], [VIS:caption-clear] (desktop),
 *   [VIS:punct-attached] (Case 2 O3), [VIS:target-clear] (every pointer and Tab target is hit-testable and
 *   clear of the control bar; an obstructed pointer target sends no click and stops that viewport's flow)
 *   and [VIS:scroll-policy] (allowScrollY viewports only; every other desktop viewport keeps the original
 *   no-scroll assertion; mobile keeps its original scroll policy).
 * Layout probe: before the pointer flow, each desktop viewport measures four states reached with real CDP
 *   key presses only, so containment defects are measured even if a pointer target is obstructed.
 * Pre-fix control: PREFIX_CONTROL=1 reports PASS (exit 0), INCONCLUSIVE (exit 2: a proven UX-01 obstruction
 *   stopped the 1536x695 flow, so its remaining checks were not run) or FAIL (exit 1). It cannot be combined
 *   with NEGATIVE_CONTROL_CSS.
 * Settled screenshots (not in negative-control mode): *-settled.png 1600 ms after each state screenshot,
 *   taken after that state's measurements; *-bottom.png also shows the end of the page on allowScrollY viewports.
 */
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,existsSync,readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import net from 'node:net';
import {evaluate,allPermutations,outcomeCounts,PUZZLES,OUTCOMES} from '../src/bureau-engine.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const CHROME=process.env.CHROME_PATH||['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);
const LIVE_CSS=join(ROOT,'src','bureau.css');
const EXPECT_LIVE_CSS=(process.env.EXPECT_LIVE_CSS_SHA256||'39476F8D0D28D30529C7C789B1A3AA0787A63B27C53E3260CF60D55F48828ABE').toUpperCase();
const NEG_CSS=process.env.NEGATIVE_CONTROL_CSS?resolve(process.env.NEGATIVE_CONTROL_CSS):'';
const NEG=Boolean(NEG_CSS);
const EXPECT_NEG_CSS=(process.env.NEGATIVE_CONTROL_SHA256||'FA668A897BE6D67A920F30452561984DA064C77844686DF43D695EB6CFEFDEA6').toUpperCase();
const EVIDENCE=process.env.EVIDENCE_DIR||join(tmpdir(),NEG?'syllogism-v04-evidence-negative':'syllogism-v04-evidence');
const VIEWPORTS=[['1366x768',1366,768,{}],['1024x768',1024,768,{}],['390x844',390,844,{mob:true}],
  ['1536x695',1536,695,{dpr:1.25,allowScrollY:true}],['1366x800',1366,800,{}]];
const NC_VIEWPORTS=['1366x768','1024x768','390x844'];
const RUN_VIEWPORTS=NEG?VIEWPORTS.filter(v=>NC_VIEWPORTS.includes(v[0])):VIEWPORTS;
const PREFIX=process.env.PREFIX_CONTROL==='1';
const DEFECT_VPS=['1536x695'];
const PREFIX_REQUIRED=[['1536x695','desk-contained'],['1536x695','record-contained'],['1024x768','caption-clear']];
const PREFIX_REQUIRED_ANY=['punct-attached'];
const PREFIX_ALLOWED_ELSEWHERE=['caption-clear','punct-attached'];
const PREFIX_DEFECT_TAGS=['desk-contained','record-contained','panel-overflow','text-readable','caption-clear','punct-attached','target-clear','scroll-policy'];
const PREFIX_LAYOUT_MSG=/: (page scrolls vertically|control bar below fold|submit not fully visible)|status message is clipped:|ledger steps clipped/;
const P2_STATES=allPermutations(PUZZLES[2].tokens).length+1;
const NC_REQUIRED_PER_VP=['lamp','void-stamp','ledger-color','amber'];
const NC_REQUIRED_ANY_VP=['ellipsis'];
const DOOR={DETAINED:'REFUSED',UNSUPPORTED:'UNPROVEN',CONTRADICTION:'CONTRADICTION',GOAL:'PROVEN'};
// Reference values taken from the restored src/bureau.css.
const LAMP_RGB={red:'rgb(255, 74, 63)',amber:'rgb(217, 164, 65)',green:'rgb(111, 227, 154)'};
const DOOR_RGB={DETAINED:'rgb(189, 98, 89)',UNSUPPORTED:'rgb(217, 164, 65)',CONTRADICTION:'rgb(224, 126, 112)',GOAL:'rgb(174, 231, 194)'};
const INK_RED='rgb(142, 37, 36)',INK_GREEN='rgb(47, 106, 70)',VOID_LINE_BG='rgba(142, 37, 36, 0.133)';
const SWEEP_EXPECT=(()=>{const t=Object.fromEntries(OUTCOMES.map(o=>[o,0]));for(const p of [1,2]){const c=outcomeCounts(p);for(const o of OUTCOMES)t[o]+=c[o];}return t;})();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const sha256File=p=>createHash('sha256').update(readFileSync(p)).digest('hex').toUpperCase();
const failures=[],failMeta=[],obstructions=[],probes={},coverageRan=new Set();let checks=0;
let ctx='',curVp='harness';
const TAG_RE=/\[(VIS|COV|CSS|NC):([a-z-]+)\]/;
function recordFailure(msg){failures.push(msg);const m=TAG_RE.exec(msg);failMeta.push({vp:curVp,kind:m?m[1]:null,tag:m?m[2]:null,msg});}
function ok(cond,msg){checks++;if(!cond){recordFailure(`[${ctx}] ${msg}`);}return Boolean(cond);}
function freePort(){return new Promise((res,rej)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});s.on('error',rej);});}
function parseColor(s){const m=/^rgba?\(([^)]*)\)$/.exec(String(s||'').trim());if(!m)return null;const p=m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
  if(p.length<3||p.some(Number.isNaN))return null;return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
function sameColor(actual,expected){const a=parseColor(actual),e=parseColor(expected);return Boolean(a&&e&&a.r===e.r&&a.g===e.g&&a.b===e.b&&Math.abs(a.a-e.a)<=0.01);}

const children=[];let profile;
function killTree(child){try{if(process.platform==='win32')execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});else child.kill('SIGKILL');}catch{}}
async function cleanup(){for(const c of children)killTree(c);await sleep(800);if(profile){try{rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:300});}catch{}}}

class CDP{
  constructor(url){this.id=0;this.pending=new Map();this.errors=[];this.handlers=new Map();this.ws=new WebSocket(url);
    this.ready=new Promise((res,rej)=>{this.ws.onopen=res;this.ws.onerror=rej;});
    this.ws.onmessage=ev=>{const m=JSON.parse(ev.data);
      if(m.id&&this.pending.has(m.id)){const {res,rej}=this.pending.get(m.id);this.pending.delete(m.id);m.error?rej(new Error(m.error.message)):res(m.result);}
      else if(m.method==='Runtime.exceptionThrown')this.errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
      else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')this.errors.push('console.error: '+m.params.args.map(a=>a.value).join(' '));
      if(m.method&&this.handlers.has(m.method))for(const h of this.handlers.get(m.method)){try{h(m.params);}catch(e){this.errors.push(`handler ${m.method}: ${e.message}`);}}};}
  on(method,fn){if(!this.handlers.has(method))this.handlers.set(method,[]);this.handlers.get(method).push(fn);}
  send(method,params={}){const id=++this.id;this.ws.send(JSON.stringify({id,method,params}));return new Promise((res,rej)=>this.pending.set(id,{res,rej}));}
  async ev(expr){const r=await this.send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw new Error('eval failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)+' :: '+expr.slice(0,120));return r.result.value;}
}

let cdp,BASE,mobile=false,reduced=false,allowScrollY=false;
const intercept={navigations:0,served:0,pending:0,errors:[],unexpected:[]};let navServed=0;
const SNAP=`(()=>{const q=s=>document.querySelector(s);const t=s=>q(s)?q(s).textContent:null;const fb=q('#feedback');
 return {door:t('#doorResult'),verdict:t('#ledgerVerdict'),feedback:fb.textContent,tone:fb.dataset.tone,truncated:fb.scrollHeight>fb.clientHeight+1,
 truncatedX:fb.scrollWidth>fb.clientWidth+1,
 delta:t('#ledgerDelta'),moves:t('#moves'),undo:t('#undoButton'),undoDisabled:q('#undoButton').disabled,outcome:document.body.dataset.outcome,
 voidRows:[...document.querySelectorAll('.rule-row.void')].map(e=>e.dataset.rule),voidStamps:document.querySelectorAll('.void-stamp').length,
 voidLine:!!q('.void-line'),srVoid:q('#standingOrder').classList.contains('void'),rulesRef:t('#rulesRef'),ruleNote:t('#ruleNote'),
 caseIdx:t('#caseIndex'),slots:[...document.querySelectorAll('.class-token')].sort((a,b)=>a.dataset.slot-b.dataset.slot).map(e=>e.textContent),
 fresh:document.querySelectorAll('.ledger-line.fresh').length,moved:document.querySelectorAll('.class-token.moved').length,restored:document.querySelectorAll('.class-token.restored').length,
 targets:document.querySelectorAll('.class-token.swap-target').length,refused:q('#door').classList.contains('refused'),
 active:document.activeElement&&document.activeElement.dataset?document.activeElement.dataset.slot:null,
 voidWord:/\\bVOID\\b/.test(document.body.innerText),next:!q('#nextButton').hidden,replay:!q('#replayButton').hidden,
 stepsOverflow:q('#ledgerSteps').scrollHeight>q('#ledgerSteps').clientHeight+1,
 lamp:getComputedStyle(q('#doorLamp i')).backgroundColor}})()`;
const snap=()=>cdp.ev(SNAP);

/** Layout containment geometry, measured at the end of the page (a sticky bar is then at its natural place). */
const GEO=mob=>`(()=>{
 const q=s=>document.querySelector(s),cs=e=>getComputedStyle(e),R=e=>e.getBoundingClientRect(),n1=x=>Math.round(x*10)/10;
 const nm=e=>!e?null:(e.id?'#'+e.id:(typeof e.className==='string'&&e.className.trim()?'.'+e.className.trim().split(' ').filter(Boolean).join('.'):e.tagName));
 const shown=e=>!!e&&e.getClientRects().length>0&&cs(e).display!=='none'&&cs(e).visibility!=='hidden';
 const inner=e=>{const r=R(e);return {top:r.top+e.clientTop,left:r.left+e.clientLeft,bottom:r.top+e.clientTop+e.clientHeight,right:r.left+e.clientLeft+e.clientWidth};};
 const se=document.scrollingElement,sx=se.scrollLeft,sy=se.scrollTop;se.scrollTop=se.scrollHeight;void document.body.offsetHeight;
 const desk=q('.desk'),bar=q('.control-bar'),dr=R(desk),br=R(bar),limit=Math.min(dr.bottom,br.top);
 const deskOut=[];let deskOver=0;
 for(const e of [q('.desk-tray'),...q('.desk-tray').children,q('.ledger'),q('.ledger-heading'),q('#ledgerSteps'),q('.ledger-verdict'),...q('.ledger-verdict').children]){
   if(!shown(e))continue;const b=R(e).bottom;if(b>limit+1){deskOut.push({el:nm(e),bottom:n1(b),limit:n1(limit)});deskOver=Math.max(deskOver,b-limit);}}
 const rec=q('.record'),ri=inner(rec),recOut=[];let recOver=Math.max(0,rec.scrollHeight-rec.clientHeight);
 for(const s of ['.record-profile','.declarations','.record-bottom','.record-bottom .stamp','.record-bottom .round-seal','.record-note']){
   const e=q(s);if(!shown(e))continue;const r=R(e);
   if(r.top<ri.top-0.5||r.bottom>ri.bottom+0.5||r.left<ri.left-0.5||r.right>ri.right+0.5){
     recOut.push({el:s,top:n1(r.top),bottom:n1(r.bottom),left:n1(r.left),right:n1(r.right),inner:[n1(ri.top),n1(ri.bottom),n1(ri.left),n1(ri.right)]});
     recOver=Math.max(recOver,r.bottom-ri.bottom);}}
 if(rec.scrollHeight>rec.clientHeight+1)recOut.push({el:'.record (scrollHeight)',sh:rec.scrollHeight,ch:rec.clientHeight});
 const panelOver=[];
 for(const e of [q('.rules'),...document.querySelectorAll('.rule-row')]){const o=e.scrollHeight-e.clientHeight;if(o>1)panelOver.push({el:e.dataset.rule?'rule '+e.dataset.rule:'.rules',over:o});}
 const led=q('.ledger'),li=inner(led),vd=q('.ledger-verdict'),textOut=[];
 if(vd.scrollHeight>vd.clientHeight+1)textOut.push({el:'.ledger-verdict (scrollHeight)',sh:vd.scrollHeight,ch:vd.clientHeight});
 for(const e of vd.children){if(!shown(e))continue;const r=R(e);if(r.top<li.top-1||r.bottom>li.bottom+1)textOut.push({el:nm(e),top:n1(r.top),bottom:n1(r.bottom),inner:[n1(li.top),n1(li.bottom)]});}
 const fr=R(q('#feedback'));if(fr.top<br.top-0.5||fr.bottom>br.bottom+0.5)textOut.push({el:'#feedback',top:n1(fr.top),bottom:n1(fr.bottom),bar:[n1(br.top),n1(br.bottom)]});
 let cap=null;
 if(!${mob?'true':'false'}){const c=R(q('#doorCaption')),f=R(q('.door-frame')),dots=[...document.querySelectorAll('.door-hardware span')].map(R);
   cap={gap:n1(c.top-f.bottom),dotsInside:dots.length===3&&dots.every(d=>d.top>=f.top-0.5&&d.bottom<=f.bottom+0.5&&d.left>=f.left-0.5&&d.right<=f.right+0.5)};}
 let punct=null;const o3=q('.rule-row[data-rule="O3"] .rule-sentence');
 if(o3){const toks=o3.querySelectorAll('.class-token'),tk=toks[toks.length-1];let last=null;
   const w=document.createTreeWalker(o3,NodeFilter.SHOW_TEXT);
   for(let n=w.nextNode();n;n=w.nextNode()){if(!tk||tk.contains(n))continue;
     if(n.textContent.indexOf('.')>=0&&(tk.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING))last=n;}
   if(!tk||!last)punct={missing:true};
   else{const i=last.textContent.lastIndexOf('.'),rg=document.createRange();rg.setStart(last,i);rg.setEnd(last,i+1);
     const pr=rg.getBoundingClientRect(),tr=R(tk);
     punct={dy:n1(Math.abs((pr.top+pr.bottom)/2-(tr.top+tr.bottom)/2)),half:n1(tr.height/2),dx:n1(pr.left-tr.right)};}}
 se.scrollTop=sy;se.scrollLeft=sx;
 return {deskOut,deskOver:n1(deskOver),recOut,recOver:n1(recOver),panelOver,textOut,cap,punct};})()`;

/** Settled visual measurements: finish finite animations/transitions, then read computed styles and geometry. */
const VSNAP=mob=>`(()=>{
 for(const a of document.getAnimations()){let t=null;try{t=a.effect&&a.effect.getComputedTiming();}catch(e){}
   if(t&&Number.isFinite(t.endTime)&&a.playState!=='finished'){try{a.finish();}catch(e){}}}
 ${mob?"document.querySelector('#doorLamp').scrollIntoView({block:'center',inline:'center'});":''}
 void document.body.offsetHeight;
 const q=s=>document.querySelector(s),cs=e=>getComputedStyle(e),body=document.body,ls=q('#ledgerSteps');
 const fr=q('.door-frame').getBoundingClientRect();
 const lamps=[...document.querySelectorAll('#doorLamp i')].map(i=>{const c=cs(i),r=i.getBoundingClientRect();
   return {bg:c.backgroundColor,w:r.width,h:r.height,display:c.display,vis:c.visibility,anim:c.animationName,
     inFrame:r.left>=fr.left-0.5&&r.right<=fr.right+0.5&&r.top>=fr.top-0.5&&r.bottom<=fr.bottom+0.5,
     inView:r.top>=-0.5&&r.left>=-0.5&&r.bottom<=innerHeight+0.5&&r.right<=innerWidth+0.5};});
 const ledger=[...document.querySelectorAll('#ledgerSteps .ledger-line')].map(l=>{const tx=l.querySelector('.line-text');
   return {text:tx?tx.textContent:'',bad:l.classList.contains('bad'),good:l.classList.contains('good'),isVoid:l.classList.contains('void-line'),
     color:tx?cs(tx).color:'',bg:cs(l).backgroundColor};});
 const voidStyle=[...document.querySelectorAll('.rule-row.void')].map(row=>{const st=row.querySelector('.void-stamp'),sent=row.querySelector('.rule-sentence');
   if(!st||!sent)return {rule:row.dataset.rule,missing:true};
   const sc=cs(st),tc=cs(sent),sr=st.getBoundingClientRect();let overlaps=0,textBoxes=0;
   const w=document.createTreeWalker(sent,NodeFilter.SHOW_TEXT),rg=document.createRange();
   for(let n=w.nextNode();n;n=w.nextNode()){if(!n.textContent.trim())continue;rg.selectNodeContents(n);
     for(const r of rg.getClientRects()){if(!r.width||!r.height)continue;textBoxes++;
       if(r.right>sr.left&&r.left<sr.right&&r.bottom>sr.top&&r.top<sr.bottom)overlaps++;}}
   return {rule:row.dataset.rule,pos:sc.position,border:sc.borderTopStyle,color:sc.color,transform:sc.transform,
     opacity:tc.opacity,deco:tc.textDecorationLine,overlaps,textBoxes};});
 return {puzzle:Number(body.dataset.puzzle),outcome:body.dataset.outcome,solved:body.dataset.solved==='true',
   slots:[...document.querySelectorAll('.class-token')].sort((a,b)=>a.dataset.slot-b.dataset.slot).map(e=>e.textContent),
   doorText:q('#doorResult').textContent,doorColor:cs(q('#doorResult')).color,lamps,ledger,voidStyle,
   stampCount:document.querySelectorAll('.void-stamp').length,
   stepsX:ls.scrollWidth>ls.clientWidth+1,stepsSW:ls.scrollWidth,stepsCW:ls.clientWidth${NEG?'':',geo:'+GEO(mob)}};})()`;
const vsnap=()=>cdp.ev(VSNAP(mobile));

/** Identifies which stylesheet was actually applied to the page. */
const CSSID=`(()=>{const sheets=[...document.styleSheets].filter(s=>s.href&&/\\/src\\/bureau\\.css(\\?|$)/.test(s.href));
 const rules=[];for(const s of sheets){try{rules.push(...s.cssRules);}catch(e){}}
 return {sheets:sheets.length,rules:rules.length,voidStamp:rules.some(r=>r.selectorText==='.void-stamp'),
   capZ3:rules.some(r=>r.selectorText==='.door-caption'&&r.style&&r.style.zIndex==='3')};})()`;

function newCov(){return {visual:0,sweepOutcomes:Object.fromEntries(OUTCOMES.map(o=>[o,0])),released:0,voidConfigs:0,voidRows:0,
  ledgerBad:0,ledgerGood:0,ledgerVoid:0,lamps:0,amber:0,clip:0,
  geom:0,cap:0,punct:0,targets:0,probe:0,maxDeskOverPx:0,maxRecordOverPx:0,minCaptionGapPx:null};}
let cov=newCov();

async function press(key,{code=key,vk=0,text,mod=0}={}){
  await cdp.send('Input.dispatchKeyEvent',{type:text?'keyDown':'rawKeyDown',key,code,windowsVirtualKeyCode:vk,text,modifiers:mod});
  await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,modifiers:mod});
  await sleep(40);
}
const keys={Enter:()=>press('Enter',{code:'Enter',vk:13,text:'\r'}),Space:()=>press(' ',{code:'Space',vk:32,text:' '}),Tab:()=>press('Tab',{code:'Tab',vk:9}),
  Escape:()=>press('Escape',{code:'Escape',vk:27}),CtrlZ:()=>press('z',{code:'KeyZ',vk:90,mod:2})};

/** Real pointer (or touch on the mobile run) click at the centre of an element. */
async function click(sel){
  const pt=await cdp.ev(NEG?`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center',inline:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`
   :`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center',inline:'center'});const r=e.getBoundingClientRect();
   const x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y),bar=document.querySelector('.control-bar'),b=bar.getBoundingClientRect();
   const nm=n=>!n?null:(n.id?'#'+n.id:(typeof n.className==='string'&&n.className.trim()?'.'+n.className.trim().split(' ').filter(Boolean).join('.'):n.tagName));
   const inBar=bar.contains(e),hit=!!h&&(h===e||e.contains(h)),cross=!inBar&&r.bottom>b.top&&r.top<b.bottom&&r.right>b.left&&r.left<b.right;
   return {x,y,hit,cross,hitEl:nm(h),hitIn:h&&h.closest?nm(h.closest('.desk-tray,.ledger,.desk,.control-bar,.record,.rules,.door-room')):null}})()`);
  if(!pt)throw new Error('no element '+sel);
  if(!NEG){cov.targets++;
    if(!pt.hit||pt.cross){const ux01=Boolean(pt.hitIn&&/desk|ledger/.test(pt.hitIn));
      ok(false,`[VIS:target-clear] ${sel} is not clickable at its centre (${Math.round(pt.x)},${Math.round(pt.y)}): topmost element ${pt.hitEl} inside ${pt.hitIn}; overlaps control bar=${pt.cross}${ux01?'; classified UX-01 (desk content over the control bar)':''}`);
      obstructions.push({vp:curVp,ctx,sel,x:Math.round(pt.x),y:Math.round(pt.y),hitOk:pt.hit,hit:pt.hitEl,hitIn:pt.hitIn,cross:pt.cross,ux01});
      throw new Error(`[UX-OBSTRUCTED] ${sel} obstructed by ${pt.hitEl}; no click was sent and the remaining checks of this viewport were not run`);}}
  if(mobile){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pt.x,y:pt.y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  else{await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:pt.x,y:pt.y});
    await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:pt.x,y:pt.y,button:'left',clickCount:1});
    await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:pt.x,y:pt.y,button:'left',clickCount:1});}
  await sleep(40);return pt;
}
const slot=i=>`.class-token[data-slot="${i}"]`;
const swapClicks=async(a,b)=>{await click(slot(a));await click(slot(b));};
const drag=(a,b)=>cdp.ev(`(()=>{const A=document.querySelector('${slot(a)}'),B=document.querySelector('${slot(b)}');const dt=new DataTransfer();
 const f=(el,t)=>el.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,dataTransfer:dt}));f(A,'dragstart');f(B,'dragover');f(B,'drop');f(A,'dragend');})()`);

async function layout(label){
  const m=await cdp.ev(!allowScrollY?`(()=>{const d=document.documentElement;const cb=document.querySelector('.control-bar').getBoundingClientRect();
   const sub=document.querySelector('#submitCase').getBoundingClientRect();
   return {sw:d.scrollWidth,sh:d.scrollHeight,cw:innerWidth,ch:innerHeight,cbBottom:cb.bottom,subTop:sub.top,subBottom:sub.bottom}})()`
   :`(()=>{const d=document.documentElement,se=document.scrollingElement,sy=se.scrollTop;se.scrollTop=0;void document.body.offsetHeight;
   const cb=document.querySelector('.control-bar').getBoundingClientRect(),sub=document.querySelector('#submitCase').getBoundingClientRect();
   const r={sw:d.scrollWidth,sh:d.scrollHeight,cw:innerWidth,ch:innerHeight,cbTop:cb.top,cbBottom:cb.bottom,subTop:sub.top,subBottom:sub.bottom};se.scrollTop=sy;return r;})()`);
  ok(m.sw<=m.cw,`${label}: horizontal overflow ${m.sw}>${m.cw}`);
  if(!mobile){
    if(!allowScrollY)ok(m.sh<=m.ch,`${label}: page scrolls vertically ${m.sh}>${m.ch}`);
    else{ok(m.sh-m.ch<=Math.round(m.ch*0.25),`[VIS:scroll-policy] ${label}: vertical scroll ${m.sh-m.ch}px exceeds 25% of the ${m.ch}px viewport`);
      ok(m.cbTop>=-0.5,`[VIS:scroll-policy] ${label}: control bar not fully in view at the top of the page (top ${m.cbTop})`);}
    ok(m.cbBottom<=m.ch+0.5,`${label}: control bar below fold ${m.cbBottom}>${m.ch}`);
    ok(m.subTop>=0&&m.subBottom<=m.ch,`${label}: submit not fully visible`);
  }
  return m;
}
async function shot(name){mkdirSync(EVIDENCE,{recursive:true});const r=await cdp.send('Page.captureScreenshot',{format:'png'});writeFileSync(join(EVIDENCE,`${name}.png`),Buffer.from(r.data,'base64'));}
async function settledShot(name){
  if(NEG)return;
  await sleep(1600);await shot(`${name}-settled`);
  if(allowScrollY){await cdp.ev(`(()=>{const se=document.scrollingElement;window.__harnessSY=se.scrollTop;se.scrollTop=se.scrollHeight;})()`);await sleep(100);
    await shot(`${name}-bottom`);await cdp.ev(`(()=>{document.scrollingElement.scrollTop=window.__harnessSY;})()`);await sleep(50);}
}
async function load(w,h,{mob=false,reduced:rm=false,dpr=1,allowScrollY:asy=false}={}){
  mobile=mob;reduced=rm;allowScrollY=asy;
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:dpr,mobile:mob});
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:mob});
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:rm?'reduce':'no-preference'}]});
  navServed=0;const errBefore=intercept.errors.length,unexpBefore=intercept.unexpected.length;intercept.navigations++;
  await cdp.send('Page.navigate',{url:BASE+'/index.html?'+Date.now()});
  for(let i=0;i<50;i++){await sleep(100);if(await cdp.ev(`document.readyState==='complete'&&!!document.querySelector('.class-token')`))break;}
  ctx=`${curVp} load`;
  if(NEG){
    for(let i=0;i<20&&intercept.pending>0;i++)await sleep(100);
    ok(navServed>=1,`[NC:intercept] navigation ${intercept.navigations} served ${navServed} intercepted stylesheet(s), expected at least 1`);
    ok(intercept.pending===0,`[NC:intercept] ${intercept.pending} fulfil request(s) still pending after load`);
    ok(intercept.errors.length===errBefore,`[NC:intercept] interception error(s): ${intercept.errors.slice(errBefore).join(' | ')}`);
    ok(intercept.unexpected.length===unexpBefore,`[NC:intercept] unexpected intercepted URL(s): ${intercept.unexpected.slice(unexpBefore).join(' | ')}`);
  }
  const id=await cdp.ev(CSSID),tag=NEG?'[NC:identity]':'[CSS:identity]';
  ok(id.sheets===1&&id.rules>0,`${tag} expected exactly one loaded src/bureau.css stylesheet with rules, got ${JSON.stringify(id)}`);
  ok(id.capZ3&&(NEG?!id.voidStamp:id.voidStamp),`${tag} applied stylesheet is not the expected ${NEG?'negative-control (broken)':'restored'} CSS: ${JSON.stringify(id)}`);
}

/** Reach `target` from the opening arrangement by real clicks (selection sort over swaps). */
async function arrange(puzzle,target){
  const cur=PUZZLES[puzzle].start.slice();
  for(let i=0;i<target.length;i++){
    if(cur[i]===target[i])continue;
    const j=cur.indexOf(target[i]);await swapClicks(i,j);[cur[i],cur[j]]=[cur[j],cur[i]];
  }
}

/** Every state must show its whole status message and ledger without clipping. */
function noClipping(s){
  cov.clip++;
  ok(!s.truncated,`status message is clipped: "${s.feedback}"`);
  ok(!s.truncatedX,`[VIS:ellipsis] status message is clipped horizontally (ellipsis): "${s.feedback}"`);
  ok(!s.stepsOverflow,'ledger steps clipped (scroll inside their box)');
}

/**
 * Settled visual assertions for one measured state. The expected state is cross-checked against the
 * engine and the page so the assertions cannot pass on the wrong (or an unexercised) state.
 */
function visualChecks(v,{expectOutcome,solved=false,expectVoidRows=0,source='state'}){
  cov.visual++;
  const r=evaluate(v.puzzle,v.slots);
  ok(r.outcome===expectOutcome&&v.outcome===expectOutcome&&v.solved===solved,
    `[COV:state] expected ${expectOutcome}${solved?' (released)':''}; page ${v.outcome} solved=${v.solved}; engine ${r.outcome}`);
  const key=solved?'GOAL':expectOutcome;
  if(source==='sweep')cov.sweepOutcomes[expectOutcome]++;
  if(solved)cov.released++;
  if(key==='UNSUPPORTED')cov.amber++;
  // Door lamps: actually visible and coloured for the outcome.
  const wantLamp=key==='GOAL'?LAMP_RGB.green:key==='UNSUPPORTED'?LAMP_RGB.amber:LAMP_RGB.red;
  ok(v.lamps.length===2,`[VIS:lamp] expected 2 door lamps, found ${v.lamps.length}`);
  v.lamps.forEach((L,i)=>{cov.lamps++;
    ok(L.display!=='none'&&L.vis==='visible'&&L.w>=12&&L.h>=12&&L.inFrame&&L.inView,`[VIS:lamp] lamp ${i+1} not visible: ${JSON.stringify(L)}`);
    ok(sameColor(L.bg,wantLamp),`[VIS:lamp] ${key}${solved?' (released)':''} lamp ${i+1} is ${L.bg}, expected ${wantLamp}`);
    if(reduced)ok(L.anim==='none',`[VIS:reduced-lamp] lamp ${i+1} animates under reduced motion: ${L.anim}`);});
  // Door stamp colour; UNPROVEN must be amber, not red.
  ok(sameColor(v.doorColor,DOOR_RGB[key]),`[VIS:${key==='UNSUPPORTED'?'amber':'door-color'}] door stamp "${v.doorText}" is ${v.doorColor}, expected ${DOOR_RGB[key]}`);
  // Ledger: the expected semantic lines exist, and carry their colours.
  const isDet=l=>l.text.trim()==='THEREFORE AVERY IS CLASSED DETAINED.',isAuth=l=>l.text.trim()==='THEREFORE AVERY IS CLASSED AUTHORISED.';
  const det=v.ledger.filter(isDet),auth=v.ledger.filter(isAuth),voids=v.ledger.filter(l=>l.isVoid);
  const wantDet=r.facts.includes('DETAINED'),wantAuth=r.facts.includes('AUTHORISED'),wantVoidLine=v.puzzle===1&&r.ruleValid===false;
  ok(det.length===(wantDet?1:0),`[COV:ledger] ${det.length} DETAINED line(s), engine detained=${wantDet}`);
  ok(auth.length===(wantAuth?1:0),`[COV:ledger] ${auth.length} AUTHORISED line(s), engine authorised=${wantAuth}`);
  ok(voids.length===(wantVoidLine?1:0),`[COV:ledger] ${voids.length} VOID ledger line(s), expected ${wantVoidLine?1:0}`);
  for(const l of v.ledger){
    if(l.isVoid){cov.ledgerVoid++;ok(sameColor(l.color,INK_RED)&&sameColor(l.bg,VOID_LINE_BG),`[VIS:ledger-color] VOID line text ${l.color} / background ${l.bg}, expected ${INK_RED} / ${VOID_LINE_BG}`);}
    else if(isDet(l)){cov.ledgerBad++;ok(l.bad&&sameColor(l.color,INK_RED),`[VIS:ledger-color] DETAINED line class bad=${l.bad}, colour ${l.color}, expected ${INK_RED}`);}
    else if(isAuth(l)){cov.ledgerGood++;ok(l.good&&sameColor(l.color,INK_GREEN),`[VIS:ledger-color] AUTHORISED line class good=${l.good}, colour ${l.color}, expected ${INK_GREEN}`);}
    else ok(!sameColor(l.color,INK_RED)&&!sameColor(l.color,INK_GREEN),`[VIS:ledger-color] neutral line "${l.text.trim()}" is coloured ${l.color}`);
  }
  // VOID stamps: styled, and clear of every text box in their rule sentence.
  ok(v.voidStyle.length===expectVoidRows&&v.stampCount===expectVoidRows,`[COV:void] expected ${expectVoidRows} void row(s) and stamp(s), found ${v.voidStyle.length} / ${v.stampCount}`);
  if(source==='sweep'&&expectVoidRows>0)cov.voidConfigs++;
  for(const s of v.voidStyle){cov.voidRows++;
    if(s.missing){ok(false,`[VIS:void-stamp] rule ${s.rule} has no VOID stamp or sentence element`);continue;}
    ok(s.pos==='absolute'&&s.border==='double'&&sameColor(s.color,INK_RED)&&s.transform!=='none',`[VIS:void-stamp] rule ${s.rule} stamp unstyled: ${JSON.stringify(s)}`);
    ok(s.opacity==='0.55'&&String(s.deco).includes('line-through'),`[VIS:void-stamp] rule ${s.rule} sentence not struck through: opacity ${s.opacity}, decoration ${s.deco}`);
    ok(s.textBoxes>0,`[COV:void] rule ${s.rule} sentence has no measurable text`);
    ok(s.overlaps===0,`[VIS:void-clearance] rule ${s.rule} VOID stamp overlaps ${s.overlaps} text box(es)`);}
  ok(!v.stepsX,`[VIS:ledger-x] ledger steps overflow horizontally (${v.stepsSW}>${v.stepsCW})`);
  if(!NEG)geometryChecks(v.geo,v.puzzle);
}

/** Layout containment assertions (UX-01..UX-04) for one settled state. */
function geometryChecks(g,puzzle,count=true){
  if(count)cov.geom++;
  cov.maxDeskOverPx=Math.max(cov.maxDeskOverPx,g.deskOver);cov.maxRecordOverPx=Math.max(cov.maxRecordOverPx,g.recOver);
  ok(g.deskOut.length===0,`[VIS:desk-contained] in-tray/ledger content extends past the desk or onto the control bar: ${JSON.stringify(g.deskOut)}`);
  ok(g.recOut.length===0,`[VIS:record-contained] Person Record content overflows its panel: ${JSON.stringify(g.recOut)}`);
  ok(g.panelOver.length===0,`[VIS:panel-overflow] rules panel or rule row content overflows: ${JSON.stringify(g.panelOver)}`);
  ok(g.textOut.length===0,`[VIS:text-readable] finding, explanation or status text is not fully inside its box: ${JSON.stringify(g.textOut)}`);
  if(!mobile){if(count)cov.cap++;
    if(g.cap)cov.minCaptionGapPx=cov.minCaptionGapPx===null?g.cap.gap:Math.min(cov.minCaptionGapPx,g.cap.gap);
    ok(Boolean(g.cap)&&g.cap.gap>=2&&g.cap.dotsInside,`[VIS:caption-clear] door caption must clear the frame by >=2px with the hardware inside the frame: ${JSON.stringify(g.cap)}`);}
  if(puzzle===2){if(count)cov.punct++;const p=g.punct||{missing:true};
    ok(!p.missing&&p.dy<=p.half&&p.dx>=-1&&p.dx<=24,`[VIS:punct-attached] O3 full stop is not on the line of its stamp: ${JSON.stringify(p)}`);}
}

/**
 * Click-free layout probe: real CDP key presses only, desktop only, never in negative-control mode.
 * Measures four states before the pointer flow; its states are not counted in cov.visual.
 */
async function layoutProbe(vp,w,h,opts){
  await load(w,h,opts);const out=[];probes[vp]=out;
  const enterOn=async sel=>{await cdp.ev(`document.querySelector(${JSON.stringify(sel)}).focus()`);await keys.Enter();};
  const measure=async(label,puzzle,outcome)=>{ctx=`${vp} probe ${label}`;const v=await vsnap();cov.probe++;
    ok(v.puzzle===puzzle&&v.outcome===outcome,`[COV:probe] ${label}: expected P${puzzle} ${outcome}, page P${v.puzzle} ${v.outcome}`);
    geometryChecks(v.geo,v.puzzle,false);
    out.push({label,deskOverPx:v.geo.deskOver,recordOverPx:v.geo.recOver,caption:v.geo.cap,punct:v.geo.punct});};
  await measure('case 1 opening',1,'DETAINED');
  await enterOn(slot(0));await enterOn(slot(1));
  await measure('case 1 proven',1,'GOAL');
  await enterOn('#submitCase');await enterOn('#nextButton');
  await measure('case 2 opening',2,'DETAINED');
  await enterOn(slot(1));await enterOn(slot(2));
  await measure('case 2 contradiction',2,'CONTRADICTION');
  return out;
}

/** Fails the run if the expected states were not actually measured. */
function coverageChecks(kind){
  ctx=`${curVp} coverage`;coverageRan.add(curVp);
  if(kind==='run'){
    for(const o of OUTCOMES)ok(cov.sweepOutcomes[o]===SWEEP_EXPECT[o],`[COV:outcomes] measured ${cov.sweepOutcomes[o]} ${o} sweep state(s), engine has ${SWEEP_EXPECT[o]}`);
    ok(cov.released===2,`[COV:released] measured ${cov.released} released state(s), expected 2`);
    ok(cov.voidConfigs===2&&cov.voidRows===4,`[COV:void] measured ${cov.voidConfigs} void form(s) and ${cov.voidRows} void row(s), expected 2 and 4`);
    ok(cov.ledgerBad>0&&cov.ledgerGood>0&&cov.ledgerVoid===2,`[COV:ledger] measured DETAINED=${cov.ledgerBad} AUTHORISED=${cov.ledgerGood} VOID=${cov.ledgerVoid} ledger line(s)`);
    ok(cov.amber===SWEEP_EXPECT.UNSUPPORTED,`[COV:amber] measured ${cov.amber} UNPROVEN door state(s), engine has ${SWEEP_EXPECT.UNSUPPORTED}`);
    ok(cov.clip>=30,`[COV:clip] only ${cov.clip} status/ledger clipping check(s) ran`);
  }else{
    ok(cov.visual===2&&cov.released===1,`[COV:reduced] measured ${cov.visual} reduced-motion state(s) with ${cov.released} release, expected 2 and 1`);
  }
  ok(cov.lamps===2*cov.visual,`[COV:lamp] measured ${cov.lamps} lamp(s) over ${cov.visual} visual state(s)`);
  if(!NEG){
    ok(cov.geom===cov.visual,`[COV:geometry] ${cov.geom} layout geometry check(s) over ${cov.visual} visual state(s)`);
    ok(mobile||cov.cap===cov.visual,`[COV:caption] ${cov.cap} caption check(s) over ${cov.visual} desktop visual state(s)`);
    ok(cov.punct===(kind==='run'?P2_STATES:0),`[COV:punct] ${cov.punct} Case 2 O3 punctuation state(s), expected ${kind==='run'?P2_STATES:0}`);
    if(kind==='run'){ok(cov.targets>0,'[COV:targets] no pointer target hit-tests ran');
      ok(mobile||cov.probe===4,`[COV:probe] ${cov.probe} probe state(s), expected 4`);}
  }
}

async function sweep(puzzle,vp){
  const perms=allPermutations(PUZZLES[puzzle].tokens);let n=0,truncated=0,truncatedX=0,stepsOverflow=0;
  for(const p of perms){
    ctx=`${vp} P${puzzle} sweep ${p.join(',')}`;
    await click('#resetButton');await arrange(puzzle,p);
    const exp=evaluate(puzzle,p),s=await snap();n++;
    ok(JSON.stringify(s.slots)===JSON.stringify(p),`slots ${s.slots} != ${p}`);
    ok(s.outcome===exp.outcome,`outcome ${s.outcome} != engine ${exp.outcome}`);
    ok(s.door===DOOR[exp.outcome],`door "${s.door}" != ${DOOR[exp.outcome]}`);
    const wantVoid=puzzle===1&&p[0]==='CLERK';
    ok(JSON.stringify(s.voidRows)===JSON.stringify(wantVoid?['R1','R2']:[]),`void rows ${s.voidRows}`);
    ok(s.voidStamps===(wantVoid?2:0),`void stamps ${s.voidStamps}`);
    ok(s.voidLine===wantVoid,`void ledger line ${s.voidLine}`);
    ok(!s.srVoid,'SR must never be marked void');
    ok(s.voidWord===wantVoid,`"VOID" word present=${s.voidWord}, expected ${wantVoid}`);
    if(puzzle===2)ok(!s.voidWord&&s.voidRows.length===0&&!s.voidLine&&!/VOID/.test(s.rulesRef),'VOID leaked into Puzzle 2');
    ok(s.caseIdx===`CASE 0${puzzle} / 02`,`case index ${s.caseIdx}`);
    if(s.truncated)truncated++;if(s.truncatedX)truncatedX++;if(s.stepsOverflow)stepsOverflow++;
    noClipping(s);
    visualChecks(await vsnap(),{expectOutcome:exp.outcome,expectVoidRows:wantVoid?2:0,source:'sweep'});
    await layout(ctx);
  }
  ctx=`${vp} P${puzzle} sweep`;
  ok(n===perms.length,`swept ${n}`);
  return {configs:n,truncatedFeedback:truncated,truncatedFeedbackX:truncatedX,ledgerStepsOverflow:stepsOverflow};
}

async function run(vp,w,h,opts={}){
  curVp=vp;cov=newCov();
  const report={vp};
  const before=checks,failBefore=failures.length;
  if(!NEG&&!opts.mob)report.probe=await layoutProbe(vp,w,h,opts);
  await load(w,h,opts);
  ctx=`${vp} load`;
  report.initialLayout=await layout('initial');
  let s=await snap();
  ok(s.door==='REFUSED'&&s.caseIdx==='CASE 01 / 02','opening state');
  ok(!s.voidWord,'VOID shown in opening state');noClipping(s);
  await shot(`${vp}-01-opening`);await settledShot(`${vp}-01-opening`);

  ctx=`${vp} two-click`;
  await click(slot(0));s=await snap();
  ok(await cdp.ev(`document.querySelector('${slot(0)}').getAttribute('aria-pressed')`)==='true','selected aria-pressed');
  ok(s.targets===2,`swap-target highlights ${s.targets}`);
  await shot(`${vp}-02-selected`);await settledShot(`${vp}-02-selected`);
  await click(slot(1));s=await snap();
  ok(/^SWAPPED APPLICANT ⇄ VISITOR\./.test(s.feedback),`two-click feedback: ${s.feedback}`);
  ok(s.tone==='good','two-click tone '+s.tone);
  ok(/PROVEN: .*AUTHORISED/.test(s.delta)&&/WITHDRAWN: DETAINED/.test(s.delta),`delta: ${s.delta}`);
  ok(s.fresh>=1&&s.moved===2,`fresh=${s.fresh} moved=${s.moved}`);
  ok(s.door==='PROVEN','door after two-click');
  ok(/UNDO \(1\)/.test(s.undo),'undo count '+s.undo);
  noClipping(s);
  await layout('after swap');await shot(`${vp}-03-proven`);await settledShot(`${vp}-03-proven`);

  ctx=`${vp} undo`;
  await click('#undoButton');s=await snap();
  ok(/^UNDONE: /.test(s.feedback),'undo feedback '+s.feedback);
  ok(/PROVEN: DETAINED/.test(s.delta)&&/WITHDRAWN: .*AUTHORISED/.test(s.delta),'undo delta '+s.delta);
  ok(s.restored===2,'restored tokens '+s.restored);ok(s.door==='REFUSED','door after undo');ok(s.undoDisabled,'undo disabled at empty history');
  ok(s.moves==='0 MOVES','moves '+s.moves);noClipping(s);

  ctx=`${vp} drag (synthetic events, not real pointer drag)`;
  await drag(0,1);s=await snap();
  ok(/^SWAPPED APPLICANT ⇄ VISITOR\./.test(s.feedback)&&s.tone==='good'&&/AUTHORISED/.test(s.delta)&&s.fresh>=1&&s.door==='PROVEN',`drag feedback ${s.feedback}|${s.delta}|${s.door}`);
  await click('#undoButton');

  ctx=`${vp} keyboard`;
  if(!mobile){
    await cdp.ev(`document.querySelector('${slot(0)}').focus()`);
    await keys.Enter();s=await snap();
    ok(await cdp.ev(`document.querySelector('${slot(0)}').getAttribute('aria-pressed')`)==='true'&&s.active==='0','Enter selects, focus kept (active='+s.active+')');
    await keys.Escape();s=await snap();
    ok(s.targets===0&&/cancelled/.test(s.feedback),'Escape cancels');
    await keys.Tab();s=await snap();ok(s.active==='1','Tab moves to next stamp, got '+s.active);
    if(!NEG){const f=await cdp.ev(`(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2),b=document.querySelector('.control-bar').getBoundingClientRect();return {hit:!!h&&(h===e||e.contains(h)),cross:r.bottom>b.top&&r.top<b.bottom}})()`);
      ok(f.hit&&!f.cross,`[VIS:target-clear] stamp focused by Tab is obscured or under the control bar: ${JSON.stringify(f)}`);}
    await cdp.ev(`document.querySelector('${slot(0)}').focus()`);
    await keys.Space();await cdp.ev(`document.querySelector('${slot(1)}').focus()`);await keys.Enter();s=await snap();
    ok(/^SWAPPED APPLICANT ⇄ VISITOR/.test(s.feedback)&&s.door==='PROVEN',`keyboard swap: ${s.feedback}`);
    ok(s.active==='1','focus retained on activated slot after swap, got '+s.active);
    await keys.CtrlZ();s=await snap();
    ok(/^UNDONE/.test(s.feedback)&&s.door==='REFUSED','Ctrl+Z undo: '+s.feedback);
  }else ok(true,'keyboard skipped on touch run');

  ctx=`${vp} invalid submit`;
  await click('#submitCase');s=await snap();
  ok(/^SUBMISSION REFUSED\./.test(s.feedback)&&s.tone==='bad'&&s.door==='REFUSED'&&s.refused,`refused detained: ${s.feedback} refused=${s.refused}`);
  ok(s.lamp!=='rgb(74, 34, 32)','lamp lit when detained: '+s.lamp);noClipping(s);
  await shot(`${vp}-04-refused`);await settledShot(`${vp}-04-refused`);
  await arrange(1,['VISITOR','CLERK','APPLICANT']);
  await click('#submitCase');s=await snap();
  ok(s.door==='UNPROVEN'&&/^SUBMISSION REFUSED/.test(s.feedback),'refused unsupported');noClipping(s);

  ctx=`${vp} P1 void`;
  await click('#resetButton');await arrange(1,['CLERK','APPLICANT','VISITOR']);s=await snap();
  ok(s.door==='UNPROVEN'&&JSON.stringify(s.voidRows)==='["R1","R2"]'&&s.voidLine&&/VOID/.test(s.rulesRef),'void presentation');
  await layout('void');await shot(`${vp}-05-void-form`);await settledShot(`${vp}-05-void-form`);
  await click('#submitCase');s=await snap();ok(/^SUBMISSION REFUSED/.test(s.feedback),'void form submit refused');noClipping(s);
  report.puzzle1Sweep=await sweep(1,vp);

  ctx=`${vp} P1 solution`;
  await click('#resetButton');await swapClicks(0,1);await click('#submitCase');s=await snap();
  ok(s.door==='RELEASED'&&s.tone==='good'&&s.next,`P1 release: ${s.door} ${s.feedback}`);noClipping(s);
  await shot(`${vp}-06-released`);await layout('released');
  visualChecks(await vsnap(),{expectOutcome:'GOAL',solved:true});
  await settledShot(`${vp}-06-released`);
  await click('#nextButton');s=await snap();
  ok(s.caseIdx==='CASE 02 / 02'&&s.door==='REFUSED'&&!s.voidWord,'case 2 starts without VOID');noClipping(s);
  await layout('case 2');await shot(`${vp}-07-case2`);await settledShot(`${vp}-07-case2`);

  ctx=`${vp} P2 contradiction`;
  await swapClicks(1,2);s=await snap();
  ok(s.door==='CONTRADICTION'&&s.tone==='bad'&&/PROVEN: CLERK, AUTHORISED/.test(s.delta),`contradiction ${s.door} ${s.delta}`);
  await click('#submitCase');s=await snap();
  ok(s.door==='CONTRADICTION'&&/^SUBMISSION REFUSED/.test(s.feedback)&&s.refused,'contradiction submit refused');
  noClipping(s);await layout('contradiction');await shot(`${vp}-08-contradiction`);await settledShot(`${vp}-08-contradiction`);
  await click('#undoButton');ok((await snap()).door==='REFUSED','undo recovers from contradiction');
  report.puzzle2Sweep=await sweep(2,vp);

  ctx=`${vp} P2 solution`;
  await click('#resetButton');await swapClicks(0,3);await swapClicks(1,2);s=await snap();
  ok(s.door==='PROVEN','P2 solution proven');noClipping(s);await shot(`${vp}-09-p2-proven`);await settledShot(`${vp}-09-p2-proven`);
  await click('#submitCase');s=await snap();ok(s.door==='RELEASED'&&s.replay,'P2 release');noClipping(s);
  await layout('P2 released');
  visualChecks(await vsnap(),{expectOutcome:'GOAL',solved:true});
  await click('#replayButton');s=await snap();ok(s.caseIdx==='CASE 01 / 02'&&s.door==='REFUSED','replay returns to case 1');
  report.pageErrors=[...cdp.errors];cdp.errors.length=0;
  ok(report.pageErrors.length===0,'page errors: '+report.pageErrors.join(' | '));
  report.minButtonPx=Math.round(await cdp.ev(`[...document.querySelectorAll('button:not([hidden])')].map(b=>{const r=b.getBoundingClientRect();return Math.min(r.width,r.height)}).reduce((a,b)=>Math.min(a,b),999)`));
  coverageChecks('run');report.coverage=cov;
  report.checks=checks-before;report.failures=failures.length-failBefore;
  return report;
}

async function reducedMotion(){
  curVp='reduced-motion';cov=newCov();
  ctx='reduced-motion';const before=checks,fb=failures.length;
  await load(1366,768,{reduced:true});
  ctx='reduced-motion';
  const c=await cdp.ev(`(()=>{const d=getComputedStyle(document.querySelector('#door'));const l=getComputedStyle(document.querySelector('#doorLamp i'));
   return {doorTransition:d.transitionDuration,lampAnimation:l.animationName,emulated:matchMedia('(prefers-reduced-motion: reduce)').matches}})()`);
  ok(c.emulated,'reduced motion emulated');ok(/^0s(, 0s)*$/.test(c.doorTransition),'door transition '+c.doorTransition);ok(c.lampAnimation==='none','lamp animation '+c.lampAnimation);
  await swapClicks(0,1);let s=await snap();ok(s.door==='PROVEN','works under reduced motion');
  visualChecks(await vsnap(),{expectOutcome:'GOAL'});
  await click('#submitCase');s=await snap();ok(s.door==='RELEASED','release under reduced motion');
  await shot('reduced-motion-released');
  visualChecks(await vsnap(),{expectOutcome:'GOAL',solved:true});
  await settledShot('reduced-motion-released');
  coverageChecks('reduced');
  return {...c,coverage:cov,checks:checks-before,failures:failures.length-fb};
}

const reports=[];let reducedReport,liveBefore=null,liveAfter=null,negSha=null;

async function main(){
  if(!CHROME)throw new Error('Chrome not found; set CHROME_PATH');
  if(PREFIX&&NEG)throw new Error('[NC:input] PREFIX_CONTROL=1 cannot be combined with NEGATIVE_CONTROL_CSS; refusing to run');
  if(existsSync(EVIDENCE)&&readdirSync(EVIDENCE).length>0)throw new Error(`evidence directory is not empty, refusing to overwrite: ${EVIDENCE}`);
  let negB64='';
  if(NEG){
    if(!existsSync(NEG_CSS))throw new Error(`[NC:input] negative-control CSS not found: ${NEG_CSS}`);
    if(NEG_CSS.toLowerCase()===resolve(LIVE_CSS).toLowerCase())throw new Error('[NC:input] negative-control CSS must not be the live src/bureau.css');
    negSha=sha256File(NEG_CSS);
    if(negSha!==EXPECT_NEG_CSS)throw new Error(`[NC:input] negative-control CSS SHA-256 ${negSha} != expected ${EXPECT_NEG_CSS}`);
    negB64=readFileSync(NEG_CSS).toString('base64');
  }
  profile=mkdtempSync(join(tmpdir(),'syllogism-chrome-'));
  const [httpPort,dbgPort]=[await freePort(),await freePort()];BASE=`http://127.0.0.1:${httpPort}`;
  const srv=spawn('python',['-m','http.server',String(httpPort),'--bind','127.0.0.1'],{cwd:ROOT,stdio:'ignore'});children.push(srv);
  const chrome=spawn(CHROME,['--headless=new',`--remote-debugging-port=${dbgPort}`,'--remote-debugging-address=127.0.0.1',`--user-data-dir=${profile}`,
    '--no-first-run','--no-default-browser-check','--disable-extensions','--disable-sync','--disable-background-networking','about:blank'],{stdio:'ignore'});children.push(chrome);
  let target;
  for(let i=0;i<80&&!target;i++){await sleep(250);try{const list=await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();target=list.find(t=>t.type==='page');}catch{}}
  if(!target)throw new Error('Chrome DevTools endpoint did not start');
  for(let i=0;i<40;i++){try{if((await fetch(BASE+'/index.html')).ok)break;}catch{}await sleep(150);}
  cdp=new CDP(target.webSocketDebuggerUrl);await cdp.ready;
  for(const d of ['Page','Runtime','Log','Network'])await cdp.send(d+'.enable');
  // No HTTP cache: every navigation must fetch (and, in negative mode, intercept) the stylesheet.
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  if(NEG){
    cdp.on('Fetch.requestPaused',p=>{
      const url=(p.request&&p.request.url)||'';
      if(!/\/src\/bureau\.css(\?|$)/.test(url)){intercept.unexpected.push(url);
        cdp.send('Fetch.continueRequest',{requestId:p.requestId}).catch(e=>intercept.errors.push(`continue ${url}: ${e.message}`));return;}
      intercept.pending++;
      cdp.send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,
        responseHeaders:[{name:'Content-Type',value:'text/css; charset=utf-8'},{name:'Cache-Control',value:'no-store'}],body:negB64})
        .then(()=>{intercept.served++;navServed++;},e=>intercept.errors.push(`fulfil ${url}: ${e.message}`))
        .finally(()=>{intercept.pending--;});
    });
    await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/src/bureau.css*',requestStage:'Request'}]});
  }
  for(const [vp,w,h,o] of RUN_VIEWPORTS){
    try{reports.push(await run(vp,w,h,o));}catch(e){curVp=vp;recordFailure(`[${vp}] aborted: ${e.message}`);reports.push({vp,aborted:e.message});
      if(!NEG&&cdp&&cdp.errors.length){recordFailure(`[${vp}] page errors before abort: ${cdp.errors.join(' | ')}`);cdp.errors.length=0;}}
  }
  try{reducedReport=await reducedMotion();}catch(e){curVp='reduced-motion';recordFailure('[reduced-motion] aborted: '+e.message);}
  if(!NEG){curVp='reduced-motion';ctx='reduced-motion';ok(cdp.errors.length===0,`page errors during the reduced-motion run: ${cdp.errors.join(' | ')}`);cdp.errors.length=0;}
}

function negativeVerdict(){
  const reasons=[],visBy=new Map();
  for(const f of failMeta){
    if(f.kind==='VIS'){if(!visBy.has(f.vp))visBy.set(f.vp,new Set());visBy.get(f.vp).add(f.tag);}
    else reasons.push(`unexpected non-visual failure: ${f.msg}`);
  }
  for(const vp of NC_VIEWPORTS)for(const t of NC_REQUIRED_PER_VP)if(!(visBy.get(vp)&&visBy.get(vp).has(t)))reasons.push(`expected [VIS:${t}] failure at ${vp} did not occur`);
  for(const t of NC_REQUIRED_ANY_VP)if(![...visBy.values()].some(s=>s.has(t)))reasons.push(`expected [VIS:${t}] failure did not occur at any viewport`);
  if(intercept.navigations===0||intercept.served<intercept.navigations)reasons.push(`interception served ${intercept.served} stylesheet(s) over ${intercept.navigations} navigation(s)`);
  if(intercept.errors.length)reasons.push(`interception errors: ${intercept.errors.join(' | ')}`);
  if(intercept.unexpected.length)reasons.push(`unexpected intercepted URLs: ${intercept.unexpected.join(' | ')}`);
  return {pass:reasons.length===0,reasons,visualFailureTagsByViewport:Object.fromEntries([...visBy].map(([k,v])=>[k,[...v].sort()]))};
}

/**
 * Pre-fix control verdict. PASS: every report and mandatory check ran, all four defects detected, nothing
 * unexpected failed. INCONCLUSIVE: as PASS except that one hit-test-proven UX-01 obstruction stopped the
 * defect-viewport flow, so its remaining checks were NOT run. FAIL: anything else.
 */
function prefixVerdict(){
  const reasons=[],found=new Map(),notRun=[];let ux01Stop=null;
  const add=(vp,t)=>{if(!found.has(vp))found.set(vp,new Set());found.get(vp).add(t);};
  for(const o of obstructions){
    if(!ux01Stop&&DEFECT_VPS.includes(o.vp)&&o.ux01&&(!o.hitOk||o.cross))ux01Stop=o;
    else reasons.push(`obstruction not attributable to a single UX-01 stop at ${DEFECT_VPS.join(',')}: ${JSON.stringify(o)}`);
  }
  for(const f of failMeta){
    if(DEFECT_VPS.includes(f.vp)){
      if(f.kind==='VIS'&&PREFIX_DEFECT_TAGS.includes(f.tag)){add(f.vp,f.tag);continue;}
      if(!f.kind&&PREFIX_LAYOUT_MSG.test(f.msg)){add(f.vp,'layout-message');continue;}
      if(!f.kind&&ux01Stop&&f.vp===ux01Stop.vp&&f.msg.startsWith(`[${f.vp}] aborted: [UX-OBSTRUCTED]`)){add(f.vp,'ux01-obstruction');continue;}
    }else if(f.kind==='VIS'&&PREFIX_ALLOWED_ELSEWHERE.includes(f.tag)){add(f.vp,f.tag);continue;}
    reasons.push(`unexpected failure at ${f.vp}: ${f.msg}`);
  }
  if(reports.length!==RUN_VIEWPORTS.length)reasons.push(`expected ${RUN_VIEWPORTS.length} viewport report(s), got ${reports.length}`);
  for(const [vp] of RUN_VIEWPORTS){const r=reports.find(x=>x.vp===vp);
    if(!r){reasons.push(`missing report for ${vp}`);continue;}
    if(r.aborted){
      if(ux01Stop&&vp===ux01Stop.vp&&r.aborted.startsWith('[UX-OBSTRUCTED]'))
        notRun.push(`${vp}: every check after "${ux01Stop.ctx}" (${ux01Stop.sel} at ${ux01Stop.x},${ux01Stop.y} covered by ${ux01Stop.hit} inside ${ux01Stop.hitIn}), including this viewport's coverage and page-error checks, was NOT run`);
      else reasons.push(`unexpected abort at ${vp}: ${r.aborted}`);
      continue;}
    if(!coverageRan.has(vp))reasons.push(`coverage checks did not run at ${vp}`);
    if(!Array.isArray(r.pageErrors))reasons.push(`page-error check did not run at ${vp}`);
    else if(r.pageErrors.length)reasons.push(`page errors at ${vp}: ${r.pageErrors.join(' | ')}`);
  }
  if(!reducedReport)reasons.push('reduced-motion report missing');
  else if(!coverageRan.has('reduced-motion'))reasons.push('reduced-motion coverage checks did not run');
  if(cdp&&cdp.errors.length)reasons.push(`page errors not attributed to any viewport: ${cdp.errors.join(' | ')}`);
  for(const [vp,t] of PREFIX_REQUIRED)if(!(found.get(vp)&&found.get(vp).has(t)))reasons.push(`required defect [VIS:${t}] not detected at ${vp}`);
  for(const t of PREFIX_REQUIRED_ANY)if(![...found.values()].some(s=>s.has(t)))reasons.push(`required defect [VIS:${t}] not detected at any viewport`);
  const status=reasons.length?'FAIL':(notRun.length?'INCONCLUSIVE':'PASS');
  return {status,pass:status==='PASS',reasons,notRun,obstruction:ux01Stop,detected:Object.fromEntries([...found].map(([k,v])=>[k,[...v].sort()]))};
}

(async()=>{
  try{
    liveBefore=sha256File(LIVE_CSS);
    if(liveBefore!==EXPECT_LIVE_CSS)throw new Error(`[CSS:live-hash] live src/bureau.css SHA-256 ${liveBefore} != expected ${EXPECT_LIVE_CSS}; refusing to run`);
    await main();
  }catch(e){curVp='harness';recordFailure('harness: '+e.message);}
  finally{
    await cleanup();
    try{liveAfter=sha256File(LIVE_CSS);}catch(e){liveAfter='UNREADABLE: '+e.message;}
  }
  ctx='harness';curVp='harness';
  ok(liveAfter===liveBefore,`[CSS:live-hash] live src/bureau.css changed during the run: before ${liveBefore}, after ${liveAfter}`);
  ok(liveAfter===EXPECT_LIVE_CSS,`[CSS:live-hash] live src/bureau.css after the run is ${liveAfter}, expected ${EXPECT_LIVE_CSS}`);
  const tagCounts={};for(const f of failMeta){const k=`${f.vp} ${f.kind?`${f.kind}:${f.tag}`:'untagged'}`;tagCounts[k]=(tagCounts[k]||0)+1;}
  const verdict=NEG?negativeVerdict():null;
  const pverdict=PREFIX?prefixVerdict():null;
  console.log(JSON.stringify({mode:NEG?'negative-control':PREFIX?'pre-fix-control':'normal',reports,reducedMotion:reducedReport,evidenceDir:EVIDENCE,
    liveCss:{path:LIVE_CSS,expected:EXPECT_LIVE_CSS,before:liveBefore,after:liveAfter},
    negativeControl:NEG?{path:NEG_CSS,sha256:negSha,expected:EXPECT_NEG_CSS,interception:intercept,verdict}:null,
    prefixControl:pverdict,obstructions,probes,coverageRan:[...coverageRan],
    failureTags:tagCounts},null,1));
  console.log(`\nCHECKS: ${checks}   FAILURES: ${failures.length}`);
  const seen=new Map();for(const f of failures){const k=f.replace(/sweep [A-Z,]+/,'sweep *');seen.set(k,(seen.get(k)||0)+1);}
  for(const [f,c] of [...seen].slice(0,60))console.log(` FAIL x${c} ${f}`);
  const liveOk=liveBefore===EXPECT_LIVE_CSS&&liveAfter===liveBefore;
  let pass;
  if(NEG){
    pass=liveOk&&verdict.pass;
    console.log(`\nNEGATIVE CONTROL: ${verdict.pass?'expected visual failures detected':'NOT CONFIRMED'}`);
    for(const r of verdict.reasons.slice(0,40))console.log(' REASON '+r);
  }else if(PREFIX){
    pass=liveOk&&pverdict.status==='PASS';
    console.log(`\nPRE-FIX CONTROL: ${liveOk?pverdict.status:'FAIL (live CSS integrity)'}`);
    console.log(' DETECTED '+JSON.stringify(pverdict.detected));
    for(const x of pverdict.notRun)console.log(' NOT RUN '+x);
    for(const r of pverdict.reasons.slice(0,60))console.log(' REASON '+r);
  }else pass=liveOk&&failures.length===0;
  console.log(`LIVE CSS: before ${liveBefore} after ${liveAfter} ${liveOk?'(unchanged, expected)':'(MISMATCH)'}`);
  console.log(`RESULT (${NEG?'negative control':PREFIX?'pre-fix control':'normal'}): ${PREFIX?(liveOk&&pverdict.status!=='FAIL'?pverdict.status:'FAIL'):(pass?'PASS':'FAIL')}`);
  process.exit(PREFIX&&liveOk&&pverdict.status==='INCONCLUSIVE'?2:(pass?0:1));
})();
