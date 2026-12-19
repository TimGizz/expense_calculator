/// <reference types="vite/client" />
import {createClient} from '@supabase/supabase-js'
import {useEffect,useRef,useState} from 'react'
import type {Bill,Item} from './App'

const project=import.meta.env.VITE_SUPABASE_URL?.trim()
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
const db=project && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(project) && key?.startsWith('sb_publishable_')
  ?createClient(project,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}):null
async function api(payload:object){
  if(!db)throw Error('Supabase не настроен.')
  const {data,error}=await db.rpc('receipt_sync',{payload}).abortSignal(AbortSignal.timeout(12000))
  if(error)throw Error(error.code==='PGRST202'?'Выполните supabase/setup.sql в SQL Editor.':'Нет связи с Supabase. Проверьте подключение и настройки проекта.')
  if(data?.missing)throw Error('Чек не найден. Проверьте ссылку.')
  if(!data?.id||!data.version||!Array.isArray(data.items))throw Error('Некорректный ответ базы.')
  const {conflict,...bill}=data
  return {bill:bill as Bill,conflict:Boolean(conflict)}
}
const url=(id?:string)=>location.pathname+location.search+(id?'#bill='+id:'')
function initial(load:()=>Bill[]){
  const bills=load(),id=location.hash.match(/^#bill=([a-f0-9]{48})$/)?.[1]
  if(!id)return bills
  return [bills.find(b=>b.id===id)??{id,date:Date.now(),items:[]},...bills.filter(b=>b.id!==id&&!b.demo&&(b.id||b.items.length))]
}
export function useBills(load:()=>Bill[],paused:boolean,reset:()=>void){
  const [bills,setBills]=useState(()=>initial(load)),[bill,...archive]=bills
  const [busy,setBusy]=useState(false),[online,setOnline]=useState(Boolean(db)),[notice,setNotice]=useState('')
  const lock=useRef(false)
  useEffect(()=>{
    const changed=()=>location.reload();window.addEventListener('hashchange',changed)
    return ()=>window.removeEventListener('hashchange',changed)
  },[])
  useEffect(()=>{
    history.replaceState(null,'',url(bill.id))
    if(!db||!bill.id||paused||busy)return
    const client=db
    let live=true,running=false,queued=false,subscribed=false
    async function refresh(){
      if(!live||lock.current||document.hidden)return
      if(running){queued=true;return}
      running=true
      try{
        const result=await api({action:'read',id:bill.id})
        if(!live||lock.current)return
        if(result.bill.version!==bill.version||!bill.channel)setBills([result.bill,...archive])
        setOnline(true)
        setNotice(prev=>prev.startsWith('Ошибка загрузки:')?'':prev)
      }catch(e){if(live&&!lock.current){setOnline(false);setNotice('Ошибка загрузки: '+(e instanceof Error?e.message:'Нет связи с базой.'))}}
      finally{running=false;if(queued){queued=false;void refresh()}}
    }
    const channel=bill.channel?client.channel('receipt:'+bill.channel)
      .on('broadcast',{event:'changed'},()=>void refresh())
      .subscribe(state=>{subscribed=state==='SUBSCRIBED';if(subscribed)void refresh()}):null
    void refresh()
    let ticks=0
    const timer=setInterval(()=>{if(!subscribed||++ticks%10===0)void refresh()},3000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);if(channel)void client.removeChannel(channel)}
  },[bills,paused,busy])
  function switchBill(next:Bill){
    if(lock.current)return
    setOnline(Boolean(db));setNotice('');setBills([next,...bills.filter(b=>b!==next&&(!next.id||next.id!==b.id)&&(b.id||b.items.length)&&!b.demo)])
  }
  async function update(items:Item[],sharing=false):Promise<Bill|undefined>{
    if(lock.current)return
    setNotice('')
    if(!bill.id&&!db&&!sharing){
      const local={...bill,items,demo:false};setBills([local,...archive]);return local
    }
    if(bill.id&&!bill.version){setNotice('Дождитесь загрузки чека.');return}
    lock.current=true;setBusy(true)
    try{
      let result=await api({action:bill.id?'save':'create',id:bill.id,version:bill.version,date:bill.date,items})
      if(result.conflict&&items.length===bill.items.length+1){
        result=await api({action:'save',id:bill.id,version:result.bill.version,items:[items[0],...result.bill.items]})
      }
      setOnline(true);setBills([result.bill,...archive])
      if(result.conflict){reset();setNotice('Чек изменился у другого участника. Обновили список — повторите правку.');return}
      return result.bill
    }catch(e){setNotice('Изменения не сохранены. '+(e instanceof Error?e.message:'Повторите попытку.'));return}
    finally{lock.current=false;setBusy(false)}
  }
  const status=busy?'Сохраняем…':bill.id&&!db?'Для открытия общего чека подключите Supabase.':notice|| (bill.id&&!bill.version?'Загружаем чек…':'')
  return {bills,switchBill,update,busy,online,status}
}
