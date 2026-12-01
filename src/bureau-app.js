import {initialState,selectSlot,swapSlots,undo,reset,submit,nextCase,evaluate} from './bureau-engine.mjs';

const el=id=>document.getElementById(id);
let state=initialState(1);
let dragSource=null;
let flash=null;           // {indices:Set<number>, kind:'moved'|'restored'}, consumed by the next render
let deltaText='';         // what the last action did to the proven facts
let freshFacts=new Set(); // facts newly proven by the last action
let doorTimer=null;
let tone='neutral';
const LOCATIONS={
  1:['rule R1 condition','rule R2 condition','in-tray'],
  2:['rule O1 condition','rule O3 condition','rule O3 conclusion','in-tray']
};
const cues={
  DETAINED:{door:'REFUSED',small:'DETENTION HOLD',caption:'THE DOOR OBEYS THE LEDGER, NOT YOU.'},
  UNSUPPORTED:{door:'UNPROVEN',small:'NO AUTHORITY',caption:'NO PROOF. NO RELEASE.'},
  CONTRADICTION:{door:'CONTRADICTION',small:'ORDER 7',caption:'THE RECORD DISAGREES WITH ITSELF.'},
  GOAL:{door:'PROVEN',small:'AUTHORISED',caption:'THE DOOR HAS NO CHOICE.'}
};
const TONE_BY_OUTCOME={DETAINED:'bad',UNSUPPORTED:'warn',CONTRADICTION:'bad',GOAL:'good'};
function node(tag,className,text){
  const item=document.createElement(tag);
  if(className)item.className=className;
  if(text!==undefined)item.textContent=text;
  return item;
}
/** Form L-12 void marker. Only Puzzle 1 can be void; the engine reports ruleValid:true for Puzzle 2. */
function isFormVoid(puzzle,result){return puzzle===1&&result.ruleValid===false;}

/**
 * Classify an engine transition from the actual before/after states rather than
 * from the control that triggered it. Click-click (selectSlot), drag/drop and
 * keyboard swaps all grow history; Undo shrinks it.
 */
function classifyTransition(prev,next){
  if(prev.puzzle!==next.puzzle)return null;
  const changed=next.slots.map((w,i)=>w!==prev.slots[i]?i:-1).filter(i=>i>=0);
  if(changed.length!==2)return null;
  if(next.history.length>prev.history.length)return {type:'swap',changed};
  if(next.history.length<prev.history.length)return {type:'undo',changed};
  return null;
}

