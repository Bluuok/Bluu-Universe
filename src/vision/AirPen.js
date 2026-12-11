// Match object-fit: contain in the mirrored 4:3 writing surface.
export function boardPoint(tip, aspect) {
    const width = Math.min(1, aspect/(4/3));
    const height = Math.min(1, (4/3)/aspect);
    return {x:.5+(.5-tip.x)*width, y:.5+(tip.y-.5)*height};
}

function separation(a,b) {
    return Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
}

// In model space a straight finger's chord approaches its full bone length.
function straightness(points,base) {
    const path = separation(points[base],points[base+1])+
        separation(points[base+1],points[base+2])+separation(points[base+2],points[base+3]);
    return separation(points[base],points[base+3])/Math.max(path,.00001);
}

export class AirPen {
  reset() {
    this.down = false;
    this.last = null;
    this.reason = '';
  }

  sample(hand, time, aspect, world) {
    const tip = hand?.[8];
    if (!Number.isFinite(aspect) || aspect<=0 || !Number.isFinite(tip?.x) || !Number.isFinite(tip.y) ||
        tip.x<0 || tip.x>1 || tip.y<0 || tip.y>1) { this.reset(); return null; }
    const raw = boardPoint(tip,aspect);
    if (this.last && (time-this.last.time>150 ||
        Math.hypot(raw.x-this.last.x,(raw.y-this.last.y)*.75)>.22)) this.reset();
    const previous = this.last;
    const joints = world?.length===21 ? world : hand.map(p=>({x:p?.x*aspect,y:p?.y,z:(p?.z??0)*aspect}));
    // A valid fingertip can still hover when the rest of the pose is incomplete.
    if (joints.length!==21 || !Array.from(joints).every(p=>Number.isFinite(p?.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) {
      this.reset();
      this.reason='其余关节数据不完整';
      return {...raw,down:false,start:false};
    }
    const palmWidth = separation(joints[5],joints[17]);
    const openFinger = [9,13,17].findIndex(base=>straightness(joints,base)>=(this.down ? .89 : .83));
    if (straightness(joints,5)<=(this.down ? .86 : .93)) this.reason='食指弯曲';
    else if (openFinger!==-1) this.reason=['中指','无名指','小指'][openFinger]+'未收拢';
    else if (separation(joints[4],joints[5])>=palmWidth*(this.down?1.25:1.15)) this.reason='拇指离掌较远';
    else this.reason='';
    const down = !this.reason;
    const start = down && !this.down;
    const dt = Math.max(1,time-(previous?.time ?? time));
    const travel = previous ? Math.hypot(raw.x-previous.x,(raw.y-previous.y)*.75) : 0;
    const speed = travel*1000/dt;
    const alpha = !previous || !down || start ? 1 : 1-Math.exp(-dt*(.014+.14*speed));
    const x = previous ? previous.x+(raw.x-previous.x)*alpha : raw.x;
    const y = previous ? previous.y+(raw.y-previous.y)*alpha : raw.y;
    this.last = {x,y,time};
    this.down = down;
    return {x,y,down,start};
  }
}
