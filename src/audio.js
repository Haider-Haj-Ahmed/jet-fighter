// All sound is synthesised with Web Audio: jet noise, cannon, missiles, explosions, warnings.
import { clamp, rand } from './core.js';
export class Sound {
  constructor() { this.on = false; this.vol = .7; this.last = {}; }
  start() {
    if (this.on) { this.c.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C(); this.on = true;
    const m = this.m = c.createGain(); m.gain.value = this.vol; const k = c.createDynamicsCompressor(); k.threshold.value = -16; k.ratio.value = 5; m.connect(k).connect(c.destination);
    const n = this.nb = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * .96 + w * .04; d[i] = w * .5 + b * 2.4; }
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; const F = c.createBiquadFilter(); F.type = type; F.frequency.value = f; F.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(F).connect(g).connect(m); s.start(0, Math.random() * 2); return { F, g, s }; };
    this.low = loop('lowpass', 180, .8); this.mid = loop('bandpass', 700, .7); this.ab = loop('lowpass', 420, 1.2); this.wind = loop('highpass', 1800, .3); this.gun = loop('bandpass', 900, .5);
    const wh = (t, f) => { const o = c.createOscillator(); o.type = t; o.frequency.value = f; const g = c.createGain(); g.gain.value = 0; o.connect(g).connect(m); o.start(); return { o, g }; }; this.w1 = wh('sine', 2200); this.w2 = wh('triangle', 3300);
    const gl = c.createOscillator(), gg = this.gl = c.createGain(); gl.type = 'square'; gl.frequency.value = 55; const gm = c.createGain(); gm.gain.value = 0; gl.connect(gg); gg.gain.value = .5; gg.connect(this.gun.g.gain); gl.start(); this.gm = gg; gg.gain.value = 0;
  }
  set(p, v, t = .06) { p.setTargetAtTime(v, this.c.currentTime, t); }
  engine(s) { // s: {thr, ab, V, cockpit, gun, quiet}
    if (!this.on) return; const q = s.quiet ? 0 : 1, k = s.cockpit ? .45 : 1, e = s.thr;
    this.set(this.low.g.gain, q * (.25 + e * .75) * .8, .1); this.set(this.low.F.frequency, 110 + e * 260 * k); this.set(this.mid.g.gain, q * e * e * .20 * k); this.set(this.mid.F.frequency, 420 + e * 1000); this.set(this.ab.g.gain, q * s.ab * 1.15 * (s.cockpit ? .7 : 1)); this.set(this.wind.g.gain, q * clamp(s.V / 420) ** 2 * .22);
    this.set(this.w1.g.gain, q * (.010 + e * .010) * k); this.set(this.w1.o.frequency, 1300 + e * 1900); this.set(this.w2.g.gain, q * .006 * e * k); this.set(this.w2.o.frequency, 2100 + e * 2600); this.set(this.gun.g.gain, s.gun ? .5 : 0, .015); this.set(this.gm.gain, s.gun ? .5 : 0, .015);
  }
  noise(dur, f0, f1, g, type = 'lowpass', at = 0) { const c = this.c, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.nb; s.playbackRate.value = rand(.9, 1.1); const F = c.createBiquadFilter(); F.type = type; F.frequency.setValueAtTime(f0, t); F.frequency.exponentialRampToValueAtTime(f1, t + dur); const G = c.createGain(); G.gain.setValueAtTime(0, t); G.gain.linearRampToValueAtTime(g, t + .012); G.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(F).connect(G).connect(this.m); s.start(t, Math.random() * 1.5, dur + .05); }
  tone(f, dur, g, type = 'sine', at = 0, f1) { const c = this.c, t = c.currentTime + at, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur); const G = c.createGain(); G.gain.setValueAtTime(0, t); G.gain.linearRampToValueAtTime(g, t + .005); G.gain.setValueAtTime(g, t + dur * .7); G.gain.linearRampToValueAtTime(0, t + dur); o.connect(G).connect(this.m); o.start(t); o.stop(t + dur + .02); }
  boom(dist, size) { if (!this.on || dist > 9000) return; const at = Math.min(6, dist / 340), g = clamp(size / 12, .3, 1.6) / (1 + dist / 420), far = clamp(dist / 3000); this.noise(1.2 + size * .06, 1800 * (1 - far) + 160, 40, g * 1.5, 'lowpass', at); this.noise(2.8 + size * .05, 260, 30, g * 1.1, 'lowpass', at + .05); this.tone(78, .5, g * .6, 'sine', at, 26); }
  play(n) {
    if (!this.on) return; const now = this.c.currentTime; if (now - (this.last[n] ?? -9) < .05) return; this.last[n] = now;
    switch (n) {
      case 'blip': this.tone(1250, .05, .07, 'square'); break; case 'lock': this.tone(1500, .09, .10, 'square'); this.tone(1900, .16, .10, 'square', .1); break; case 'deny': this.tone(240, .16, .12, 'square'); break; case 'warn': this.tone(880, .09, .13, 'square'); this.tone(880, .09, .13, 'square', .14); break; case 'inbound': this.tone(1700, .06, .15, 'sawtooth'); break; case 'pull': this.tone(620, .22, .2, 'sawtooth', 0, 1150); break;
      case 'launch': this.noise(1.6, 3800, 300, .8, 'bandpass'); this.noise(.35, 500, 90, .7); break; case 'samlaunch': this.noise(1.4, 900, 120, .25); break; case 'drop': this.tone(120, .12, .4, 'sine', 0, 60); this.noise(.2, 900, 200, .4); break; case 'flare': for (let i = 0; i < 3; i++) this.noise(.18, 2600, 500, .32, 'bandpass', i * .07); break;
      case 'hit': this.noise(.28, 3200, 200, .8); this.tone(170, .2, .4, 'triangle', 0, 60); break; case 'mark': this.tone(2100, .035, .08, 'triangle'); break; case 'kill': this.tone(880, .08, .12, 'triangle'); this.tone(1320, .18, .12, 'triangle', .09); break; case 'gear': this.noise(1.3, 500, 260, .22, 'bandpass'); this.tone(95, 1.2, .07, 'sawtooth'); break; case 'touch': this.noise(.35, 2600, 500, .5, 'bandpass'); break; case 'cat': this.noise(2.4, 700, 2400, .8, 'bandpass'); break; case 'ui': this.tone(900, .03, .05, 'triangle'); break; case 'sonic': this.noise(1.1, 700, 40, 1.2); break; case 'win': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, .3, .12, 'triangle', i * .14)); break;
    }
  }
  volume(v) { this.vol = v; if (this.on) this.set(this.m.gain, v); }
}
