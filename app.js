import {id,attrs,discounts,cents,totals,summary,serve,close,migrate,validate} from './calculations.js'

const main=document.querySelector('main'), nav=document.querySelector('nav'), dialog=document.querySelector('dialog')
const key='shift:'+new URL('.',location.href).pathname
let db, saved, page=0, selected, picking=false, query='', category='', archive=false
let historyQuery='', from='', to='', period=''
const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2})
const rub=n=>fmt.format(n/100)+' ₽'
const date=n=>new Date(n).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'})
const norm=s=>s.toLowerCase().replaceAll('ё','е').trim()
const shift=()=>db.shifts.at(-1)?.end===null?db.shifts.at(-1):null
const opened=()=>db.orders.filter(o=>o.status==='open')
const title=o=>o.label||'Заказ №'+(db.orders.indexOf(o)+1)
const waiting=o=>o.lines.reduce((a,l)=>a+(l.status==='ordered'?l.qty:0),0)
const paths=[
'M5 4h14v17l-3-2-4 2-4-2-3 2z M9 9h6M9 13h4',
'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2',
'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l-3 2',
'M5 12h14M12 5v14','M10 3a7 7 0 1 0 .01 0M15 15l6 6',
'M4 9h16v12H4zM8 9V6a4 4 0 0 1 8 0v3M9 14h6',
'M3 18h18M5 15a7 7 0 0 1 14 0zM12 8V5M10 5h4']
function icon(i){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const p=document.createElementNS(svg.namespaceURI,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  p.setAttribute('d',paths[i])
  svg.append(p)
  return svg
}
function el(tag,cls,...kids){
  const node=document.createElement(tag)
  node.className=cls
  node.append(...kids.filter(k=>k!==undefined&&k!==null&&k!==false))
  return node
}
const box=(...k)=>el('div','box',...k),row=(...k)=>el('div','row',...k),stack=(...k)=>el('div','stack',...k)
const hint=t=>el('small','',t), bold=t=>el('strong','',t), heading=t=>el('h2','',t)
const pair=(a,b)=>row(hint(a),bold(b))
function btn(t,fn,cls='',label){
  const b=el('button',cls,...(Array.isArray(t)?t:[t]))
  b.type='button'
  if(label)b.setAttribute('aria-label',label)
  b.onclick=fn
  return b
}
const primary=(t,fn)=>btn(t,fn,'primary')
function input(value='',mode='text',placeholder=''){
  const f=el('input','')
  if(['date','search','file'].includes(mode)) f.type=mode
  else f.inputMode=mode
  f.placeholder=placeholder
  f.value=value
  if(placeholder)f.setAttribute('aria-label',placeholder)
  return f
}
function select(options,current){
  const f=el('select','')
  for(const [v,t] of options) f.add(new Option(t,v))
  f.value=current
  return f
}
function field(name,f){f.setAttribute('aria-label',name);return el('label','',name,f)}
const baseField=v=>select([[0,'После скидки'],[1,'До скидки']],+v)
function modal(name,...kids){
  dialog.replaceChildren(row(heading(name),btn('×',()=>dialog.close(),'square','Закрыть')), ...kids)
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
}
function attempt(fn){
  try{fn()}catch(e){alert(e.message)}
}
function required(f){
  if(!f.value.trim()) throw Error('Заполните обязательные поля')
  return f.value.trim()
}
function count(f){
  const n=Number(f.value)
  if(!Number.isSafeInteger(n)||n<1)throw Error('Введите целое число от 1')
  return n
}
function save(change,after=()=>{},redraw=true){
  try{
    if(localStorage.getItem(key)!==saved)throw Error('Данные изменились в другой вкладке. Обновите страницу.')
    change()
    validate(db)
    const next=JSON.stringify(db)
    localStorage.setItem(key,next)
    saved=next
  }catch(e){
    db=JSON.parse(saved)
    alert('Изменения не сохранены. '+e.message)
    dialog.close()
    render()
    return false
  }
  dialog.close()
  after()
  if(redraw)render()
  return true
}
function timer(start,end,food=false){
  const t=el('time','')
  t.dataset.start=start
  if(end)t.dataset.end=end
  if(food&&!end)t.dataset.food='1'
  return t
}
function tick(){
  const now=Date.now()
  for(const t of document.querySelectorAll('time')){
    const sec=Math.max(0,Math.floor(((+t.dataset.end||now)-t.dataset.start)/1000))
    const pad=n=>String(n).padStart(2,'0')
    t.textContent=(sec>=3600?Math.floor(sec/3600)+':':'')+pad(Math.floor(sec/60)%60)+':'+pad(sec%60)
    if(t.dataset.food)t.className=sec>=db.settings.late*60?'red':sec>=db.settings.warn*60?'yellow':''
  }
}
function resetMenu(){query=category='';archive=false}
function go(i){
  page=i
  selected=null
  picking=false
  resetMenu()
  render()
  window.scrollTo(0,0)
}
function showOrder(o){
  selected=o.id
  picking=false
  resetMenu()
  render()
  window.scrollTo(0,0)
}
function render(){
  const s=shift(),o=db.orders.find(x=>x.id===selected)
  const tabs=['Заказы','Меню','Смена','История']
  nav.replaceChildren(...tabs.map((t,i)=>btn([icon(i),t],()=>go(i),page===i?'current':'')))
  main.replaceChildren(el('header','row',el('b','brand',el('i','mark'),'SHIFT'),
    btn([el('i',s?'dot live':'dot'),s?'Смена открыта':'Смена закрыта',s&&timer(s.start)],()=>go(2),'badge')))
  if(o&&picking)catalog(o)
  else if(o)order(o)
  else if(page===0)orders()
  else if(page===1)catalog()
  else if(page===2)shiftPage()
  else historyPage()
  tick()
}
function start(){db.shifts.push({id:id(),start:Date.now(),end:null})}
function newOrder(){
  const guests=input(1,'numeric'),label=input('','text','Например, у окна')
  modal('Новый заказ',field('Гости',guests),field('Метка · необязательно',label),
    !shift()&&hint('Для первого заказа нужно открыть смену.'),
    primary(shift()?'Создать заказ':'Начать смену и создать заказ',()=>attempt(()=>{
      const n=count(guests)
      const o={id:id(),label:label.value.trim(),guests:n,note:'',status:'open',lines:[],
        discount:0,tips:0,manual:null,before:db.settings.before,createdAt:Date.now(),closedAt:null}
      save(()=>{
        if(!shift())start()
        o.createdAt=Date.now()
        o.shift=shift().id
        db.orders.push(o)
      },()=>showOrder(o),false)
    })))
  guests.focus()
  guests.select()
}
function orders(){
  const list=opened().reverse()
  main.append(row(el('h1','','Заказы'),el('span','pill',list.length)),
    primary([icon(4),'Новый заказ'],newOrder))
  if(!list.length){
    main.append(el('section','empty',icon(7),heading('Нет открытых заказов'),
      hint(shift()?'Добавьте первый заказ смены.':'При создании заказа можно сразу начать смену.'),
      btn([icon(5),'Поиск по меню'],()=>go(1),'link')))
    return
  }
  const s=summary(list)
  main.append(row(hint('Всего '+rub(s.open)),hint('Прогноз +'+rub(s.expected))))
  for(const o of list){
    const t=totals(o)
    main.append(btn([row(heading(title(o)),timer(o.createdAt)),hint('Гостей: '+o.guests+'  ·  Ждут подачи: '+waiting(o)),
      row(bold(rub(t.paid)),el('span','accent',t.rate+'%  ·  +'+rub(t.commission)))],()=>showOrder(o),'box card'))
  }
}
function line(name,portion,price,qty=1,note=''){
  return {id:id(),name,portion,price,qty,note,orderedAt:Date.now(),status:'ordered'}
}
function editLine(o,l){
  const name=input(l?.name),price=input(l?l.price/100:'','decimal'),qty=input(l?.qty??1,'numeric'),note=input(l?.note)
  modal(l?'Изменить позицию':'Своя позиция',field('Название',name),row(field('Цена, ₽',price),field('Количество',qty)),
    field('Комментарий',note),primary(l?'Сохранить':'Добавить',()=>attempt(()=>{
      const next=line(required(name),l?.portion||'',cents(price.value),count(qty),note.value)
      save(()=>{
        if(!l)o.lines.push(next)
        else {
          if(next.qty>l.qty){
            next.qty-=l.qty
            o.lines.push(next)
          }else l.qty=next.qty
          Object.assign(l,{name:next.name,price:next.price,note:next.note})
        }
      })
    })))
}
function order(o){
  const open=o.status==='open',paid=o.status==='paid',t=o.result||totals(o)
  main.append(row(btn('‹ '+(page===3?'История':'Заказы'),()=>go(page),'link'),timer(o.createdAt,o.closedAt)),
    el('h1','',title(o)),hint(date(o.createdAt)+' · Гостей: '+o.guests+' · '+(open?'Открыт':paid?'Оплачен':'Отменён')))
  if(o.note)main.append(box(o.note))
  if(open)main.append(row(primary([icon(4),'Из меню'],()=>{picking=true;render();window.scrollTo(0,0)}),
    btn('Своя позиция',()=>editLine(o))),btn('Гости, метка и заметка',()=>details(o),'link'))
  for(const l of [...o.lines].reverse()){
    const pending=l.status==='ordered',cancel=l.status==='cancelled'
    const card=box(row(bold(l.name),bold(rub(l.price*l.qty))),
      hint([l.portion,l.qty+' × '+rub(l.price),l.note].filter(Boolean).join(' · ')),
      row(hint((cancel?'Отменено':pending?'Заказано':'Подано')+' · '+date(l.orderedAt).slice(-5)),timer(l.orderedAt,l.servedAt||l.cancelledAt||o.closedAt,true)))
    if(cancel)card.classList.add('muted')
    if(open&&!cancel){
      const actions=row(btn('Изменить',()=>editLine(o,l)),btn('Отменить',()=>{
        if(confirm('Отменить позицию?'))save(()=>Object.assign(l,{status:'cancelled',cancelledAt:Date.now(),servedAt:null}))
      },'danger'))
      if(pending)actions.prepend(btn('Подано',()=>{
        if(l.qty===1)save(()=>serve(o,l,1,Date.now()))
        else {
          const qty=input(l.qty,'numeric')
          modal('Подача',field('Количество из '+l.qty,qty),primary('Подано',()=>attempt(()=>{
            const n=count(qty)
            if(n>l.qty)throw Error('Слишком много порций')
            save(()=>serve(o,l,n,Date.now()))
          })))
        }
      },'accent'))
      card.append(actions)
    }
    main.append(card)
  }
  if(open||paid)main.append(bill(o,t))
  if(open)main.append(primary('К оплате · '+rub(t.paid),()=>checkout(o)),btn('Отменить заказ',()=>{
    if(confirm('Отменить весь заказ без выручки?'))save(()=>Object.assign(o,{status:'cancelled',closedAt:Date.now()}),()=>go(page),false)
  },'danger link'))
  else{
    main.append(hint('Закрыт '+date(o.closedAt)))
    if(paid)main.append(btn('Исправить расчёт или чаевые',()=>checkout(o)))
  }
}
function details(o){
  const g=input(o.guests,'numeric'),label=input(o.label),note=input(o.note)
  modal('Детали заказа',field('Гости',g),field('Метка',label),field('Заметка',note),primary('Сохранить',()=>attempt(()=>{
    const guests=count(g)
    save(()=>Object.assign(o,{guests,label:label.value.trim(),note:note.value}))
  })))
}
function bill(o,t){
  return box(pair('Позиции',rub(t.subtotal)),pair('Скидка '+o.discount+'%',rub(t.discountAmount)),pair('К оплате',rub(t.paid)),
    pair((o.manual===null?'Комиссия':'Ручная ставка')+' '+t.rate+'%',rub(t.commission)),
    hint('База '+(o.before?'до':'после')+' скидки · '+rub(t.base)),pair('Чаевые',rub(o.tips)),
    pair(o.status==='open'?'Прогноз':'Заработок',rub(t.earnings)))
}
function checkout(o){
  const edit=o.status==='paid',g=input(o.guests,'numeric'),d=select(discounts.map(v=>[v,v+'%']),o.discount)
  const base=baseField(o.before),manual=input(o.manual??'','decimal','Авто'),tips=input(o.tips||edit?o.tips/100:'','decimal','0')
  const preview=stack()
  const prices=edit?o.lines.filter(l=>l.status!=='cancelled').map(l=>({
    l,f:input(l.price/100,'decimal')
  })):[]
  const corrections=edit&&prices.length?el('details','',el('summary','','Исправить цены позиций'),
    ...prices.map(({l,f})=>field([l.name,l.portion,'× '+l.qty+' · цена за единицу, ₽'].filter(Boolean).join(' '),f))):null
  function read(){
    const rate=manual.value.trim()?cents(manual.value)/100:null
    if(rate>100)throw Error('Ставка не выше 100%')
    const lines=edit?o.lines.map(l=>{
      const entry=prices.find(p=>p.l===l)
      return entry?{...l,price:cents(entry.f.value)}:l
    }):o.lines
    return {...o,lines,guests:count(g),discount:+d.value,before:!!+base.value,manual:rate,tips:cents(tips.value||'0')}
  }
  function update(){
    try{const x=read();preview.replaceChildren(bill(x,totals(x)))}
    catch(e){preview.textContent=e.message}
  }
  for(const f of [g,d,base,manual,tips,...prices.map(p=>p.f)])f.oninput=update
  update()
  modal(edit?'Исправление':'Оплата',row(field('Гости',g),field('Скидка',d)),field('База процента',base),
    row(field('Своя ставка, %',manual),field('Чаевые, ₽',tips)),corrections,preview,
    primary(edit?'Сохранить изменения':'Оплачено',()=>attempt(()=>{
      if(!dialog.open || (!edit&&o.status!=='open'))return
      const x=read(),t=totals(x)
      if(!confirm((edit?'Пересчитать закрытый заказ':'Подтвердить оплату и закрыть заказ')+' на '+rub(t.paid)+'?'))return
      save(()=>{
        Object.assign(o,x)
        if(edit)o.result=t
        else close(o,Date.now())
      },()=>{if(!edit)selected=null})
    })))
}
function catalog(o){
  const search=input(query,'search','Название, состав, страна…')
  const categories=select([['','Все категории'],...db.menu.categories.map(c=>[c,c])],category)
  categories.setAttribute('aria-label','Категория')
  const results=stack()
  function list(){
    const words=norm(query).split(/\s+/)
    const nodes=[]
    for(const c of db.menu.categories){
      if(category&&category!==c)continue
      const items=db.menu.items.filter(i=>{
        if(i.active===archive||i.category!==c)return false
        const data=norm([i.name,c,...i.aliases,i.composition,i.description,...Object.values(i.attributes)].join(' '))
        return words.every(w=>data.includes(w))
      })
      if(items.length)nodes.push(heading(c))
      for(const i of items){
        const info=()=>itemInfo(i,!!o)
        const card=box(row(btn(i.name,info,'name'),i.stop&&el('span','stop','Стоп'),btn('ⓘ',info,'square link','Состав · '+i.name)))
        for(const v of i.variants){
          const r=row(hint(v.portion),bold(rub(cents(v.priceRub))))
          if(o&&!i.stop){
            const controls=row()
            const matching=()=>o.lines.filter(l=>l.status==='ordered'&&l.name===i.name&&l.portion===v.portion&&l.price===cents(v.priceRub)&&!l.note)
            function refresh(){
              const lines=matching(),n=lines.reduce((a,l)=>a+l.qty,0)
              const minus=btn('−',()=>{
                if(!confirm('Убрать одну порцию?'))return
                save(()=>{
                  const last=lines.at(-1)
                  if(last.qty>1)last.qty--
                  else Object.assign(last,{status:'cancelled',cancelledAt:Date.now()})
                },refresh,false)
              },'square','Убрать '+i.name+' '+v.portion)
              minus.disabled=!n
              controls.replaceChildren(minus,bold(n),btn('+',()=>save(()=>{
                o.lines.push(line(i.name,v.portion,cents(v.priceRub)))
              },refresh,false),'square primary','Добавить '+i.name+' '+v.portion))
              done.textContent='К заказу · '+rub(totals(o).paid)
            }
            refresh()
            r.append(controls)
          }
          card.append(r)
        }
        nodes.push(card)
      }
    }
    results.replaceChildren(...(nodes.length?nodes:[hint('Нет позиций')]))
  }
  const done=o&&primary('',()=>showOrder(o))
  if(o){
    done.textContent='К заказу · '+rub(totals(o).paid)
    main.append(heading(title(o)))
  }else main.append(row(el('h1','','Меню'),btn([icon(4),'Позиция'],()=>editor(),'accent')),
    row(btn(archive?'В каталог':'Архив',()=>{archive=!archive;category=query='';render()},'link'),btn('Настройки',settings,'link')))
  const filters=el('div','filters',search,categories)
  if(o)filters.append(done)
  main.append(filters,hint('В поиске только известные ингредиенты. Аллергены сверяйте по техкарте.'),results)
  search.oninput=()=>{query=search.value;list();if(filters.getBoundingClientRect().top<=1)filters.scrollIntoView()}
  categories.onchange=()=>{category=categories.value;list();filters.scrollIntoView()}
  list()
}
function itemInfo(i,pick){
  const a=i.attributes
  modal(i.name,hint(i.category),...i.variants.map(v=>pair(v.portion,rub(cents(v.priceRub)))),
    i.stop&&el('span','stop','Стоп-лист'),bold(i.composition?'Состав':'Состав не указан'),i.composition,
    i.description,...Object.keys(a).map(k=>pair(attrs[k],Array.isArray(a[k])?a[k].join(', '):typeof a[k]==='boolean'?(a[k]?'Да':'Нет'):a[k])),
    ...i.notes.map(n=>el('div','yellow',n)),hint('По рабочим заметкам, уточнить на кухне. Аллергены сверяйте по техкарте.'),
    !pick&&btn('Редактировать',()=>editor(i)),
    btn(i.stop?'Снять со стопа':'В стоп-лист',()=>save(()=>{i.stop=!i.stop})),
    !pick&&btn(i.active?'В архив':'Восстановить',()=>{
      if(!i.active||confirm('Архивировать позицию?'))save(()=>{i.active=!i.active})
    },'link'))
}
function editor(item){
  const i=item||{id:id(),name:'',category:category||'',notes:[],aliases:[],attributes:{},active:true}
  const name=input(i.name),cat=input(i.category),composition=input(i.composition||''),desc=input(i.description||'')
  const options=el('datalist','',...db.menu.categories.map(c=>new Option(c,c)))
  options.id='categories'
  cat.setAttribute('list',options.id)
  const notes=el('textarea',''),aliases=el('textarea','')
  notes.value=i.notes.join('\n')
  aliases.value=i.aliases.join('\n')
  const fields={},variants=stack(),rows=[]
  function add(v={id:id(),portion:'',priceRub:''}){
    const p=input(v.portion),cost=input(v.priceRub,'decimal')
    const entry={p,cost,id:v.id}
    const node=row(field('Порция',p),field('Цена, ₽',cost),btn('−',()=>{
      if(rows.length>1&&confirm('Удалить вариант?')){
        rows.splice(rows.indexOf(entry),1)
        node.remove()
      }
    },'square','Удалить вариант'))
    rows.push(entry)
    variants.append(node)
  }
  if(item)i.variants.forEach(add)
  else add()
  for(const [k,v] of Object.entries(attrs)){
    const value=i.attributes[k]
    fields[k]=k==='isAddon'?select([[0,'Нет'],[1,'Да']],value?1:0):input(Array.isArray(value)?value.join(', '):value??'')
  }
  const split=(s,sep)=>s.split(sep).map(x=>x.trim()).filter(Boolean)
  modal(item?'Редактирование':'Новая позиция',field('Название',name),field('Категория',cat),options,
    variants,btn('+ Вариант',()=>add()),field('Состав',composition),field('Описание',desc),
    field('Заметки · по одной на строку',notes),field('Другие названия · по одному на строку',aliases),
    el('details','',el('summary','','Характеристики'),...Object.entries(fields).map(([k,f])=>field(attrs[k],f))),
    primary('Сохранить',()=>attempt(()=>{
      const attributes={}
      for(const [k,f] of Object.entries(fields)){
        const v=f.value.trim()
        if(k==='isAddon'){if(+v)attributes[k]=true}
        else if(v)attributes[k]=k==='grapes'?split(v,','):k==='abvPercent'?cents(v)/100:v
      }
      const next={...i,name:required(name),category:required(cat),aliases:split(aliases.value,'\n'),notes:split(notes.value,'\n'),
        composition:composition.value.trim()||null,compositionStatus:composition.value.trim()?'provided_unverified':'unknown',
        description:desc.value.trim()||null,attributes,variants:rows.map(r=>({id:r.id,portion:required(r.p),priceRub:cents(r.cost.value)/100}))}
      save(()=>{
        if(!db.menu.categories.includes(next.category))db.menu.categories.push(next.category)
        if(item)Object.assign(item,next)
        else db.menu.items.push(next)
      },()=>{category=next.category;archive=!next.active;query=''})
    })))
}
function stats(list){
  const s=summary(list)
  return stack(el('section','hero',hint('Заработок'),el('h1','',rub(s.earnings)),pair('Ожидаемый итог',rub(s.total))),
    box(pair('Открытые заказы',rub(s.open)),pair('Прогноз комиссии',rub(s.expected))),
    box(pair('До скидок',rub(s.subtotal)),pair('Скидки',rub(s.discountAmount)),pair('Оплачено',rub(s.paid)),
      pair('Закрытые заказы',s.count),pair('Средний чек',rub(s.average))),
    box(pair('Комиссия 3%',rub(s.three)),pair('Комиссия 10%',rub(s.ten)),pair('Ручные ставки',rub(s.other)),pair('Чаевые',rub(s.tips))))
}
function shiftPage(){
  const s=shift()
  main.append(row(el('h1','','Смена'),btn('Настройки',settings,'link')))
  if(!s){
    main.append(primary('Начать смену',()=>save(start)),hint('Завершённые смены доступны в истории.'))
    return
  }
  main.append(row(hint('Начало '+date(s.start)),timer(s.start)),stats(db.orders.filter(o=>o.shift===s.id)),
    btn('Завершить смену',()=>{
      if(opened().length)modal('Есть неоплаченные заказы',hint('Открыто: '+opened().length),primary('К заказам',()=>{dialog.close();go(0)}))
      else if(confirm('Завершить смену?'))save(()=>{s.end=Date.now()})
    }))
}
function historyPage(){
  const search=input(historyQuery,'search','Метка, номер, блюдо…')
  const a=input(from,'date'),b=input(to,'date'),result=stack()
  const day=n=>{
    const d=new Date(n)
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
  }
  function update(){
    from=a.value
    to=b.value
    historyQuery=search.value
    const shifts=db.shifts.filter(s=>(!from||day(s.start)>=from)&&(!to||day(s.start)<=to)&&(!period||period===s.id))
    const list=db.orders.filter(o=>shifts.some(s=>s.id===o.shift)&&norm([title(o),db.orders.indexOf(o)+1,o.note,...o.lines.map(l=>l.name)].join(' ')).includes(norm(historyQuery)))
    result.replaceChildren(stats(list))
    for(const s of shifts.reverse()){
      const orders=list.filter(o=>o.shift===s.id)
      if(!orders.length&&historyQuery)continue
      const total=summary(orders)
      result.append(btn([bold(date(s.start)+' — '+(s.end?date(s.end):'идёт')),timer(s.start,s.end),
        hint('Оплачено '+rub(total.paid)+' · Доход '+rub(total.earnings)),hint(period?'Все смены периода':'Итоги этой смены ›')],()=>{
        period=period?'':s.id
        update()
        window.scrollTo(0,0)
      },'box card'))
      for(const o of orders.reverse())result.append(btn([row(title(o),rub(o.result?.paid??(o.status==='open'?totals(o).paid:0))),
        hint(({paid:'Оплачен',cancelled:'Отменён',open:'Открыт'})[o.status]+' · '+date(o.closedAt||o.createdAt))],()=>showOrder(o),'card'))
    }
    tick()
  }
  function range(n){
    const d=new Date()
    if(n===7)d.setDate(d.getDate()-(d.getDay()+6)%7)
    if(n===30)d.setDate(1)
    a.value=n?day(d):''
    if(n===7)d.setDate(d.getDate()+6)
    if(n===30)d.setMonth(d.getMonth()+1,0)
    b.value=n?day(d):''
    period=''
    update()
  }
  main.append(el('h1','','История'),search,row(...['День','Неделя','Месяц','Все'].map((t,i)=>btn(t,()=>range([1,7,30,0][i])))),
    row(field('С',a),field('По',b)),hint('Итоги по дате начала смены с учётом поиска.'),result)
  search.oninput=update
  a.onchange=b.onchange=()=>{period='';update()}
  update()
}
function settings(){
  const base=baseField(db.settings.before),warn=input(db.settings.warn,'numeric'),late=input(db.settings.late,'numeric')
  const file=input('','file')
  file.accept='.json,application/json'
  file.onchange=async()=>{
    if(!file.files.length)return
    try{
      const data=migrate(JSON.parse(await file.files[0].text()))
      if(confirm('Заменить все локальные данные из копии? Текущие записи будут потеряны.'))
        save(()=>{db=data},()=>{period=from=to=historyQuery='';go(2)},false)
    }catch{alert('Некорректная копия. Данные не изменены.')}
    file.value=''
  }
  modal('Настройки',field('База процента',base),hint('Личные ориентиры ожидания в минутах'),
    row(field('Жёлтый',warn),field('Красный',late)),
    primary('Сохранить',()=>attempt(()=>{
      const w=count(warn),l=count(late)
      if(w>=l||l>10080)throw Error('Красный порог должен быть больше жёлтого и не выше 10080 минут')
      save(()=>{
        db.settings={before:!!+base.value,warn:w,late:l}
        opened().forEach(o=>{o.before=db.settings.before})
      })
    })),heading('Резервная копия'),hint('Данные только на этом устройстве, без синхронизации. Очистка сайта или переустановка может удалить их. Регулярно сохраняйте копию.'),
    btn('Экспорт JSON',()=>{
      const a=el('a','')
      a.href=URL.createObjectURL(new Blob([saved],{type:'application/json'}))
      a.download='SHIFT-'+new Date().toISOString().slice(0,10)+'.json'
      dialog.append(a)
      a.click()
      a.remove()
      setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    }),field('Импорт JSON с заменой',file))
}
async function boot(){
  try{
    saved=localStorage.getItem(key)
    if(saved===null){
      const response=await fetch('./menu.json')
      if(!response.ok)throw Error('Меню недоступно')
      db=validate({version:1,menu:await response.json(),settings:{before:false,warn:15,late:30},orders:[],shifts:[]})
      if(localStorage.getItem(key)!==null)return boot()
      saved=JSON.stringify(db)
      localStorage.setItem(key,saved)
    }else db=migrate(JSON.parse(saved))
    render()
    setInterval(tick,1000)
    document.addEventListener('visibilitychange',tick)
    window.addEventListener('pageshow',tick)
    if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>main.prepend(hint('Офлайн-кэш недоступен')))
  }catch(e){
    main.replaceChildren(heading('Не удалось открыть SHIFT'),hint(e.message),btn('Повторить',()=>location.reload()))
  }
}
boot()
