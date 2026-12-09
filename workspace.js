(() => {
'use strict';
const $=id=>document.getElementById(id), E=Desk, key='kaipsonics.intake-desk.v2';
let db=E.seed(), canStore=true, selected=1, decided={};
try{const saved=JSON.parse(localStorage.getItem(key));if(saved&&Array.isArray(saved.rows)&&Array.isArray(saved.events))db=saved;}catch{canStore=false;}
if(!db.rows.some(x=>x.id===selected))selected=db.rows[0]?.id;
const n=(tag,text,klass)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(klass)a.className=klass;return a;};
function action(text,fn,primary=false){const b=n('button',text,primary?'primary':null);b.type='button';b.addEventListener('click',fn);return b;}
function update(fn,success,focus){
 try{let res=fn();let msg=typeof success==='function'?success(res):success;try{localStorage.setItem(key,JSON.stringify(db));canStore=true}catch{canStore=false}render();notice(msg);if(focus)$(focus)?.focus({preventScroll:true});return true;}catch(err){notice(err.message);return false;}
}
function notice(msg){$('notice').textContent=msg+(canStore?'':' · Хранилище недоступно: изменения временные.');}
function cardStatus(r){return n('small',E.states[r.state],'tag '+r.state);}
function renderEvents(target,events){target.replaceChildren();if(!events.length){target.append(n('li','Пока нет событий.','hint'));return;}for(const ev of events){const li=n('li',null,'event'),time=n('time',new Date(ev.at).toLocaleString('ru-RU'));time.dateTime=ev.at;li.append(time,n('span','#'+ev.id+' · '+ev.detail));target.append(li);}}
function render(){
 const pending=db.rows.filter(r=>['draft','review'].includes(r.state)).length, issues=db.rows.filter(r=>['crm_error','reconcile'].includes(r.state)).length, sent=db.rows.filter(r=>r.state==='sent').length;
 const counts=[['Всего заявок',db.rows.length],['На решение',pending],['Доставлено',sent],['Сбои / сверка',issues]];
 $('metrics').replaceChildren(...counts.map(([label,count])=>{const box=n('div',null,'metric');box.append(n('strong',count),n('span',label));return box;}));
 const filter=$('filter').value, visible=db.rows.filter(r=>filter==='all'||filter===r.state).reverse();
 const list=$('queue');list.replaceChildren();
 if(!visible.length)list.append(n('li','Нет заявок с этим статусом.','hint'));
 for(const r of visible){const li=n('li');const b=action('',()=>{selected=r.id;render();$('queue').querySelector('[aria-pressed=true]')?.focus();});b.className='lead';b.setAttribute('aria-pressed',String(r.id===selected));b.append(n('span','#'+r.id,'lead-id'),n('strong',r.email),cardStatus(r));li.append(b);list.append(li);}
 const row=visible.find(r=>r.id===selected)||visible[0], detail=$('detail');detail.replaceChildren();
 if(row)renderDetail(row,detail);else detail.append(n('p','Выберите другой фильтр или создайте заявку.'));
 renderEvents($('events'),db.events);
}
function disclosure(parent,title,body){const d=n('details');d.append(n('summary',title),body);parent.append(d);return d;}
function renderDetail(r,detail){
 const title=n('h3','Заявка #'+r.id,'subject');title.id='active-ticket';title.tabIndex=-1;
 detail.append(cardStatus(r),title,n('div',r.email+' · попыток доставки: '+r.attempts+(r.crmId?' · '+r.crmId:''),'meta'),n('p',r.message,'message'));
 detail.append(n('p','Локальная классификация: '+E.categoryText[r.suggested??r.category]+', оценка правила '+Math.round(r.confidence*100)+'%.','hint'));
 const ops=n('div',null,'actions'), payload=n('pre'), col=n('div',null,'decision');
 const drawPayload=cat=>payload.textContent=JSON.stringify(E.payload(r,cat||r.category),null,2);
 if(['draft','review','crm_error'].includes(r.state)){
  const field=n('div'), label=n('label','Категория для CRM'), select=n('select');select.id='category';label.htmlFor=select.id;
  select.append(new Option('Выберите категорию',''),...Object.entries(E.categoryText).map(([v,t])=>new Option(t,v)));
  select.value=decided[r.id]??(r.state==='review'?'':r.category);
  select.addEventListener('change',()=>{decided[r.id]=select.value;drawPayload(select.value);});
  field.append(label,select);
  const modes=[['sent',r.state==='crm_error'?'Повторить отправку':'Подтвердить и отправить'],['crm_error','Сымитировать отказ'],['reconcile','Сымитировать тайм-аут']];
  for(const [mode,label] of modes){if(r.state==='crm_error'&&mode==='crm_error')continue;ops.append(action(label,()=>{selected=r.id;$('filter').value='all';update(()=>E.approve(db,r.id,select.value,mode),'#'+r.id+' · '+E.states[mode],'active-ticket');if(!select.value)select.focus();},mode==='sent'));}
  col.append(field,ops);detail.append(col);
  if(r.state==='crm_error')detail.append(n('p','Имитатор явно отказал. Запись можно повторить.','hint'));
  drawPayload(select.value);
 } else {
  drawPayload(r.category);
  if(r.state==='reconcile'){
   detail.append(n('p','Запись могла пройти. Повтор заблокирован. В реальной CRM оператор ищет лид по номеру заявки и email.','hint'));
   for(const [key,text] of [['found','Лид найден'],['not_found','Лид не найден']])ops.append(action(text,()=>{selected=r.id;$('filter').value='all';update(()=>E.reconcile(db,r.id,key),'Сверка записана. Повторной отправки не было.','active-ticket');},key==='found'));
   detail.append(ops);
  } else detail.append(n('p',r.state==='sent'?'Лид зафиксирован в локальном имитаторе. Повторная отправка не нужна.':'Сверка завершена. Повтор не выполнялся.','hint'));
 }
 disclosure(detail,'Входящий JSON',n('pre',JSON.stringify({email:r.email,message:r.message},null,2)));
 disclosure(detail,'Поля для CRM · без отправки',payload);
 const timeline=n('ol');renderEvents(timeline,db.events.filter(ev=>ev.id===r.id));disclosure(detail,'История этой заявки',timeline);
}
for(const [type, info] of Object.entries(E.scenarios))$('scenarios').append(action(info.label,()=>{
 update(()=>{const res=E.run(db,type);selected=res.id;$('filter').value='all';return res;},r=>r.state==='duplicate'?'Повтор привязан к заявке #'+r.id+'. Новая заявка не создана.':'#'+r.id+' · '+E.states[r.state]);
},type==='draft'));
$('filter').addEventListener('change',render);
$('form').addEventListener('submit',e=>{e.preventDefault();if(update(()=>{const res=E.intake(db,{email:$('email').value,message:$('message').value});selected=res.id;$('filter').value='all';return res;},r=>r.state==='duplicate'?'Повтор привязан к заявке #'+r.id+'.':'Заявка #'+r.id+' принята.'))e.target.reset();});
$('reset').addEventListener('click',()=>{if(!window.confirm('Сбросить изменения в этой песочнице и восстановить тестовые заявки?'))return;update(()=>{db=E.seed();selected=1;decided={};$('filter').value='all';},'Тестовые данные восстановлены.');});
$('export').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({mode:'browser-sandbox',events:db.events},null,2)],{type:'application/json'}));const a=n('a');a.href=url;a.download='intake-desk-events.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notice('Подготовлен JSON журнала этой песочницы.');});
render();
})();
