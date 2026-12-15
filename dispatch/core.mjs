// A synthetic shift starts at 09:00 UTC. Chat identifiers determine routing.
export const accounts = {
  'chat-17': {name:'Бюро «Маяк»', owner:21, reserve:32, minutes:60},
  'chat-42': {name:'Студия «Контур»', owner:26, reserve:34, minutes:90}
};
export const people = {21:'Группа А',32:'Дежурная группа Б',26:'Группа В',34:'Дежурная группа Г'};
export const kinds=['Поручение','Дополнение','Уточнение','Консультация','Претензия','Информация','Неоднозначно'];
export function classify(text){
  const rules=[
    [/претензи|жалоб/i,4,'Есть признак жалобы'],
    [/спасибо|принято/i,5,'Подтверждение получения'],
    [/сумм|уточняю/i,2,'Уточнение параметра поручения'],
    [/добавьте/i,1,'Дополнительное условие'],
    [/как оформить/i,3,'Запрос объяснения'],
    [/выстав(?:ьте|ить|и)\s+сч[её]т|подготов(?:ьте|ить|ь)/i,0,'Прямая просьба выполнить работу']
  ];
  const match=rules.find(([pattern])=>pattern.test(text));
  return match?{kind:kinds[match[1]],reason:match[2]}:{kind:kinds[6],reason:'Недостаточно контекста'};
}
const start=Date.UTC(2030,3,8,9);
export const clock=m=>new Date(start+m*60000).toISOString().slice(11,16);
export class Shift{
  constructor(){this.time=0;this.events=[];this.log=[];this.tasks=[];this.requests=[];this.mock=[];this.absent=new Set()}
  note(text){this.log.unshift(clock(this.time)+' · '+text)}
  accept(input){
    const prior=this.events.find(e=>e.id===input.id && e.chat===input.chat);
    if(prior){this.note('Повтор '+input.id+' · обработка пропущена');return prior}
    this.time++;
    const e={...input,at:this.time,...classify(input.text),status:'получено'};
    this.events.push(e);
    if(!accounts[e.chat])return this.hold(e,'Неизвестный ID чата');
    if(['Претензия','Неоднозначно','Консультация'].includes(e.kind))return this.hold(e,'Требуется решение оператора');
    return this.route(e);
  }
  hold(e,reason){e.status='проверка';e.issue=reason;this.note(e.id+' · '+reason);return e}
  resolve(e,{kind,chat,target}){
    if(e.status!=='проверка'||!accounts[chat]||!kinds.includes(kind)||kind==='Неоднозначно')return;
    e.routeChat=chat;e.kind=kind;e.target=target;e.manual=true;
    this.note(e.id+' · оператор подтвердил: '+kind);return this.route(e)
  }
  route(e){
    const chat=e.routeChat||e.chat, a=accounts[chat];
    if(e.kind==='Информация'){e.status='без задачи';this.note(e.id+' · информация принята');return e}
    const update=['Уточнение','Дополнение'].includes(e.kind);
    const candidates=this.tasks.filter(t=>t.chat===chat);
    const t=update && (e.target?candidates.find(t=>t.id===e.target):e.reply?candidates.find(t=>t.source===e.reply):candidates.length===1?candidates[0]:null);
    if(update&&!t)return this.hold(e,'Выберите задачу для обновления');
    const owner=t?t.owner:this.absent.has(a.owner)?a.reserve:a.owner;
    const due=t?t.due:this.time+a.minutes;
    e.payload=update?{method:'tasks.task.update',params:{taskId:t.id,fields:{DESCRIPTION:t.description+'\n'+e.text}}}:{method:'tasks.task.add',params:{fields:{TITLE:e.text,DESCRIPTION:e.text,RESPONSIBLE_ID:owner,DEADLINE:new Date(start+due*60000).toISOString()}}};
    this.requests.push(structuredClone(e.payload));e.owner=owner;e.due=due;
    if(e.fault==='reject'){e.response={error:'ROUTE_DISABLED'};e.status='отказ';this.note(e.id+' · отказ имитатора: маршрут отключён');return e}
    const task=t||{id:1001+this.mock.length,chat,source:e.id,owner,due};
    task.description=e.payload.params.fields.DESCRIPTION;
    if(!t)this.mock.push(task);
    if(e.fault==='timeout'){e.status='сверка';this.note(e.id+' · ответ потерян после отправки');return e}
    e.response={result:{task:{id:task.id}}};
    return this.link(e,task,update?'обновлена':'создана')
  }
  link(e,t,status){if(!this.tasks.includes(t))this.tasks.push(t);e.task=t.id;e.status=status;this.note(e.id+' · задача #'+t.id+' · '+status);return e}
  repair(e){if(e.status!=='отказ')return;e.fault=null;this.note('Оператор включил маршрут');return this.route(e)}
  reconcile(e){if(e.status!=='сверка')return;const t=this.mock.find(t=>t.source===e.id && t.chat===(e.routeChat||e.chat));if(t)return this.link(e,t,'найдена при сверке')}
  advance(){this.time+=65;this.note('Часы смены +65 мин');for(const t of this.tasks){if(t.due<this.time&&!t.escalated){t.escalated=true;this.note('SLA #'+t.id+' · уведомлён старший смены')}}}
}
