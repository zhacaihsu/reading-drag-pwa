(()=>{'use strict';
const $=id=>document.getElementById(id);
const UI={prompt:$('prompt'),slots:$('slots'),tiles:$('tiles'),progress:$('progress'),undo:$('undo'),reset:$('reset'),hearAnswer:$('hearAnswer'),hearPrompt:$('prompt'),shuffle:$('shuffle'),sentence:$('sentence'),speed:$('speed'),speedValue:$('speedValue'),answerPanel:$('answerPanel'),ghost:$('dragghost'),questionSelect:$('questionSelect'),questionCount:$('questionCount'),questionList:$('questionList'),questionForm:$('questionForm'),saveQuestion:$('saveQuestion'),cancelEdit:$('cancelEdit'),formTitle:$('formTitle'),exportBank:$('exportBank'),importFile:$('importFile'),bankMessage:$('bankMessage'),nextQuestion:$('nextQuestion')};
const STORAGE_KEY='reading-drag-question-bank-v1',SETTINGS_KEY='reading-drag-preferences-v1';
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
function saveBank(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify({version:1,questions:bank,currentId:bank[current]?.id||null}));return true;}catch{message('無法寫入本機儲存空間，請匯出 JSON 備份。',true);return false;}}
function message(text,isError=false){UI.bankMessage.textContent=text;UI.bankMessage.classList.toggle('error',isError);}
function restore(){try{const raw=localStorage.getItem(STORAGE_KEY);if(raw){const data=JSON.parse(raw);if(Array.isArray(data.questions)){const seen=new Set();bank=data.questions.filter(q=>q&&typeof q==='object'&&valid(q.text)&&typeof q.id==='string'&&q.id.length<120&&!seen.has(q.text)&&(seen.add(q.text),true)).slice(0,1000);const idx=bank.findIndex(q=>q.id===data.currentId);current=idx>=0?idx:0;}}const prefs=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}');if(Number(prefs.speed)>=.5&&Number(prefs.speed)<=1.2)UI.speed.value=Number(prefs.speed).toFixed(1);}catch{bank=[];}if(!bank.length)bank=DEFAULT_QUESTIONS.map(text=>({id:makeId(),text}));
 UI.speedValue.textContent=Number(UI.speed.value).toFixed(1)+' 倍';}
function speak(text){if(!text)return;if(!('speechSynthesis' in window)){UI.progress.textContent='這個瀏覽器不支援語音朗讀';return;}const engine=window.speechSynthesis;engine.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='zh-TW';u.rate=Number(UI.speed.value);u.pitch=1;u.volume=1;const voice=voices.find(v=>v.lang.toLowerCase()==='zh-tw')||voices.find(v=>v.lang.toLowerCase().startsWith('zh'));if(voice)u.voice=voice;engine.speak(u);}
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
 // The centre of the glyph and the placement point are the same point.
 UI.ghost.style.left=`${x}px`;
 UI.ghost.style.top=`${y}px`;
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
 UI.ghost.style.display='flex';
 UI.ghost.classList.add('active');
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
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopDrag();});
window.addEventListener('touchend',()=>{if(active&&active.pointerType==='touch')stopDrag();},{capture:true,passive:true});
window.addEventListener('touchcancel',stopDrag,{capture:true,passive:true});

function begin(text){stopDrag();target=tokensOf(text);tiles=scramble(target.map((char,id)=>({char,id})));selected=Array(target.length).fill(null);history=[];UI.prompt.textContent=displayText(text);render();}
function selectQuestion(index){if(index<0||index>=bank.length)return;current=index;begin(bank[current].text);renderBank();saveBank();}
function renderBank(){UI.questionCount.textContent=`共 ${bank.length} 題`;UI.questionSelect.replaceChildren();UI.questionList.replaceChildren();bank.forEach((q,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=`${i+1}. ${displayText(q.text)}`;UI.questionSelect.append(option);const row=document.createElement('div');row.className='question-item'+(i===current?' current':'');const label=document.createElement('div');label.className='question-text';label.textContent=`${i+1}. ${displayText(q.text)}`;const use=document.createElement('button');use.type='button';use.className='btn secondary';use.textContent=i===current?'練習中':'選這題';use.disabled=i===current;use.addEventListener('click',()=>selectQuestion(i));const edit=document.createElement('button');edit.type='button';edit.className='btn secondary';edit.textContent='編輯';edit.addEventListener('click',()=>editQuestion(q.id));const del=document.createElement('button');del.type='button';del.className='btn muted';del.textContent='刪除';del.addEventListener('click',()=>deleteQuestion(q.id));row.append(label,use,edit,del);UI.questionList.append(row);});UI.questionSelect.value=String(current);UI.nextQuestion.disabled=bank.length<2;}
function editQuestion(id){const q=bank.find(x=>x.id===id);if(!q)return;editing=id;UI.sentence.value=q.text;UI.formTitle.textContent='編輯題目';UI.saveQuestion.textContent='儲存修改';UI.cancelEdit.hidden=false;UI.sentence.focus();}
function exitEdit(){editing=null;UI.sentence.value='';UI.formTitle.textContent='新增題目';UI.saveQuestion.textContent='新增到題庫';UI.cancelEdit.hidden=true;}
function deleteQuestion(id){const idx=bank.findIndex(q=>q.id===id);if(idx<0)return;if(bank.length===1){message('題庫至少需要保留一題。可以編輯這道題目。',true);return;}if(!confirm(`確定刪除「${bank[idx].text}」？`))return;bank.splice(idx,1);if(editing===id)exitEdit();if(idx<current)current--;else if(idx===current)current=Math.min(current,bank.length-1);begin(bank[current].text);renderBank();saveBank();message('題目已刪除。');}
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
  speak(item.char);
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
   speak(item.char);UI.progress.textContent=sourceIndex>=0?'請將答案字卡拖回下方選字卡區，才能取消':'使用滑鼠或手指將字卡拖到答案格';
  }
 });
}

