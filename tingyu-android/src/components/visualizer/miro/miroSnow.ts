// SPDX-License-Identifier: AGPL-3.0-or-later
// Original Canvas2D night street adapted for the mobile host, preserving the Miro snowy-night motif.
// Uses deterministic scene silhouettes and snow paths; no assets, GPU model or secondary clock.
const fract = (n: number) => n - Math.floor(n);
const rnd = (seed: number) => fract(Math.sin(seed * 127.1 + 311.7) * 43758.5453);
export function drawMiroSnow(ctx: CanvasRenderingContext2D, time: number, light: number, effect = 1) {
    const w=1600,h=900, horizon=470;
    const sky = ctx.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#25304c'); sky.addColorStop(.52,'#586474'); sky.addColorStop(1,'#182035');
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    const road=ctx.createLinearGradient(0,horizon,0,h);
    road.addColorStop(0,'#65737c');road.addColorStop(1,'#1a2031');
    ctx.fillStyle=road;ctx.beginPath();ctx.moveTo(695,horizon);ctx.lineTo(905,horizon);ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath();ctx.fill();
    const offset = time*.13;
    for(let side=0;side<2;side++) {
        for(let i=12;i>=0;i--) {
            const z=fract(i/13+offset*.17), z2=z*z;
            const k=side===0?-1:1, x=800+k*(105+z2*780), y=horizon+z2*400;
            const bw=46+z2*(180+60*rnd(i+side*13)), bh=85+z2*(240+90*rnd(i+37));
            const bx=k<0?x-bw:x;
            ctx.globalAlpha=.75;
            ctx.fillStyle=i%2?'#27314b':'#303950';ctx.fillRect(bx,y-bh,bw,bh);
            const rowH=Math.max(4,bh/7), colW=Math.max(4,bw/5);
            ctx.fillStyle='#e8b77e';
            for(let row=1;row<6;row++)for(let col=1;col<4;col++)if(rnd(i*57+row*11+col+side*73)>.54) {
                ctx.globalAlpha=.22+.20*z;ctx.fillRect(bx+col*colW,y-bh+row*rowH,colW*.37,rowH*.28);
            }
            ctx.globalAlpha=1;
            const lampX=800+k*(70+z2*550), lampY=y-(22+z2*200), r=9+z2*78;
            ctx.strokeStyle='#283142';ctx.lineWidth=1+z2*4;ctx.beginPath();ctx.moveTo(lampX,y);ctx.lineTo(lampX,lampY);ctx.stroke();
            const g=ctx.createRadialGradient(lampX,lampY,0,lampX,lampY,r);
            g.addColorStop(0,'#ffeeccdd');g.addColorStop(.22,'#ffc89080');g.addColorStop(1,'#ffc56a00');
            ctx.fillStyle=g;ctx.fillRect(lampX-r,lampY-r,r*2,r*2);
        }
    }
    ctx.fillStyle='#0d152440';ctx.fillRect(0,0,w,h);
    const count=Math.round((95+35*Math.min(1,light))*Math.max(.35,effect));
    ctx.fillStyle='#ffffff';
    for(let i=0;i<count;i++){
        const d=.45+rnd(i+19)*.7, x=fract(rnd(i*2+3)-time*(.015+d*.027)+.008*Math.sin(time+i))*w, y=fract(rnd(i*5+17)+time*d*.064)*h;
        ctx.globalAlpha=.17+d*.36;ctx.beginPath();ctx.arc(x,y,1+d*1.8,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
}
