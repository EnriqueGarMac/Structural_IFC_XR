// A single user-facing list; never infer an arbitrary SAP load combination.
export function loadChoices(results,view='deformation'){
  const patterns=[...new Set([...(results?.loads??[]),...(results?.pointLoads??[])].map(l=>l.pattern))].sort();
  const cases=[...new Set((results?.cases??[]).map(c=>c.name))];
  const teaching=/^Cálculo matricial 2D de (pórticos planos|cerchas\/pórticos de acero)$/.test(results?.meta?.source??'');
  const matched=new Set(teaching?cases.filter(c=>patterns.includes(c)):[]);
  const list=[{value:'',label:'Sin cargas (sin deformar)',caseName:'',pattern:null}];
  for(const name of cases)list.push({value:name,label:teaching?({DEAD:'Peso propio y permanentes (DEAD)',WIND_X:'Viento en X (WIND_X)'}[name]??name):name+' · resultados',
    caseName:name,pattern:matched.has(name)?name:null});
  if(view==='deformation')for(const pattern of patterns){
    if(matched.has(pattern))continue;
    let value='@pattern:'+pattern;
    while(cases.includes(value)||list.some(c=>c.value===value))value='@'+value;
    list.push({value,label:pattern+' · solo cargas',caseName:'',pattern});
  }
  return list;
}
export function loadChoice(results,value,view='deformation'){
  const options=loadChoices(results,view);
  return options.find(c=>c.value===value)??options[0];
}
export function loadSelectionLabel(results){
  return /^Cálculo matricial 2D de (pórticos planos|cerchas\/pórticos de acero)$/.test(results?.meta?.source??'')?
    'Patrón de cargas':'Cargas y resultados';
}
