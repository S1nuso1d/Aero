(() => {
  "use strict";
  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d", { alpha: false });
  const KEY = "aero.festive";
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const scenes = new Set(["aurora","moonlit","village","forest"]);
  let config = { enabled:false, scene:"aurora" };
  let width = 0, height = 0, dpr = 1, timer = 0, last = 0, phase = 0;
  let stars = [], snow = [];

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
      config.enabled = saved.wallpaperEnabled === true;
      config.scene = scenes.has(saved.wallpaperScene) ? saved.wallpaperScene : "aurora";
    } catch {}
  }
  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    width = innerWidth; height = innerHeight;
    canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    stars = Array.from({length:Math.min(150,Math.round(width*height/11000))},()=>({x:Math.random()*width,y:Math.random()*height*.58,r:.4+Math.random()*1.1,a:.25+Math.random()*.65,p:Math.random()*6.28}));
    snow = Array.from({length:Math.min(100,Math.round(width*height/26000))},()=>({x:Math.random()*width,y:Math.random()*height,s:.5+Math.random()*1.6,v:.25+Math.random()*.65,p:Math.random()*6.28}));
    draw(0,false);
  }
  const gradient=(top,bottom)=>{const g=ctx.createLinearGradient(0,0,0,height);g.addColorStop(0,top);g.addColorStop(1,bottom);return g;};
  function ridge(points,fill){ctx.beginPath();ctx.moveTo(0,height);for(const [x,y] of points)ctx.lineTo(x*width,y*height);ctx.lineTo(width,height);ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
  function tree(x,y,s,color){ctx.fillStyle=color;for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(x,y-s*(1+i*.42));ctx.lineTo(x-s*(.34-i*.045),y-s*(.25-i*.03));ctx.lineTo(x+s*(.34-i*.045),y-s*(.25-i*.03));ctx.closePath();ctx.fill();}ctx.fillRect(x-s*.035,y-s*.28,s*.07,s*.28);}
  function cabin(x,y,s,lit){ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.fillStyle="#182333";ctx.fillRect(-28,-20,56,28);ctx.beginPath();ctx.moveTo(-34,-20);ctx.lineTo(0,-46);ctx.lineTo(34,-20);ctx.closePath();ctx.fillStyle="#25364a";ctx.fill();ctx.fillStyle=lit?"#f6c978":"#26374a";ctx.fillRect(-17,-12,10,12);ctx.fillRect(7,-12,10,12);ctx.fillStyle="#111c2a";ctx.fillRect(-4,-13,9,21);ctx.restore();}
  function draw(t,animate=true){
    const moving=animate&&!reduceMotion.matches;
    const p=moving?t*.00016:0;
    ctx.fillStyle=gradient("#071426","#17263a");ctx.fillRect(0,0,width,height);
    const moonX=width*.78, moonY=height*.19;
    const moon=ctx.createRadialGradient(moonX,moonY,2,moonX,moonY,height*.12);moon.addColorStop(0,"rgba(242,246,255,.22)");moon.addColorStop(1,"rgba(242,246,255,0)");
    ctx.fillStyle=moon;ctx.fillRect(0,0,width,height);
    ctx.fillStyle="#f1e8cf";ctx.beginPath();ctx.arc(moonX,moonY,Math.max(18,height*.025),0,Math.PI*2);ctx.fill();
    for(const s of stars){ctx.globalAlpha=s.a*(moving?.75+.25*Math.sin(t*.001+s.p):1);ctx.fillStyle="#eaf1ff";ctx.beginPath();ctx.arc(s.x,s.y,s.r,0,Math.PI*2);ctx.fill();}
    ctx.globalAlpha=1;
    if(config.scene==="aurora"){
      for(let band=0;band<3;band++){ctx.beginPath();for(let x=0;x<=width;x+=Math.max(12,width/90)){const y=height*(.25+band*.055)+Math.sin(x/width*5+p*3+band)*height*.045+Math.sin(x/width*9-p*2)*height*.018;if(x===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.lineWidth=height*.055;ctx.strokeStyle=["rgba(65,205,170,.10)","rgba(76,139,220,.11)","rgba(142,104,210,.08)"][band];ctx.shadowBlur=height*.06;ctx.shadowColor="#4ddbb5";ctx.stroke();}ctx.shadowBlur=0;
    }
    ridge([[0,.62],[.16,.38],[.29,.57],[.45,.31],[.62,.59],[.78,.36],[1,.61]],"#1b2c43");
    ridge([[0,.72],[.18,.52],[.36,.7],[.55,.47],[.72,.69],[.9,.5],[1,.68]],"#13243a");
    if(config.scene==="village"){
      cabin(width*.24,height*.78,Math.max(.7,height/900),true);cabin(width*.72,height*.76,Math.max(.65,height/1050),false);
    }
    if(config.scene==="forest"||config.scene==="village"||config.scene==="aurora"){
      for(let i=0;i<Math.max(8,Math.round(width/95));i++){const x=i*width/Math.max(1,Math.round(width/95));tree(x,height*(.88+(i%3)*.025),height*(.12+(i%4)*.018),i%2?"#0d2030":"#102638");}
    }
    ridge([[0,.91],[.22,.84],[.45,.93],[.67,.82],[.86,.9],[1,.83]],"#0b1b2a");
    if(config.scene==="moonlit") {ctx.fillStyle="rgba(170,198,226,.13)";ctx.fillRect(0,height*.72,width,height*.28);}
    if(config.scene==="forest"){for(let i=0;i<Math.min(30,snow.length);i++){const f=snow[i];ctx.globalAlpha=.25;ctx.fillStyle="#dcecff";ctx.fillRect(f.x,f.y,2,2);}ctx.globalAlpha=1;}
    if(moving){for(const f of snow){f.y+=f.v;f.x+=Math.sin(t*.0004+f.p)*.18;if(f.y>height){f.y=-3;f.x=Math.random()*width;}ctx.globalAlpha=.32;ctx.fillStyle="#dcecff";ctx.fillRect(f.x,f.y,f.s,f.s);}ctx.globalAlpha=1;}
  }
  function stop(){clearTimeout(timer);timer=0;}
  function tick(t){timer=0;if(!config.enabled||document.hidden)return;draw(t,true);timer=setTimeout(()=>tick(performance.now()),50);}
  function sync(){stop();if(config.enabled){draw(performance.now(),false);if(!reduceMotion.matches&&!document.hidden)tick(performance.now());}}
  window.addEventListener("resize",resize);
  document.addEventListener("visibilitychange",sync);
  reduceMotion.addEventListener?.("change",sync);
  window.__TAURI__?.event?.listen?.("aero-wallpaper-config",event=>{config={...config,...event.payload};if(!scenes.has(config.scene))config.scene="aurora";sync();}).catch(()=>{});
  read();resize();sync();
})();
