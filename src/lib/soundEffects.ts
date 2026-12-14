/**
 * Web Audio API 純程式碼音效合成器（零外部音檔依賴）
 * 包含成功和弦、Combo 升調音、抖內慶祝音效、倒數滴答音、失誤提示音與局末結算號角
 */
class SoundSynthesizer {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.16,
    delay = 0,
    slideToFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideToFreq, startTime + duration);
    }

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  /** 任務完成清脆升調和弦（隨連擊數微幅升調） */
  playSuccess(combo = 1) {
    const semitoneShift = Math.min(combo - 1, 10);
    const pitchMult = Math.pow(2, semitoneShift / 12);
    this.playTone(523.25 * pitchMult, 0.14, 'triangle', 0.18, 0);
    this.playTone(659.25 * pitchMult, 0.16, 'triangle', 0.18, 0.06);
    this.playTone(783.99 * pitchMult, 0.26, 'sine', 0.2, 0.12);
  }

  /** 高連擊／觀眾抖內 SuperChat 閃亮琶音 */
  playSuperChat() {
    const notes = [587.33, 739.99, 880, 1174.66, 1479.98];
    notes.forEach((freq, i) => {
      this.playTone(freq, 0.22, 'triangle', 0.16, i * 0.055);
    });
  }

  /** 任務失敗／超時降調提示音 */
  playFail() {
    this.playTone(260, 0.18, 'sawtooth', 0.1, 0, 195);
    this.playTone(185, 0.28, 'sawtooth', 0.11, 0.14, 130);
  }

  /** 最後 3 秒倒數滴答聲 */
  playTick(urgent = false) {
    this.playTone(urgent ? 980 : 740, 0.06, 'sine', 0.11, 0);
  }

  /** 挑戰開始開場音 */
  playGameStart() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.17, idx * 0.07);
    });
  }

  /** 局末結算歡呼和弦 */
  playGameOver(isHighRank: boolean) {
    if (isHighRank) {
      const fanfare = [523.25, 659.25, 783.99, 1046.5];
      fanfare.forEach((n, idx) => {
        this.playTone(n, 0.35, 'triangle', 0.18, idx * 0.09);
      });
    } else {
      this.playTone(440, 0.2, 'sine', 0.15, 0);
      this.playTone(392, 0.25, 'sine', 0.15, 0.15);
      this.playTone(349.23, 0.35, 'sine', 0.15, 0.3);
    }
  }
}

export const soundFX = new SoundSynthesizer();