function render(){
 UI.slots.replaceChildren();
 target.forEach((ch,i)=>{
  const column=document.createElement('div');column.className='slot-col';
  const slot=document.createElement('div');slot.className='slot'+(selected[i]?' filled':'');slot.style.setProperty('--units',String(Math.max(Array.from(ch).length,Array.from(selected[i]?.char||'').length))); slot.dataset.slot=String(i);slot.setAttribute('aria-label',`答案第${i+1}格，${selected[i]?'已填入'+selected[i].char:'空白'}`);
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
 UI.progress.textContent=`已填入 ${filled} / ${target.length} 張字卡`+(filled===target.length?' · 可以朗讀句子，自行檢查排列':' · 可任意放入空格');
}
UI.undo.textContent='↶ 復原上一步';
UI.undo.addEventListener('click',()=>{if(history.length){selected=history.pop();render();}});
UI.reset.addEventListener('click',()=>{if(countFilled()===0)return;remember();selected=Array(target.length).fill(null);render();});
UI.hearAnswer.addEventListener('click',()=>speak(selected.map(x=>x?.char||'').join('')));
UI.hearPrompt.addEventListener('click',()=>speak(target.join('')));
UI.shuffle.addEventListener('click',()=>{stopDrag();selected=Array(target.length).fill(null);history=[];tiles=scramble(tiles);render();});
UI.questionSelect.addEventListener('change',()=>selectQuestion(Number(UI.questionSelect.value)));
UI.nextQuestion.addEventListener('click',()=>selectQuestion((current+1)%bank.length));
UI.questionForm.addEventListener('submit',e=>{e.preventDefault();const text=normalizeInput(UI.sentence.value);if(!valid(text)){message('請輸入 1～20 張字卡，詞語可用 | 分隔，標點可以保留。',true);return;}const match=bank.find(q=>q.text===text&&q.id!==editing);if(match){message('題庫已有相同題目，請選擇其他句子。',true);return;}if(editing){const idx=bank.findIndex(q=>q.id===editing);if(idx<0)return;bank[idx].text=text;current=idx;message('題目已修改並切換到這一題。');}else{if(bank.length>=1000){message('題庫已達 1000 題上限。',true);return;}bank.push({id:makeId(),text});current=bank.length-1;message('新題目已加入題庫。');}exitEdit();begin(bank[current].text);renderBank();saveBank();});UI.cancelEdit.addEventListener('click',exitEdit);
UI.exportBank.addEventListener('click',()=>{const obj={app:'認字拼句',version:1,exportedAt:new Date().toISOString(),questions:bank.map(q=>({text:q.text}))};const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`認字拼句_題庫_${new Date().toISOString().slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);message(`已匯出 ${bank.length} 題 JSON 題庫。`);});
UI.importFile.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{if(file.size>1024*1024)throw Error('檔案超過 1 MB，請選擇較小的 JSON 題庫。');const data=JSON.parse(await file.text());const list=Array.isArray(data)?data:data?.questions;if(!Array.isArray(list)||list.length===0||list.length>1000)throw Error('JSON 必須包含 1～1000 筆題目。');const texts=[];for(const raw of list){const value=typeof raw==='string'?raw:raw?.text;if(!valid(value))throw Error('發現無效題目：每筆須為 1～20 字，且不能有空白或標點。');texts.push(value);}const unique=[...new Set(texts)];const mode=document.querySelector('input[name="importMode"]:checked')?.value||'merge';if(mode==='replace'&&!confirm(`確定用匯入的 ${unique.length} 題取代目前全部 ${bank.length} 題？`))return;let added=0;if(mode==='replace'){bank=unique.map(text=>({id:makeId(),text}));added=bank.length;current=0;}else{const existing=new Set(bank.map(q=>q.text));const additions=unique.filter(text=>!existing.has(text));if(bank.length+additions.length>1000)throw Error('合併後超過 1000 題，請使用取代模式或精簡題庫。');for(const text of additions){bank.push({id:makeId(),text});added++;}}exitEdit();begin(bank[current].text);renderBank();saveBank();message(mode==='replace'?`已取代題庫，共 ${added} 題。`:`匯入完成：新增 ${added} 題，跳過 ${unique.length-added} 題重複題目。`);}catch(err){message(`匯入失敗：${err.message}`,true);}finally{UI.importFile.value='';}});
UI.speed.addEventListener('input',()=>{UI.speedValue.textContent=Number(UI.speed.value).toFixed(1)+' 倍';try{localStorage.setItem(SETTINGS_KEY,JSON.stringify({speed:Number(UI.speed.value)}));}catch{}});
restore();selectQuestion(current);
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
