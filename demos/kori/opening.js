document.documentElement.classList.add("js");

(()=>{
const o=document.querySelector('#opening'), reduced=matchMedia('(prefers-reduced-motion: reduce)'), clips=[...o.querySelectorAll('video')];
let timer,resume=false;
const mainVideo=()=>document.querySelector('video.cena');
function finish(){const m=mainVideo();if(resume&&m&&!reduced.matches)m.play().catch(()=>{});resume=false}
function close(){if(o.hidden)return;o.hidden=true;clearTimeout(timer);finish();clips.forEach(v=>v.pause());document.removeEventListener('keydown',key);document.removeEventListener('wheel',close);document.removeEventListener('touchmove',close)}
function key(e){if(['Escape','Tab'].includes(e.key))close()}
function open(){
if(reduced.matches||navigator.connection?.saveData||!o.animate)return;
const m=mainVideo();resume=!!m&&!m.paused;if(resume)m.pause();
o.hidden=false;
clips.forEach(v=>{if(!v.src){v.src=v.dataset.clip}v.muted=true;v.currentTime=0;v.play().catch(()=>{})});
document.addEventListener('keydown',key);document.addEventListener('wheel',close,{passive:true});document.addEventListener('touchmove',close,{passive:true});o.onclick=close;timer=setTimeout(close,2070)
}
let seen=false;
try{seen=sessionStorage.getItem('kori-opening')==='1'}catch{}
if(!location.hash&&!seen){open();if(!o.hidden)try{sessionStorage.setItem('kori-opening','1')}catch{}}
reduced.addEventListener('change',()=>{if(reduced.matches)close();document.querySelector('#repeat').hidden=reduced.matches||navigator.connection?.saveData||!o.animate});
document.addEventListener('DOMContentLoaded',()=>{const b=document.querySelector('#repeat');b.hidden=reduced.matches||navigator.connection?.saveData||!o.animate;b.onclick=open});
})();
