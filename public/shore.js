/* SCShore v2 — one GPU point field, four scenes, a fixed particle count. No library.
   mode 0  drone view: waves wash up a beach      mode 1  dusk horizon swell      mode 2  side-on wave band
   mode 3  the drift (step 45): fine points that follow the tide's lines, slowly, behind the whole page
   Every particle is placed in the vertex shader from its index, so millions of points cost one draw call.
   v2: the count is fixed per device class (desktop / phone) instead of adapting; the water has a second
   wave train, light nets in the shallows, foam cells, a high-water line, swell sets, whitecap streaks,
   a rear wave band and spray; three audio bands can brighten the glitter and foam (two properties only).
   Records: D0771 (GPU compute particles) · D1865 (Particle systems) · D3077 (Shader-hash deterministic seeding)
            D0756 (Vertex displacement) · D0757 (Simplex/Perlin noise fields) · V0250 (Breathing surf line)
            D3613 (Two-property reactive restraint) · D3453 (Reduced-motion as a hard gate).
   Step 20: with motion on, the field is built once the page has painted and the phone is idle (the painted sky shows
   meanwhile), and a device that cannot keep up steps down by its frame times (stepper, below). Reduced motion is as
   before: built at once, one still frame.
   Step 45: one field runs at a time (field, below): the hero's while the hero is on the screen, the drift after it, and
   none while the visitor paused them, the tab is hidden, a window is open or the page has been still for 20 seconds. */
