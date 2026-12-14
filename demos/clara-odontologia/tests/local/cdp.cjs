'use strict';
// Cliente CDP mínimo sobre WebSocket nativo do Node + lançador de Chrome/Edge headless.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CANDIDATOS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
];
const achar = () => CANDIDATOS.find(p => fs.existsSync(p));
const dormir = ms => new Promise(r => setTimeout(r, ms));

class Sessao {
  constructor(cdp, id, targetId) { this.cdp = cdp; this.id = id; this.targetId = targetId; this.ouvintes = {}; }
  send(m, p) { return this.cdp.send(m, p, this.id); }
  on(ev, fn) { (this.ouvintes[ev] = this.ouvintes[ev] || []).push(fn); }
  _emit(ev, params) { (this.ouvintes[ev] || []).forEach(fn => { try { fn(params); } catch (e) { /* ignora */ } }); }
  async fechar() { this.cdp.sessoes.delete(this.id); try { await this.cdp.send('Target.closeTarget', { targetId: this.targetId }); } catch (e) { /* ok */ } }
}

class CDP {
  constructor(ws) { this.ws = ws; this.n = 0; this.pend = new Map(); this.sessoes = new Map(); }
  static conectar(url) {
    return new Promise((res, rej) => {
      const ws = new WebSocket(url);
      const c = new CDP(ws);
      ws.addEventListener('open', () => res(c));
      ws.addEventListener('error', () => rej(new Error('falha ao conectar no CDP')));
      ws.addEventListener('close', () => { for (const [, p] of c.pend) p.rej(new Error('CDP fechado')); c.pend.clear(); });
      ws.addEventListener('message', ev => {
        const msg = JSON.parse(ev.data);
        if (msg.id) {
          const p = c.pend.get(msg.id); if (!p) return; c.pend.delete(msg.id);
          msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result);
        } else if (msg.method && msg.sessionId) {
          const s = c.sessoes.get(msg.sessionId); if (s) s._emit(msg.method, msg.params);
        }
      });
    });
  }
  send(method, params, sessionId) {
    const id = ++this.n;
    return new Promise((res, rej) => {
      this.pend.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params: params || {}, sessionId }));
    });
  }
}

class Navegador {
  static async lancar(exe) {
    exe = exe || achar();
    if (!exe) throw new Error('Chrome/Edge não encontrado (use --navegador <caminho>)');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feitiva-verificar-'));
    const proc = spawn(exe, [
      '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + tmp, '--no-first-run',
      '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling',
      '--mute-audio', '--disable-component-update', 'about:blank'
    ], { stdio: 'ignore', windowsHide: true });
    const nav = new Navegador(proc, tmp);
    try {
      const arq = path.join(tmp, 'DevToolsActivePort');
      let ws = null;
      for (let i = 0; i < 100 && !ws; i++) {
        if (fs.existsSync(arq)) {
          const l = fs.readFileSync(arq, 'utf8').split(/\r?\n/);
          if (l[0] && l[1]) ws = `ws://127.0.0.1:${l[0]}${l[1]}`;
        }
        if (!ws) await dormir(150);
      }
      if (!ws) throw new Error('Chrome não abriu a porta de depuração');
      nav.cdp = await CDP.conectar(ws);
      return nav;
    } catch (e) { await nav.fechar(); throw e; }
  }
  constructor(proc, tmp) { this.proc = proc; this.tmp = tmp; this.cdp = null; }
  async novaAba() {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const s = new Sessao(this.cdp, sessionId, targetId);
    this.cdp.sessoes.set(sessionId, s);
    return s;
  }
  async fechar() {
    if (this.fechado) return; this.fechado = true;
    try { if (this.cdp) await Promise.race([this.cdp.send('Browser.close'), dormir(2000)]); } catch (e) { /* ok */ }
    try { if (this.cdp) this.cdp.ws.close(); } catch (e) { /* ok */ }
    await dormir(300);
    if (this.proc && this.proc.exitCode === null) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(this.proc.pid), '/T', '/F'], { stdio: 'ignore' });
      else this.proc.kill('SIGKILL');
    }
    await dormir(300);
    try { fs.rmSync(this.tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch (e) { /* ok */ }
  }
}
module.exports = { Navegador, achar, dormir };


