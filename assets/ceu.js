/* Feitiva: o céu da página inicial. A rolagem define a hora; um shader pinta o céu dessa hora.
   Sem WebGL, um degradê em CSS assume com as mesmas cores. */
(function () {
  'use strict';
  var d = document, cv = d.getElementById('ceu'), root = d.body;
  if (!cv) return;
  var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // hora, topo, meio, horizonte, morros, estrelas
  var K = [
    [0, '#050d1f', '#0c1f3a', '#1b3a52', '#030814', 1],
    [4.4, '#0a1430', '#232d58', '#5a4168', '#070d20', .7],
    [5.6, '#1d2c60', '#8f4f76', '#ff9d5c', '#150f2b', .15],
    [6.5, '#74a9da', '#ffd9b0', '#ffc877', '#c98f74', 0],
    [8.5, '#8cc6ee', '#d3ebf8', '#fdf1dc', '#a9d3bd', 0],
    [13, '#82c2ef', '#c9e7f7', '#f1f8f4', '#a4d6b9', 0],
    [15.5, '#93c4e8', '#e4ecec', '#ffe9bf', '#b5d3a6', 0],
    [17.3, '#f0a56a', '#ffc27a', '#ffd48a', '#d98a4c', 0],
    [18.2, '#30204f', '#7d3260', '#e06a40', '#1f1236', .1],
    [19.6, '#11173a', '#35294f', '#6b3a59', '#0b0c22', .6],
    [21, '#060e22', '#0e2040', '#1d3c55', '#040916', 1],
    [24, '#050d1f', '#0c1f3a', '#1b3a52', '#030814', 1]
  ].map(function (k) {
    return [k[0]].concat(k.slice(1, 5).map(function (c) { return [1, 3, 5].map(function (i) { return parseInt(c.substr(i, 2), 16) / 255; }); }), k[5]);
  });
  var mix = function (a, b, t) { return a + (b - a) * t; };
  var cor = function (h) {
    var i = 0; while (i < K.length - 2 && h >= K[i + 1][0]) i++;
    var a = K[i], b = K[i + 1], t = (h - a[0]) / (b[0] - a[0]);
    return [1, 2, 3, 4].map(function (j) { return a[j].map(function (v, n) { return mix(v, b[j][n], t); }); }).concat(mix(a[5], b[5], t));
  };
  // o sol nasce no centro às 5h, passa alto à direita e se põe à esquerda às 18h30
  var sol = function (h) {
    var t = Math.max(0, Math.min(1, (h - 5) / 13.5)), alto = Math.sin(Math.PI * t);
    return [t < .12 ? .5 : mix(.5, .86, Math.min(1, (t - .12) / .3)) - Math.max(0, t - .5) * 1.25, -.34 + alto * 1.16, mix(.3, .075, Math.min(1, alto * 1.5))];
  };

  /* hora a partir da rolagem */
  var secs = [].slice.call(d.querySelectorAll('[data-de]'));
  var faixa = [], alvo = 22.78, hora = 22.78;
  var medir = function () {
    faixa = secs.map(function (s) { var r = s.getBoundingClientRect(); return [r.top + scrollY, r.height, +s.dataset.de, +s.dataset.ate]; });
    ler();
  };
  var ler = function () {
    var y = scrollY + innerHeight * .5;
    for (var i = 0; i < faixa.length; i++) {
      var f = faixa[i];
      if (y < f[0] + f[1] || i === faixa.length - 1) { var ini = i ? f[0] : innerHeight * .5; alvo = mix(f[2], f[3], Math.max(0, Math.min(1, (y - ini) / (f[0] + f[1] - ini)))); return; }
    }
  };
  addEventListener('scroll', ler, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(medir).observe(d.body);

  /* relógio do topo e tema do texto */
  var rel = d.querySelector('[data-hora]'), astro = d.querySelector('[data-astro]'), ult = '';
  var texto = function (h) {
    var m = Math.floor(h * 60 + .5) % 1440, t = ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2);
    if (t === ult) return; ult = t;
    if (rel) rel.textContent = t;
    if (astro) { var s = sol(h); var sola = h > 5.3 && h < 18.4; astro.setAttribute('cy', sola ? 17 - Math.min(11, Math.max(0, s[1] * 14)) : 6); astro.setAttribute('fill', sola ? '#ffb02e' : '#dbe4f2'); }
    root.dataset.ceu = h >= 5.85 && h < 17.8 ? 'dia' : 'noite';
  };

  var gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }), U = {};
  if (gl) {
    var FS = 'precision highp float;uniform vec2 R;uniform float T,E;uniform vec3 A,B,C,M,S;' +
      'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}' +
      'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}' +
      'float f(vec2 p){return n(p)*.55+n(p*2.1+3.)*.28+n(p*4.3+7.)*.17;}' +
      'void main(){vec2 u=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 q=vec2(u.x*a,u.y);' +
      'vec3 c=u.y>.45?mix(B,A,smoothstep(.45,1.,u.y)):mix(C,B,smoothstep(.04,.45,u.y));' +
      // estrelas
      'vec2 g=q*46.;vec2 i=floor(g);float k=h(i);vec2 o=fract(g)-.5-(vec2(h(i+7.),h(i+13.))-.5)*.7;' +
      'c+=E*step(.86,k)*smoothstep(.09*k,.0,length(o))*(.55+.45*sin(T*1.6+k*90.))*smoothstep(.16,.5,u.y);' +
      // sol
      'vec2 s=vec2(S.x*a,S.y);float r=S.z*mix(1.,min(a,1.)*1.15,step(a,1.)),l=length(q-s);' +
      'float dia=smoothstep(-.34,-.1,S.y);c+=vec3(1.,.62,.25)*dia*.42*exp(-max(l-r,0.)*3.6)*(1.-smoothstep(.5,.9,S.y)*.75);' +
      'float w=fwidthish(l);c=mix(c,vec3(1.,.69,.18),smoothstep(r+w,r-w,l));' +
      // nuvens
      'float v=smoothstep(.52,.86,f(vec2(q.x*1.7+T*.012,q.y*5.2)));c=mix(c,mix(B,vec3(1.),.55*(1.-E)),v*.42*(1.-E*.75)*smoothstep(.2,.5,u.y));' +
      // morros, com janelas acesas à noite
      'for(int j=0;j<3;j++){float z=float(j);float y=.17-z*.052+.05*sin(q.x*(1.7+z)+z*2.3+.4)+.022*sin(q.x*(4.1+z*1.7)+z);float m=smoothstep(.0025,-.0025,u.y-y);' +
      'vec3 e=mix(C,M,.45+z*.275);c=mix(c,e,m);vec2 J=q*vec2(84.,96.)+z*17.;float H=h(floor(J));vec2 F=abs(fract(J)-.5);' +
      'c+=m*step(.955,H)*step(F.x,.17)*step(F.y,.24)*smoothstep(.0,-.02,u.y-y)*smoothstep(.085,.06,u.y)*E*vec3(1.,.72,.32)*(.6+.4*step(.12,fract(H*37.+T*.03)));}' +
      'c+=(h(gl_FragCoord.xy+fract(T))-.5)*.018;gl_FragColor=vec4(c,1.);}';
    FS = FS.replace('fwidthish(l)', '1.4/R.y');
    var sh = function (t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
    var P = gl.createProgram();
    gl.attachShader(P, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}'));
    gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P);
    if (!gl.getProgramParameter(P, gl.LINK_STATUS)) gl = null;
    else {
      gl.useProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.bindAttribLocation(P, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(P, 'p'), 2, gl.FLOAT, false, 0, 0);
      ['R', 'T', 'E', 'A', 'B', 'C', 'M', 'S'].forEach(function (k) { U[k] = gl.getUniformLocation(P, k); });
      cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); gl = null; cv.hidden = true; });
    }
  }
  if (!gl) cv.hidden = true;

  var escala = Math.min(devicePixelRatio || 1, 1.25), larg = 0, alt = 0;
  var tam = function () {
    // no celular a barra do navegador muda a altura o tempo todo; só refaz quando a mudança é grande
    if (cv.clientWidth === larg && Math.abs(cv.clientHeight - alt) < 2) return;
    larg = cv.clientWidth; alt = cv.clientHeight;
    cv.width = Math.round(larg * escala); cv.height = Math.round(alt * escala);
    if (gl) gl.viewport(0, 0, cv.width, cv.height);
  };
  var pintar = function (seg) {
    var h = (hora % 24 + 24) % 24, c = cor(h), s = sol(h);
    texto(h);
    if (!gl) {
      var css = function (v) { return 'rgb(' + v.map(function (x) { return Math.round(x * 255); }) + ')'; };
      root.style.background = 'linear-gradient(' + css(c[0]) + ',' + css(c[1]) + ' 55%,' + css(c[2]) + ') fixed'; return;
    }
    tam();
    gl.uniform2f(U.R, cv.width, cv.height); gl.uniform1f(U.T, seg); gl.uniform1f(U.E, c[4]);
    gl.uniform3fv(U.A, c[0]); gl.uniform3fv(U.B, c[1]); gl.uniform3fv(U.C, c[2]); gl.uniform3fv(U.M, c[3]); gl.uniform3fv(U.S, s);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  var ant = 0, lentos = 0, seg = 0, pinta = -1;
  var quadro = function (t) {
    requestAnimationFrame(quadro);
    var dt = Math.min(100, t - ant); if (dt < 15) return; ant = t;
    var parado = calmo || window.feitivaPausa;
    var dif = alvo - hora;
    if (Math.abs(dif) > .0005) hora = calmo ? alvo : hora + dif * (1 - Math.exp(-dt / 140));
    else if (parado && pinta === hora && cv.clientWidth === larg) return;
    if (!parado) seg += dt / 1000;
    pintar(seg); pinta = hora;
    // aparelho lento: diminui a resolução do céu
    if (dt > 34 && t > 3000) { if (++lentos > 25 && escala > .45) { escala *= .7; larg = 0; lentos = 0; } } else if (lentos) lentos--;
  };
  medir(); hora = alvo; requestAnimationFrame(quadro);
})();
