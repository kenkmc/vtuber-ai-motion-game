'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceEffectId } from '@/types/tracking';

export const VOICE_EFFECT_OPTIONS: { id: VoiceEffectId; label: string }[] = [
  { id: 'normal', label: '🎙️ 自然原聲' },
  { id: 'anime_high', label: '🎀 動漫元氣音' },
  { id: 'senior_deep', label: '🎧 沉穩廣播音' },
  { id: 'auditorium_echo', label: '📢 禮堂大舞台回音' },
  { id: 'robot', label: '🤖 科幻機器人' },
];

/**
 * 建立雙延遲線漢寧窗交錯變調器 (Dual-Tap Crossfaded Pitch Shifter)
 * 純原生 Web Audio C++ 音訊執行緒運算，無需外部 AudioWorklet 檔案即可在 Vercel 穩定即時升降調
 */
function createPitchShiftNode(
  ctx: AudioContext,
  input: AudioNode,
  semitones: number
): { output: AudioNode; stop: () => void } {
  const ratio = Math.pow(2, semitones / 12);
  const slope = 1 - ratio; // ratio > 1 升調時 slope < 0（延遲遞減）；ratio < 1 降調時 slope > 0（延遲遞增）
  const grainWindowSec = 0.055;
  const cycleSec = Math.max(0.08, Math.min(0.6, grainWindowSec / Math.max(0.05, Math.abs(slope))));

  const sr = ctx.sampleRate;
  const length = Math.max(256, Math.round(cycleSec * sr));

  const modBufA = ctx.createBuffer(1, length, sr);
  const modBufB = ctx.createBuffer(1, length, sr);
  const fadeBufA = ctx.createBuffer(1, length, sr);
  const fadeBufB = ctx.createBuffer(1, length, sr);

  const dA = modBufA.getChannelData(0);
  const dB = modBufB.getChannelData(0);
  const fA = fadeBufA.getChannelData(0);
  const fB = fadeBufB.getChannelData(0);

  for (let i = 0; i < length; i++) {
    const pA = i / length;
    const pB = (pA + 0.5) % 1;

    // 鋸齒延遲曲線（升調由 max->0，降調由 0->max）
    const sawA = slope < 0 ? 1 - pA : pA;
    const sawB = slope < 0 ? 1 - pB : pB;
    dA[i] = 0.004 + sawA * grainWindowSec;
    dB[i] = 0.004 + sawB * grainWindowSec;

    // 互補平方正弦窗（sin² + cos² === 1），確保交錯處音量恆定無爆音
    const wA = Math.sin(Math.PI * pA);
    const wB = Math.sin(Math.PI * pB);
    fA[i] = wA * wA;
    fB[i] = wB * wB;
  }

  const delayA = ctx.createDelay(0.25);
  const delayB = ctx.createDelay(0.25);
  delayA.delayTime.value = 0;
  delayB.delayTime.value = 0;

  const gainA = ctx.createGain();
  const gainB = ctx.createGain();
  gainA.gain.value = 0;
  gainB.gain.value = 0;

  const outGain = ctx.createGain();
  outGain.gain.value = 1.05;

  input.connect(delayA);
  input.connect(delayB);
  delayA.connect(gainA);
  delayB.connect(gainB);
  gainA.connect(outGain);
  gainB.connect(outGain);

  const startLoopBuf = (buf: AudioBuffer, target: AudioParam) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(target);
    src.start();
    return src;
  };

  const s1 = startLoopBuf(modBufA, delayA.delayTime);
  const s2 = startLoopBuf(modBufB, delayB.delayTime);
  const s3 = startLoopBuf(fadeBufA, gainA.gain);
  const s4 = startLoopBuf(fadeBufB, gainB.gain);

  return {
    output: outGain,
    stop: () => {
      [s1, s2, s3, s4].forEach((s) => {
        try {
          s.stop();
          s.disconnect();
        } catch {
          // ignore
        }
      });
    },
  };
}

/**
 * 將原始麥克風串流套用指定校園趣味變聲器效果，回傳處理後之音訊輸出節點與清理函式
 * 可同時供「即時耳機試聽」與「錄製屏幕 .mp4 音軌」共用！
 */
