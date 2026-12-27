/** Distances in metres. During stance the planted foot moves back relative
 * to the pelvis exactly as far as the root travels along the street. */
export function footPose(distance: number, cycle: number, running: boolean, opposite: boolean) {
  const phase = ((distance / cycle + (opposite ? .5 : 0)) % 1 + 1) % 1;
  const stance = running ? .31 : .56;
  const swing = Math.max(0,(phase-stance)/(1-stance));
  const lift = Math.sin(Math.PI*swing);
  const travel = cycle*(stance/2-phase + swing*swing*(3-2*swing));
  return {
    travel, lift: lift*(running ? .32 : .13)*(1.2-.55*swing),
    pitch: lift*(running ? .9 : .45)*(1.25-swing),
    arm: -Math.cos(2*Math.PI*(phase-stance/2))
  };
}

/** Two-link sagittal leg, knee bending towards the travel direction. */
export function kneePose(drop:number, forward:number) {
  const span=Math.max(.04,Math.min(.8599,Math.hypot(drop,forward)));
  const thigh=.435, shin=.425;
  const angle=Math.atan2(forward,drop)+Math.acos((thigh**2+span**2-shin**2)/(2*thigh*span));
  return {drop:thigh*Math.cos(angle),forward:thigh*Math.sin(angle)};
}
