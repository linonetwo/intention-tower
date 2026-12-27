// Sample the decoded art at its current DOM projection, excluding the transparent
// padding in a rotated thigh or the bench. Invoked inside the real browser.
export function paintedSeatContact(benchId,actorId,foregroundId) {
  const bench=document.querySelector(`[data-testid="${benchId}"]`), b=bench.getBoundingClientRect();
  const actor=document.querySelector(`[data-testid="scene-character-${actorId}"]`);
  const hip=actor.querySelector('[data-rig-joint="hip"]').getBoundingClientRect();
  const raster=images=>{
    const canvas=document.createElement('canvas'); canvas.width=innerWidth; canvas.height=innerHeight;
    const c=canvas.getContext('2d');
    for (const img of images) {
      let linear=new DOMMatrix();
      for (let el=img;el;el=el.parentElement) {
        const t=getComputedStyle(el).transform;
        if (t!=='none') linear=new DOMMatrix(t).multiply(linear);
      }
      const r=img.getBoundingClientRect(), w=parseFloat(getComputedStyle(img).width), h=parseFloat(getComputedStyle(img).height);
      c.save();c.setTransform(linear.a,linear.b,linear.c,linear.d,r.x+r.width/2,r.y+r.height/2);
      const clip=getComputedStyle(img).clipPath;
      const inset=clip.match(/^inset\(([^)]+)\)$/);
      if(inset){const [edges,radius]=inset[1].split(' round ');
        const [a,b=a,d=a,e=b]=edges.split(' '), px=(v,scale)=>parseFloat(v)*(v.endsWith('%')?scale/100:1);
        const top=px(a,h),right=px(b,w),bottom=px(d,h),left=px(e,w);
        c.beginPath();c.roundRect(-w/2+left,-h/2+top,w-left-right,h-top-bottom,radius ? radius.split(' ').map(parseFloat) : 0);c.clip();}
      const path=clip.match(/^path\("(.+)"\)$/);
      if(path){c.translate(-w/2,-h/2);c.clip(new Path2D(path[1]));c.translate(w/2,h/2);}
      c.drawImage(img,-w/2,-h/2,w,h);
      c.restore();
    }
    return c.getImageData(0,0,canvas.width,canvas.height).data;
  };
  const thighs=raster(actor.querySelectorAll('[data-rig-part$="-leg-upper"]')), seat=raster([bench]), gaps=[];
  for (let x=Math.ceil(Math.max(0,hip.x-b.width*.16));x<=Math.floor(Math.min(innerWidth-1,hip.x+b.width*.16));x++) {
    let legBottom=-1, seatTop=-1;
    for (let y=Math.max(0,Math.floor(hip.y-b.height));y<Math.min(innerHeight,b.bottom);y++) {
      const i=4*(y*innerWidth+x)+3;
      if(thighs[i]>=128)legBottom=y;
      if(seatTop<0&&seat[i]>=128)seatTop=y;
    }
    if(legBottom>=0&&seatTop>=0)gaps.push(seatTop-legBottom-1);
  }
  gaps.sort((a,b)=>a-b);
  let visibleForearmPixels,pixelsNearPaper;
  if(foregroundId){
    const pages=document.querySelector(`[data-testid="${foregroundId}"]`),apron=document.querySelector('[data-testid="scene-ink-desk-apron"]');
    const hands=raster(actor.querySelectorAll('[data-rig-part$="-arm-lower"]')),paper=raster([pages]);
    const front=raster([pages,apron].filter(e=>e&&Number(getComputedStyle(e).zIndex)>=Number(getComputedStyle(actor).zIndex)));
    visibleForearmPixels=0;pixelsNearPaper=0;
    for(let i=3;i<hands.length;i+=4)if(hands[i]>=128&&front[i]<128){
      visibleForearmPixels++;
      // The hand may rest over the page, or sit just above it on a stroke.
      if([0,1,2,3,4].some(d=>paper[i+d*innerWidth*4]>=128))pixelsNearPaper++;
    }
  }
  return {columns:gaps.length,withinTwoPixels:gaps.filter(g=>Math.abs(g)<=2).length,medianGap:gaps[Math.floor(gaps.length/2)],visibleForearmPixels,pixelsNearPaper};
}
