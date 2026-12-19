(()=>{'use strict';
const $=id=>document.getElementById(id);
const UI={prompt:$('prompt'),slots:$('slots'),tiles:$('tiles'),progress:$('progress'),undo:$('undo'),reset:$('reset'),hearAnswer:$('hearAnswer'),hearPrompt:$('prompt'),shuffle:$('shuffle'),sentence:$('sentence'),speed:$('speed'),speedValue:$('speedValue'),answerPanel:$('answerPanel'),ghost:$('dragghost'),questionSelect:$('questionSelect'),questionCount:$('questionCount'),questionList:$('questionList'),questionForm:$('questionForm'),saveQuestion:$('saveQuestion'),cancelEdit:$('cancelEdit'),formTitle:$('formTitle'),exportBank:$('exportBank'),importFile:$('importFile'),bankMessage:$('bankMessage'),nextQuestion:$('nextQuestion'),tokenEditor:$('tokenEditor'),editorWarnings:$('editorWarnings'),promptSpeakText:$('promptSpeakText'),previewPrompt:$('previewPrompt'),previewQuestion:$('previewQuestion'),pronunciationTips:$('pronunciationTips'),recordingOnly:$('recordingOnly'),recordingCount:$('recordingCount'),modeChinese:$('modeChinese'),modeEnglish:$('modeEnglish'),mainHeading:$('mainHeading'),practiceHeading:$('practiceHeading'),tileHeading:$('tileHeading'),questionHint:$('questionHint'),bankInputLabel:$('bankInputLabel'),bankInputHelp:$('bankInputHelp'),modeNote:$('modeNote'),englishWordLabel:$('englishWordLabel'),promptHint:$('promptHint'),dragGuide:$('dragGuide'),pronunciationSettings:$('pronunciationSettings')};
const STORAGE_KEY='reading-drag-question-bank-v1',ENGLISH_STORAGE_KEY='reading-drag-english-bank-v1',SETTINGS_KEY='reading-drag-preferences-v1';
let language='zh';
function storageKey(){return language==='en'?ENGLISH_STORAGE_KEY:STORAGE_KEY;}
function isEnglish(){return language==='en';}
const ENGLISH_DEFAULTS=['cat','dog','sun'];
function validEnglish(value){return typeof value==='string'&&/^[a-zA-Z]{2,12}$/.test(value);}
const POLYPHONIC=new Set(Array.from('長行著重樂得地了還好會都沒只數種發量角相差參藏乾朝中薄強解調轉便當空降背省教彈結露傳應大難分為興血處率撒單扇冠折提假'));
let editorDraft=[];
const VALID_CHECKS=new Set(['unchecked','verified','needs-recording']);
function deviceLabel(){
 const ua=navigator.userAgent||'';
 if(/iPad|Macintosh/.test(ua)&&navigator.maxTouchPoints>1)return 'iPad／iPadOS 瀏覽器';
 if(/Android/.test(ua))return 'Android 瀏覽器';
 if(/iPhone/.test(ua))return 'iPhone 瀏覽器';
 return '目前瀏覽器';
}
function checkedStatus(raw){return VALID_CHECKS.has(raw?.pronunciationStatus)?raw.pronunciationStatus:'unchecked';}
function recordingCount(q){return q.tokens.filter(t=>t.pronunciationStatus==='needs-recording').length;}


const DEFAULT_QUESTIONS=['我想喝水','我要去學校','今天很開心'];
let bank=[],current=0,editing=null,target=[],tiles=[],selected=[],history=[],active=null,voices=[];
// A vertical bar separates a word card. Without bars, preserve one-character cards for older questions.
function tokensOf(source){
 const text=String(source||'').trim();
 return text.includes('|')?text.split('|').map(part=>part.trim()):Array.from(text);
}
function displayText(source){return tokensOf(source).join('');}
function valid(text){
 if(typeof text!=='string'||text!==text.trim()||text.length>120||/[\r\n]/.test(text))return false;
 const words=tokensOf(text);
 return words.length>=1&&words.length<=20&&words.every(w=>w.length>0&&Array.from(w).length<=12&&!w.includes('|'))&&Array.from(words.join('')).length<=60;
}
function normalizeInput(text){return String(text).trim().replace(/\s*\|\s*/g,'|');}
function makeId(){return (typeof crypto!=='undefined'&&crypto.randomUUID)?crypto.randomUUID():'q-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
// v13: preserve independent token identities and each written character's intended reading.
function asToken(raw,i){
 const text=String(raw?.text??raw?.char??'');
 const chars=Array.from(text);
 const readings=Array.isArray(raw?.readings)?raw.readings:Array.isArray(raw?.zhuyin)?raw.zhuyin:null;
 return {id:typeof raw?.id==='string'&&raw.id?raw.id:'t'+i,text,readings:chars.map((_,j)=>typeof readings?.[j]==='string'?readings[j].slice(0,16):''),speakText:typeof raw?.speakText==='string'?raw.speakText.slice(0,120):'',pronunciationStatus:checkedStatus(raw),verifiedDevice:typeof raw?.verifiedDevice==='string'?raw.verifiedDevice.slice(0,100):'',verifiedAt:typeof raw?.verifiedAt==='string'?raw.verifiedAt.slice(0,40):''};
}
function upgrade(raw){
 const text=raw.text;
 const pieces=tokensOf(text);
 let incoming=Array.isArray(raw.tokens)&&raw.tokens.map(t=>t?.text).join('')===pieces.join('')&&raw.tokens.length===pieces.length?raw.tokens:pieces.map(text=>({text}));
 return {id:typeof raw.id==='string'&&raw.id?raw.id:makeId(),text,tokens:incoming.map(asToken),promptSpeakText:typeof raw.promptSpeakText==='string'?raw.promptSpeakText.slice(0,120):''};
}
function validQuestion(q){
 if(!q||!valid(q.text))return false;
 if(!Array.isArray(q.tokens)||q.tokens.length!==tokensOf(q.text).length)return false;
 const originals=tokensOf(q.text);
 return q.tokens.every((t,i)=>t&&t.text===originals[i]&&typeof t.id==='string'&&Array.isArray(t.readings)&&t.readings.length===Array.from(t.text).length&&t.readings.every(r=>typeof r==='string'&&r.length<=16)&&typeof t.speakText==='string'&&t.speakText.length<=120&&VALID_CHECKS.has(t.pronunciationStatus)&&typeof t.verifiedDevice==='string'&&t.verifiedDevice.length<=100&&typeof t.verifiedAt==='string'&&t.verifiedAt.length<=40)&&typeof q.promptSpeakText==='string'&&q.promptSpeakText.length<=120;
}
function signature(q){return JSON.stringify([q.text,q.tokens.map(t=>[t.readings,t.speakText]),q.promptSpeakText]);}
function warningsFor(q){
 const warnings=[];
 q.tokens.forEach((t,i)=>{
  const chars=Array.from(t.text);
  chars.forEach((ch,j)=>{if(POLYPHONIC.has(ch)&&!t.readings[j])warnings.push(`第 ${i+1} 張「${t.text}」的「${ch}」可能是破音字，建議確認讀音。`);});
  if(t.pronunciationStatus==='needs-recording')warnings.push(`「${t.text}」已標記需要錄音（v14 才提供音檔功能）。`);
  else if(POLYPHONIC.has(chars.find(c=>POLYPHONIC.has(c)))&&t.pronunciationStatus==='unchecked')warnings.push(`「${t.text}」尚未確認發音，請先試聽；若有誤可標記需要錄音。`);
 });
 return [...new Set(warnings)];
}
function draftQuestion(text){return upgrade({id:editing||makeId(),text,tokens:editorDraft,promptSpeakText:UI.promptSpeakText.value.trim()});}
function syncEditor(){
 if(isEnglish()){UI.tokenEditor.replaceChildren();UI.editorWarnings.textContent=validEnglish(UI.sentence.value.trim())?'每個英文字母各為一張字卡；點字母聽名稱，整個單字按英文發音。':'請輸入 2～12 個英文字母，例如 cat、dog、sun。';return;}
 const text=normalizeInput(UI.sentence.value);
 if(!valid(text)){UI.tokenEditor.replaceChildren();UI.editorWarnings.textContent='請先輸入有效題目（最多 20 張詞卡，每張最多 12 字）。';return;}
 const parts=tokensOf(text);
 const previous=editorDraft;
 editorDraft=parts.map((t,i)=>{
  const source=previous[i]?.text===t?previous[i]:{text:t};
  return asToken(source,i);
 });
 UI.tokenEditor.replaceChildren();
 editorDraft.forEach((token,i)=>{
  const box=document.createElement('div');box.className='pronunciation-card';
  const title=document.createElement('strong');title.textContent=`第 ${i+1} 張詞卡：${token.text}`;box.append(title);
  const chars=document.createElement('div');chars.className='reading-grid';
  Array.from(token.text).forEach((ch,j)=>{
   const label=document.createElement('label');label.className='reading-label';label.textContent=`${ch} 的注音`;
   const field=document.createElement('input');field.type='text';field.maxLength=16;field.placeholder='選填';field.value=token.readings[j]||'';field.setAttribute('aria-label',`第 ${i+1} 張字卡第 ${j+1} 字 ${ch} 的注音`);
   field.addEventListener('input',()=>{token.readings[j]=field.value.trim();resetVerification(token);syncVerification();showWarnings();});label.append(field);chars.append(label);
  });box.append(chars);
  const speechLabel=document.createElement('label');speechLabel.textContent='替代朗讀文字 speakText（選填）';speechLabel.className='speech-label';
  const speech=document.createElement('input');speech.type='text';speech.maxLength=120;speech.placeholder='不填則讀原字卡';speech.value=token.speakText||'';
  speech.addEventListener('input',()=>{token.speakText=speech.value;resetVerification(token);syncVerification();showWarnings();});speechLabel.append(speech);box.append(speechLabel);
  const test=document.createElement('button');test.type='button';test.className='btn secondary preview-btn';test.textContent='🔊 試聽這張字卡';test.addEventListener('click',()=>speak(token.speakText||token.text));box.append(test);
  const verifySection=document.createElement('div');verifySection.className='verify-section';
  const verifyLabel=document.createElement('label');verifyLabel.className='speech-label';verifyLabel.textContent='試聽後的發音檢查狀態';
  const statusSelect=document.createElement('select');statusSelect.className='verification-select';statusSelect.setAttribute('aria-label',`${token.text} 的發音檢查狀態`);
  [['unchecked','尚未確認'],['verified','發音正確，已確認'],['needs-recording','發音錯誤，需要錄音']].forEach(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;statusSelect.append(option);});
  statusSelect.value=token.pronunciationStatus;
  const verificationMeta=document.createElement('p');verificationMeta.className='verification-meta';
  function syncVerification(){statusSelect.value=token.pronunciationStatus;verificationMeta.textContent=token.pronunciationStatus==='verified'?`確認裝置：${token.verifiedDevice||'未記錄'}；時間：${token.verifiedAt||'未記錄'}。在其他裝置仍須重新確認。`:token.pronunciationStatus==='needs-recording'?'已加入待錄音清單；目前仍使用 TTS，尚未提供指定音檔播放。':'尚未確認。請先試聽，再記錄結果。';}
  statusSelect.addEventListener('change',()=>{token.pronunciationStatus=statusSelect.value;token.verifiedDevice=token.pronunciationStatus==='verified'?deviceLabel():'';token.verifiedAt=token.pronunciationStatus==='verified'?new Date().toISOString():'';syncVerification();showWarnings();});
  verifyLabel.append(statusSelect);verifySection.append(verifyLabel,verificationMeta);box.append(verifySection);syncVerification();
  UI.tokenEditor.append(box);
 });showWarnings();
}
function resetVerification(token){token.pronunciationStatus='unchecked';token.verifiedDevice='';token.verifiedAt='';}
function showWarnings(){
 if(isEnglish()){syncEditor();return;}
 const text=normalizeInput(UI.sentence.value);
 if(!valid(text)){UI.editorWarnings.textContent='題目格式尚未符合限制。';return;}
 const q=draftQuestion(text);const warnings=warningsFor(q);
 UI.editorWarnings.textContent=warnings.length?'出題提醒（不阻止儲存）：\n'+warnings.join('\n'):'未發現常用破音字缺少標註的提醒；仍請試聽確認。';
}
function saveBank(){try{localStorage.setItem(storageKey(),JSON.stringify({version:3,language,questions:bank,currentId:bank[current]?.id||null}));return true;}catch{message('無法寫入本機儲存空間，請匯出 JSON 備份。',true);return false;}}
function message(text,isError=false){UI.bankMessage.textContent=text;UI.bankMessage.classList.toggle('error',isError);}
function restore(){
 try{const raw=localStorage.getItem(storageKey());if(raw){const data=JSON.parse(raw);if(Array.isArray(data.questions)){
  const ids=new Set();bank=data.questions.filter(q=>q&&typeof q==='object'&&valid(q.text)&&(!isEnglish()||validEnglish(q.text))).map(upgrade).filter(q=>validQuestion(q)&&!ids.has(q.id)&&(ids.add(q.id),true)).slice(0,1000);
  const idx=bank.findIndex(q=>q.id===data.currentId);current=idx>=0?idx:0;
 }}const prefs=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}');if(Number(prefs.speed)>=.5&&Number(prefs.speed)<=1.2)UI.speed.value=Number(prefs.speed).toFixed(1);}catch{bank=[];}
 if(!bank.length)bank=(isEnglish()?ENGLISH_DEFAULTS:DEFAULT_QUESTIONS).map(text=>upgrade({id:makeId(),text}));
 UI.speedValue.textContent=Number(UI.speed.value).toFixed(1)+' 倍';
}
// All full-sentence playback paths use the same per-card pronunciation corrections.
// A deliberately entered full-sentence override has priority; otherwise combine
// each card's approved speakText (when present) in its current order.
function spokenCardText(card){return card?.speakText?.trim()||card?.char||card?.text||'';}
function spokenSequence(cards){return cards.map(spokenCardText).join('');}
function spokenPrompt(question){return isEnglish()?question.text:(question.promptSpeakText?.trim()||spokenSequence(question.tokens));}
function spokenAnswer(cards,question){
 const filled=cards.filter(Boolean);
 if(isEnglish())return filled.map(card=>card.char).join('');
 const sameOrder=filled.length===question.tokens.length&&filled.every((card,i)=>card.id===i);
 // The full-sentence override applies only to the actual correct card order.
 return sameOrder&&question.promptSpeakText?.trim()?question.promptSpeakText.trim():spokenSequence(filled);
}
function speak(text,kind='word'){
 if(!text)return;
 if(!('speechSynthesis' in window)){UI.progress.textContent='這個瀏覽器不支援語音朗讀';return;}
 const engine=window.speechSynthesis;engine.cancel();
 const u=new SpeechSynthesisUtterance(isEnglish()&&kind==='letter'?String(text).toUpperCase():text);
 const lang=isEnglish()?'en-US':'zh-TW';
 u.lang=lang;u.rate=Number(UI.speed.value);u.pitch=1;u.volume=1;
 const candidate=voices.find(v=>v.lang.toLowerCase()===lang.toLowerCase())||voices.find(v=>v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));
 if(candidate)u.voice=candidate;
 engine.speak(u);
}
function refreshVoices(){if('speechSynthesis' in window)voices=speechSynthesis.getVoices();}refreshVoices();if('speechSynthesis' in window)speechSynthesis.addEventListener?.('voiceschanged',refreshVoices);
function scramble(arr){const a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function countFilled(){return selected.filter(Boolean).length;}
function firstEmpty(){return selected.findIndex(x=>x===null);}
function remember(){history.push([...selected]);if(history.length>100)history.shift();}
// Hit testing always uses the actual fingertip coordinates, not the preview box.
// Bounding rectangles also work reliably while a dragged element captures the pointer.
function containsPoint(rect,x,y){return x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom;}
function findSlotAt(x,y){
 const slots=UI.slots.querySelectorAll('[data-slot]');
 for(const slot of slots){if(containsPoint(slot.getBoundingClientRect(),x,y))return Number(slot.dataset.slot);}
 return -1;
}
function findTileAreaAt(x,y){return containsPoint(UI.tiles.getBoundingClientRect(),x,y);}
function positionPreview(x,y){
 // PointerEvent.clientX/clientY and getBoundingClientRect() are both viewport
 // coordinates. On iPadOS the visual viewport can shift/scale separately from
 // fixed-position elements, particularly after rotation or page zoom.
 // Measure where the PREVIEW actually rendered and correct any discrepancy.
 // This avoids assuming fixed-position CSS pixels equal finger coordinates.
 const ghost=UI.ghost;
 ghost.style.left=`${x}px`;
 ghost.style.top=`${y}px`;
 ghost.style.display='flex';
 ghost.classList.add('active');
 for(let i=0;i<2;i++){
  const r=ghost.getBoundingClientRect();
  const dx=x-(r.left+r.width/2);
  const dy=y-(r.top+r.height/2);
  if(Math.abs(dx)<0.4&&Math.abs(dy)<0.4)break;
  const left=parseFloat(ghost.style.left)||0;
  const top=parseFloat(ghost.style.top)||0;
  ghost.style.left=`${left+dx}px`;
  ghost.style.top=`${top+dy}px`;
 }
}

function highlightSlot(index){UI.slots.querySelectorAll('.slot').forEach((slot,i)=>slot.classList.toggle('hover-slot',i===index));}
function highlightReturnZone(on){UI.tiles.classList.toggle('return-zone',on);}
function stopDrag(){
 // Every exit path must hide the floating preview, even if the pointer state was lost.
 const previous=active;
 active=null;
 previous?.element?.classList.remove('dragging');
 UI.ghost.classList.remove('active');
 UI.ghost.style.display='none';
 UI.ghost.textContent='';
 UI.ghost.style.left='';UI.ghost.style.top='';
 highlightSlot(-1);
 highlightReturnZone(false);
 if(previous){try{if(previous.element?.hasPointerCapture(previous.pointerId))previous.element.releasePointerCapture(previous.pointerId);}catch{}}
}
function dragMove(e){
 if(!active||active.pointerId!==e.pointerId)return;
 if(e.buttons===0&&e.pointerType==='mouse'){stopDrag();return;}
 if(Math.hypot(e.clientX-active.startX,e.clientY-active.startY)>10)active.moved=true;
 if(!active.moved)return;
 active.element?.classList.add('dragging');
 UI.ghost.textContent=active.char;UI.ghost.style.setProperty('--units',String(Array.from(active.char).length));
 positionPreview(e.clientX,e.clientY);
 highlightSlot(findSlotAt(e.clientX,e.clientY));
 highlightReturnZone(active.sourceIndex>=0&&findTileAreaAt(e.clientX,e.clientY));
}
function dragEnd(e){
 if(!active||active.pointerId!==e.pointerId)return;
 const {id,sourceIndex,moved}=active;
 const dest=findSlotAt(e.clientX,e.clientY);
 const returning=sourceIndex>=0&&findTileAreaAt(e.clientX,e.clientY);
 stopDrag();
 if(!moved)return; // A tap never changes the answer.
 if(returning)clearAt(sourceIndex);
 else if(dest>=0)moveCard(id,dest,sourceIndex);
}
// Capture at window level to catch release outside a card or the answer area.
window.addEventListener('pointermove',dragMove,true);
window.addEventListener('pointerup',dragEnd,true);
window.addEventListener('pointercancel',stopDrag,true);
window.addEventListener('blur',stopDrag);
window.addEventListener('pagehide',stopDrag);
// A rotation, viewport shift or zoom changes the touch coordinate system.
// Cancel a gesture in progress instead of letting a stale drag drop into a wrong slot.
window.addEventListener('orientationchange',stopDrag);
window.addEventListener('resize',stopDrag);
if(window.visualViewport){
 window.visualViewport.addEventListener('resize',stopDrag);
 window.visualViewport.addEventListener('scroll',stopDrag);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopDrag();});
window.addEventListener('touchend',()=>{if(active&&active.pointerType==='touch')stopDrag();},{capture:true,passive:true});
window.addEventListener('touchcancel',stopDrag,{capture:true,passive:true});
// Avoid page panning during active finger-drag on iPad Chrome/WebKit.
window.addEventListener('touchmove',e=>{if(active&&active.pointerType==='touch'&&e.cancelable)e.preventDefault();},{capture:true,passive:false});

function begin(q){stopDrag();target=q.tokens.map(t=>({...t,char:t.text}));tiles=scramble(target.map((token,i)=>({...token,id:i})));selected=Array(target.length).fill(null);history=[];UI.prompt.textContent=displayText(q.text);render();}
function selectQuestion(index){if(index<0||index>=bank.length)return;current=index;begin(bank[current]);renderBank();saveBank();}
function renderBank(){
 UI.questionCount.textContent=`共 ${bank.length} 題`;
 const pending=bank.reduce((n,q)=>n+recordingCount(q),0);
 UI.recordingCount.textContent=isEnglish()?'英文模式：一個字母一張卡':`待錄音：${pending} 張詞卡`;
 UI.questionSelect.replaceChildren();UI.questionList.replaceChildren();
 bank.forEach((q,i)=>{
  const pendingCount=recordingCount(q);
  const option=document.createElement('option');option.value=String(i);option.textContent=`${i+1}. ${displayText(q.text)}${pendingCount?'（待錄音 '+pendingCount+'）':''}`;UI.questionSelect.append(option);
  if(UI.recordingOnly.checked&&!pendingCount)return;
  const row=document.createElement('div');row.className='question-item'+(i===current?' current':'');
  const label=document.createElement('div');label.className='question-text';label.textContent=`${i+1}. ${displayText(q.text)}`;
  if(pendingCount){const badge=document.createElement('span');badge.className='needs-recording-badge';badge.textContent=`待錄音 ${pendingCount} 張`;label.append(document.createTextNode(' '),badge);}
  const use=document.createElement('button');use.type='button';use.className='btn secondary';use.textContent=i===current?'練習中':'選這題';use.disabled=i===current;use.addEventListener('click',()=>selectQuestion(i));
  const edit=document.createElement('button');edit.type='button';edit.className='btn secondary';edit.textContent='編輯';edit.addEventListener('click',()=>editQuestion(q.id));
  const del=document.createElement('button');del.type='button';del.className='btn muted';del.textContent='刪除';del.addEventListener('click',()=>deleteQuestion(q.id));
  row.append(label,use,edit,del);UI.questionList.append(row);
 });
 UI.questionSelect.value=String(current);UI.nextQuestion.disabled=bank.length<2;
 if(UI.recordingOnly.checked&&!UI.questionList.children.length){const empty=document.createElement('p');empty.className='note';empty.textContent='目前沒有標記需要錄音的詞卡。';UI.questionList.append(empty);}
}

function editQuestion(id){const q=bank.find(x=>x.id===id);if(!q)return;editing=id;UI.sentence.value=q.text;editorDraft=q.tokens.map(t=>asToken(t,0));UI.promptSpeakText.value=q.promptSpeakText||'';syncEditor();UI.formTitle.textContent='編輯題目';UI.saveQuestion.textContent='儲存修改';UI.cancelEdit.hidden=false;UI.sentence.focus();}
function exitEdit(){editing=null;editorDraft=[];UI.promptSpeakText.value='';UI.tokenEditor.replaceChildren();UI.editorWarnings.textContent='';UI.sentence.value='';UI.formTitle.textContent='新增題目';UI.saveQuestion.textContent='新增到題庫';UI.cancelEdit.hidden=true;}
function deleteQuestion(id){const idx=bank.findIndex(q=>q.id===id);if(idx<0)return;if(bank.length===1){message('題庫至少需要保留一題。可以編輯這道題目。',true);return;}if(!confirm(`確定刪除「${bank[idx].text}」？`))return;bank.splice(idx,1);if(editing===id)exitEdit();if(idx<current)current--;else if(idx===current)current=Math.min(current,bank.length-1);begin(bank[current]);renderBank();saveBank();message('題目已刪除。');}
function moveCard(itemId,index,sourceIndex=-1){
 if(index<0||index>=target.length)return;
 const item=tiles.find(t=>t.id===itemId);if(!item)return;
 if(sourceIndex===index)return;
 if(sourceIndex===-1&&selected.some(t=>t?.id===itemId))return;
 const displaced=selected[index];remember();
 if(sourceIndex>=0){selected[index]=item;selected[sourceIndex]=displaced||null;}
 else {selected[index]=item;} // 已有字時，以新字替換，原字回到下方字卡
 render();
}
function clearAt(index){if(!selected[index])return;remember();selected[index]=null;render();}
function setupDrag(node,item,sourceIndex){
 node.addEventListener('pointerdown',e=>{
  if(e.button!==0||active)return;
  e.preventDefault();
  // Suppress Safari/iPadOS native image dragging and text selection.
  node.draggable=false;
  speak(isEnglish()?item.char:(item.speakText||item.char),isEnglish()?'letter':'word');
  active={id:item.id,char:item.char,sourceIndex,element:node,startX:e.clientX,startY:e.clientY,moved:false,pointerId:e.pointerId,pointerType:e.pointerType};
  try{node.setPointerCapture(e.pointerId);}catch{}
 });
 node.addEventListener('lostpointercapture',()=>{if(active?.element===node)stopDrag();});
 node.addEventListener('dragstart',e=>e.preventDefault());
 node.addEventListener('contextmenu',e=>e.preventDefault());
 // Keyboard can pronounce a card but cannot inadvertently fill an answer slot.
 node.addEventListener('keydown',e=>{
  if(e.key===' '||e.key==='Enter'){
   e.preventDefault();
   speak(isEnglish()?item.char:(item.speakText||item.char),isEnglish()?'letter':'word');UI.progress.textContent=sourceIndex>=0?'請將答案字卡拖回下方選字卡區，才能取消':'使用滑鼠或手指將字卡拖到答案格';
  }
 });
}

function render(){
 UI.slots.replaceChildren();
 target.forEach((ch,i)=>{
  const column=document.createElement('div');column.className='slot-col';
  const slot=document.createElement('div');slot.className='slot'+(selected[i]?' filled':'');slot.style.setProperty('--units',String(Math.max(Array.from(ch.text).length,Array.from(selected[i]?.char||'').length))); slot.dataset.slot=String(i);slot.setAttribute('aria-label',`答案第${i+1}格，${selected[i]?'已填入'+selected[i].char:'空白'}`);
  if(selected[i]){
   const value=document.createElement('span');value.className='slot-value';value.textContent=selected[i].char;slot.append(value);
   slot.tabIndex=0;
   slot.setAttribute('aria-label',`第${i+1}格是${selected[i].char}。拖回下方選字卡區可取消，或拖到其他答案格。`);
   setupDrag(slot,selected[i],i);
  }
  column.append(slot);UI.slots.append(column);
 });
 UI.tiles.replaceChildren();
 tiles.forEach(item=>{const used=selected.some(t=>t?.id===item.id);const btn=document.createElement('button');btn.type='button';btn.className='tile'+(used?' used':'');btn.textContent=item.char;btn.style.setProperty('--units',String(Array.from(item.char).length));btn.setAttribute('aria-label',`字卡${item.char}，拖放到任一答案格`);btn.disabled=used; if(!used)setupDrag(btn,item,-1);UI.tiles.append(btn);});
 const filled=countFilled();UI.undo.disabled=history.length===0;UI.reset.disabled=filled===0;UI.hearAnswer.disabled=filled===0;
 UI.progress.textContent=`已填入 ${filled} / ${target.length} 張字卡`+(filled===target.length?(isEnglish()?' · 可以朗讀拼出的單字':' · 可以朗讀句子，自行檢查排列'):' · 可任意放入空格');
}
UI.undo.textContent='↶ 復原上一步';
UI.undo.addEventListener('click',()=>{if(history.length){selected=history.pop();render();}});
UI.reset.addEventListener('click',()=>{if(countFilled()===0)return;remember();selected=Array(target.length).fill(null);render();});
UI.hearAnswer.addEventListener('click',()=>speak(spokenAnswer(selected,bank[current])));
UI.hearPrompt.addEventListener('click',()=>speak(spokenPrompt(bank[current])));
UI.shuffle.addEventListener('click',()=>{stopDrag();selected=Array(target.length).fill(null);history=[];tiles=scramble(tiles);render();});
UI.recordingOnly.addEventListener('change',renderBank);
UI.questionSelect.addEventListener('change',()=>selectQuestion(Number(UI.questionSelect.value)));
UI.nextQuestion.addEventListener('click',()=>selectQuestion((current+1)%bank.length));
UI.sentence.addEventListener('input',syncEditor);
UI.promptSpeakText.addEventListener('input',showWarnings);
UI.previewPrompt.addEventListener('click',()=>{const raw=normalizeInput(UI.sentence.value);if(valid(raw))speak(spokenPrompt(draftQuestion(raw)));});
UI.previewQuestion.addEventListener('click',()=>speak(spokenPrompt(bank[current])));
UI.questionForm.addEventListener('submit',e=>{
 e.preventDefault();const text=isEnglish()?UI.sentence.value.trim().toLowerCase():normalizeInput(UI.sentence.value);
 if(isEnglish()&&!validEnglish(text)){message('英文單字請輸入 2～12 個英文字母，不使用空格、數字或標點。',true);return;}
 if(!valid(text)){message('請輸入 1～20 張詞卡，每張最多 12 字。',true);return;}
 const q=isEnglish()?upgrade({id:editing||makeId(),text,promptSpeakText:''}):draftQuestion(text);
 if(!validQuestion(q)){message('字卡與題目不一致，請重新確認分詞。',true);return;}
 const match=bank.find(x=>signature(x)===signature(q)&&x.id!==editing);
 if(match){message('已經有完全相同的題目及發音設定。若讀音不同，請調整注音或替代文字。',true);return;}
 if(editing){const idx=bank.findIndex(x=>x.id===editing);if(idx<0)return;bank[idx]=q;current=idx;message('題目與發音設定已儲存。');}
 else{if(bank.length>=1000){message('題庫已達 1000 題上限。',true);return;}bank.push(q);current=bank.length-1;message('已新增題目與發音資料。');}
 exitEdit();begin(bank[current]);renderBank();saveBank();
});
UI.cancelEdit.addEventListener('click',exitEdit);
UI.exportBank.addEventListener('click',()=>{
 const obj={app:'認字拼句',version:3,language,exportedAt:new Date().toISOString(),questions:bank};
 const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`${isEnglish()?'英文拼字':'中文認字'}_題庫_v14.0_${new Date().toISOString().slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);message(`已匯出 ${bank.length} 題（${isEnglish()?'英文':'中文'}題庫）。`);
});
UI.importFile.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{
 if(file.size>3*1024*1024)throw Error('檔案超過 3 MB。');
 const data=JSON.parse(await file.text());
 const incomingLanguage=Array.isArray(data)?'zh':(data.language||'zh');
 if(incomingLanguage!==language)throw Error(`這是${incomingLanguage==='en'?'英文':'中文'}題庫，請先切換到相對應的模式再匯入。`);
 const list=Array.isArray(data)?data:data?.questions;
 if(!Array.isArray(list)||!list.length||list.length>1000)throw Error('JSON 需要 1～1000 道題目。');
 const incoming=[];
 for(const raw of list){const q=typeof raw==='string'?upgrade({id:makeId(),text:isEnglish()?raw.toLowerCase():raw}):raw&&valid(raw.text)?upgrade(raw):null;if(!q||!validQuestion(q)||(isEnglish()&&!validEnglish(q.text)))throw Error('題庫中有無效的題目或字卡資料。');incoming.push(q);}
 const distinct=[];const seen=new Set();for(const q of incoming){const key=signature(q);if(!seen.has(key)){distinct.push(q);seen.add(key);}}
 const mode=document.querySelector('input[name="importMode"]:checked')?.value||'merge';
 if(mode==='replace'&&!confirm(`確定以匯入的 ${distinct.length} 道題目取代目前 ${bank.length} 題？請先備份。`))return;
 let added=0;if(mode==='replace'){bank=distinct.map(q=>({...q,id:makeId()}));current=0;added=bank.length;}
 else{const existing=new Set(bank.map(signature));const additions=distinct.filter(q=>!existing.has(signature(q)));if(bank.length+additions.length>1000)throw Error('合併後超過 1000 題。');for(const q of additions){bank.push({...q,id:makeId()});added++;}}
 exitEdit();begin(bank[current]);renderBank();saveBank();message(mode==='replace'?`已取代，共 ${added} 題。`:`匯入成功：新增 ${added} 題，略過 ${distinct.length-added} 筆相同內容與發音設定。`);
 }catch(err){message('匯入失敗：'+err.message,true);}finally{UI.importFile.value='';}});
UI.questionForm.addEventListener('reset',e=>{e.preventDefault();exitEdit();});
UI.previewPrompt.disabled=false;
function switchLanguage(next){
 if(next===language)return;
 stopDrag();if('speechSynthesis' in window)window.speechSynthesis.cancel();
 exitEdit();language=next;bank=[];current=0;UI.recordingOnly.checked=false;
 UI.modeChinese.classList.toggle('selected',!isEnglish());UI.modeEnglish.classList.toggle('selected',isEnglish());
 UI.modeChinese.setAttribute('aria-pressed',String(!isEnglish()));UI.modeEnglish.setAttribute('aria-pressed',String(isEnglish()));
 UI.mainHeading.textContent=isEnglish()?'認識字母、拼英文單字':'看字、聽字、拼句子';
 UI.practiceHeading.textContent=isEnglish()?'② 拼英文單字':'② 拼句子';
 UI.tileHeading.textContent=isEnglish()?'③ 選字母卡':'③ 選字卡';
 UI.hearAnswer.textContent=isEnglish()?'🔊 朗讀我的單字':'🔊 朗讀我的句子';
 UI.promptHint.textContent=isEnglish()?'點一下題目，聽完整英文單字的發音。':'點一下題目，聽整句發音（| 分隔符號不會出現在題目）';
 UI.dragGuide.textContent=isEnglish()?'按住字母會朗讀英文字母名稱；拖到答案格才會填入。單純點一下只會發音。可自由排列、交換或拖回取消，不會自動判斷對錯。按「朗讀我的單字」聽拼出的內容。':'按住字卡會發音，拖到想放的答案格才會填入；單純點一下不會填字。已放入的字可以拖到其他格；若要取消，請將該字拖回下方選字卡區。輕點不會移除。答案不判對錯。';
 UI.questionHint.textContent=isEnglish()?'選擇英文單字，各字母會自動變成一張卡。':'從題庫選擇句子，下面會自動產生打亂的字卡。';
 UI.bankInputLabel.textContent=isEnglish()?'英文單字（2～12 個字母）':'練習句子／詞卡（最多 20 張卡）';
 UI.bankInputHelp.textContent=isEnglish()?'輸入 cat、dog、sun 等英文單字，程式會自動拆成字母卡。英文字母點擊朗讀字母名稱，拼字答案朗讀整個單字。':'使用半形 | 分隔詞卡，例如：今天|玩的|很|開心。題目會顯示「今天玩的很開心。」；不加 | 的舊題目維持一字一卡。';
 UI.sentence.placeholder=isEnglish()?'例如：cat':'例如：今天|玩的|很|開心。';
 UI.sentence.setAttribute('maxlength',isEnglish()?'12':'120');
 UI.pronunciationSettings.hidden=isEnglish();UI.recordingOnly.parentElement.hidden=isEnglish();
 UI.englishWordLabel.hidden=!isEnglish();UI.modeNote.textContent=isEnglish()?'英文：點字母聽字母名稱；拖入答案格後按朗讀，聽拼成的英文單字。':'中文：保留逐字注音、speakText 校正和發音檢查。';
 UI.editorWarnings.textContent='';UI.bankMessage.textContent='';
 restore();selectQuestion(current);
 try{localStorage.setItem('reading-drag-active-language-v1',language);}catch{}
}
UI.modeChinese.addEventListener('click',()=>switchLanguage('zh'));
UI.modeEnglish.addEventListener('click',()=>switchLanguage('en')); 
UI.speed.addEventListener('input',()=>{UI.speedValue.textContent=Number(UI.speed.value).toFixed(1)+' 倍';try{localStorage.setItem(SETTINGS_KEY,JSON.stringify({speed:Number(UI.speed.value)}));}catch{}});
restore();selectQuestion(current);
try{if(localStorage.getItem('reading-drag-active-language-v1')==='en')switchLanguage('en');}catch{}
if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
 let reloaded=false;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(!reloaded){reloaded=true;window.location.reload();}
 });
 window.addEventListener('load',async()=>{
  try{
   const registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
   await registration.update();
  }catch(error){console.warn('離線功能更新失敗',error);}
 });
}
})();
