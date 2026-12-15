import {Shift,accounts,people,kinds,clock} from './core.mjs?v=4';
import {scenarios} from './scenarios.mjs';
const el=id=>document.getElementById(id);
function add(parent,tag,text){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n}
function action(parent,text,fn){const b=add(parent,'button',text);b.className='primary';b.onclick=()=>{fn();render()};return b}
function select(parent,title,items,value){const label=add(parent,'label',title);const s=add(label,'select','');for(const [key,name] of items)s.add(new Option(name,key));s.value=value;return s}
let shift,index,selected,serial;
function panel(name){
 document.querySelector('.console').dataset.active=name;
 for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',b.dataset.page===name);
}
for(const b of document.querySelectorAll('nav button'))b.onclick=()=>panel(b.dataset.page);
for(const [i,[name]] of scenarios.entries())el('scenario').add(new Option(name,i));
function feed(){const item=scenarios[+el('scenario').value][1][index++];if(item)selected=shift.accept(item);render()}
function reset(){serial=0;el('body').value='';el('feedback').textContent='';panel('chat');shift=new Shift();index=0;if(+el('scenario').value===6)shift.absent.add(21);feed()}
function render(){
 const e=selected;for(const id of ['messages','decision','tasks','exceptions','journal'])el(id).replaceChildren();
 el('next').disabled=index>=scenarios[+el('scenario').value][1].length;
 for(const item of shift.events){
  const b=action(el('messages'),'',()=>{selected=item;panel('work')});
  b.className='bubble';b.setAttribute('aria-pressed',item===e);
  add(b,'small',clock(item.at)+' UTC · '+item.chat+' / '+item.id);
  add(b,'span',item.text);
  const tag=add(b,'small',item.kind+' · '+item.status);
  const tone={'проверка':'review','сверка':'reconcile','отказ':'crm_error','создана':'sent','обновлена':'sent'};
  tag.className='tag '+(tone[item.status]||'');
 }
 const d=el('decision'), a=accounts[e.routeChat||e.chat];
 add(d,'strong',e.kind+' · '+e.status);add(d,'p',e.reason+(e.manual?' · Решение подтверждено оператором':''));
 add(d,'p',(a?a.name:'Компания не определена')+' · '+(people[e.owner]||'Без назначения'));
 add(d,'small',(e.due?'Срок '+clock(e.due)+' UTC':'Срок не назначен')+' · '+(e.task?'Задача #'+e.task:'Нет подтверждённой связи'));
 const exchange=el('exchange');exchange.replaceChildren();add(exchange,'h3',e.id+' / '+e.chat);
 if(e.payload){
  add(exchange,'small','Метод имитатора');add(exchange,'pre',e.payload.method);
  const details=add(exchange,'details','');add(details,'summary','Параметры запроса');add(details,'pre',JSON.stringify(e.payload.params,null,2));
  add(exchange,'small','Ответ имитатора');add(exchange,'pre',e.response?JSON.stringify(e.response,null,2):'Тайм-аут · ответ не получен');
 }else add(exchange,'p','Для этого события запрос в CRM не отправлялся.');
 for(const t of shift.tasks){const box=add(el('tasks'),'article','');box.className='task';add(box,'strong','#'+t.id+' · '+people[t.owner]);add(box,'p',t.description);add(box,'small','До '+clock(t.due)+' UTC · '+(t.escalated?'Эскалация старшему смены':'На исполнении'))}
 if(!shift.tasks.length)add(el('tasks'),'p','Подтверждённых задач пока нет.');
 const pending=shift.events.filter(x=>['проверка','отказ','сверка'].includes(x.status));
 if(!pending.length)add(el('exceptions'),'p','Открытых исключений нет.');
 for(const x of pending){const box=add(el('exceptions'),'article','');box.className='exception';add(box,'strong',x.id+' · '+(x.status==='проверка'?x.issue:x.status));add(box,'p',x.text);
 if(x.status==='проверка'){
 const chat=select(box,'Компания ',Object.entries(accounts).map(([id,a])=>[id,a.name+' / '+id]),accounts[x.chat]?x.chat:'');
 const kind=select(box,'Решение ',kinds.slice(0,-1).map(k=>[k,k]),x.kind==='Неоднозначно'?'':x.kind);
 const target=select(box,'Связать с задачей ',[['','Автовыбор'],...shift.tasks.map(t=>[t.id,'#'+t.id])],'');
 const b=action(box,'Применить решение',()=>shift.resolve(x,{chat:chat.value,kind:kind.value,target:Number(target.value)}));
 const validate=()=>b.disabled=!chat.value||!kind.value;chat.onchange=kind.onchange=validate;validate()
 }else if(x.status==='отказ')action(box,'Исправить маршрут и повторить',()=>shift.repair(x));
 else action(box,'Сверить по ID события',()=>shift.reconcile(x))
 }
 for(const line of shift.log)add(el('journal'),'li',line)
}
el('compose').onsubmit=event=>{
 event.preventDefault();
 const text=el('body').value.trim();
 if(!text){el('body').focus();return}
 selected=shift.accept({id:'input-'+(++serial),chat:el('channel').value,text});
 el('body').value='';panel('work');render();
 el('feedback').textContent=selected.id+' · '+selected.kind+' · '+selected.status;
};
el('repeat').onclick=()=>{
 shift.accept({id:selected.id,chat:selected.chat,text:selected.text});render();
 el('feedback').textContent='Повтор '+selected.id+' пропущен. Запрос в CRM не отправлялся.';
};
el('next').onclick=feed;el('scenario').onchange=el('reset').onclick=reset;el('advance').onclick=()=>{shift.advance();render()};reset();
