import test from 'node:test';
import assert from 'node:assert/strict';
import {Shift} from './core.mjs';
import {scenarios} from './scenarios.mjs';
function run(i){const s=new Shift();for(const e of scenarios[i][1])s.accept(e);return s}
test('Одна задача, уточнение и благодарность',()=>{const s=run(0);assert.equal(s.tasks.length,1);assert.equal(s.events[0].task,s.events[1].task);assert.deepEqual(s.requests.map(p=>p.method),['tasks.task.add','tasks.task.update']);assert.match(s.tasks[0].description,/18 000/);assert.equal(s.events[2].status,'без задачи')});
test('Самостоятельные поручения и дубль',()=>{assert.equal(run(1).tasks.length,2);assert.equal(run(2).requests.length,1)});
test('Очередь ручных решений',()=>{for(const i of [3,4,5,10]){const s=run(i),e=s.events[0];assert.equal(s.requests.length,0);s.resolve(e,{chat:'chat-42',kind:'Поручение'});assert.equal(s.tasks[0].owner,26);s.resolve(e,{chat:'chat-42',kind:'Поручение'});assert.equal(s.tasks.length,1)}});
test('Резерв и однократная эскалация',()=>{const s=new Shift();s.absent.add(21);s.accept(scenarios[6][1][0]);assert.equal(s.tasks[0].owner,32);s.advance();s.advance();assert.equal(s.log.filter(x=>x.includes('старший смены')).length,1)});
test('Исправление после отказа',()=>{const s=run(7);assert.equal(s.mock.length,0);s.repair(s.events[0]);s.repair(s.events[0]);assert.equal(s.tasks.length,1);assert.equal(s.requests.length,2)});
test('Сверка потерянного ответа без повтора',()=>{const s=run(8),e=s.events[0];assert.equal(s.tasks.length,0);assert.equal(s.mock.length,1);s.repair(e);s.reconcile(e);s.reconcile(e);assert.equal(s.requests.length,1);assert.equal(s.tasks.length,1)});
test('Дополнение и неоднозначная привязка',()=>{assert.equal(run(9).requests[1].method,'tasks.task.update');const s=run(1),e=s.accept({chat:'chat-17',id:'m3',text:'Добавьте номер'});assert.equal(e.status,'проверка');s.resolve(e,{chat:'chat-17',kind:'Дополнение',target:1002});assert.equal(e.task,1002)});

test('Благодарность в начале нового поручения не скрывает просьбу',()=>{
  const shift=run(0);
  const input={id:'m4',chat:'chat-17',text:'Спасибо! Подготовьте акт за май.'};
  const next=shift.accept(input);
  assert.equal(next.kind,'Поручение');
  assert.notEqual(next.task,shift.events[0].task);
  shift.accept(input);
  assert.equal(shift.tasks.length,2);
  assert.equal(shift.requests.length,3);
});