export function buildVoiceEffectGraph(
  ctx: AudioContext,
  micStream: MediaStream,
  effectId: VoiceEffectId
): { output: AudioNode; cleanup: () => void } {
  const source = ctx.createMediaStreamSource(micStream);
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = effectId === 'anime_high' ? 150 : 85;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -22;
  compressor.knee.value = 18;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.18;

  source.connect(highpass);

  const stopCallbacks: (() => void)[] = [];

  if (effectId === 'anime_high') {
    const shifter = createPitchShiftNode(ctx, highpass, 4.2);
    stopCallbacks.push(shifter.stop);

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3100;
    presence.Q.value = 0.9;
    presence.gain.value = 3.5;

    shifter.output.connect(presence);
    presence.connect(compressor);
  } else if (effectId === 'senior_deep') {
    const shifter = createPitchShiftNode(ctx, highpass, -3.4);
    stopCallbacks.push(shifter.stop);

    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowshelf';
    warmth.frequency.value = 220;
    warmth.gain.value = 4.2;

    shifter.output.connect(warmth);
    warmth.connect(compressor);
  } else if (effectId === 'auditorium_echo') {
    const clarity = ctx.createBiquadFilter();
    clarity.type = 'peaking';
    clarity.frequency.value = 2400;
    clarity.gain.value = 3.0;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.92;

    const delay = ctx.createDelay(0.6);
    delay.delayTime.value = 0.155;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 2800;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.38;

    highpass.connect(clarity);
    clarity.connect(dryGain);
    dryGain.connect(compressor);

    clarity.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(feedback);
    feedback.connect(delay);
    echoFilter.connect(wetGain);
    wetGain.connect(compressor);
  } else if (effectId === 'robot') {
    const ringGain = ctx.createGain();
    ringGain.gain.value = 0;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 56;
    osc.connect(ringGain.gain);
    osc.start();
    stopCallbacks.push(() => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore
      }
    });

    const metallic = ctx.createBiquadFilter();
    metallic.type = 'peaking';
    metallic.frequency.value = 950;
    metallic.Q.value = 2.4;
    metallic.gain.value = 5;

    const dryMix = ctx.createGain();
    dryMix.gain.value = 0.25;
    const wetMix = ctx.createGain();
    wetMix.gain.value = 0.95;

    highpass.connect(ringGain);
    ringGain.connect(metallic);
    metallic.connect(wetMix);
    wetMix.connect(compressor);

    highpass.connect(dryMix);
    dryMix.connect(compressor);
  } else {
    highpass.connect(compressor);
  }

  return {
    output: compressor,
    cleanup: () => {
      stopCallbacks.forEach((fn) => fn());
      try {
        source.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

export function useVoiceProcessor() {
  const [micLipSyncEnabled, setMicLipSyncEnabled] = useState<boolean>(false);
  const [voiceEffect, setVoiceEffect] = useState<VoiceEffectId>('normal');
  const [monitorEnabled, setMonitorEnabled] = useState<boolean>(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const micMouthRef = useRef<{ active: boolean; mouthOpen: number }>({
    active: false,
    mouthOpen: 0,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const graphCleanupRef = useRef<(() => void) | null>(null);
  const monitorGainRef = useRef<GainNode | null>(null);
  const meterTimerRef = useRef<number | null>(null);

  const stopLiveMic = useCallback(() => {
    if (meterTimerRef.current !== null) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    graphCleanupRef.current?.();
    graphCleanupRef.current = null;
    monitorGainRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    micMouthRef.current.active = false;
    micMouthRef.current.mouthOpen = 0;
  }, []);

  useEffect(() => {
    const shouldRun = micLipSyncEnabled || monitorEnabled;
    if (!shouldRun) {
      stopLiveMic();
      return;
    }

    let cancelled = false;

    const init = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setVoiceError('此瀏覽器不支援麥克風收音功能。');
        setMicLipSyncEnabled(false);
        setMonitorEnabled(false);
        return;
      }

      try {
        setVoiceError(null);
        stopLiveMic();

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: !monitorEnabled,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const ctx = new AudioContext();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }

        streamRef.current = stream;
        audioCtxRef.current = ctx;

        // 1. 即時音量包絡分析 -> 驅動 3D VRM 角色聲控張嘴對嘴
        const rawSource = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.52;
        rawSource.connect(analyser);

        const buf = new Float32Array(analyser.fftSize);
        let smoothMouth = 0;
        micMouthRef.current.active = true;

        meterTimerRef.current = window.setInterval(() => {
          analyser.getFloatTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i++) {
            sumSq += buf[i] * buf[i];
          }
          const rms = Math.sqrt(sumSq / buf.length);
          const rawOpen = rms < 0.016 ? 0 : Math.min(1, (rms - 0.016) * 10.5);
          smoothMouth = smoothMouth * 0.42 + rawOpen * 0.58;
          micMouthRef.current.mouthOpen = smoothMouth;
        }, 33);

        // 2. 變聲器即時試聽輸出（僅於開啟「試聽」時送往喇叭／耳機）
        if (monitorEnabled) {
          const graph = buildVoiceEffectGraph(ctx, stream, voiceEffect);
          const monGain = ctx.createGain();
          monGain.gain.value = 0.9;
          graph.output.connect(monGain);
          monGain.connect(ctx.destination);
          monitorGainRef.current = monGain;
          graphCleanupRef.current = () => {
            graph.cleanup();
            try {
              rawSource.disconnect();
            } catch {
              // ignore
            }
          };
        } else {
          graphCleanupRef.current = () => {
            try {
              rawSource.disconnect();
            } catch {
              // ignore
            }
          };
        }
      } catch {
        if (!cancelled) {
          setVoiceError('無法存取麥克風，請確認瀏覽器已允許麥克風權限。');
          setMicLipSyncEnabled(false);
          setMonitorEnabled(false);
        }
      }
    };

    init();

    return () => {
      cancelled = true;
      stopLiveMic();
    };
  }, [micLipSyncEnabled, monitorEnabled, stopLiveMic, voiceEffect]);

  return {
    micLipSyncEnabled,
    setMicLipSyncEnabled,
    voiceEffect,
    setVoiceEffect,
    monitorEnabled,
    setMonitorEnabled,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    micMouthRef,
  };
}
