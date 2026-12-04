import {BookmarkPlus,Check,ChefHat,Clock3,Dumbbell,ExternalLink,Play,Trash2,Users} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {ExerciseThumb} from './ExerciseMotion';
import {exerciseCatalog,type MoveCustomExercise} from './moveWorkout';

export type CoachWorkout = {title:string;routine:'A'|'B';minutes:number;exercises:Required<MoveCustomExercise>[]};
export type CoachRecipe = {name:string;minutes:number;servings:number;ingredients:{item:string;amount:string}[];steps:string[];tags:string[]};
export type CoachSource = {uri:string;title:string};

/** A coach-built workout. Only catalog exercises are shown; the server already checked equipment. */
export function CoachWorkoutCard({workout,onStart,onSave,saved,busy}:{workout:CoachWorkout;onStart:()=>void;onSave:()=>void;saved:boolean;busy:boolean}) {
  const rows=workout.exercises.filter(e=>exerciseCatalog[e.exerciseId]);
  const sets=rows.reduce((n,e)=>n+e.sets,0);
  return <article className="mv-coachcard" aria-label={'Workout: '+workout.title}>
    <header><span className="mv-coachcard__icon" aria-hidden><Dumbbell/></span><div><b>{workout.title}</b><small>{workout.minutes} min · {rows.length} exercises · {sets} sets · fits your equipment</small></div></header>
    <ol className="mv-coachcard__moves">{rows.map(e=>{const ex=exerciseCatalog[e.exerciseId];
      return <li key={e.exerciseId}><ExerciseThumb id={e.exerciseId}/><div><b>{ex.name}</b><small>{e.sets} × {e.target}{ex.measure==='seconds'?' s':''}{ex.perSide?' each side':''}</small>{e.note&&<p>{e.note}</p>}</div></li>;})}</ol>
    <div className="mv-coachcard__actions"><Button size="sm" onClick={onStart}><Play aria-hidden/>Start workout</Button>
      <Button size="sm" variant="outline" disabled={busy||saved} onClick={onSave}>{saved?<><Check aria-hidden/>Saved</>:<><BookmarkPlus aria-hidden/>Save to My plan</>}</Button></div>
  </article>;
}

export function CoachRecipeCard({recipe,onSave,onRemove,saved,busy,allergies}:{recipe:CoachRecipe;onSave?:()=>void;onRemove?:()=>void;saved?:boolean;busy?:boolean;allergies:boolean}) {
  return <article className="mv-coachcard mv-coachcard--recipe" aria-label={'Recipe: '+recipe.name}>
    <header><span className="mv-coachcard__icon" aria-hidden><ChefHat/></span><div><b>{recipe.name}</b><small><Clock3 aria-hidden/>{recipe.minutes} min <Users aria-hidden/>{recipe.servings} {recipe.servings===1?'serving':'servings'}</small></div></header>
    {recipe.tags.length>0&&<div className="mv-coachcard__tags">{recipe.tags.map(t=><span key={t}>{t}</span>)}</div>}
    <h4>Ingredients</h4><ul className="mv-coachcard__ingredients">{recipe.ingredients.map((i,n)=><li key={n}><span>{i.item}</span><small>{i.amount}</small></li>)}</ul>
    <h4>Steps</h4><ol className="mv-coachcard__steps">{recipe.steps.map((s,n)=><li key={n}>{s}</li>)}</ol>
    <p className="mv-coachcard__fine">{allergies?'Checked against your allergy and avoid lists, but always read every label, including cross-contact warnings.':'AI recipe. Check labels if anyone eating has allergies.'} Cook meat, eggs and leftovers to safe temperatures.</p>
    {(onSave||onRemove)&&<div className="mv-coachcard__actions">
      {onSave&&<Button size="sm" variant="outline" disabled={busy||saved} onClick={onSave}>{saved?<><Check aria-hidden/>Saved</>:<><BookmarkPlus aria-hidden/>Save recipe</>}</Button>}
      {onRemove&&<Button size="sm" variant="ghost" disabled={busy} onClick={onRemove}><Trash2 aria-hidden/>Remove</Button>}</div>}
  </article>;
}

export function CoachSources({sources}:{sources:CoachSource[]}) {
  if(!sources.length)return null;
  return <details className="mv-coachsources"><summary>Looked up online · {sources.length} {sources.length===1?'source':'sources'}</summary>
    <ul>{sources.map(s=>{let host='';try{host=new URL(s.uri).hostname.replace(/^www\./,'');}catch{/* skip */}
      return host?<li key={s.uri}><a href={s.uri} target="_blank" rel="noreferrer noopener"><ExternalLink aria-hidden/>{s.title||host}<small>{host}</small></a></li>:null;})}</ul></details>;
}

/** Guards data read back from Firestore before it renders. */
export function cleanSavedRecipes(value:unknown):CoachRecipe[] {
  const items=value&&typeof value==='object'&&Array.isArray((value as {items?:unknown}).items)?(value as {items:unknown[]}).items:[];
  const str=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):'';
  return items.slice(0,30).flatMap(raw=>{
    if(!raw||typeof raw!=='object')return [];
    const r=raw as Record<string,unknown>;
    const ingredients=Array.isArray(r.ingredients)?r.ingredients.flatMap(i=>i&&typeof i==='object'?[{item:str((i as {item?:unknown}).item,60),amount:str((i as {amount?:unknown}).amount,30)}]:[]).filter(i=>i.item):[];
    const steps=Array.isArray(r.steps)?r.steps.map(s=>str(s,240)).filter(Boolean):[];
    const name=str(r.name,80);
    if(!name||!ingredients.length||!steps.length)return [];
    return [{name,minutes:Number(r.minutes)||20,servings:Number(r.servings)||2,ingredients,steps,tags:Array.isArray(r.tags)?r.tags.map(t=>str(t,24)).filter(Boolean):[]}];
  });
}
