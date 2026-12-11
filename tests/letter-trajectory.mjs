// Two digits give (x,y) on a 10 × 10 grid. Each space lifts the pen.
// These are test inputs only. The writing surface never loads character shapes.
const characters = [
  '4122 1463 32383928 1735 5154788977 7568 72', // 我
  '1181 111403 5142 3235 326265 3464 3565 555747 4738 6778 1827 37497978 57 87', // 愿
  '4051 1373 2434 6354 0585 2527 256567 2666 2767 1908 38497978 58 88', // 意
];

export function* letterTrajectory() {
  for (const [column,character] of characters.entries()) {
    for (const stroke of character.split(' ')) {
      const vertices=stroke.match(/../g).map(pair=>({
        x:.04+column*.315+Number(pair[0])*.029,
        y:.23+Number(pair[1])*.052,
      }));
      yield {down:false,...vertices[0]};
      yield {down:true,...vertices[0]};
      for (let i=1;i<vertices.length;i++) {
        const from=vertices[i-1], to=vertices[i];
        const steps=Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)/.022);
        for (let j=1;j<=steps;j++) yield {down:true,
          x:from.x+(to.x-from.x)*j/steps,y:from.y+(to.y-from.y)*j/steps};
      }
    }
  }
}
