'use strict';
const {normalizeGroup}=require('./dtek-mirror.cjs');
const usable=x=>['verified','mirror','stale'].includes(x?.status)&&[...(x.days||[]),...(x.weeklyDays||[])].some(d=>d.slots?.some(s=>['on','off','possible'].includes(s.status)));
function canRefreshPower(previous,force,now){
 const last=Date.parse(previous?.lastAttemptAt||previous?.checkedAt||'');
 if(!Number.isFinite(last)||now<last)return true;
 return now-last>=(force?(usable(previous)&&previous.status!=='stale'?30000:15000):(usable(previous)&&previous.status!=='stale'?4*3600000:5*60000));
}
async function refreshPowerState({address,group,origin,previous},{official,mirror,clock=()=>new Date()}){
 group=normalizeGroup(group);origin=group?origin||'manual':'';
 const stamp=()=>clock().toISOString();
 const failure=message=>({status:'unavailable',checkedAt:stamp(),source:'',intervals:[],days:[],message});
 const safe=async(fn,label)=>{try{return await fn()||failure(label+' не повернуло даних.');}catch(e){return failure(label+': '+String(e?.message||e).slice(0,150));}};
 // A manually chosen queue needs no address request. Do not retry an access restriction.
 let fresh=group&&origin==='manual'?failure('Використовується черга, обрана вручну.'):address?.house?await safe(()=>official(address),'ДТЕК'):failure('Адресу не вказано.');
 const detected=normalizeGroup(fresh.group);if(detected&&!(group&&origin==='manual')){group=detected;origin='official';}
 if(group){
  const backup=await safe(()=>mirror(group),'Резервне джерело');
  if(fresh.status==='verified'&&usable(fresh)){
   // Use the mirror for missing dates only, as a forecast, never as official daily facts.
   const officialDates=new Set((fresh.days||[]).map(d=>d.date));
   const fallback=[...new Map([...(backup.weeklyDays||[]),...(backup.days||[])].filter(d=>!officialDates.has(d.date)).map(d=>[d.date,d])).values()];
   fresh={...fresh,weeklyDays:fallback,forecastSource:backup.source,forecastUpdatedAt:backup.sourceUpdatedAt,forecastStale:backup.status==='stale'};
  }else if(usable(backup)){
   fresh={...backup,message:(origin==='manual'?'Черга обрана вручну; відповідність адресі не перевірено. ':'Чергу визначено за адресою в ДТЕК. ')+backup.message};
  }else fresh={...fresh,message:fresh.message+' '+backup.message};
 }else fresh={...fresh,message:fresh.message+' Перевір чергу на офіційному сайті ДТЕК та вибери її вручну.'};
 let live={...fresh,group,groupSource:origin,lastAttemptAt:stamp()};
 if(!usable(live)&&usable(previous)&&normalizeGroup(previous.group)===group){
  live={...previous,status:'stale',intervals:[],group,groupSource:origin,lastAttemptAt:stamp(),message:'Не вдалося оновити. Показано останні збережені дані. '+fresh.message};
 }
 return {group,origin,live};
}
module.exports={refreshPowerState,canRefreshPower};