(function () {
  /* The vertex shader is assembled per scene, so a device only runs the code for the scene it shows. */
  var HEAD = [
'precision highp float;',
'attribute float aId;',
'uniform float uCols,uRows,uTime,uPx,uMode,uAspect,uHorizon,uPAmt,uAmt;',
'uniform vec2 uDir,uOrg,uPtr;',
'uniform vec3 uAud;',
'uniform vec3 cDeep,cSea,cCoral,cGold,cFoam,cSand,cWet;',
'varying vec3 vC; varying float vA;',
'float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}',
'float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(vec2(i,.5)),h1(vec2(i+1.,.5)),f);}',
'float swash(float ph){float r=fract(ph*.15915494);return smoothstep(0.,.24,r)*(1.-smoothstep(.24,1.,r));}',
'void main(){',
' float row=floor((aId+.5)/uCols),col=aId-row*uCols;',
' vec2 g=vec2(col,row); float ha=h1(g),hb=h1(g+17.3),hc=h1(g+41.7);',
' vec2 uv=(g+.5+(vec2(ha,hb)-.5)*.86)/vec2(uCols,uRows);',
' vec2 pos=uv; vec3 c=cSea; float a=1.,sz=1.;',
''];
  var BODY = [
   [
'  uv=(uv-.5)*1.1+.5;',
'  vec2 q=vec2(uv.x*uAspect,uv.y); vec2 n=uDir,t=vec2(n.y,-n.x);',
'  float s=dot(q-uOrg,n),al=dot(q-uOrg,t);',
'  float run=.105*swash(uTime*.52+n1(al*1.25)*2.4)+.06*swash(uTime*.33+1.9+n1(al*.7+9.)*3.1)+.004*sin(al*38.+uTime*1.7);',
'  float edge=-.03+run; float dep=edge-s;',
'  if(dep>0.){',
'   float th=s*30.-uTime*1.1+n1(al*1.1+3.)*2.8+n1(al*3.7)*.9+n1(al*9.)*.3;',
'   float wi=floor(th*.15915494+.5);',
'   float env=.25+.75*smoothstep(.2,.8,n1(al*1.6+wi*5.17));',
'   float amp=mix(.3,1.,smoothstep(.7,.05,dep))*env;',
'   float crest=cos(th);',
'   vec2 n2=vec2(n.x*.961-n.y*.276,n.x*.276+n.y*.961);',
'   float th2=dot(q-uOrg,n2)*47.-uTime*1.55+n1(al*2.3+7.)*2.1;',
'   float chop=cos(th2)*smoothstep(.02,.3,dep);',
'   vec2 q2=q-n*(.85*amp/30.)*sin(th)+t*(.005*sin(th*.5+al*9.))-n2*(.0035*sin(th2));',
'   float pd=distance(q2,uPtr); crest+=sin(pd*85.-uTime*5.)*exp(-pd*8.)*uPAmt*.9;',
'   float tex=n1(al*23.+s*61.+uTime*.35)*.5+n1(s*37.-al*11.)*.5;',
'   c=mix(cDeep,cSea,clamp(smoothstep(.8,0.,dep)*.8+.2*crest*amp+.09*chop+.16*(tex-.5),0.,1.));',
'   c=mix(c,cWet,smoothstep(.26,0.,dep)*.45);',
'   float net=sin(al*140.+2.4*sin(s*170.+uTime*.9))*sin(s*160.-uTime*.7+2.4*sin(al*120.-uTime*.4));',
'   c=mix(c,cFoam,pow(max(net,0.),2.)*smoothstep(.22,.03,dep)*.2);',
'   float path=exp(-pow((al-.1)/.3,2.));',
'   float gl=pow(max(crest,0.),9.)*amp*step(.72-.12*uAud.z,hc+.22*sin(uTime*2.3+ha*40.))*path;',
'   gl+=pow(max(chop,0.),12.)*step(.9,hc)*path*.6;',
'   c=mix(c,mix(cCoral,cGold,hb),clamp(gl*(1.5+1.2*uAud.x),0.,1.));',
'   float fc=smoothstep(.45,1.,crest)*smoothstep(.3,.03,dep)*env;',
'   float fe=smoothstep(.042,0.,dep);',
'   float lace=.45+.55*n1(al*60.+ha*3.+uTime*.6);',
'   float r1=abs(n1(al*52.+n1(s*90.+uTime*.15)*5.)-.5),r2=abs(n1(s*150.+n1(al*21.+wi)*5.-uTime*.3)-.5);',
'   float cells=1.-smoothstep(.012,.085,min(r1,r2));',
'   float trail=smoothstep(.19,.04,dep)*(1.-fe)*cells*.75;',
'   float foam=clamp(max(max(fc*lace,fe),trail)*(.78+.22*hc),0.,1.);',
'   c=mix(c,cFoam,foam);',
'   a=.96; sz=1.05+.6*max(crest,0.)*amp+foam*.9;',
'   pos=vec2(q2.x/uAspect,q2.y);',
'  } else {',
'   float hi=.094+.02*n1(al*2.+5.)+.007*n1(al*13.+1.);',
'   float wet=1.-smoothstep(hi-.03,hi+.03,s);',
'   float sheen=wet*(1.-smoothstep(0.,.09,-dep));',
'   c=mix(cSand,cWet,wet*.7+.06*ha);',
'   c=mix(c,cCoral,sheen*.1);',
'   c=mix(c,cFoam,sheen*(.25+.6*step(.9,hc)));',
'   float tide=(1.-smoothstep(0.,.006,abs(s-hi+.012)))*smoothstep(.25,.7,n1(al*37.));',
'   c=mix(c,cWet*.8,tide*.45);',
'   float thread=smoothstep(.82,1.,n1(al*46.+floor(s*210.)*5.7))*wet*(1.-sheen)*.35;',
'   c=mix(c,cFoam,thread);',
'   a=max(wet*.92+(1.-wet)*(.035+.15*step(.74,ha)),tide*.7);',
'   sz=.9+.3*hb;',
'   pos=vec2(q.x/uAspect,q.y);',
'  }'],
   [
'  uv.x=(uv.x-.5)*1.05+.5;',
'  float hz=uHorizon; float sy=mix(hz,1.02,pow(uv.y,1.3));',
'  float persp=sy-hz; float z=1./(persp+.012);',
'  float wx=(uv.x-.5)*z*uAspect*1.2; float tt=uTime;',
'  float p1=z*.55+tt*.55+sin(wx*.08)*1.2, p2=z*1.3+wx*.35+tt*.85, p3=z*2.9-wx*.9+tt*1.3+ha, p4=wx*2.2+z*1.1+tt*1.7;',
'  float setw=.72+.28*sin(z*.21+tt*.19+sin(wx*.05));',
'  float H=(.5*sin(p1)+.28*sin(p2))*setw+.16*sin(p3)+.1*sin(p4);',
'  float dH=(.275*cos(p1)+.364*cos(p2))*setw+.464*cos(p3)+.11*cos(p4);',
'  float near=smoothstep(0.,.3,persp);',
'  pos=vec2(uv.x+.004*cos(p2)*near,sy-H*persp*.085);',
'  float lit=clamp(.5+.55*dH,0.,1.);',
'  c=mix(mix(cSea,cCoral,.46),cDeep,near);',
'  c=mix(c,mix(cSea,cCoral,.3)*1.25,lit*.8*near+.1);',
'  c=mix(c,cDeep,(1.-lit)*.35*near);',
'  float wdt=.03+.22*persp; float colm=exp(-pow((uv.x-uOrg.x)/wdt,2.));',
'  float gl=colm*pow(lit,2.2)*(.3+.7*step(.5-.25*uAud.z,fract(hc*7.+tt*.9+ha)));',
'  gl+=exp(-pow((uv.x-uOrg.x)/.17,2.))*smoothstep(.05,0.,persp)*step(.55,hc)*.5;',
'  c=mix(c,mix(cCoral,cGold,clamp(lit*1.2-.1+.3*hb,0.,1.)),clamp(gl*(1.3+1.1*uAud.x),0.,1.));',
'  float streak=smoothstep(.3,.85,n1(wx*2.1+floor(p1*.15915494)*7.));',
'  c=mix(c,cFoam,smoothstep(.86,1.,H+.2*hc)*near*(.3+.5*streak));',
'  float pd=distance(vec2(pos.x*uAspect,pos.y),uPtr); c+=vec3(.5,.34,.2)*max(0.,sin(pd*70.-tt*5.))*exp(-pd*9.)*uPAmt;',
'  a=mix(.7,.96,near); sz=mix(.8,3.,clamp(pow(persp/.45,1.15),0.,1.));'],
   [
'  float x=uv.x*uAspect; float ph=x*2.4-uTime*.8;',
'  float S=.5+.13*sin(ph)+.07*sin(x*5.1-uTime*1.25+1.)+.03*sin(x*11.-uTime*2.+2.);',
'  float f=pow(uv.y,1.5);',
'  if(hc<.24){',
'   float Sb=.61+.1*sin(x*1.55-uTime*.42+2.1)+.05*sin(x*3.3-uTime*.6);',
'   pos=vec2(x/uAspect,1.-mix(Sb,S,f));',
'   c=mix(mix(cSea,cFoam,.2),cSea,smoothstep(0.,.5,f));',
'   c=mix(c,mix(cCoral,cGold,hb),(1.-smoothstep(0.,.08,f))*.5);',
'   a=.78*step(S+.006,Sb); sz=.95;',
'  } else {',
'   float y=S*(1.-f); x+=.035*exp(-f*3.)*cos(ph);',
'   float crest=smoothstep(.52,.7,S); float skin=1.-smoothstep(0.,.06,f);',
'   c=mix(cSea,cDeep,smoothstep(0.,.85,f));',
'   c=mix(c,mix(cCoral,cGold,hb),clamp(skin*.85*(.35+.65*crest)*(1.+.6*uAud.x),0.,1.));',
'   c=mix(c,cFoam,(1.-smoothstep(0.,.03,f))*crest*step(.45,hb));',
'   float spray=step(.972,ha)*crest*(1.-smoothstep(0.,.2,f));',
'   float arc=abs(sin(uTime*1.2+ha*90.));',
'   y+=spray*(.03+.09*hb)*arc; x+=spray*.03*(hb-.5);',
'   c=mix(c,cFoam,spray*.9);',
'   pos=vec2(x/uAspect,1.-y);',
'   a=.92; sz=1.+(1.-f)*.7+spray*.5;',
'  }'],
   /* The drift: uAmt is its strength (--drift), uPtr where the last touch was and uPAmt that ripple's age, 0 to 1. */
   [
'  float z=pow(hc,POWER),t=uTime;',
'  float y=fract(uv.y+sin(uv.x*9.+t*.05)*.02),x=fract(uv.x+t*(SPEED0+z*SPEED1)+sin(y*7.+t*.07+ha)*.018);',
'  float w=.5+.5*sin(y*21.+sin(x*5.+t*.11)*2.4+sin(x*11.-t*.06)*.8);',
'  vec2 e=vec2(x*uAspect,y)-uPtr; float l=length(e),b=exp(-pow((l-uPAmt*.55)*9.,2.))*max(0.,1.-uPAmt);',
'  pos=vec2(x,y)+e/max(l,.0001)*b*.035;',
'  c=mix(cCoral,cSea,clamp(x*.45+y*.35+(ha-.5)*.9,0.,1.))*(1.+b);',
'  a=(ALPHA0+z*ALPHA1)*(NEAR0+w*w*NEAR1)*(.72+.28*sin(t*(.5+hb)+hb*40.))*uAmt*(1.+b*2.);',
'  sz=1.+z*SIZE1;']];
  /* The drift's numbers (docs/design/0.8/depth.md, "The particles"), which its still picture is drawn from as well
     (scripts/drift-tile.mjs): how many, size 1 to 3.3 px by a power, alpha by size, alpha by how near a tide line, and
     the share of the screen a point crosses in a second (131 seconds for the fastest). */
  var DRIFT = { COUNT: 240000, PHONE: 60000, POWER: 2.6, SIZE1: 2.3, ALPHA0: .1, ALPHA1: .62, NEAR0: .22, NEAR1: .95, SPEED0: .0016, SPEED1: .006 };
  BODY[3] = BODY[3].map(function (line) { return line.replace(/[A-Z]{4,5}[01]?\b/g, function (k) { return k in DRIFT ? DRIFT[k].toFixed(4) : k; }); });
  var TAIL = [' vC=c; vA=a; gl_PointSize=max(1.,uPx*sz);',
' gl_Position=vec4(pos.x*2.-1.,1.-pos.y*2.,0.,1.);',
'}'];
  function vsFor(mode) { return HEAD.concat(BODY[mode], TAIL).join('\n'); }
  var FS = 'precision mediump float;varying vec3 vC;varying float vA;void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d);if(r>.25)discard;float a=vA*smoothstep(.25,.1,r);gl_FragColor=vec4(vC*a,a);}';

  /* A colour as three parts of 1: the tokens are hex (the water's) or oklch() (the tide), and the canvas reads any. */
  var ink;
  function rgb(v) {
    if (v.charAt(0) === '#') return hex(v);
    ink = ink || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    ink.fillStyle = v; ink.fillRect(0, 0, 1, 1);
    var d = ink.getImageData(0, 0, 1, 1).data; return [d[0] / 255, d[1] / 255, d[2] / 255];
  }
  function hex(h) { h = h.replace('#', ''); if (h.length === 3) h = h.replace(/(.)/g, '$1$1'); return [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255]; }
  var all = [];

  /* Step 20: the step-down. The frames of the first 2 seconds of play are timed; if their median is over 25 ms the field
     steps down, half the particles first, then a device pixel ratio of 1, and the next 2 seconds are timed after each
     step. At most two steps, and it never steps back up. A device that keeps up is never touched. frame(ms) takes one
     frame's time and answers 'half', 'dpr' or null; the tests pass frame times in. Nothing is logged.
     Step 45: the drift has a third step, 'still': it stops for good and the still picture shows. */
  var WATCH_MS = 2000, SLOW_MS = 25, STEPS = ['half', 'dpr'];
  function median(list) {
    var a = list.slice().sort(function (x, y) { return x - y; }), m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function stepper(steps) {
    steps = steps || STEPS;
    var times = [], spent = 0, taken = 0, done = false;
    return {
      frame: function (ms) {
        if (done) return null;
        times.push(ms); spent += ms;
        if (spent < WATCH_MS) return null;
        var slow = median(times) > SLOW_MS;
        times = []; spent = 0;
        if (!slow) { done = true; return null; }
        var step = steps[taken++];
        if (taken >= steps.length) done = true;
        return step;
      },
      steps: function () { return taken; },
      done: function () { return done; }
    };
  }
  /* After the first frame is painted, then when the main thread is idle (within a second at most). */
  function whenIdle(fn) {
    requestAnimationFrame(function () {
      setTimeout(function () {
        if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 1000 }); else setTimeout(fn, 0);
      }, 0);
    });
  }

  function still() { return document.documentElement.getAttribute('data-motion') === 'off' || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function mount(canvas, o) {
    o = o || {};
    // Still water under reduced motion: the visitor's setting, or the site's Motion switch off (data-motion="off", step 14).
    var reduce = still();
    var api = { ok: false, n: 0, target: 0, px: 0, phone: false, reduced: false, playing: false, resting: false, play: function () {}, pause: function () {}, toggle: function () {}, audio: function () {},
      rest: function (on) { api.resting = on; } };
    if (reduce) { build(canvas, o, api, true); return api; }
    /* Motion on: the device class and the count are known now, so the meter shows them from the start; the GL context,
       the shaders, the particle buffer and the first frames wait (whenIdle). Should they fail then, onLost hides the meter. */
    if (!window.WebGLRenderingContext) { canvas.style.display = 'none'; return api; }
    var phoneNow = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || innerWidth < 760;
    api.phone = phoneNow; api.target = api.n = Math.round(phoneNow ? (o.countPhone || 750000) : (o.count || 3000000));
    api.ok = true;
    api.play = function () { api.playing = true; };
    api.pause = function () { api.playing = false; };
    api.toggle = function () { api.playing ? api.pause() : api.play(); return api.playing; };
    if (!paused) api.play();
    whenIdle(function () {
      build(canvas, o, api, false);
      if (!api.ok && o.onLost) o.onLost();
    });
    return api;
  }

  /* The field itself: the GL context, the shaders, the particle buffer, the listeners and the first frame. */
  function build(canvas, o, api, reduce) {
    api.ok = false;
    var gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' }) ||
             canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) { canvas.style.display = 'none'; return api; }
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error('SCShore shader', gl.getShaderInfoLog(s)); return null; } return s; }
    var mode = o.mode || 0, vs = sh(gl.VERTEX_SHADER, vsFor(mode)), fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) { canvas.style.display = 'none'; return api; }
    var pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error('SCShore link', gl.getProgramInfoLog(pr)); canvas.style.display = 'none'; return api; }
    gl.useProgram(pr);
    var U = {}; ['uCols', 'uRows', 'uTime', 'uPx', 'uMode', 'uAspect', 'uHorizon', 'uPAmt', 'uAmt', 'uDir', 'uOrg', 'uPtr', 'uAud', 'cDeep', 'cSea', 'cCoral', 'cGold', 'cFoam', 'cSand', 'cWet']
      .forEach(function (k) { U[k] = gl.getUniformLocation(pr, k); });
    /* Fixed counts: one number for desktop, one for phones. Nothing steps up or down while it runs. */
    var phone = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || innerWidth < 760;
    var n = Math.round(phone ? (o.countPhone || 750000) : (o.count || 3000000));
    api.phone = phone; api.target = n;
    var ids = new Float32Array(n); for (var i = 0; i < n; i++) ids[i] = i;
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, ids, gl.STATIC_DRAW); ids = null;
    var loc = gl.getAttribLocation(pr, 'aId'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 1, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
    /* The water's seven colours are the page's tokens (--water-deep and the rest: the colour set's). */
    var C = o.colors || {}, css = null, drifts = mode === 3;
    function col(k, name) { var v = rgb(C[k] || (css && css.getPropertyValue(name).trim()) || '#000000'); gl.uniform3f(U[k], v[0], v[1], v[2]); }
    function colours() {
      css = window.getComputedStyle ? getComputedStyle(document.documentElement) : null;
      if (drifts) gl.uniform1f(U.uAmt, strength());
      col('cDeep', '--water-deep'); col('cSea', drifts ? '--tide' : '--water-sea'); col('cCoral', '--water-coral'); col('cGold', '--water-gold');
      col('cFoam', '--water-foam'); col('cSand', '--water-sand'); col('cWet', '--water-wet');
    }
    colours();
    var W = 1, H = 1, aspect = 1, tAcc = o.still != null ? o.still : 3.3, dprMax = 2;
    var ptr = [-9, -9], pAmt = drifts ? 1 : 0, pTarget = 0, aud = [0, 0, 0];
    function layout() {
      var r = canvas.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
      var dpr = Math.min(window.devicePixelRatio || 1, dprMax);
      var cap = Math.sqrt((o.maxPixels || 3e6) / (r.width * r.height)); dpr = Math.max(.75, Math.min(dpr, cap));
      W = Math.round(r.width * dpr); H = Math.round(r.height * dpr); aspect = W / H;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H);
      var cols = Math.max(8, Math.round(Math.sqrt(n * aspect))), rows = Math.ceil(n / cols);
      api.n = n; api.px = W * H;
      gl.uniform1f(U.uCols, cols); gl.uniform1f(U.uRows, rows); gl.uniform1f(U.uAspect, aspect); gl.uniform1f(U.uMode, mode);
      var spacing = Math.sqrt(W * H * (mode === 1 ? (1 - (o.horizon || .56)) : mode === 2 ? .55 : 1) / n);
      gl.uniform1f(U.uPx, drifts ? W / r.width : Math.max(1.9, Math.min(3.8, spacing * (o.pointScale || 2))));
      gl.uniform1f(U.uHorizon, o.horizon || .56);
      var d, org;
      if (mode === 0) {
        var wide = aspect > 1.25;
        d = wide ? (o.dir || [-.86, .5]) : [0, 1];
        var m = Math.hypot(d[0], d[1]); d = [d[0] / m, d[1] / m];
        org = wide ? [(o.shoreX || .7) * aspect, .5] : [.5 * aspect, o.shoreY || .6];
      } else { d = [0, 1]; org = [o.sunX || .68, 0]; }
      gl.uniform2f(U.uDir, d[0], d[1]); gl.uniform2f(U.uOrg, org[0], org[1]);
      if (o.onStats) o.onStats(api);
    }
    var watch = stepper(o.steps), raf = 0, visible = true, last = 0;
    function draw(now) {
      raf = 0;
      var took = last ? now - last : 16, dt = Math.min(100, took); last = now;
      var runs = api.playing && !api.resting;
      if (runs) tAcc += dt / 1000;
      if (drifts) pAmt = Math.min(1, pAmt + dt / 1000); else { pAmt += (pTarget - pAmt) * .06; pTarget *= .985; }
      gl.uniform1f(U.uTime, tAcc); gl.uniform2f(U.uPtr, ptr[0], ptr[1]); gl.uniform1f(U.uPAmt, pAmt);
      gl.uniform3f(U.uAud, aud[0], aud[1], aud[2]);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, n);
      if (o.onFrame) { o.onFrame(); o.onFrame = null; }
      if (runs) {
        /* The step-down (step 20), shown in the meter: the count actually drawn, and the "reduced" note. */
        var step = watch.frame(took);
        if (step === 'still') { api.pause(); o.onLost(); return; }
        if (step) { api.reduced = true; if (step === 'half') n = Math.round(n / 2); else dprMax = 1; layout(); }
        if (visible && !document.hidden) raf = requestAnimationFrame(draw);
      }
    }
    function go() { if (api.playing && !api.resting && !raf) { last = 0; raf = requestAnimationFrame(draw); } }
    api.play = function () { api.playing = true; go(); };
    /* Not this field's turn (field, below): its last frame stays on the screen. */
    api.rest = function (on) { api.resting = on; if (on) { cancelAnimationFrame(raf); raf = 0; } else go(); };
    api.ripple = function (x, y) { ptr = [x * aspect, y]; pAmt = 0; };
    api.pause = function () { api.playing = false; };
    api.toggle = function () { api.playing ? api.pause() : api.play(); return api.playing; };
    api.audio = function (b, m, t) { aud[0] = b; aud[1] = m; aud[2] = t; };
    api.ok = true;
    layout();
    /* Step 30: the colours are read again once the page has loaded, and when a stylesheet is put in afterwards (a
       colour set's), so the water never keeps the colours of a set the page no longer shows: Sunrise's light sea was
       drawn in Dusk's navy where the set's stylesheet came in after the water had read its colours. */
    function recolour() { colours(); if (!raf) requestAnimationFrame(draw); }
    if (document.readyState !== 'complete') addEventListener('load', recolour, { once: true });
    if (window.MutationObserver) new MutationObserver(function (ms) {
      ms.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) {
        if (n.nodeName === 'LINK' && /stylesheet/i.test(n.rel || '')) n.addEventListener('load', recolour, { once: true });
        else if (n.nodeName === 'STYLE') recolour();
      }); });
    }).observe(document.head, { childList: true });
    if (window.ResizeObserver) new ResizeObserver(function () { layout(); if (!raf) requestAnimationFrame(draw); }).observe(canvas);
    else addEventListener('resize', layout);
    if (window.IntersectionObserver) new IntersectionObserver(function (e) {
      visible = e[0].isIntersecting; if (visible) go();
    }, { rootMargin: '120px' }).observe(canvas);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) go(); });
    var host = o.pointerHost || canvas.parentElement || canvas;
    if (!drifts) host.addEventListener('pointermove', function (e) {
      var r = canvas.getBoundingClientRect(); ptr = [(e.clientX - r.left) / r.width * aspect, (e.clientY - r.top) / r.height]; pTarget = 1;
    }, { passive: true });
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); api.pause(); api.ok = false; canvas.style.display = 'none'; if (o.onLost) o.onLost(); });
    /* Reduced motion: the system is not started. One still frame is drawn (frame 0 ships as the still). With motion on,
       it plays unless the meter's Pause was pressed while it waited: then one still frame. */
    if (reduce) requestAnimationFrame(draw);
    else if (api.playing && !api.resting) raf = requestAnimationFrame(draw);
    else requestAnimationFrame(draw);
    if (!drifts) all.push(api);
    return api;
  }

  /* Step 45: which field runs, from what the page is doing: 'hero', 'drift' or '' (nothing is drawn). Never both. */
  var STILL_MS = 20000, KEPT = 'sc-water', paused = false;
  try { paused = sessionStorage.getItem(KEPT) === 'paused'; } catch (e) { /* no storage: the pause lasts for the page */ }
  function field(s) {
    if (s.paused || s.hidden || s.open || s.still >= STILL_MS) return '';
    return s.hero ? 'hero' : 'drift';
  }
  /* The set's own strength, 0 in High contrast: no particle there. */
  function strength() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--drift')) || 0; }
  /* A touch makes a ripple on bare ground only: not on a control, nor on anything with a fill of its own. */
  var CONTROL = 'a,button,input,select,textarea,label,summary,video,audio,dialog,[role=button],[tabindex="0"]';
  function bare(el) {
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.matches(CONTROL)) return false;
      var s = getComputedStyle(el);
      if (s.backgroundImage !== 'none' || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor)) return false;
    }
    return !!el;
  }
  /* Behind the page: it runs the hero's field (o.hero, in o.el) and the drift by the one rule. The drift's canvas is made
     the first time it is its turn, when the phone is idle; until its first frame, and wherever it does not run (reduced
     motion, Motion off, no WebGL, saving data, a phone that cannot keep up), the ground shows the still picture. */
  var conduct = function () {};
  function drift(o) {
    o = o || {};
    var root = document.documentElement, hero = o.hero, sea = null, asked = false, seen = !!o.el, moved = performance.now(), turn = '', timer = 0;
    var saves = (navigator.connection && navigator.connection.saveData) || (window.matchMedia && matchMedia('(prefers-reduced-data: reduce)').matches);
    var able = !still() && !saves && !!window.WebGLRenderingContext;
    function lost() { able = false; sea = null; root.removeAttribute('data-drift'); var c = document.getElementById('drift'); if (c) c.remove(); }
    function make() {
      var c = document.createElement('canvas'); c.id = 'drift'; c.setAttribute('aria-hidden', 'true'); document.body.insertBefore(c, document.body.firstChild);
      sea = mount(c, { mode: 3, count: DRIFT.COUNT, countPhone: DRIFT.PHONE, steps: STEPS.concat('still'), still: 40, onLost: lost,
        onFrame: function () { root.setAttribute('data-drift', ''); } });
      conduct();
    }
    conduct = function () {
      var quiet = performance.now() - moved;
      turn = field({ paused: paused, hidden: document.hidden, open: !!document.querySelector('dialog[open]'), still: quiet, hero: seen });
      var drifts = turn === 'drift' && able && strength() > 0;
      if (hero && turn !== 'hero') hero.rest(true);
      if (sea) sea.rest(!drifts);
      if (hero && turn === 'hero') hero.rest(false);
      if (drifts && !asked) { asked = true; whenIdle(make); }
      clearTimeout(timer);
      if (turn) timer = setTimeout(rest, STILL_MS - quiet);
    };
    function rest() { var left = STILL_MS - (performance.now() - moved); if (left > 0) timer = setTimeout(rest, left); else conduct(); }
    function move() { moved = performance.now(); if (!turn) conduct(); }
    ['scroll', 'pointermove', 'pointerdown', 'keydown'].forEach(function (e) { addEventListener(e, move, { passive: true, capture: true }); });
    document.addEventListener('visibilitychange', function () { conduct(); });
    if (window.MutationObserver) new MutationObserver(function () { conduct(); }).observe(root, { attributes: true, attributeFilter: ['open'], subtree: true });
    if (o.el && window.IntersectionObserver) new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; conduct(); }).observe(o.el);
    document.addEventListener('pointerdown', function (e) {
      if (sea && turn === 'drift' && e.isPrimary && bare(e.target)) sea.ripple(e.clientX / innerWidth, e.clientY / document.getElementById('drift').clientHeight);
    }, { passive: true });
    conduct();
  }
  /* A page-level meter: "3,000,000 particles" plus a pause control, wired the same way on every mockup. Its words come
     from the site document through window.SCSITE (public/site.js, loaded first). */
  function meter(api, root) {
    if (!root) return;
    var T = window.SCSITE.t;
    var nEl = root.querySelector('[data-shore-n]'), note = root.querySelector('[data-shore-note]'), tg = root.querySelector('[data-shore-toggle]');
    function paint() { if (nEl) nEl.textContent = api.n.toLocaleString('en-US');
      if (note) note.textContent = api.reduced ? T('hero.meter.note.reduced') : api.phone ? T('hero.meter.note.phone') : T('hero.meter.note.fixed'); }
    function lab() { if (!tg) return; tg.textContent = api.playing ? T('hero.meter.pause') : T('hero.meter.play'); tg.setAttribute('aria-pressed', String(!api.playing)); }
    paint(); lab();
    if (tg) tg.addEventListener('click', function () {
      paused = !api.toggle(); lab();
      try { if (paused) sessionStorage.setItem(KEPT, 'paused'); else sessionStorage.removeItem(KEPT); } catch (e) { /* as above */ }
      conduct();
    });
    return paint;
  }
  window.SCShore = { mount: mount, meter: meter, drift: drift, all: all, stepper: stepper, field: field, DRIFT: DRIFT };
})();
