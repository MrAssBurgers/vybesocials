import {describe,expect,it} from 'vitest';
import {groceryList,mealChoices,allergyReviewedMeals,meals} from './moveMeals';
import {parseMoveMessage} from './moveCards';
import {adaptMeal,groceryCost} from './moveMeals';
import {weeklyRhythm} from './MoveRhythm';
import {workoutCalendar} from './MoveCalendar';
import {beginSets,createSession,isMoveSession,skipMovement,plannedOrdinal} from './moveWorkout';
describe('training and meal personalization',()=>{
  it('filters allergens before selecting recipes and aggregating grocery amounts',()=>{
    expect(allergyReviewedMeals(meals,'gluten',[])).toEqual([]);
    const approved=meals.flatMap(m=>m.ingredients.map(i=>i.name));
    const result=allergyReviewedMeals(mealChoices(['Potato'],'Any',15),'gluten, legumes',approved);
    expect(result).toEqual([]);
    const recipes=mealChoices(['Potato'],'Any',15);
    const list=groceryList(recipes.map(meal=>({meal,servings:2})));
    expect(list.find(i=>i.name==='Tomato')?.grams).toBe(320);
    expect(()=>groceryList([{meal:meals[0],servings:0}])).toThrow();
  });
  it('opens validated workout cards inside the app and discards unknown link parameters',()=>{
    const card='VYBE MOVE · Workout A\nhttps://vybehub.app/workout?plan=1&routine=A&minutes=30&extra=x';
    expect(parseMoveMessage(card)?.path).toBe('/workout?plan=1&routine=A&minutes=30');
    expect(parseMoveMessage(card.replace('vybehub.app','example.org'))).toBeNull();
    expect(parseMoveMessage(card.replace('minutes=30','minutes=1'))).toBeNull();
  });
  it('rechecks exclusions against the actual ingredients in an adapted recipe',()=>{
    const adapted=adaptMeal(meals[0],{'Canned black beans':'Canned chickpeas'});
    expect(adapted.ingredients.some(i=>i.name==='Canned chickpeas')).toBe(true);
    expect(allergyReviewedMeals([adapted],'chickpeas',adapted.ingredients.map(i=>i.name))).toEqual([]);
  });
  it('uses supplied ingredient prices, portions and pantry stock when estimating cost',()=>{
    const list=[{name:'Tomato',grams:250},{name:'Rice',grams:125}];
    expect(groceryCost(list,{Tomato:0.8})).toBeNull();
    expect(groceryCost(list,{Tomato:0.8},['Rice'])).toBe(2);
  });
  it('skips a movement without inventing a log or awarding the skipped slot',()=>{
    const session=beginSets(createSession({routine:'A',readiness:'ready',experience:'new',minutes:30,unit:'kg'}));
    const skipped=skipMovement(session);
    expect(isMoveSession(skipped)).toBe(true);expect(skipped.logs).toHaveLength(0);
    expect(plannedOrdinal(skipped,skipped.exerciseIndex,1)).toBe(session.plan[0].sets);
    expect(weeklyRhythm([skipped]).count).toBe(0);
  });
  it('only creates user-selected reminders and respects local weekly times',()=>{
    const once=workoutCalendar(new Date(2026,11,4,17,30),30,false,'sample',false);
    expect(once).toContain('DTSTART:20261204T173000');expect(once).not.toContain('VALARM');expect(once).not.toContain('RRULE');
    expect(workoutCalendar(new Date(),15,true,'sample',true)).toContain('TRIGGER:-PT10M');
  });
});
