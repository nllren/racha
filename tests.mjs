import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {cents,totals,summary,close,serve,validate,migrate} from './calculations.js'
const menu=JSON.parse(readFileSync(new URL('./menu.json',import.meta.url)))
const db={version:1,menu,settings:{before:false,warn:15,late:30},orders:[],shifts:[{id:'period',start:1,end:null}]}
const order={id:'one',shift:'period',label:'',note:'',createdAt:2,closedAt:null,status:'open',guests:4,discount:0,before:false,manual:null,tips:0,
  lines:[{id:'line',name:'Тест',portion:'',note:'',qty:1,price:100000,status:'ordered',orderedAt:3}]}
for(const [guests,rub,discount,tips,before,paid,commission,earnings] of [
  [4,1000,0,100,false,1000,30,130],
  [5,5000,10,500,false,4500,450,950],
  [5,5000,10,500,true,4500,500,1000],
  [4,1000,30,0,false,700,21,21],
  [5,1000,20,0,false,800,80,80]
]){
  const o=structuredClone(order)
  Object.assign(o,{guests,discount,tips:cents(tips),before})
  o.lines[0].price=cents(rub)
  assert.equal(summary([o]).earnings,0)
  close(o,5)
  assert.throws(()=>close(o,6))
  const s=summary([o])
  assert.deepEqual([s.paid,s.three+s.ten,s.earnings,s.count],[paid*100,commission*100,earnings*100,1])
}
assert.equal(cents('1,15'),115)
assert.throws(()=>cents('-1'))
assert.equal(totals({...order,discount:10,lines:[{price:5,qty:1}]}).discountAmount,1)
assert.equal(totals({...order,manual:2.55}).commission,2550)
const price=(id,n=0)=>menu.items.find(i=>i.id===id).variants[n].priceRub
assert.equal(3*(price('khinkali-lamb')+price('khinkali-frying')),540)
assert.equal(price('mango')+price('mango',1),960)
assert.deepEqual(menu.items.at(-1).variants.map(v=>v.portion),['750 мл'])
order.lines[0].qty=3
serve(order,order.lines[0],1,8)
assert.deepEqual(order.lines.map(l=>[l.qty,l.orderedAt,l.servedAt]),[[2,3,undefined],[1,3,8]])
Object.assign(order.lines[0],{status:'cancelled',cancelledAt:9})
assert.equal(totals(order).subtotal,100000)
assert.equal(summary([{...order,status:'cancelled'}]).expected,0)
assert.equal(summary([{...order,status:'cancelled'}]).paid,0)
close(order,10)
db.orders.push(order)
db.settings.before=true
validate(db)
assert.equal(order.before,false)
assert.deepEqual(migrate(JSON.parse(JSON.stringify(db))),db)
for(const corrupt of [
  x=>x.version++,x=>x.orders[0].shift='missing',x=>x.menu.items.push(x.menu.items[0]),
  x=>x.orders[0].lines[1].qty=-1,x=>x.menu.items[0].variants[0].priceRub=null,
  x=>x.orders[0].result.paid++,x=>x.shifts[0].end=4,x=>x.orders[0].tips=Infinity
]){
  const x=structuredClone(db)
  corrupt(x)
  assert.throws(()=>migrate(x))
}
validate({...db,menu:{...menu,items:[],categories:[]}})
console.log('OK · Расчёты, меню, подача, отмена, повторная оплата и импорт')
