import {ENERGETICS_SMALL as model,solveEnergetics,numericClose} from './energetics-practice.mjs';
const solutions=model.objectives.map(o=>solveEnergetics(model,o));
const cloneLoads=ls=>ls.map(l=>({...l}));
// Display only: retain exact values for validation, calculator and exports.
export function energyDisplayNumber(value){
  if(!Number.isFinite(value))return '—';
  return String(Number(value.toFixed(3)));
}
const close=(v,n,abs=.045,rel=.02)=>numericClose(v,n,{abs,rel});
// Restricted expression parser. No dynamic JS evaluation. Trig angles are degrees.
export function energyCalculate(expression){
  const s=String(expression).replaceAll(',','.').replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-').replace(/\s+/g,'');
  if(!s||s.length>120)throw Error('Expresión vacía o demasiado larga.');
  let i=0;
  function primary(){
    if(s[i]==='+'||s[i]==='-'){const sign=s[i++]==='-'?-1:1;return sign*primary();}
    if(s[i]==='('){i++;const v=sum();if(s[i++]!==')')throw Error('Falta cerrar paréntesis.');return v;}
    const name=/^(sin|cos|tan|sqrt)\(/.exec(s.slice(i));
    if(name){i+=name[0].length;const v=sum();if(s[i++]!==')')throw Error('Falta cerrar paréntesis.');
      return name[1]==='sqrt'?Math.sqrt(v):Math[name[1]](v*Math.PI/180);}
    const num=/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i));
    if(!num)throw Error('Introduce un número u operación válida.');
    i+=num[0].length;return Number(num[0]);
  }
  function product(){let v=primary();while(s[i]==='*'||s[i]==='/'){const op=s[i++],rhs=primary();v=op==='*'?v*rhs:v/rhs;}return v;}
  function sum(){let v=product();while(s[i]==='+'||s[i]==='-'){const op=s[i++],rhs=product();v=op==='+'?v+rhs:v-rhs;}return v;}
  const value=sum();if(i!==s.length||!Number.isFinite(value)||Math.abs(value)>1e12)throw Error('Resultado no válido.');
  return Math.abs(value)<1e-12?0:Number(value.toPrecision(10));
}
// Parameterize just one signed component, never the entire nodal load.
export function castiglianoParameter(loads,nodeId,axis,sign){
  const component=axis==='x'?'fx_kN':'fz_kN';
  const original=loads.find(l=>l.nodeId===nodeId)?.[component]??0;
  return {nodeId,axis,sign,original,P0:original/sign};
}
export function parameterLoads(loads,p,value){
  const out=cloneLoads(loads);
  let row=out.find(l=>l.nodeId===p.nodeId);
  if(!row){row={nodeId:p.nodeId,fx_kN:0,fz_kN:0};out.push(row);}
  row[p.axis==='x'?'fx_kN':'fz_kN']=value===0?0:p.sign*value;
  return out;
}
export class EnergeticsGuided{
  constructor(){this.reset();}
  reset(){
    this.stage='loads';this.objectiveIndex=0;this.realLoads={};this.realAxials={};
    this.virtualLoads={};this.virtualAxials={};this.virtualSign=1;this.displacements={};this.parameter=null;this.castAxials={};
    this.node=null;this.field=null;this.expression='';this.expressionPreview=null;this.calcError='';this.feedback='';
    this.lastAnswer=null;this.calculator=false;this.view='real';this.diagram=false;this.deformed=false;this.amplification=3;this.inspectNodes=true;this.attempts=0;
  }
  get objective(){return model.objectives[this.objectiveIndex];}
  get solution(){return solutions[this.objectiveIndex];}
  get loading(){return ['loads','virtualLoad','castLoad'].includes(this.stage);}
  get isCastigliano(){return this.objective.method==='Castigliano';}
  get review(){return ['realReview','objectiveReview','complete'].includes(this.stage);}
  get canDeform(){return ['objectiveReview','complete'].includes(this.stage);}
  get canVirtualDiagram(){return this.canDeform&&!this.isCastigliano;}
  get canInspectNodes(){return this.canDeform&&this.view==='real'&&this.deformed&&this.inspectNodes;}
  // After PTV, only the horizontal displacement requested in Part I is public.
  // Unlock the full nodal readout only after Castigliano has been validated.
  get displacementReadout(){
    if(!this.canInspectNodes)return 'none';
    return this.isCastigliano?'all':'horizontalC';
  }
  get auxiliaryObjectiveText(){
    const o=this.objective;
    return 'Objetivo: desplazamiento '+(o.axis==='x'?'horizontal':'vertical')+' de '+o.node+' (u_'+o.axis+')';
  }
  get loadMap(){return this.stage==='virtualLoad'?this.virtualLoads:this.realLoads;}
  selectNode(id){
    if(!this.loading||!model.nodes.some(n=>n.id===id))return false;
    this.node=id;
    if(this.stage==='castLoad'){if(this.parameter?.nodeId!==id)this.parameter=null;this.calculator=false;this.field=null;return true;}
    this.edit('fx');return true;
  }
  chooseParameter(axis,sign){
    if(this.stage!=='castLoad'||!this.node||!['x','z'].includes(axis)||![-1,1].includes(sign))return false;
    this.parameter=castiglianoParameter(model.loads,this.node,axis,sign);this.feedback='';return true;
  }
  edit(field){
    if(this.stage==='castLoad')return false;
    if(this.loading&&!this.node)return false;
    let value;
    if(this.loading&&['fx','fz'].includes(field))value=this.loadMap[this.node]?.[field];
    else if(this.stage==='realAxials'&&model.bars.some(b=>b.id===field))value=this.realAxials[field];
    else if(this.stage==='virtualAxials'&&model.bars.some(b=>b.id===field))value=this.virtualAxials[field];
    else if(this.stage==='castAxials'&&/^[ab]:[1-6]$/.test(field))value=this.castAxials[field];
    else if(this.stage==='displacement'&&field==='delta')value=this.displacements[this.objective.axis];
    else return false;
    this.field=field;this.expression=value===undefined?'':String(value);this.expressionPreview=value===undefined?null:energyDisplayNumber(value);this.calculator=true;this.calcError='';return true;
  }
  key(key){
    if(!this.calculator)return; // Free arithmetic is allowed without a selected answer field.
    this.calcError='';this.expressionPreview=null;
    if(key==='clear'){this.expression='';return;}
    if(key==='back'){this.expression=this.expression.slice(0,-1);return;}
    if(key==='equals'){try{const result=energyCalculate(this.expression);this.expression=String(result);this.expressionPreview=energyDisplayNumber(result);}catch(e){this.calcError=e.message;}return;}
    if(this.expression.length<110&&/^(?:[0-9.eE+\-*/()]|sin\(|cos\(|tan\(|sqrt\()$/.test(key))this.expression+=key;
  }
  // Match the exact tolerances and admissible auxiliary directions used by verify().
  fieldCorrect(field,value){
    const sol=this.solution,o=this.objective;
    if(this.stage==='loads'){
      const l=model.loads.find(l=>l.nodeId===this.node);
      return close(value,l?.[field+'_kN']??0,.03,.01);
    }
    if(this.stage==='virtualLoad'){
      const active=this.node===o.node&&field===('f'+o.axis);
      return close(active?Math.abs(value):value,active?1:0,.03,.01);
    }
    const b=sol.bars.find(b=>b.id===(this.stage==='castAxials'?field.slice(2):field));
    if(this.stage==='realAxials'&&b)return close(value,b.N_kN);
    if(this.stage==='virtualAxials'&&b)return close(value,this.virtualSign*b.n,.025,.025);
    if(this.stage==='castAxials'&&b&&this.parameter){
      const slope=this.parameter.sign*b.n;
      return field.startsWith('a:')?close(value,b.N_kN-slope*this.parameter.P0,.045,.02):close(value,slope,.025,.025);
    }
    if(this.stage==='displacement')return close(value,this.isCastigliano?sol.castigliano_mm:sol.ptv_mm,.015,.025);
    return false;
  }
  save(){
    this.lastAnswer=null;
    if(!this.calculator||!this.field)return false;
    const label=this.loading?this.node+' '+this.field.toUpperCase():this.stage==='displacement'?'Desplazamiento':'Barra '+this.field;
    let n;try{n=energyCalculate(this.expression);}catch(e){this.calcError=e.message;this.lastAnswer={ok:false,detail:label+': '+e.message};return false;}
    const correct=this.fieldCorrect(this.field,n);
    this.lastAnswer={ok:correct,detail:label+(correct?' · Valor correcto.':' · Revisa el valor, signo y unidades.')};
    if(this.loading){
      const map=this.loadMap;
      map[this.node]={fx:map[this.node]?.fx??0,fz:map[this.node]?.fz??0,[this.field]:n};
    }else if(this.stage==='realAxials')this.realAxials[this.field]=n;
    else if(this.stage==='virtualAxials')this.virtualAxials[this.field]=n;
    else if(this.stage==='castAxials')this.castAxials[this.field]=n;
    else if(this.stage==='displacement')this.displacements[this.objective.axis]=n;
    if(this.loading&&this.field==='fx'){this.edit('fz');this.feedback=this.lastAnswer.detail;return true;}
    this.field=null;this.calculator=false;this.calcError='';this.feedback=this.lastAnswer.detail;return true;
  }
  get enteredLoads(){
    const map=this.stage==='virtualLoad'?this.virtualLoads:this.realLoads;
    return Object.entries(map).map(([nodeId,l])=>({nodeId,fx_kN:l.fx??0,fz_kN:l.fz??0}));
  }
  loadMismatches(map,expected){
    return model.nodes.flatMap(n=>{
      const target=expected.find(l=>l.nodeId===n.id)??{fx_kN:0,fz_kN:0};
      const l=map[n.id]??{fx:0,fz:0};
      return [['Fx',l.fx??0,target.fx_kN],['Fz',l.fz??0,target.fz_kN]]
        .filter(([,actual,wanted])=>!close(actual,wanted,.03,.01))
        .map(([axis])=>n.id+' '+axis);
    });
  }
  matchesLoads(map,expected){return this.loadMismatches(map,expected).length===0;}
  verify(){
    this.attempts++;
    let ok=false;
    const sol=this.solution,o=this.objective;
    if(this.stage==='loads'){
      ok=this.matchesLoads(this.realLoads,model.loads);
      if(ok)this.stage='realAxials';
    }else if(this.stage==='realAxials'){
      ok=sol.bars.every(b=>close(this.realAxials[b.id],b.N_kN));
      if(ok){this.stage='realReview';this.view='real';this.diagram=true;}
    }else if(this.stage==='virtualLoad'){
      const sign=Math.sign(this.virtualLoads[o.node]?.[o.axis==='x'?'fx':'fz']??0);
      ok=Boolean(sign)&&this.matchesLoads(this.virtualLoads,[{nodeId:o.node,fx_kN:o.axis==='x'?sign:0,fz_kN:o.axis==='z'?sign:0}]);
      if(ok){this.virtualSign=sign;this.stage='virtualAxials';}
    }else if(this.stage==='castLoad'){
      const p=this.parameter;
      ok=Boolean(p&&p.nodeId===o.node&&p.axis===o.axis&&[-1,1].includes(p.sign));
      if(ok)this.stage='castAxials';
    }else if(this.stage==='castAxials'){
      const p=this.parameter;
      ok=Boolean(p)&&sol.bars.every(b=>{
        const slope=p.sign*b.n,constant=b.N_kN-slope*p.P0;
        return close(this.castAxials['a:'+b.id],constant,.045,.02)&&close(this.castAxials['b:'+b.id],slope,.025,.025);
      });
      if(ok)this.stage='displacement';
    }else if(this.stage==='virtualAxials'){
      ok=sol.bars.every(b=>close(this.virtualAxials[b.id],this.virtualSign*b.n,.025,.025));
      if(ok)this.stage='displacement';
    }else if(this.stage==='displacement'){
      ok=close(this.displacements[o.axis],this.isCastigliano?sol.castigliano_mm:sol.ptv_mm,.015,.025);
      if(ok){this.stage='objectiveReview';this.view='real';this.diagram=false;this.deformed=true;}
    }else return false;
    this.feedback=ok?'Validado.':'Revisad valores, signos, nudos y unidades.';
    if(!ok&&this.stage==='loads'){
      const wrong=this.loadMismatches(this.realLoads,model.loads);
      this.feedback='Revisa: '+wrong.join(', ')+'. Guarda cada valor.';
    }
    if(!ok&&this.stage==='virtualLoad'){
      const axis=o.axis==='x'?'fx':'fz',sign=Math.sign(this.virtualLoads[o.node]?.[axis]??0);
      if(!sign)this.feedback='Falta la fuerza unitaria guardada en '+o.node+'.';
      else this.feedback='Revisa: '+this.loadMismatches(this.virtualLoads,[{nodeId:o.node,fx_kN:o.axis==='x'?sign:0,fz_kN:o.axis==='z'?sign:0}]).join(', ')+'.';
    }
    if(ok){this.calculator=false;this.field=null;this.node=null;}
    return ok;
  }
  // A read-only table of the just-validated values, not an alternate solver.
  teacherSolution(stage){
    const loads=stage==='loads'||stage==='virtualLoad';
    if(loads){
      const map=stage==='loads'?this.realLoads:this.virtualLoads;
      return {title:stage==='loads'?'CARGAS NODALES REALES':'CARGA VIRTUAL · PTV',
        headers:['Nudo','Fx (kN)','Fz (kN)'],
        rows:model.nodes.map(n=>[n.id,map[n.id]?.fx??0,map[n.id]?.fz??0])};
    }
    if(stage==='realAxials'||stage==='virtualAxials'){
      const real=stage==='realAxials',map=real?this.realAxials:this.virtualAxials;
      return {title:real?'AXILES REALES':'AXILES VIRTUALES',
        headers:['Barra · nudos',real?'N (kN)':'n (kN)'],
        rows:model.bars.map(b=>[b.id+' · '+b.i+'–'+b.j,map[b.id]])};
    }
    if(stage==='castLoad'&&this.parameter){
      const p=this.parameter;
      return {title:'CASTIGLIANO · CARGA P',headers:['Nudo','Dirección','P₀ (kN)'],
        rows:[[p.nodeId,(p.sign===1?'+':'−')+p.axis.toUpperCase(),p.P0]]};
    }
    if(stage==='castAxials'){
      return {title:'CASTIGLIANO · N(P) = a + bP',headers:['Barra · nudos','a (kN)','b (—)'],
        rows:model.bars.map(b=>[b.id+' · '+b.i+'–'+b.j,this.castAxials['a:'+b.id],this.castAxials['b:'+b.id]])};
    }
    if(stage==='displacement'){
      const o=this.objective;
      return {title:'DESPLAZAMIENTO · '+o.method.toUpperCase(),headers:['Nudo','Componente','u (mm)'],
        rows:[[o.node,o.axis.toUpperCase(),this.displacements[o.axis]]]};
    }
    return null;
  }
  // Fill the current exercise from the same reference solution used by
  // verify(). No alternative state transitions or fake solver results.
  completeCurrentStage(){
    const sol=this.solution,o=this.objective;
    switch(this.stage){
      case 'loads':
        this.realLoads=Object.fromEntries(model.loads.map(l=>[l.nodeId,{fx:l.fx_kN,fz:l.fz_kN}]));
        break;
      case 'realAxials':
        this.realAxials=Object.fromEntries(sol.bars.map(b=>[b.id,b.N_kN]));
        break;
      case 'virtualLoad':
        this.virtualLoads={[o.node]:{fx:o.axis==='x'?1:0,fz:o.axis==='z'?1:0}};
        break;
      case 'virtualAxials':
        this.virtualAxials=Object.fromEntries(sol.bars.map(b=>[b.id,this.virtualSign*b.n]));
        break;
      case 'castLoad':{
        const component=o.axis==='x'?'fx_kN':'fz_kN';
        const original=model.loads.find(l=>l.nodeId===o.node)?.[component]??0;
        this.parameter=castiglianoParameter(model.loads,o.node,o.axis,original<0?-1:1);
        break;
      }
      case 'castAxials':{
        const p=this.parameter;if(!p)return false;
        this.castAxials=Object.fromEntries(sol.bars.flatMap(b=>{
          const slope=p.sign*b.n;
          return [['a:'+b.id,b.N_kN-slope*p.P0],['b:'+b.id,slope]];
        }));
        break;
      }
      case 'displacement':
        this.displacements[o.axis]=this.isCastigliano?sol.castigliano_mm:sol.ptv_mm;
        break;
      default:return false;
    }
    const ok=this.verify();
    if(ok)this.feedback='Modo profesor · etapa completada automáticamente.';
    return ok;
  }
  next(){
    if(this.stage==='realReview'){
      this.stage='virtualLoad';
    }else if(this.stage==='objectiveReview'){
      if(this.objectiveIndex===model.objectives.length-1){this.stage='complete';return true;}
      this.objectiveIndex++;this.stage=this.isCastigliano?'castLoad':'virtualLoad';
    }else return false;
    if(!this.isCastigliano){this.virtualLoads={};this.virtualAxials={};}
    this.parameter=null;this.castAxials={};this.node=null;this.field=null;this.calculator=false;
    this.view=this.isCastigliano?'real':'virtual';this.diagram=false;this.deformed=false;this.feedback='';return true;
  }
  // Reopen the previous editable stage, keeping its submitted values but
  // requiring every downstream stage to be validated again.
  get previousStage(){
    const prev={realAxials:'loads',realReview:'realAxials',virtualLoad:'realAxials',
      virtualAxials:'virtualLoad',castLoad:'ptvDisplacement',castAxials:'castLoad',
      displacement:this.isCastigliano?'castAxials':'virtualAxials',
      objectiveReview:'displacement',complete:'displacement'};
    return prev[this.stage]??null;
  }
  previous(){
    const target=this.previousStage;if(!target)return false;
    if(target==='ptvDisplacement'){this.objectiveIndex=0;this.stage='displacement';}
    else this.stage=target;
    if(['loads','realAxials','virtualLoad','virtualAxials'].includes(this.stage))this.objectiveIndex=0;
    const early=['loads','realAxials'].includes(this.stage);
    if(this.stage==='loads')this.realAxials={};
    if(early){this.virtualLoads={};this.virtualSign=1;}
    if(early||this.stage==='virtualLoad')this.virtualAxials={};
    if(!this.isCastigliano){
      this.parameter=null;this.castAxials={};delete this.displacements.z;
      if(this.stage!=='displacement')delete this.displacements.x;
    }else{
      if(this.stage==='castLoad')this.castAxials={};
      if(this.stage!=='displacement')delete this.displacements.z;
    }
    this.node=this.stage==='castLoad'?this.parameter?.nodeId??null:null;
    this.field=null;this.expression='';this.expressionPreview=null;this.calcError='';this.calculator=false;
    this.view=this.isCastigliano||early?'real':'virtual';this.diagram=false;this.deformed=false;
    this.feedback='Etapa reabierta. Revisa y vuelve a validar.';
    return true;
  }
  visualLoads(){
    if(this.isCastigliano)return cloneLoads(model.loads);
    if(this.stage==='loads')return cloneLoads(this.enteredLoads);
    if(this.stage==='virtualLoad')return cloneLoads(this.enteredLoads);
    if(['virtualAxials','displacement'].includes(this.stage)||this.review&&this.view==='virtual'){
      return [{nodeId:this.objective.node,fx_kN:this.objective.axis==='x'?this.virtualSign:0,fz_kN:this.objective.axis==='z'?this.virtualSign:0}];
    }
    return cloneLoads(model.loads);
  }
  visualState(){return {nodes:true,originalLoads:this.stage==='loads',guided:true,guidedAxes:true,guidedSelectedNode:this.loading?this.node:null,
    guidedParameter:this.isCastigliano&&!this.review?this.parameter:null,
    guidedDiagram:this.review&&this.diagram,guidedDeformed:this.canDeform&&this.view==='real'&&this.deformed,
    guidedLoadLabels:true};}
}

/** Distinguish the solver's work from the student's validated answer. */
export function energyFeedbackPresentation(response){
 if(response.kind==='automatic')return response.ok
  ? {tone:'info',heading:'CÁLCULO AUTOMÁTICO COMPLETADO',prefix:'Cálculo automático completado. '}
  : {tone:'bad',heading:'REVISA LA CARGA AUXILIAR',prefix:'Revisa la carga auxiliar. '};
 return response.ok
  ? {tone:'ok',heading:'¡ENHORABUENA! RESPUESTA CORRECTA',prefix:'¡Enhorabuena! '}
  : {tone:'bad',heading:'ERROR · RESPUESTA INCORRECTA',prefix:'Error: '};
}
