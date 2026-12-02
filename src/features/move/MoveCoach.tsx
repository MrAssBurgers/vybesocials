import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {getDocument,setDocument,deleteDocument} from '@/lib/firebase/firestoreDb';
import {moveCall,type MoveOwner,type MoveSettings} from './moveService';
import {groceryList,mealChoices,meals,allergyReviewedMeals,adaptMeal,ingredientOptions,groceryCost} from './moveMeals';
import type {BuddyPlan} from './GymBro';

const gearNames:Record<string,string>={bench:'Bench',dumbbells:'Dumbbells','leg-press':'Leg press','lat-pulldown':'Lat pulldown'};
type Source = {uri:string;title:string};
type Preferences = {gym:string;branch:string;equipment:string[];excluded:string[];appliance:string;servings:number;favorites:string[];research:string;sources:Source[];checkedAt:number;notes:string;budget:string;skill:string;foodNotes:string;menu:string[];allergies?:string;approved?:string[];swaps?:Record<string,string>;pantry?:string[];prices?:Record<string,number>;mealCount?:number};
const empty:Preferences={gym:'',branch:'',equipment:[],excluded:[],appliance:'Any',servings:2,favorites:[],research:'',sources:[],checkedAt:0,notes:'',budget:'',skill:'Beginner',foodNotes:'',menu:[]};
type Message = {role:'user'|'assistant';content:string};
const ingredientNames=[...new Set(meals.flatMap(m=>m.ingredients.map(i=>i.name)))].sort();
export function MoveCoach({owner,style,progress,onPlan}:{owner:MoveOwner;style:MoveSettings['style'];progress:{finished:number;sets:number;cardioMinutes:number};onPlan:(plan:BuddyPlan,equipment:string[])=>void}) {
  const path='profiles/'+owner.profileId+'/move_preferences';
  const [prefs,setPrefs]=useState<Preferences>(empty);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [includeProgress,setIncludeProgress]=useState(false);
  const [messages,setMessages]=useState<Message[]>([]);
  const [input,setInput]=useState('');
  const [suggestion,setSuggestion]=useState<BuddyPlan|null>(null);
  const [minutes,setMinutes]=useState(30);
  const [place,setPlace]=useState('Primary gym');
  const [photo,setPhoto]=useState<File|null>(null);
  const [photoHint,setPhotoHint]=useState('');
  const [suggestedMeals,setSuggestedMeals]=useState<string[]>([]);
  const [mealOpen,setMealOpen]=useState(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let live=true;setReady(false);
    getDocument<Preferences>(path,place==='Primary gym'?'coach':place==='Travel gym'?'travel':'home').then(row=>{if(live){setPrefs({...empty,...row});setReady(true);}})
      .catch(()=>{if(live)setNotice('Could not load your private preferences.');});
    return ()=>{live=false;};
  },[path,reload,place]);
  function field<K extends keyof Preferences>(k:K,v:Preferences[K]){setPrefs(p=>({...p,[k]:v}));}
  function toggle(k:'equipment'|'excluded'|'favorites',v:string){field(k,prefs[k].includes(v)?prefs[k].filter(x=>x!==v):[...prefs[k],v]);}
  async function save(remove=false){setBusy(true);try{
    if(remove){await deleteDocument(path,place==='Primary gym'?'coach':place==='Travel gym'?'travel':'home');setPrefs(empty);setSuggestedMeals([]);setMessages([]);setSuggestion(null);}
    else await setDocument(path,place==='Primary gym'?'coach':place==='Travel gym'?'travel':'home',prefs,false);
    setNotice(remove?'Private preferences deleted.':'Private preferences saved.');
  }catch{setNotice('Could not save. Try again.');}finally{setBusy(false);}}
  async function identify(){
    if(!photo)return;
    setBusy(true);setPhotoHint('');
    try{
      const bitmap=await createImageBitmap(photo);
      const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      try{const ctx=canvas.getContext('2d');if(!ctx)throw Error();ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);}finally{bitmap.close();}
      const result=await moveCall<{reply:string}>('gymBroCoach',owner,{action:'photo',image:canvas.toDataURL('image/jpeg',.72)});
      setPhotoHint(result.reply);setPhoto(null);
    }catch{setNotice('Photo lookup is unavailable. You can still select equipment yourself.');}finally{setBusy(false);}
  }
  async function research(){
    setBusy(true);setNotice('');
    try{const r=await moveCall<{reply:string;sources:Source[];checkedAt:number}>('gymBroCoach',owner,{action:'research',gym:prefs.gym,branch:prefs.branch});
      setPrefs(p=>({...p,research:r.reply,sources:r.sources,checkedAt:r.checkedAt}));}
    catch{setNotice('Branch lookup is unavailable. Confirm the equipment below.');}finally{setBusy(false);}
  }
  async function send(){
    if(!input.trim()||busy)return;
    const next:Message[]=[...messages,{role:'user' as const,content:input.trim()}].slice(-10);
    setBusy(true);setNotice('');setSuggestion(null);
    try{const r=await moveCall<{reply:string;plan:BuddyPlan|null;mealIds:string[]}>('gymBroCoach',owner,{action:'chat',messages:next,preferences:{equipment:prefs.equipment,style,notes:prefs.notes,...(includeProgress?{progress}:{}),allergies:prefs.allergies??'',excludedIngredients:prefs.excluded,foodPreferences:prefs.foodNotes,budget:prefs.budget,skill:prefs.skill,servings:prefs.servings,eligibleMeals:options.map(m=>m.id)}});
      setMessages([...next,{role:'assistant',content:r.reply}]);setInput('');setSuggestion(r.plan);setSuggestedMeals(r.mealIds??[]);}
    catch{setNotice('Coach is unavailable. Your message is ready to retry.');}finally{setBusy(false);}
  }
  const options=allergyReviewedMeals(mealChoices([],prefs.appliance,minutes).map(m=>adaptMeal(m,prefs.swaps??{}))
    .filter(m=>m.ingredients.every(i=>!prefs.excluded.includes(i.name))),prefs.allergies??'',prefs.approved??[]);
  const menu=options.filter(m=>prefs.menu.includes(m.id));
  const mealCount=prefs.mealCount??1;
  const groceries=groceryList(menu.map(meal=>({meal,servings:prefs.servings})));
  const totalCost=groceryCost(groceries,prefs.prices??{},prefs.pantry);
  const priced=options.map(meal=>({meal,cost:groceryCost(groceryList([{meal,servings:prefs.servings}]),prefs.prices??{},prefs.pantry)}))
    .filter((row):row is {meal:typeof options[number];cost:number}=>row.cost!==null).sort((a,b)=>a.cost-b.cost);
  return <section className="mv-panel mv-flow"><h2>Vybe AI GymBro</h2>
    <p>Build a session, find a swap, or plan food for the week.</p>
    <label className="mv-choice"><input type="checkbox" checked={includeProgress} onChange={e=>setIncludeProgress(e.target.checked)}/>Include my completed workouts, set count and cardio minutes with my next message</label>
    <ol className="mv-dialog">{messages.map((m,i)=><li key={i} data-speaker={m.role}><b>{m.role==='user'?'You':'GymBro AI'}</b><p>{m.content}</p></li>)}</ol>
    <form className="mv-actions" onSubmit={e=>{e.preventDefault();void send();}}>
      <label className="grow">Ask your coach<input maxLength={1200} value={input} onChange={e=>setInput(e.target.value)} placeholder="I have 30 minutes and dumbbells"/></label><Button disabled={busy||!input.trim()}>Send to coach</Button></form>
    {suggestion&&<div className="mv-buddy"><strong>Workout {suggestion.routine} · {suggestion.minutes} min</strong><Button onClick={()=>onPlan(suggestion,prefs.equipment)}>Preview and adapt workout</Button><Button variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{await setDocument(path,'saved-plan',{...suggestion,version:1},false);setNotice('Saved to My plan.');}catch{setNotice('Could not save your workout. Try again.');}finally{setBusy(false);}}}>Save to My plan</Button></div>}
    {suggestedMeals.length>0&&<Button onClick={()=>{field('menu',options.filter(o=>suggestedMeals.includes(o.id)).map(o=>o.id));setMealOpen(true);}}>Review suggested meal plan</Button>}
    <details className="mv-details"><summary>My gym and training preferences</summary><fieldset className="mv-flow" disabled={busy||!ready}>
      <label>Training location<select value={place} onChange={e=>{setPlace(e.target.value);setPrefs(empty);setReady(false);setPhoto(null);setPhotoHint('');setSuggestion(null);setSuggestedMeals([]);}}><option>Primary gym</option><option>Travel gym</option><option>Home</option></select></label>
      <label>Gym name<input maxLength={90} value={prefs.gym} onChange={e=>setPrefs({...prefs,gym:e.target.value,research:'',sources:[],checkedAt:0,equipment:[]})}/></label>
      <label>City or branch<input maxLength={90} value={prefs.branch} onChange={e=>setPrefs({...prefs,branch:e.target.value,research:'',sources:[],checkedAt:0,equipment:[]})}/></label>
      <Button disabled={prefs.gym.trim().length<2||prefs.branch.trim().length<2} onClick={research}>Look up this branch</Button><p>Only the gym and branch are sent to search.</p>
      {prefs.research&&<div><p>{prefs.research}</p><small>Checked {new Date(prefs.checkedAt).toLocaleDateString()}</small><ul>{prefs.sources.filter(s=>s.uri.startsWith('https://')).map((s,i)=><li key={i}><a className="underline" href={s.uri} target="_blank" rel="noreferrer">{s.title||'Facility source'}</a></li>)}</ul></div>}
      <label>Optional equipment photo<input type="file" accept="image/*" onChange={e=>{setPhotoHint('');const f=e.target.files?.[0];setPhoto(f&&f.size<=10000000?f:null);if(f&&f.size>10000000)setNotice('Choose an image under 10 MB.');}}/></label>
      {photo&&<Button variant="outline" onClick={identify}>Send equipment photo to AI</Button>}{photoHint&&<p>{photoHint}</p>}
      <fieldset><legend>Equipment I can use today</legend><div className="mv-chips">{Object.entries(gearNames).map(([id,label])=><label className="mv-choice" key={id}><input type="checkbox" checked={prefs.equipment.includes(id)} onChange={()=>toggle('equipment',id)}/>{label}</label>)}</div></fieldset>
      <label>Preferences for the coach<input maxLength={500} value={prefs.notes} onChange={e=>field('notes',e.target.value)} placeholder="Experience, available days, meals or equipment"/></label>
      <Button onClick={()=>save()}>Save private preferences</Button><Button variant="outline" onClick={()=>save(true)}>Delete saved preferences</Button></fieldset></details>
    <details className="mv-details" open={mealOpen} onToggle={e=>setMealOpen(e.currentTarget.open)}><summary>Meal prep and groceries</summary><div className="mv-flow">
      <p>Check every ingredient against your allergies and the package label, including cross-contact warnings.</p>
      <div className="mv-fields"><label>Budget for this batch<input maxLength={50} value={prefs.budget} placeholder="e.g. $25 total" onChange={e=>field('budget',e.target.value)}/></label>
      <label>Cooking experience<select value={prefs.skill} onChange={e=>field('skill',e.target.value)}><option>Beginner</option><option>Comfortable</option></select></label></div>
      <label>Dietary preferences, likes and dislikes<input maxLength={300} value={prefs.foodNotes} onChange={e=>field('foodNotes',e.target.value)}/></label>
      <label>Food allergies (separate with commas)<input maxLength={160} value={prefs.allergies??''} onChange={e=>setPrefs({...prefs,allergies:e.target.value,approved:[]})}/></label>
      {!!prefs.allergies?.trim()&&<fieldset><legend>Ingredients you have checked for your allergies</legend><p>Recipes and substitutions can only use ingredients you confirm.</p><div className="mv-chips">{ingredientNames.map(i=><label className="mv-choice" key={i}><input type="checkbox" checked={prefs.approved?.includes(i)??false} onChange={()=>field('approved',prefs.approved?.includes(i)?prefs.approved.filter(x=>x!==i):[...(prefs.approved??[]),i])}/>{i}</label>)}</div></fieldset>}
      <fieldset><legend>Exclude ingredients</legend><div className="mv-chips">{ingredientNames.map(i=><label key={i} className="mv-choice"><input type="checkbox" checked={prefs.excluded.includes(i)} onChange={()=>toggle('excluded',i)}/>{i}</label>)}</div></fieldset>
      <div className="mv-fields"><label>Kitchen equipment<select value={prefs.appliance} onChange={e=>field('appliance',e.target.value)}>{['Any','Microwave','Stove','No heat'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Prep time<select value={minutes} onChange={e=>setMinutes(+e.target.value)}>{[10,15,20,30].map(n=><option key={n} value={n}>{n} min</option>)}</select></label>
      <label>Servings per meal<select value={prefs.servings} onChange={e=>field('servings',+e.target.value)}>{Array.from({length:12},(_,i)=><option key={i}>{i+1}</option>)}</select></label></div>
      <label>Recipes to pick for this batch<select value={mealCount} onChange={e=>field('mealCount',+e.target.value)}>{[1,2,3,4].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
      <details className="mv-details"><summary>Swap ingredients or use my pantry</summary><div className="mv-flow">
      {ingredientNames.filter(i=>ingredientOptions(i).length>1).map(i=><label key={i}>{i}<select value={prefs.swaps?.[i]??i} onChange={e=>field('swaps',{...prefs.swaps,[i]:e.target.value})}>
        {ingredientOptions(i).map(v=><option key={v} value={v} disabled={prefs.excluded.includes(v)||!!prefs.allergies?.trim()&&!prefs.approved?.includes(v)}>{v}</option>)}</select></label>)}
      <fieldset><legend>Already in my pantry</legend><div className="mv-chips">{ingredientNames.map(i=><label key={i} className="mv-choice"><input type="checkbox" checked={prefs.pantry?.includes(i)??false} onChange={()=>field('pantry',prefs.pantry?.includes(i)?prefs.pantry.filter(x=>x!==i):[...(prefs.pantry??[]),i])}/>{i}</label>)}</div></fieldset>
      <details className="mv-details"><summary>Ingredient prices in my currency</summary><p>Enter your price per 100 g. Pantry ingredients add zero to the estimated shopping cost.</p><div className="mv-fields">{ingredientNames.map(name=><label key={name}>{name}<input type="number" min="0" step="0.01" value={prefs.prices?.[name]??''} onChange={e=>{const next={...prefs.prices};const value=e.currentTarget.valueAsNumber;if(Number.isFinite(value)&&value>=0)next[name]=value;else delete next[name];field('prices',next);}}/></label>)}</div></details>
      <div className="mv-actions"><Button variant="outline" disabled={!options.length} onClick={()=>field('menu',[...options].sort((a,b)=>a.minutes-b.minutes).slice(0,mealCount).map(m=>m.id))}>Pick quickest meals</Button>
      <Button variant="outline" disabled={!priced.length} onClick={()=>field('menu',priced.slice(0,mealCount).map(r=>r.meal.id))}>Pick cheapest priced meals</Button>
      <Button variant="outline" disabled={!options.length} onClick={()=>{const extras=(m:typeof options[number])=>m.ingredients.filter(i=>!prefs.pantry?.includes(i.name)).length;field('menu',[...options].sort((a,b)=>extras(a)-extras(b)).slice(0,mealCount).map(m=>m.id));}}>Buy fewer ingredients</Button></div></div></details>
      {options.map(m=><article className="mv-buddy" key={m.id}><h3>{m.name}</h3><p>{m.minutes} min · {m.appliance}</p><div className="mv-actions"><label className="mv-choice"><input type="checkbox" checked={prefs.menu.includes(m.id)} onChange={()=>field('menu',prefs.menu.includes(m.id)?prefs.menu.filter(x=>x!==m.id):[...prefs.menu,m.id])}/>Prep this meal</label><button type="button" aria-pressed={prefs.favorites.includes(m.id)} onClick={()=>toggle('favorites',m.id)}>{prefs.favorites.includes(m.id)?'Favorited':'Favorite'}</button></div></article>)}
      {!options.length&&<p>No recipe fits these ingredients and equipment.</p>}
      {menu.length>0&&<><h3>Combined grocery list</h3><ul>{groceries.map(i=><li key={i.name}>{i.grams} g · {i.name}{prefs.pantry?.includes(i.name)?' (in pantry)':''}</li>)}</ul>{totalCost!==null&&<p>Estimated ingredient cost · {totalCost.toFixed(2)} in your currency. Store package totals can vary.</p>}<h3>Prep sequence</h3>{[...menu].sort((a,b)=>b.minutes-a.minutes).map(m=><div key={m.id}><b>{m.name} · {prefs.servings} servings</b><ul>{m.ingredients.map(i=><li key={i.name}>{i.grams*prefs.servings} g {i.name}</li>)}</ul><ol className="list-decimal pl-5">{m.steps.map(s=><li key={s}>{s}</li>)}</ol></div>)}
      <p>Refrigerate in shallow containers within 2 hours (1 hour above 90°F). Keep at 40°F or colder for up to 3–4 days. Reheat cooked leftovers to 165°F. <a className="underline" href="https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/leftovers-and-food-safety" target="_blank" rel="noreferrer">USDA food safety</a></p></>}
      <Button disabled={!ready||busy} onClick={()=>save()}>Save meal preferences and favorites</Button></div></details>
    {notice&&<p role="status">{notice}</p>}{!ready&&<button onClick={()=>setReload(n=>n+1)}>Reload preferences</button>}
  </section>;
}
