import { useEffect, useRef, useState, type FormEvent } from 'react'
import {useBills} from './useBills'
import { Share2, Cloud, ShoppingBasket, History, Plus, CirclePlus, Check, Copy, ArrowRight, Pencil, Trash2, X, List, Users, ArrowRightLeft, ReceiptText, ChevronRight, CalendarDays } from 'lucide-react'

const people = ['Антон','Данила','Тимур']
const ids = [0,1,2]
export type Item = { name:string; price:number; payer:number; shared:number[] }
export type Bill = { id?:string; channel?:string; version?:number; date:number; items:Item[]; demo?:boolean }
const example:Bill = {date:Date.now(),demo:true,items:[
  {name:'Молоко',price:12000,payer:0,shared:ids},
  {name:'Хлеб',price:6000,payer:0,shared:ids},
  {name:'Куриное филе',price:54000,payer:0,shared:[0,1]},
  {name:'Овощи',price:36000,payer:0,shared:ids},
  {name:'Сыр',price:32000,payer:0,shared:[0,2]},
]}
const storageKey='split-bills-v1'
const empty=():Bill=>({date:Date.now(),items:[]})
function load():Bill[]{try{return JSON.parse(localStorage.getItem(storageKey)||'null')||[example]}catch{return [example]}}
const money=(n:number)=>(n/100).toLocaleString('ru-RU',{minimumFractionDigits:n%100?2:0,maximumFractionDigits:2}).replace(/^(\d)(\d{3})(?=,|$)/,'$1 $2')+' ₽'
const total=(b:Bill)=>b.items.reduce((s,i)=>s+i.price,0)
const count=(n:number)=>n+' '+(n%100>=11&&n%100<=14?'товаров':n%10===1?'товар':n%10>=2&&n%10<=4?'товара':'товаров')
function calculate(items:Item[]){
  const paid=[0,0,0], shares=[0,0,0]
  for(const {price,payer,shared} of items){
    paid[payer]+=price
    const order=[...shared].sort((a,b)=>Number(b===payer)-Number(a===payer)||a-b)
    order.forEach((id,i)=>shares[id]+=Math.floor(price/order.length)+Number(i<price%order.length))
  }
  const balance=paid.map((p,i)=>p-shares[i]); const transfers:{from:number;to:number;sum:number}[]=[]
  for(const from of ids)for(const to of ids){
    const sum=Math.min(-balance[from],balance[to]); if(sum<=0)continue
    transfers.push({from,to,sum});balance[from]+=sum;balance[to]-=sum
  }
  return {paid,shares,transfers}
}
function Person({id}:{id:number}){return <span className="person"><span className={'avatar a'+id}>{people[id][0]}</span>{people[id]}</span>}
function icon(name:string){
  const choices:[RegExp,string][]=[[/молок|кефир|сливки|йогурт/,'🥛'],[/хлеб|батон|булк/,'🍞'],[/кур|филе|бедр/,'🍗'],[/сыр/,'🧀'],[/овощ|салат|зелень/,'🥗'],[/помид|томат/,'🍅'],[/яблок/,'🍎'],[/банан/,'🍌'],[/яйц/,'🥚'],[/мяс|стейк|говяд/,'🥩'],[/кофе/,'☕'],[/рыб/,'🐟'],[/пицц/,'🍕'],[/вод|сок/,'🧃'],[/карто/,'🥔']]
  return choices.find(([r])=>r.test(name.toLowerCase()))?.[1]||'🛒'
}
export default function App(){
  const [name,setName]=useState(''),[price,setPrice]=useState(''),[payer,setPayer]=useState(0),[shared,setShared]=useState([1,2])
  const [editing,setEditing]=useState<number|null>(null),[error,setError]=useState(''),[modal,setModal]=useState(''),[copied,setCopied]=useState(false)
  const [text,setText]=useState(''),[storageError,setStorageError]=useState(false)
  const {bills,switchBill:selectBill,update,busy,online,status}=useBills(load,editing!==null||modal==='Очистить чек?',reset)
  const [bill,...archive]=bills
  const [linkCopied,setLinkCopied]=useState(false)
  async function share(){
    setLinkCopied(false)
    if(!bill.id&&online===false){setModal('Локальный режим');return}
    const saved=bill.id?bill:await update(bill.items,true)
    if(!saved?.id)return
    const link=new URL(location.href);link.hash='bill='+saved.id;setText(link.href);setModal('Поделиться чеком')
  }
  const input=useRef<HTMLInputElement>(null),dialog=useRef<HTMLDialogElement>(null)
  const {paid,shares,transfers}=calculate(bill.items)
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(bills))}catch{setStorageError(true)}setCopied(false)},[bills])
  useEffect(()=>{if(modal)dialog.current?.showModal();else dialog.current?.close()},[modal])
  function reset(){setName('');setPrice('');setShared([1,2]);setEditing(null);setError('')}
  async function submit(e:FormEvent){
    e.preventDefault();const amount=Math.round(Number(price.replace(',','.'))*100)
    if(!/^\d{1,8}([.,]\d{1,2})?$/.test(price)||amount<=0)return setError('Введите цену от 0,01 до 99 999 999,99 ₽')
    if(!shared.length)return setError('Выберите, кто скидывается')
    const item={name:name.trim(),price:amount,payer,shared:[...shared].sort()}
    if(!await update(editing===null?[item,...bill.items]:bill.items.map((it,i)=>i===editing?item:it)))return;reset();input.current?.focus()
  }
  function edit(i:number){const it=bill.items[i];setName(it.name);setPrice(String(it.price/100).replace('.',','));setPayer(it.payer);setShared(it.shared);setEditing(i);setError('');input.current?.focus();window.scrollTo({top:0,behavior:'smooth'})}
  function switchBill(next:Bill){selectBill(next);reset();setPayer(next.items[0]?.payer??0);setModal('')}
  async function copy(){
    const message=['Сумма чека: '+money(total(bill)),...transfers.map(t=>`${people[t.from]} → ${people[t.to]}: ${money(t.sum)}`),...(!transfers.length?['Все в расчёте']:[])].join('\n')
    try{await navigator.clipboard.writeText(message);setCopied(true);setTimeout(()=>setCopied(false),2200)}catch{setText(message);setModal('Копировать расчёт')}
  }
  return <>
    <div inert={busy}>
    <header><div className="wrap flex items-center justify-between"><div className="brand flex items-center"><span><ShoppingBasket size={25}/></span>Скинулись</div>
      <div className="flex items-center gap-2 sm:gap-6"><button className="history" aria-label="Поделиться чеком" title="Поделиться чеком" onClick={share}><Share2 size={18}/><span>Поделиться</span></button><button className="history" aria-label="История чеков" onClick={()=>setModal('История чеков')}><History size={19}/><span>История чеков</span></button><button className="soft new" onClick={()=>switchBill(empty())}><Plus size={18}/>Новый чек</button></div></div></header>
    {storageError&&<p className="wrap">Не удалось сохранить данные в браузере.</p>}
    {status&&<p role="status" className="wrap text-center pt-4 text-sm text-violet-800">{status}</p>}
    <main className="wrap grid items-start">
      <div className="column">
        <form onSubmit={submit} className="card pad">
          <h2>{editing===null?<CirclePlus/>:<Pencil/>}{editing===null?'Добавить товар':'Изменить товар'}</h2>
          <div className="fields grid"><label>Название товара<input ref={input} placeholder="Необязательно" value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label><label className="relative">Цена<input inputMode="decimal" placeholder="0" value={price} onChange={e=>setPrice(e.target.value)}/><span className="currency">₽</span></label></div>
          <fieldset><legend>Кто оплатил?</legend><div className="choices">{ids.map(id=><button type="button" key={id} aria-pressed={id===payer} onClick={()=>setPayer(id)}><Person id={id}/></button>)}</div></fieldset>
          <fieldset><legend>Кто скидывается?</legend><div className="choices split">{ids.map(id=><button type="button" key={id} aria-pressed={shared.includes(id)} onClick={()=>setShared(shared.includes(id)?shared.filter(i=>i!==id):[...shared,id])}><span className="checkbox">{shared.includes(id)&&<Check size={13} strokeWidth={3.5}/>}</span>{people[id]}</button>)}</div></fieldset>
          {error&&<p role="alert" className="text-red-600 mt-3 text-sm">{error}</p>}
          <div className="flex gap-2 mt-6">{editing!==null&&<button type="button" className="soft" onClick={reset}>Отмена</button>}<button className="primary grow">{editing===null?<><Plus size={20}/>Добавить товар</>:<><Check size={19}/>Сохранить</>}</button></div>
        </form>
        <section className="card pad products"><div className="flex items-center justify-between"><h2><List/>Товары <small>{bill.items.length}</small></h2>{!!bill.items.length&&<button className="muted" onClick={()=>setModal('Очистить чек?')}><Trash2 size={16}/>Очистить</button>}</div>
        {!bill.items.length&&<p className="empty">Добавьте первый товар в чек</p>}
        {bill.items.map((item,i)=><div className="product flex items-center" key={i}><span className="food">{icon(item.name)}</span><div className="grow min-w-0"><strong className="block truncate">{item.name || "Без названия"}</strong><p>Оплатил {people[item.payer]} · {item.shared.length===3?'Делят все':item.shared.map(id=>people[id]).join(', ')}</p></div><strong>{money(item.price)}</strong><button aria-label={'Изменить '+item.name} onClick={()=>edit(i)}><Pencil size={17}/></button><button aria-label={'Удалить '+item.name} onClick={async()=>{if(!await update(bill.items.filter((_,j)=>i!==j)))return;if(editing===i)reset();else if(editing!==null&&editing>i)setEditing(editing-1)}}><Trash2 size={17}/></button></div>)}
        </section>
      </div>
      <div className="column">
        <section className="card overflow-hidden">
          <div className="summary relative"><img src="./basket.webp" alt=""/><span>Сумма чека {bill.demo&&<small className="ml-1 rounded-md bg-white/65 px-2 py-1 text-[11px] text-violet-600">Пример</small>}</span><div className={total(bill)>9999999?'compact':''}>{money(total(bill))}</div><p>{count(bill.items.length)} <b>·</b> 3 участника</p></div>
          <div className="pad debts"><h2><ArrowRightLeft/>Кто кому должен</h2>
            {transfers.map(({from,to,sum})=><div key={from+'-'+to} className="transfer flex items-center"><Person id={from}/><ArrowRight size={18}/><Person id={to}/><strong>{money(sum)}</strong></div>)}
            {!transfers.length&&<p className="empty">{bill.items.length?'Все в расчёте':'Пока нет долгов'}</p>}
            <button className="soft w-full" disabled={!bill.items.length} onClick={copy}>{copied?<Check size={18}/>:<Copy size={17}/>}{copied?'Скопировано':'Скопировать расчёт'}</button>
          </div>
        </section>
        <section className="card pad details"><h2><Users/>По участникам</h2><table><thead><tr><th>Участник</th><th>Оплатил</th><th>Его доля</th></tr></thead><tbody>{ids.map(id=><tr key={id}><td><Person id={id}/></td><td>{money(paid[id])}</td><td>{money(shares[id])}</td></tr>)}</tbody></table></section>
        <button className="hint" onClick={share}><Cloud size={17}/>{bill.id?(online===false?'Нет связи с базой':'Общий чек · Поделиться ссылкой'):online===false?'Локальный режим · Как подключить базу?':'Пригласить друзей в чек'}</button>
        {bill.demo&&<p className="hint"><ReceiptText size={16}/>Это пример чека. <button onClick={()=>switchBill(empty())}>Начать свой</button></p>}
      </div>
    </main></div>
    <dialog ref={dialog} onCancel={()=>setModal('')} onClick={e=>{if(e.target===dialog.current)setModal('')}}><div className="pad"><div className="flex justify-between items-center mb-5"><h2>{modal}</h2><button aria-label="Закрыть" onClick={()=>setModal('')}><X/></button></div>
    {modal==='Локальный режим'?<p>Чек хранится только в этом браузере. Чтобы открыть доступ друзьям, подключите Supabase и заново опубликуйте сайт через GitHub Actions. Пошаговая инструкция — в README.md.</p>:modal==='Поделиться чеком'?<><p>Все, у кого есть ссылка, смогут добавлять, изменять и удалять товары в этом чеке. Остальные чеки им не видны.</p><input aria-label="Ссылка на чек" readOnly onFocus={e=>e.target.select()} value={text}/><button className="primary mt-4 w-full" onClick={async()=>{try{await navigator.clipboard.writeText(text);setLinkCopied(true)}catch{dialog.current?.querySelector('input')?.select()}}}><Copy size={17}/>{linkCopied?'Ссылка скопирована':'Скопировать ссылку'}</button></>:modal==='История чеков'?<>{!archive.length&&<p>Здесь появятся ваши прошлые чеки, когда вы начнёте новый.</p>}{archive.map((b,i)=><button className="archive" key={i} onClick={()=>switchBill(b)}><CalendarDays size={18}/><span>{new Date(b.date).toLocaleDateString('ru-RU')} · {count(b.items.length)}</span><strong className="ml-auto">{money(total(b))}</strong><ChevronRight size={18}/></button>)}</>:modal==='Копировать расчёт'?<textarea autoFocus readOnly onFocus={e=>e.target.select()} value={text}/>:<><p>Все товары из текущего чека будут удалены.</p><div className="flex gap-3 mt-6 justify-end"><button className="soft" onClick={()=>setModal('')}>Отмена</button><button className="primary" onClick={async()=>{if(await update([]))reset();setModal('')}}>Очистить</button></div></>}
    </div></dialog>
  </>
}
