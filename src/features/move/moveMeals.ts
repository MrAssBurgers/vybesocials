type Ingredient = {name:string;grams:number};
export type Meal = { id:string;name:string;minutes:number;method:string;appliance:string;ingredients:Ingredient[];steps:string[] };
export const meals:Meal[]=[
 {id:'bean-bowl',name:'Black bean rice bowls',minutes:15,method:'Warm bowl',appliance:'Microwave',ingredients:[{name:'Cooked rice',grams:150},{name:'Canned black beans',grams:100},{name:'Frozen corn',grams:60},{name:'Tomato',grams:80},{name:'Olive oil',grams:5}],steps:['Drain and rinse the beans. Dice the tomato.','Heat the corn according to the package. Heat rice and beans together until steaming.','Divide among bowls and top with corn, tomato and olive oil.']},
 {id:'chickpea',name:'Chickpea cucumber boxes',minutes:10,method:'No cook',appliance:'No heat',ingredients:[{name:'Canned chickpeas',grams:140},{name:'Cucumber',grams:80},{name:'Tomato',grams:80},{name:'Lemon juice',grams:10},{name:'Olive oil',grams:5}],steps:['Drain and rinse the chickpeas. Wash and dice the vegetables.','Mix the lemon juice with olive oil. Toss with the chickpeas and vegetables.','Divide into containers. Keep the dressing separate for a crisper texture.']},
 {id:'oats',name:'Apple oat breakfast pots',minutes:10,method:'Hot breakfast',appliance:'Stove',ingredients:[{name:'Rolled oats',grams:55},{name:'Water',grams:190},{name:'Apple',grams:100},{name:'Cinnamon',grams:1}],steps:['Wash and chop the apple.','Simmer oats, water and apple, stirring, according to the oat package instructions.','Stir in cinnamon and divide into containers.']},
 {id:'potato',name:'Potato and white bean bowls',minutes:20,method:'Warm bowl',appliance:'Microwave',ingredients:[{name:'Potato',grams:200},{name:'Canned white beans',grams:120},{name:'Frozen broccoli',grams:80},{name:'Olive oil',grams:5}],steps:['Wash and pierce the potato. Microwave until tender, turning halfway.','Cook broccoli according to the package. Rinse and warm the beans.','Split the potato, add beans and broccoli, and finish with olive oil.']},
];
const pulseNames=['Canned black beans','Canned white beans','Canned chickpeas'];
export function ingredientOptions(name:string) {
  return pulseNames.includes(name)?pulseNames:[name];
}
export function adaptMeal(meal:Meal,swaps:Record<string,string>) {
  const ingredients=meal.ingredients.map(i=>{
    const candidate=swaps[i.name];
    return ingredientOptions(i.name).includes(candidate)?{...i,name:candidate}:i;
  });
  const steps=meal.steps.map(s=>s.replace(/chickpeas|white beans|black beans/gi,'beans or chickpeas'));
  return {...meal,ingredients,steps};
}
export function groceryList(plans:{meal:Meal;servings:number}[]) {
  const totals=new Map<string,number>();
  for(const {meal,servings} of plans){if(!Number.isInteger(servings)||servings<1||servings>12)throw Error('Choose 1 to 12 servings.');
    for(const item of meal.ingredients)totals.set(item.name,(totals.get(item.name)??0)+item.grams*servings);}
  return [...totals].map(([name,grams])=>({name,grams}));
}
export function groceryCost(items:Ingredient[],prices:Record<string,number>,pantry:string[]=[]) {
  let amount=0;
  for(const item of items){
    if(pantry.includes(item.name))continue;
    const price=prices[item.name];
    if(!Number.isFinite(price)||price<0)return null;
    amount+=price*item.grams/100;
  }
  return Math.round(amount*100)/100;
}
export function mealChoices(excluded:string[],appliance:string,maxMinutes:number) {
  return meals.filter(m=>(appliance==='Any'||m.appliance===appliance||m.appliance==='No heat') && m.minutes<=maxMinutes &&
    !m.ingredients.some(i=>excluded.includes(i.name)));
}

const allergyGroups:Record<string,string[]>={
  legumes:['Canned chickpeas','Canned black beans','Canned white beans'],beans:['Canned black beans','Canned white beans'],
  gluten:['Rolled oats'],wheat:['Rolled oats'],oats:['Rolled oats'],corn:['Frozen corn'],citrus:['Lemon juice'],
  nightshades:['Potato','Tomato'],soy:[],peanuts:[],milk:[],eggs:[],fish:[],shellfish:[],sesame:[],nuts:[],
};
export function allergyReviewedMeals(choices:Meal[],allergies:string,confirmed:string[]) {
  const words=allergies.trim().toLowerCase().split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);
  if(!words.length)return choices;
  return choices.filter(m=>m.ingredients.every(i=>confirmed.includes(i.name) && !words.some(w=>
    i.name.toLowerCase().includes(w) || allergyGroups[w]?.includes(i.name))));
}
