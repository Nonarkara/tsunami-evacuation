import test from 'node:test';
import assert from 'node:assert/strict';
import {footPose,kneePose} from './street-gait';

test('stance plants each foot, recovery clears ground and gait repeats',()=>{
  for(const run of [false,true]) for(const opposite of [false,true]){
    const cycle=run?2.04:1.29, offset=opposite?cycle/2:0;
    const at=(d:number)=>footPose(offset+d,cycle,run,opposite);
    for(let i=0;i<=100;i++){
      const d=cycle*i/100, foot=at(d);
      assert.ok(foot.lift>=0);
      if(i<=(run?30:55))assert.ok(Math.abs(d+foot.travel-at(0).travel)<1e-8);
      assert.ok(Math.abs(at(d+cycle).travel-foot.travel)<1e-8);
    }
    assert.ok(at(.75*cycle).lift>.06);
  }
});
test('articulated knees preserve both limb lengths at reachable targets',()=>{
  for(const forward of [-.36,0,.24,.38]){
    const knee=kneePose(.68,forward);
    assert.ok(Math.abs(Math.hypot(knee.forward,knee.drop)-.435)<1e-8);
    assert.ok(Math.abs(Math.hypot(forward-knee.forward,.68-knee.drop)-.425)<1e-8);
  }
});
