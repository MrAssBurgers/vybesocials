import {useState} from 'react';
import {Button} from '@/components/ui/button';

export function workoutCalendar(localStart:Date,minutes:number,weekly:boolean,id:string,alarm:boolean) {
  if(!Number.isFinite(localStart.getTime())||![15,30,45,60].includes(minutes))throw Error('Choose a valid day and time.');
  const date=(v:Date)=>v.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const floating=(v:Date)=>[v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0'),'T',String(v.getHours()).padStart(2,'0'),String(v.getMinutes()).padStart(2,'0'),'00'].join('');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//VYBE//MOVE//EN','BEGIN:VEVENT','UID:'+id+'@vybehub.app','DTSTAMP:'+date(new Date()),
    'DTSTART:'+floating(localStart),'DURATION:PT'+minutes+'M','SUMMARY:VYBE MOVE workout','URL:https://vybehub.app/workout',
    ...(weekly?['RRULE:FREQ=WEEKLY']:[]),...(alarm?['BEGIN:VALARM','TRIGGER:-PT10M','ACTION:DISPLAY','DESCRIPTION:Workout in 10 minutes','END:VALARM']:[]),
    'END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
export function MoveCalendar({minutes=30,initialTime}:{minutes?:number;initialTime?:number}) {
  const date=initialTime?new Date(initialTime):null;
  const [start,setStart]=useState(date?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16):'');
  const [weekly,setWeekly]=useState(false),[alarm,setAlarm]=useState(true);
  function add(){
    const blob=new Blob([workoutCalendar(new Date(start),minutes,weekly,crypto.randomUUID(),alarm)],{type:'text/calendar;charset=utf-8'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='VYBE-MOVE.ics';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  return <details className="mv-details"><summary>Add a workout reminder</summary><div className="mv-flow">
    <label>Workout time<input type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label>
    <label className="mv-choice"><input type="checkbox" checked={weekly} onChange={e=>setWeekly(e.target.checked)}/>Repeat weekly</label>
    <label className="mv-choice"><input type="checkbox" checked={alarm} onChange={e=>setAlarm(e.target.checked)}/>Remind me 10 minutes before</label>
    <Button disabled={!start} onClick={add}>Add to my calendar</Button></div></details>;
}
