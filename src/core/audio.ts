/** 纯 WebAudio 合成音效，零素材文件 */
export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  vol = 0.8;

  private ensure(): AudioContext | null {
    if (!this.ctx) {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      try {
        const ctx: AudioContext = new AC();
        const master = ctx.createGain();
        master.gain.value = this.vol * 0.6;
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;
      } catch {
        this.ctx = null;
        this.master = null;
        return null;
      }
    }
    const c = this.ctx;
    if (!c) return null;
    if (c.state === 'suspended') c.resume().catch(() => {});
    return c;
  }

  setVol(v: number) {
    this.vol = v;
    if (this.master) this.master.gain.value = v * 0.6;
  }

  unlock() {
    this.ensure();
  }

  private noise(dur: number) {
    const c = this.ctx!;
    const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource();
    s.buffer = b;
    return s;
  }

  private env(dur: number, peak: number, type: BiquadFilterType, freq: number, q = 1, sweep = 0) {
    const c = this.ensure();
    if (!c || !this.master) return;
    const src = this.noise(dur);
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(60, freq + sweep), c.currentTime + dur);
    const g = c.createGain();
    g.gain.value = peak;
    g.gain.exponentialRampToValueAtTime(0.0008, c.currentTime + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start();
    src.stop(c.currentTime + dur + 0.02);
  }

  private tone(dur: number, f0: number, f1: number, peak: number, type: OscillatorType = 'sine') {
    const c = this.ensure();
    if (!c || !this.master) return;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(peak, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0008, c.currentTime + dur);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(c.currentTime + dur + 0.02);
  }

  shot(kind: 'rifle' | 'smg' | 'sniper' | 'shotgun' | 'mg' | 'pistol' | 'melee') {
    switch (kind) {
      case 'sniper': this.env(.34, .5, 'lowpass', 1500, 1, -1200); this.tone(.28, 160, 40, .35, 'square'); break;
      case 'shotgun': this.env(.26, .55, 'lowpass', 900, 1, -700); this.tone(.2, 120, 34, .4, 'sawtooth'); break;
      case 'mg': this.env(.07, .28, 'bandpass', 1400, 1.4); this.tone(.05, 220, 90, .16, 'square'); break;
      case 'smg': this.env(.08, .3, 'bandpass', 1900, 1.2); this.tone(.05, 260, 110, .13, 'square'); break;
      case 'pistol': this.env(.12, .38, 'lowpass', 2200, 1, -1400); this.tone(.08, 300, 90, .2, 'square'); break;
      case 'melee': this.env(.16, .3, 'highpass', 900); this.tone(.12, 700, 180, .16, 'triangle'); break;
      default: this.env(.11, .4, 'lowpass', 2600, 1, -1900); this.tone(.07, 300, 90, .2, 'square');
    }
  }

  hit() { this.tone(.05, 1500, 900, .16, 'square'); }
  kill() { this.tone(.16, 900, 220, .2, 'triangle'); }
  hurt() { this.tone(.2, 300, 90, .3, 'sawtooth'); }
  reload() { this.tone(.05, 420, 260, .12, 'square'); setTimeout(() => this.tone(.06, 300, 500, .12, 'square'), 130); }
  empty() { this.tone(.04, 700, 500, .1, 'square'); }
  growl(far = 1) { this.tone(.5, 120 * far, 60 * far, .22, 'sawtooth'); this.env(.4, .1, 'lowpass', 400, 1, -300); }
  infect() { this.tone(.7, 90, 300, .3, 'sawtooth'); this.env(.6, .2, 'bandpass', 600, 2, 900); }
  hero() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(.3, f, f * 1.02, .22, 'triangle'), i * 130));
  }
  /** 连杀号角：越高连杀音阶越长越亮，让「统治这局」有听觉上的分量 */
  streak(n: number) {
    const scale = [523, 659, 784, 1046, 1318, 1568];
    const cnt = Math.min(scale.length, Math.max(2, n));
    for (let i = 0; i < cnt; i++) {
      const f = scale[i];
      setTimeout(() => this.tone(.22, f, f * 1.01, .17, 'triangle'), i * 85);
    }
    if (n >= 5) setTimeout(() => this.env(.5, .5, 'lowpass', 900, 1.4, -500), cnt * 85);
  }

  boom() { this.env(.7, .7, 'lowpass', 700, 1, -600); this.tone(.5, 90, 28, .5, 'square'); }
  ui() { this.tone(.05, 800, 1200, .1, 'square'); }
}
