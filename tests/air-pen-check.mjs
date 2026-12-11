import assert from 'node:assert/strict';
import {AirPen, boardPoint} from '../src/vision/AirPen.js';
import {letterTrajectory} from './letter-trajectory.mjs';

const pen = new AirPen();
function pose(extended) {
  const joints=Array.from({length:21},()=>({x:0,y:0,z:0}));
  for(const base of [5,9,13,17]){
    const x=(base-5)/12;
    const path=extended.includes(base) ? [[0,0],[1,0],[2,0],[3,0]] : [[0,0],[1,0],[1,1],[.3,1]];
    path.forEach(([y,z],i)=>{joints[base+i]={x,y,z};});
  }
  return joints;
}
function sample(t,extended,x=.5,y=.5){
  const points=pose(extended);
  const hand=points.slice();
  hand[8]={x,y,z:0};
  return pen.sample(hand,t,4/3,points);
}
assert.deepEqual(boardPoint({x:0,y:0},16/9),{x:1,y:.125});
assert.deepEqual(boardPoint({x:.5,y:.5},9/16),{x:.5,y:.5});
assert.equal(sample(0,[]).down,false);
assert.equal(sample(33,[5,9,13,17]).down,false);
assert.equal(sample(66,[5,9]).down,false);
assert.equal(sample(99,[5]).start,true);
assert.equal(sample(132,[5]).start,false);
assert.equal(sample(165,[]).down,false);
assert.equal(sample(198,[5]).start,true);
assert.equal(pen.sample(null,231,4/3),null);
assert.equal(sample(264,[5]).start,true);
assert.equal(sample(500,[5]).start,true);
assert.equal(sample(533,[5],.9).start,true);
for(let i=0;i<48;i++){
  const x=.68-i*.007, y=.49+.055*Math.sin(i*Math.PI/23);
  const p=sample(800+i*1000/24,[5],x,y);
  assert.equal(p.start,i===0);
  assert.ok(Math.hypot((p.x-1+x)*900,(p.y-y)*675)<12);
}
console.log('Index-only pose, hover, pen lifts, frame discontinuity, curve and mirror mapping passed.');

// Compare against a separately computed contain rectangle in screen pixels.
for (const [videoW,videoH] of [[640,480],[1280,720],[480,640]]) {
  for (const boardW of [320,604]) {
    const boardH=boardW*.75, scale=Math.min(boardW/videoW,boardH/videoH);
    for (const [x,y] of [[.5,.5],[.02,.02],[.98,.02],[.02,.98],[.98,.98]]) {
      const p=boardPoint({x,y},videoW/videoH);
      assert.ok(Math.abs(boardW*p.x-((boardW-videoW*scale)/2+(1-x)*videoW*scale))<1e-8);
      assert.ok(Math.abs(boardH*p.y-((boardH-videoH*scale)/2+y*videoH*scale))<1e-8);
    }
  }
}
const partial=Array(9);
partial[8]={x:.2,y:.6};
assert.deepEqual(pen.sample(partial,3000,4/3),{...boardPoint(partial[8],4/3),down:false,start:false});
assert.equal(pen.sample(partial,3040,NaN),null);
assert.equal(pen.sample([],3080,4/3),null);
console.log('Center and four corners passed at three input ratios and two board widths. Partial poses hover.');

for (let pass=0;pass<2;pass++) {
  pen.reset();
  let t=0, strokes=0, down=false;
  for (const target of letterTrajectory()) {
    const p=sample(t+=40,target.down?[5]:[],1-target.x,target.y);
    assert.equal(p.down,target.down);
    assert.equal(p.start,target.down && !down);
    if (p.start) strokes++;
    if (p.down) assert.ok(Math.hypot((p.x-target.x)*900,(p.y-target.y)*675)<18);
    down=target.down;
  }
  assert.equal(strokes,34);
}
console.log('Two simulated 我愿意 trajectories each retained 34 separate strokes, including dots and hooks.');
