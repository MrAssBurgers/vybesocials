import {useEffect,useRef,useState} from 'react';
import {Bot,ImagePlus,SendHorizontal,TrendingUp,X} from 'lucide-react';
import {loadGymProfile,type GymProfile} from './moveGym';
import {Button} from '@/components/ui/button';
import {getDocument,setDocument} from '@/lib/firebase/firestoreDb';
import {moveCall,type MoveOwner,type MoveSettings} from './moveService';
import {groceryList,mealChoices,meals,allergyReviewedMeals,adaptMeal,ingredientOptions,groceryCost} from './moveMeals';
import type {BuddyPlan} from './GymBro';
import type {MoveCustomExercise} from './moveWorkout';
import {CoachRecipeCard,CoachSources,CoachWorkoutCard,cleanSavedRecipes,type CoachRecipe,type CoachSource,type CoachWorkout} from './CoachCards';

const gearNames:Record<string,string>={bench:'Bench',dumbbells:'Dumbbells','leg-press':'Leg press','lat-pulldown':'Lat pulldown'};
type Source = {uri:string;title:string};
type Preferences = {gym:string;branch:string;equipment:string[];excluded:string[];appliance:string;servings:number;favorites:string[];research:string;sources:Source[];checkedAt:number;notes:string;budget:string;skill:string;foodNotes:string;menu:string[];allergies?:string;approved?:string[];swaps?:Record<string,string>;pantry?:string[];prices?:Record<string,number>;mealCount?:number};
const empty:Preferences={gym:'',branch:'',equipment:[],excluded:[],appliance:'Any',servings:2,favorites:[],research:'',sources:[],checkedAt:0,notes:'',budget:'',skill:'Beginner',foodNotes:'',menu:[]};
type Message = {role:'user'|'assistant';content:string;image?:string;workout?:CoachWorkout|null;recipe?:CoachRecipe|null;sources?:CoachSource[]};
type CoachReply = {reply:string;plan:BuddyPlan|null;mealIds:string[];workout?:CoachWorkout|null;recipe?:CoachRecipe|null;sources?:CoachSource[]};
const quickPrompts:[string,string][]=[['⚡','Build me a 30-minute workout for my gym'],['🍳','Give me a high-protein breakfast recipe'],['📸','What can I do with this machine? 📸'],['🔎','Look up the best beginner tips for building muscle'],['😮‍💨','I am sore today. What should I do?']];
const ingredientNames=[...new Set(meals.flatMap(m=>m.ingredients.map(i=>i.name)))].sort();
export function MoveCoach({owner,style,progress,onPlan}:{owner:MoveOwner;style:MoveSettings['style'];progress:{finished:number;sets:number;cardioMinutes:number};onPlan:(plan:BuddyPlan&{custom?:MoveCustomExercise[];title?:string},equipment:string[])=>void}) {
  const path='profiles/'+owner.profileId+'/move_preferences';
  const [prefs,setPrefs]=useState<Preferences>(empty);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [includeProgress,setIncludeProgress]=useState(false);
  const [messages,setMessages]=useState<Message[]>([]);
  const [input,setInput]=useState('');
  const [image,setImage]=useState<string|null>(null);
  const [savedKeys,setSavedKeys]=useState<string[]>([]);
  const [recipes,setRecipes]=useState<CoachRecipe[]>([]);
  const [minutes,setMinutes]=useState(30);
  const [gym,setGym]=useState<GymProfile|null>(null);
  const [suggestedMeals,setSuggestedMeals]=useState<string[]>([]);
  const [mealOpen,setMealOpen]=useState(false);
  const [reload,setReload]=useState(0);
  const listRef=useRef<HTMLOListElement>(null);
  const fileRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let live=true;setReady(false);
    getDocument<Preferences>(path,'coach').then(row=>{if(live){setPrefs({...empty,...row});setReady(true);}})
      .catch(()=>{if(live){setReady(true);setNotice('Could not load your private preferences.');}});
    void loadGymProfile(owner).then(g=>{if(live)setGym(g);});
    getDocument(path,'recipes').then(row=>{if(live)setRecipes(cleanSavedRecipes(row));}).catch(()=>{/* Saved recipes are optional. */});
    return ()=>{live=false;};
  },[path,reload,owner.uid,owner.profileId]);
  useEffect(()=>{const list=listRef.current;if(list)list.scrollTop=list.scrollHeight;},[messages,busy]);
  function field<K extends keyof Preferences>(k:K,v:Preferences[K]){setPrefs(p=>({...p,[k]:v}));}
  function toggle(k:'equipment'|'excluded'|'favorites',v:string){field(k,prefs[k].includes(v)?prefs[k].filter(x=>x!==v):[...prefs[k],v]);}
  async function save(){setBusy(true);try{await setDocument(path,'coach',prefs,false);setNotice('Private preferences saved.');}catch{setNotice('Could not save. Try again.');}finally{setBusy(false);}}
  async function attach(file:File|undefined){
    if(!file)return;
    if(file.size>15000000){setNotice('Choose an image under 15 MB.');return;}
    try{
      const bitmap=await createImageBitmap(file);
      const scale=Math.min(1,768/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      try{const ctx=canvas.getContext('2d');if(!ctx)throw Error();ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);}finally{bitmap.close();}
      let url=canvas.toDataURL('image/jpeg',.78);
      if(url.length>880000)url=canvas.toDataURL('image/jpeg',.55);
      if(url.length>880000){setNotice('That photo is too detailed. Try a smaller one.');return;}
      setImage(url);setNotice('');
    }catch{setNotice('That image could not be opened. Try a JPG or PNG.');}
  }
  async function send(text=input){
    const content=text.trim()||(image?'What do you see? Any advice?':'');
    if(!content||busy)return;
    const mine:Message={role:'user',content,...(image?{image}:{})};
    const next=[...messages,mine].slice(-10);
    setMessages(next);setInput('');setBusy(true);setNotice('');
    const photo=image;setImage(null);
    try{const r=await moveCall<CoachReply>('gymBroCoach',owner,{action:'chat',messages:next.map(m=>({role:m.role,content:(m.content+(m.workout?' [Workout card: '+m.workout.title+']':'')+(m.recipe?' [Recipe card: '+m.recipe.name+']':'')).slice(0,1500)})),...(photo?{image:photo}:{}),
        preferences:{equipment:gym?.equipment??prefs.equipment,gym:gym?.name,style,notes:prefs.notes,...(includeProgress?{progress}:{}),allergies:prefs.allergies??'',excludedIngredients:prefs.excluded,foodPreferences:prefs.foodNotes,budget:prefs.budget,skill:prefs.skill,servings:prefs.servings,eligibleMeals:options.map(m=>m.id)}});
      setMessages([...next,{role:'assistant',content:r.reply,workout:r.workout??null,recipe:r.recipe??null,sources:r.sources??[]}]);setSuggestedMeals(r.mealIds??[]);}
    catch(error){setMessages(messages);setInput(content);setImage(photo);setNotice(error instanceof Error&&error.message&&!/internal/i.test(error.message)?error.message:'GymBro could not answer. Your message is ready to resend.');}
    finally{setBusy(false);}
  }
  const startWorkout=(w:CoachWorkout)=>onPlan({routine:w.routine,minutes:w.minutes,title:w.title,custom:w.exercises},appGear);
  async function saveWorkout(w:CoachWorkout,key:string){
    setBusy(true);
    try{await setDocument(path,'saved-plan',{routine:w.routine,minutes:w.minutes,title:w.title,custom:w.exercises,version:2},false);setSavedKeys(k=>[...k,key]);setNotice('Saved to My plan.');}
    catch{setNotice('Could not save your workout. Try again.');}finally{setBusy(false);}
  }
  async function storeRecipes(list:CoachRecipe[],key?:string){
    setBusy(true);
    try{await setDocument(path,'recipes',{items:list.slice(0,30)},false);setRecipes(list.slice(0,30));if(key)setSavedKeys(k=>[...k,key]);setNotice(key?'Recipe saved. Find it under Saved recipes.':'Recipe removed.');}
    catch{setNotice('Could not update your recipes. Try again.');}finally{setBusy(false);}
  }
  const appGear=(gym?.equipment??prefs.equipment).filter(id=>id in gearNames);
  const options=allergyReviewedMeals(mealChoices([],prefs.appliance,minutes).map(m=>adaptMeal(m,prefs.swaps??{}))
    .filter(m=>m.ingredients.every(i=>!prefs.excluded.includes(i.name))),prefs.allergies??'',prefs.approved??[]);
  const menu=options.filter(m=>prefs.menu.includes(m.id));
  const mealCount=prefs.mealCount??1;
  const groceries=groceryList(menu.map(meal=>({meal,servings:prefs.servings})));
  const totalCost=groceryCost(groceries,prefs.prices??{},prefs.pantry);
  const priced=options.map(meal=>({meal,cost:groceryCost(groceryList([{meal,servings:prefs.servings}]),prefs.prices??{},prefs.pantry)}))
    .filter((row):row is {meal:typeof options[number];cost:number}=>row.cost!==null).sort((a,b)=>a.cost-b.cost);
  return <div className="mv-flow mv-tab-pane">
  <section className="mv-panel mv-chat" aria-label="Chat with GymBro AI">
    <header className="mv-chat__head"><span className="mv-chat__avatar" aria-hidden><Bot/></span><div><b>GymBro AI</b><small><i className="mv-chat__dot" aria-hidden/>{gym?'Knows '+gym.name:'Your training and food coach'}</small></div>
      <label className="mv-chat__share" title="Share my workout stats with my next message"><input type="checkbox" checked={includeProgress} onChange={e=>setIncludeProgress(e.target.checked)}/><TrendingUp aria-hidden/><span>Stats</span></label></header>
    <ol className="mv-chat__list" ref={listRef} aria-live="polite">
      {messages.length===0&&<li className="mv-chat__hello"><span aria-hidden>👋</span><b>Hey, I'm your GymBro.</b><p>Ask me anything about training or food, or send a photo of a machine, your setup or your meal.</p>
        <div className="mv-chat__prompts">{quickPrompts.map(([emoji,text])=><button type="button" key={text} onClick={()=>text.includes('📸')?fileRef.current?.click():void send(text)}><span aria-hidden>{emoji}</span>{text.replace(' 📸','')}</button>)}</div></li>}
      {messages.map((m,i)=><li key={i} data-speaker={m.role} className={m.workout||m.recipe?'mv-chat__rich':undefined}>{m.image&&<img src={m.image} alt="Photo you sent"/>}{m.content.split(/\n{2,}/).map((para,j)=><p key={j}>{para}</p>)}
        {m.workout&&<CoachWorkoutCard workout={m.workout} busy={busy} saved={savedKeys.includes('w'+i)} onStart={()=>startWorkout(m.workout!)} onSave={()=>void saveWorkout(m.workout!,'w'+i)}/>}
        {m.recipe&&<CoachRecipeCard recipe={m.recipe} busy={busy} allergies={!!prefs.allergies?.trim()||prefs.excluded.length>0} saved={savedKeys.includes('r'+i)} onSave={()=>void storeRecipes([m.recipe!,...recipes.filter(r=>r.name!==m.recipe!.name)],'r'+i)}/>}
        {!!m.sources?.length&&<CoachSources sources={m.sources}/>}</li>)}
      {busy&&<li data-speaker="assistant" className="mv-chat__typing" aria-label="GymBro is typing"><i/><i/><i/></li>}
    </ol>
    {suggestedMeals.length>0&&<Button variant="outline" onClick={()=>{field('menu',options.filter(o=>suggestedMeals.includes(o.id)).map(o=>o.id));setMealOpen(true);}}>Review suggested meal plan</Button>}
    {image&&<div className="mv-chat__attach"><img src={image} alt="Photo to send"/><button type="button" aria-label="Remove photo" onClick={()=>setImage(null)}><X aria-hidden/></button></div>}
    <form className="mv-chat__composer" onSubmit={e=>{e.preventDefault();void send();}}>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e=>{void attach(e.target.files?.[0]);e.target.value='';}}/>
      <button type="button" className="mv-chat__icon" aria-label="Attach a photo" onClick={()=>fileRef.current?.click()} disabled={busy}><ImagePlus aria-hidden/></button>
      <textarea rows={1} maxLength={1200} value={input} aria-label="Message GymBro" placeholder={image?'Add a question about this photo…':'Message GymBro…'}
        onChange={e=>{setInput(e.target.value);e.currentTarget.style.height='auto';e.currentTarget.style.height=Math.min(140,e.currentTarget.scrollHeight)+'px';}}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}}}/>
      <button type="submit" className="mv-chat__send" aria-label="Send" disabled={busy||(!input.trim()&&!image)}><SendHorizontal aria-hidden/></button>
    </form>
    {notice&&<p role="status" className="mv-chat__notice">{notice}</p>}
    <p className="mv-chat__fine">AI coaching, not medical advice. Messages and photos are sent to OpenAI (Google Gemini as a backup) to answer, and photos are not saved by VYBE. Web lookups use only your conversation.</p>
  </section>
  <section className="mv-panel mv-flow">
    {recipes.length>0&&<details className="mv-details" open><summary>📖 Saved recipes · {recipes.length}</summary><div className="mv-flow">
      {recipes.map(r=><CoachRecipeCard key={r.name} recipe={r} busy={busy} allergies={!!prefs.allergies?.trim()||prefs.excluded.length>0} onRemove={()=>void storeRecipes(recipes.filter(x=>x.name!==r.name))}/>)}</div></details>}
    <details className="mv-details" open={mealOpen} onToggle={e=>setMealOpen(e.currentTarget.open)}><summary>🥗 Meal prep and groceries</summary><div className="mv-flow">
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
    {!ready&&<button onClick={()=>setReload(n=>n+1)}>Reload preferences</button>}
  </section></div>;
}
