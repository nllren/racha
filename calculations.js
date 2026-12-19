export const id = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
export const discounts = [0,10,20,30]
export const attrs = {country:'Страна',region:'Регион',grapes:'Сорта винограда',color:'Цвет',sweetness:'Сладость',abvPercent:'Крепость, %',isAddon:'Доплата'}
const valid = ok => { if (!ok) throw Error('Проверьте значения, связи и версию данных') }
const integer = (n,min=0,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n>=min && n<=max
const string = s => typeof s === 'string'
const filled = s => string(s) && s.trim().length>0
const strings = a => Array.isArray(a) && a.every(string)
const money = n => integer(n,0,9e12)
const percent = n => Number.isFinite(n) && n>=0 && n<=100 && +n.toFixed(2)===n
export function cents(value) {
  const s=String(value).trim().replace(',','.')
  if(!/^\d+([.]\d{1,2})?$/.test(s)) throw Error('Введите неотрицательную сумму с точностью до копейки')
  const result=Math.round(Number(s)*100)
  valid(money(result))
  return result
}
export function totals(o) {
  const subtotal=o.lines.reduce((a,l)=>a+(l.status==='cancelled'?0:l.price*l.qty),0)
  valid(money(subtotal))
  const rate=o.manual ?? (o.guests>=5?10:3)
  const discountAmount=Math.round(subtotal*o.discount/100)
  const paid=subtotal-discountAmount
  const base=o.before?subtotal:paid
  const commission=Number((BigInt(base)*BigInt(Math.round(rate*100))+5000n)/10000n)
  return {subtotal,discountAmount,paid,rate,base,commission,earnings:commission+o.tips}
}
export function summary(orders) {
  const s={open:0,expected:0,count:0,subtotal:0,discountAmount:0,paid:0,three:0,ten:0,other:0,tips:0,earnings:0}
  for(const o of orders) {
    if(o.status==='open'){
      const t=totals(o)
      s.open+=t.paid
      s.expected+=t.commission
    } else if(o.status==='paid'){
      s.count++
      for(const k of ['subtotal','discountAmount','paid','earnings']) s[k]+=o.result[k]
      s.tips+=o.tips
      s[o.manual!==null?'other':o.result.rate===3?'three':'ten']+=o.result.commission
    }
  }
  valid(Object.values(s).every(Number.isSafeInteger) && integer(s.earnings+s.expected))
  return {...s,average:s.count?Math.round(s.paid/s.count):0,total:s.earnings+s.expected}
}
export function serve(o,l,qty,now){
  valid(o.status==='open' && l.status==='ordered' && integer(qty,1,l.qty))
  if(qty<l.qty){
    l.qty-=qty
    l={...l,id:id(),qty}
    o.lines.push(l)
  }
  l.status='served'
  l.servedAt=now
}
export function close(o,now){
  valid(o.status==='open')
  o.result=totals(o)
  o.closedAt=now
  o.status='paid'
}
export function migrate(db){
  if(db.version===1){
    db.settings.warn ??= 15
    db.settings.late ??= 30
  }
  return validate(db)
}
export function validate(db){
  const {version,menu,settings,orders,shifts}=db
  valid(version===1 && menu.schemaVersion===1 && menu.currency==='RUB' && strings(menu.categories) &&
    new Set(menu.categories).size===menu.categories.length && menu.categories.every(filled) &&
    typeof settings.before==='boolean' && integer(settings.warn,1,10080) && integer(settings.late,settings.warn+1,10080))
  const ids=new Set()
  function checkId(x){
    valid(filled(x.id) && !ids.has(x.id))
    ids.add(x.id)
  }
  valid([menu.items,orders,shifts].every(Array.isArray))
  for(const i of menu.items){
    checkId(i)
    valid(filled(i.name) && menu.categories.includes(i.category) && typeof i.active==='boolean' &&
      (i.stop===undefined || typeof i.stop==='boolean') && strings(i.notes) && strings(i.aliases) &&
      [i.composition,i.description].every(v=>v===null||string(v)) &&
      ['provided_unverified','unknown'].includes(i.compositionStatus) &&
      Array.isArray(i.variants) && i.variants.length && typeof i.attributes==='object' && !Array.isArray(i.attributes))
    for(const [k,v] of Object.entries(i.attributes)){
      valid(Object.hasOwn(attrs,k) && (k==='grapes'?strings(v):k==='abvPercent'?percent(v):k==='isAddon'?typeof v==='boolean':string(v)))
    }
    for(const v of i.variants){
      checkId(v)
      valid(filled(v.portion) && Number.isFinite(v.priceRub) && cents(v.priceRub)/100===v.priceRub)
    }
  }
  const time=(n,start=1,end=8640000000000000)=>integer(n,start,end)
  const periods=new Map()
  let last=0
  for(const s of shifts){
    checkId(s)
    valid(time(s.start,last||1) && (s.end===null || time(s.end,s.start)))
    last=s.end??Infinity
    periods.set(s.id,s)
  }
  for(const o of orders){
    checkId(o)
    const s=periods.get(o.shift)
    valid(s && time(o.createdAt,s.start,s.end??undefined) && filled(o.status) && string(o.label) &&
      string(o.note) && integer(o.guests,1) && discounts.includes(o.discount) && money(o.tips) &&
      (o.manual===null||percent(o.manual)) && typeof o.before==='boolean' && Array.isArray(o.lines))
    if(o.status==='open') valid(s.end===null && o.closedAt===null && !o.result)
    else valid(['paid','cancelled'].includes(o.status) && time(o.closedAt,o.createdAt,s.end??undefined))
    for(const l of o.lines){
      checkId(l)
      valid(filled(l.name) && string(l.portion) && string(l.note) && money(l.price) && integer(l.qty,1) &&
        money(l.qty*l.price) && time(l.orderedAt,o.createdAt,o.closedAt??undefined) &&
        ['ordered','served','cancelled'].includes(l.status))
      for(const [status,key] of [['served','servedAt'],['cancelled','cancelledAt']])
        valid(l.status===status?time(l[key],l.orderedAt,o.closedAt??undefined):l[key]==null)
    }
    const result=totals(o)
    if(o.status==='paid') valid(Object.keys(result).every(k=>o.result[k]===result[k]))
    else valid(!o.result)
  }
  summary(orders)
  return db
}
