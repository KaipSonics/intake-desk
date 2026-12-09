'use strict';
const assert=require('node:assert/strict'), D=require('./engine.js');
let db=D.seed();
assert.equal(db.rows.length,5);
assert.equal(db.events.filter(e=>e.type==='duplicate').length,1);
assert.deepEqual(db.rows.map(r=>r.state),['draft','review','sent','crm_error','reconcile']);
assert.throws(()=>D.intake(db,{email:'real@example.com',message:'test'}));
assert.equal(D.intake(db,{email:'  STUDIO@EXAMPLE.TEST ',message:'repeat'}).state,'duplicate');
assert.throws(()=>D.approve(db,2,'','sent'));
assert.equal(D.approve(db,2,'support','sent'),'sent');
assert.equal(D.approve(db,4,'sales','sent'),'sent');
assert.throws(()=>D.approve(db,5,'sales','sent'));
D.reconcile(db,5,'found');assert.equal(db.rows[4].attempts,1);
let row=D.run(db,'reconcile');D.reconcile(db,row.id,'not_found');assert.equal(db.rows.at(-1).state,'closed'); assert.throws(()=>D.approve(db,row.id,'sales','sent'));
assert.equal(D.payload(db.rows[1],'support').fields.EMAIL[0].VALUE,'orbit@example.test'); console.log('Engine: 12 assertions passed');

