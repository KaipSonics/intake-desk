(() => {
'use strict';
const categories = ['sales','support','other'];
const states = {draft:'Черновик',review:'На проверке',crm_error:'Ошибка CRM',reconcile:'На сверке',sent:'Доставлено',closed:'Закрыто после сверки'};
const categoryText = {sales:'Продажи',support:'Поддержка',other:'Другое'};
const scenarios = {
 draft: {label:'Смета', email:'studio@example.test', message:'Нужна смета на ремонт небольшой студии. Подскажите, когда можно начать.'},
 duplicate: {label:'Повторная заявка', email:'studio@example.test', message:'Повторно пишу по смете на ремонт студии.'},
 review: {label:'Ручная проверка', email:'orbit@example.test', message:'Можно подробнее? Есть вопрос по предыдущему обращению.'},
 crm_error: {label:'Отказ CRM', email:'vector@example.test', message:'Нужна смета на ремонт переговорной. Хотим уложиться в этот месяц.'},
 reconcile: {label:'Тайм-аут CRM', email:'north@example.test', message:'Подготовьте смету на ремонт двух помещений.'},
 sent: {label:'Доставка в CRM', email:'motion@example.test', message:'Нужна смета для мастерской.'}
};
function empty(){return {rows:[], events:[]};}
function event(db,type,id,detail){db.events.unshift({at:new Date().toISOString(),type,id,detail});if(db.events.length>300)db.events.length=300;}
function intake(db,input){
 const email=String(input.email??'').trim().toLowerCase(), message=String(input.message??'').trim();
 if(email.length>254||!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)*\.test$/.test(email)||message.length<1||message.length>3000)throw new Error('Проверьте адрес в домене .test и текст заявки (1–3000 символов).');
 const old=db.rows.find(r=>r.email===email);
 if(old){event(db,'duplicate',old.id,'Такой email уже в очереди. Новая запись и классификация пропущены.');return {id:old.id,state:'duplicate'};}
 if(db.rows.length>=100)throw new Error('В локальной песочнице максимум 100 записей. Сбросьте тестовые данные, чтобы продолжить.');
 const id=(db.rows.at(-1)?.id??0)+1;
 const confidence=/смет/i.test(message)?.95:.4;
 const category=confidence>=.8?'sales':'other', state=confidence>=.8?'draft':'review';
 db.rows.push({id,email,message,category,suggested:category,confidence,state,crmId:null,attempts:0});
 event(db,'received',id,'Входящий JSON принят, email нормализован.');
 event(db,state,id,confidence>=.8?'Локальное правило предложило «Продажи». CRM ещё не вызвана.':'Низкая уверенность. Оператор должен выбрать категорию.');
 return {id,state};
}
function payload(row,category){return {fields:{TITLE:'Intake #'+row.id+' · '+category,COMMENTS:row.message,EMAIL:[{VALUE:row.email,VALUE_TYPE:'WORK'}]}};}
function approve(db,id,category,mode){
 const r=db.rows.find(x=>x.id===id);
 if(!r)throw new Error('Заявка не найдена.');
 if(r.state==='sent')return r.state;
 if(!['draft','review','crm_error'].includes(r.state))throw new Error('Повтор заблокирован. Сначала нужна сверка в CRM.');
 if(!categories.includes(category)||!['sent','crm_error','reconcile'].includes(mode))throw new Error('Сначала выберите категорию заявки.');
 const previous=r.category;
 r.category=category;r.attempts++;
 event(db,'approved',id,previous===category?'Оператор подтвердил категорию «'+categoryText[category]+'».':'Оператор изменил категорию на «'+categoryText[category]+'».');
 r.state=mode;
 if(mode==='sent')r.crmId='MOCK-'+(1000+id);
 event(db,mode,id,mode==='sent'?'Локальный имитатор вернул '+r.crmId+'.':mode==='crm_error'?'Явный отказ имитатора. Безопасный повтор разрешён.':'Исход доставки неизвестен. Повтор заблокирован, проверьте наличие лида.');
 return r.state;
}
function reconcile(db,id,result){
 const r=db.rows.find(x=>x.id===id);
 if(!r||r.state!=='reconcile')throw new Error('Заявка не ожидает сверки.');
 if(result==='found'){r.state='sent';r.crmId='MOCK-'+(1000+id);event(db,'reconciled',id,'Оператор нашёл существующий тестовый лид '+r.crmId+'. Повторной отправки не было.');}
 else if(result==='not_found'){r.state='closed';event(db,'closed',id,'Тестовый лид не найден. Инцидент закрыт без повторной записи (только в песочнице).');}
 else throw new Error('Выберите результат сверки.');
}
function run(db,type){
 const s=scenarios[type];if(!s)throw new Error('Неизвестный сценарий.');
 if(type==='duplicate'){
  if(!db.rows.some(x=>x.email===s.email))intake(db,scenarios.draft);
  return intake(db,s);
 }
 let email=s.email;
 const n=db.rows.filter(r=>r.email===email||r.email.startsWith(email.replace('@','+'))).length;
 if(n)email=email.replace('@','+'+(n+1)+'@');
 const res=intake(db,{email,message:s.message});
 if(['sent','crm_error','reconcile'].includes(type))res.state=approve(db,res.id,'sales',type);
 return res;
}
function seed(){const db=empty();for(const t of ['draft','review','sent','crm_error','reconcile','duplicate'])run(db,t);return db;}
const api={empty,seed,states,categoryText,scenarios,intake,payload,approve,reconcile,run};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else window.Desk=Object.freeze(api);
})();
