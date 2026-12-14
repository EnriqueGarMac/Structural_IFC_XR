import test from 'node:test';
import assert from 'node:assert/strict';
import {PTVXRQuiz,PTV_XR_TOTAL} from '../src/ptv-xr-quiz.mjs';
import {
  ENERGETICS_SMALL,ENERGETICS_LARGE,solveEnergetics
} from '../src/energetics-practice.mjs';

test('XR quiz validates both energy exercises and all twelve milestones',()=>{
  const q=new PTVXRQuiz();
  assert.equal(PTV_XR_TOTAL,12);
  assert.equal(q.submit(),false);
  assert.equal(q.index,0);
  const a=solveEnergetics(ENERGETICS_SMALL);
  const z=solveEnergetics(ENERGETICS_SMALL,
    ENERGETICS_SMALL.objectives[1]);
  const b=solveEnergetics(ENERGETICS_LARGE);
  const actual=[
    12,a.bars[0].N_kN,a.bars[1].N_kN,a.bars[5].n,a.ptv_mm,
    -1,z.castigliano_mm,ENERGETICS_LARGE.bars.length,
    b.real.reactions.find(r=>r.nodeId==='L00').rz_kN,
    b.ptv_mm,b.energy_J,b.castigliano_mm
  ];
  for(const [index,value] of actual.entries()){
    q.value=String(value);
    assert.equal(q.part,index<7?1:2);
    assert.equal(q.submit(),true,'failed at '+index+' with '+value+
      ', reason: '+q.feedback);
  }
  assert.equal(q.done,true);
  assert.equal(q.index,PTV_XR_TOTAL);
  assert.equal(q.getSummary().totalAttempts,PTV_XR_TOTAL+1);
  q.reset();
  assert.equal(q.done,false);
  assert.equal(q.index,0);
});
test('numeric keypad edits signed decimal values',()=>{
  const q=new PTVXRQuiz();
  q.input('sign');q.input('7');q.input('.');q.input('1');
  q.input('2');q.input('backspace');
  assert.equal(q.value,'-7.1');
  q.input('clear');assert.equal(q.value,'');
});
test('XR attempt counts include rejected answers and reset cleanly',()=>{
  const q=new PTVXRQuiz();
  q.value='6';assert.equal(q.submit(),false);
  q.value='12';assert.equal(q.submit(),true);
  assert.equal(q.getSummary().totalAttempts,2);
  assert.equal(q.getSummary().attempts[0],2);
  q.reset();assert.equal(q.getSummary().totalAttempts,0);
});