/** Run an engine transition, then derive human feedback from the before/after states. */
function act(kind,transition){
  const prev=state;
  const prevResult=evaluate(prev.puzzle,prev.slots);
  state=transition(prev);
  const result=evaluate(state.puzzle,state.slots);
  flash=null;deltaText='';freshFacts=new Set();
  if(state.puzzle!==prev.puzzle){tone='neutral';return;}
  const change=classifyTransition(prev,state);
  if(change){
    const [i,j]=change.changed;
    flash={indices:new Set(change.changed),kind:change.type==='undo'?'restored':'moved'};
    const added=result.facts.filter(f=>!prevResult.facts.includes(f));
    const removed=prevResult.facts.filter(f=>!result.facts.includes(f));
    freshFacts=new Set(added);
    deltaText=[added.length?`PROVEN: ${added.join(', ')}`:'',removed.length?`WITHDRAWN: ${removed.join(', ')}`:'']
      .filter(Boolean).join(' · ')||'NO CHANGE TO THE PROVEN FACTS.';
    if(change.type==='swap'){
      const a=prev.slots[i],b=prev.slots[j];
      state={...state,notice:`SWAPPED ${a} ⇄ ${b}. ${result.explanation}`};
      tone=TONE_BY_OUTCOME[result.outcome];
    }else{
      state={...state,notice:`UNDONE: ${prev.slots[i]} and ${prev.slots[j]} are back in their earlier places. ${result.explanation}`};
      tone='neutral';
    }
  }else if(kind==='undo'){
    tone='warn'; // nothing to undo
  }else if(kind==='submit'){
    if(state.solved){tone='good';}
    else{
      tone='bad';state={...state,notice:`SUBMISSION REFUSED. ${result.explanation}`};
      refuseDoor();
    }
  }else if(kind==='reset'){
    tone='neutral';state={...state,notice:'Case reset to its opening record.'};
  }else{
    tone='neutral'; // selecting, cancelling or any move without a state transition
  }
}
function refuseDoor(){
  const door=el('door');
  door.classList.remove('refused');void door.offsetWidth;door.classList.add('refused');
  clearTimeout(doorTimer);doorTimer=setTimeout(()=>door.classList.remove('refused'),700);
}
function classToken(word, index) {
  const btn=node('button','class-token',word);
  const selected=state.selected===index;
  btn.type='button';btn.draggable=!state.solved;btn.dataset.slot=String(index);
  const where=LOCATIONS[state.puzzle][index];
  btn.setAttribute('aria-label',`${word}, ${where}. ${selected?'Selected. Choose another stamp to swap with.':'Press to select for swapping.'}`);
  btn.setAttribute('aria-pressed',String(selected));
  if(selected)btn.classList.add('selected');
  else if(state.selected!==null&&!state.solved)btn.classList.add('swap-target');
  if(flash&&flash.indices.has(index))btn.classList.add(flash.kind==='restored'?'restored':'moved');
  if(state.solved)btn.disabled=true;
  btn.addEventListener('click',()=>{act('select',s=>selectSlot(s,index));render();});
  btn.addEventListener('dragstart',event=>{
    if(state.solved){event.preventDefault();return;}
    dragSource=index;
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('text/plain',String(index));
  });
  btn.addEventListener('dragover',event=>{
    if(dragSource===null||dragSource===index||state.solved)return;
    event.preventDefault();event.dataTransfer.dropEffect='move';btn.classList.add('drop-target');
  });
  btn.addEventListener('dragleave',()=>btn.classList.remove('drop-target'));
  btn.addEventListener('drop',event=>{
    event.preventDefault();btn.classList.remove('drop-target');
    const src=Number(event.dataTransfer.getData('text/plain'));
    if(!Number.isInteger(src)||src===index||dragSource!==src)return;
    dragSource=null;act('swap',s=>swapSlots(s,src,index));render();
  });
  btn.addEventListener('dragend',()=>{dragSource=null;document.querySelectorAll('.drop-target').forEach(e=>e.classList.remove('drop-target'));});
  return btn;
}
function rule(id,from,to,slotIndex,consequentSlotIndex,voided){
  const wrap=node('div','rule-row');wrap.dataset.rule=id;
  if(voided)wrap.classList.add('void');
  wrap.append(node('span','rule-id',id));
  const content=node('p','rule-sentence');
  content.append('EVERY PERSON CLASSED ');
  if(Number.isInteger(slotIndex))content.append(classToken(from,slotIndex));
  else content.append(node('strong','fixed-class',from));
  content.append(' IS CLASSED ');
  if(Number.isInteger(consequentSlotIndex))content.append(classToken(to,consequentSlotIndex));
  else content.append(node('strong','fixed-class',to));
  content.append('.');wrap.append(content);
  if(voided)wrap.append(node('span','void-stamp','VOID'));
  return wrap;
}
function renderRules(result){
  const rows=el('ruleRows');rows.replaceChildren();
  if(state.puzzle===1){
    // Only the two editable rules on Form L-12 are marked. The standing rule SR is
    // not marked void: its status under a void form is an unresolved spec question.
    const voided=isFormVoid(1,result);
    rows.append(rule('R1',state.slots[0],'DETAINED',0,undefined,voided));
    rows.append(rule('R2',state.slots[1],'ESCORTED',1,undefined,voided));
    el('standingId').textContent='SR';
    el('standingText').textContent='EVERY PERSON CLASSED ESCORTED IS CLASSED AUTHORISED.';
    el('ruleNote').textContent=voided
      ?'FORM VOID: R1 NAMES STAFF (CLERK). NO RULE ON THIS FORM MAY BE RELIED ON.'
      :'STAFF LIMITATION: R1 MAY NOT TARGET CLERK.';
    el('ruleNote').classList.toggle('void-note',voided);
    el('rulesHeading').textContent='CLASSIFICATION RULES';
    el('rulesRef').textContent=voided?'FORM L-12 · VOID':'FORM L-12';
    el('standingOrder').classList.remove('danger');
  }else{
    rows.append(rule('O1',state.slots[0],'FUGITIVE',0));
    rows.append(rule('F','FUGITIVE','DETAINED'));
    rows.append(rule('O3',state.slots[1],state.slots[2],1,2));
    rows.append(rule('C','CLERK','AUTHORISED'));
    el('standingId').textContent='ORDER 7';
    el('standingText').textContent='NO PERSON CLASSED DETAINED IS CLASSED AUTHORISED.';
    el('ruleNote').textContent='A CONTRADICTION PREVENTS RELEASE, NEVER REVISION.';
    el('ruleNote').classList.remove('void-note');
    el('rulesHeading').textContent='ORDERS & RULES';
    el('rulesRef').textContent='FORM R-27';
    el('standingOrder').classList.add('danger');
  }
  const tray=el('traySlot');tray.replaceChildren(classToken(state.slots.at(-1),state.slots.length-1));
}
function renderRecord(){
  el('recordTypeLabel').textContent=state.puzzle===1?'CLASS':'DECLARED';
  el('recordType').textContent=state.puzzle===1?'APPLICANT':'TWO CLASSES';
  const d=el('declarations');d.replaceChildren(node('p','','CASE DECLARATIONS'));
  const terms=state.puzzle===1?['APPLICANT']:['ESCAPEE','WITNESS'];
  for(const term of terms){
    const line=node('div','declaration');line.append('AVERY IS CLASSED ');line.append(node('strong','',term));line.append('.');d.append(line);
  }
}
function renderLedger(result){
  const target=el('ledgerSteps');target.replaceChildren();
  const chain=result.trace.map((item,i)=>{
    const line=node('div','ledger-line');line.append(node('span','line-number',`(${i+1})`));
    if(item.subject==='DETAINED')line.classList.add('bad');
    if(item.subject==='AUTHORISED')line.classList.add('good');
    if(item.kind==='inference'&&freshFacts.has(item.subject))line.classList.add('fresh');
    const phrase=item.kind==='record'?`AVERY IS CLASSED ${item.subject}.`:`THEREFORE AVERY IS CLASSED ${item.subject}.`;
    line.append(node('span','line-text',phrase));line.append(node('small','line-source',item.source));return line;
  });
  target.append(...chain);
  if(isFormVoid(state.puzzle,result)){
    const line=node('div','ledger-line void-line');
    line.append(node('span','line-number','(!)'));
    line.append(node('span','line-text','FORM L-12 IS VOID. NO RULE ON THIS FORM MAY BE RELIED ON.'));
    line.append(node('small','line-source','L-12'));
    target.append(line);
  }
  const verdict={DETAINED:'AVERY IS CLASSED DETAINED.',UNSUPPORTED:'RELEASE IS NOT PROVEN.',CONTRADICTION:'THE BUREAU PROVES BOTH.',GOAL:'AVERY IS CLASSED AUTHORISED.'};
  el('ledgerVerdict').textContent=verdict[result.outcome];
  el('ledgerExplanation').textContent=result.explanation;
  el('ledgerDelta').textContent=deltaText;
  el('ledgerTrace').textContent=`TRACE NO. T-00${state.puzzle}`;
}
function render(){
  const focused=document.activeElement&&document.activeElement.dataset?document.activeElement.dataset.slot:undefined;
  const result=evaluate(state.puzzle,state.slots);
  document.body.dataset.outcome=result.outcome;
  document.body.dataset.puzzle=String(state.puzzle);
  document.body.dataset.solved=String(state.solved);
  document.body.dataset.selecting=String(state.selected!==null);
  const cue=cues[result.outcome];
  el('caseIndex').textContent=`CASE 0${state.puzzle} / 02`;
  el('caseDot2').classList.toggle('active',state.puzzle===2);
  renderRecord();renderRules(result);renderLedger(result);
  el('doorResult').textContent=state.solved?'RELEASED':cue.door;
  el('submitSmall').textContent=state.solved?'CASE CLOSED':cue.small;
  el('doorCaption').textContent=state.solved?'THE BUREAU HAS BEEN OVERRULED BY ITS OWN PROOF.':cue.caption;
  const fb=el('feedback');
  fb.textContent=state.notice;
  fb.dataset.tone=state.solved?'good':tone;
  fb.title=state.notice;
  el('moves').textContent=`${state.moves} ${state.moves===1?'MOVE':'MOVES'}`;
  const undoBtn=el('undoButton');
  undoBtn.disabled=state.history.length===0||state.solved;
  undoBtn.textContent=state.history.length?`↶ UNDO (${state.history.length})`:'↶ UNDO';
  el('submitCase').disabled=state.solved;
  el('submitLabel').textContent=state.solved?'APPROVED':'SUBMIT';
  el('nextButton').hidden=!(state.solved&&state.puzzle===1);
  el('replayButton').hidden=!(state.solved&&state.puzzle===2);
  el('door').classList.toggle('released',state.solved);
  // Rendering rebuilds the word buttons; keep keyboard focus on the same slot.
  if(focused!==undefined){
    const again=document.querySelector(`.class-token[data-slot="${focused}"]:not(:disabled)`);
    if(again)again.focus({preventScroll:true});
  }
}
el('undoButton').addEventListener('click',()=>{act('undo',undo);render();});
el('resetButton').addEventListener('click',()=>{act('reset',reset);render();});
el('submitCase').addEventListener('click',()=>{act('submit',submit);render();});
el('nextButton').addEventListener('click',()=>{act('next',nextCase);render();el('submitCase').focus({preventScroll:true});});
el('replayButton').addEventListener('click',()=>{act('replay',()=>initialState(1));render();el('submitCase').focus({preventScroll:true});});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && state.selected!==null){
    state={...state,selected:null,notice:'Selection cancelled.'};tone='neutral';flash=null;deltaText='';render();
  }else if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&event.key.toLowerCase()==='z'){
    event.preventDefault();
    if(state.history.length&&!state.solved){act('undo',undo);render();}
  }
});
render();
