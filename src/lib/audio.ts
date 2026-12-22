import type { CueSound } from './timerEngine';

type AudioContextCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function getCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/** Cria/retoma o AudioContext. Sempre chame a partir de um gesto do usuário (botão Iniciar). */
export async function unlockAudio(): Promise<AudioContext | null> {
  const Ctor = getCtor();
  if (!Ctor) return null;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // silencioso: o navegador pode bloquear fora de um gesto
    }
  }
  // iOS: toca um buffer silencioso para destravar a saída de áudio no gesto do usuário.
  try {
    if (ctx && master && ctx.state === 'running') {
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(master);
      source.start(0);
    }
  } catch {
    // ignora
  }
  return ctx;
}

export function isAudioReady(): boolean {
  return !!ctx && ctx.state === 'running';
}

function tone(freq: number, startOffset: number, duration: number, gain = 0.22, type: OscillatorType = 'sine'): void {
  if (!ctx || !master) return;
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/** Bipes sintetizados (sem arquivos): misturam com a música do usuário e nunca pausam o player. */
export function playCueSound(sound: CueSound): void {
  if (typeof document !== 'undefined' && document.hidden) return;
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
    return;
  }
  if (ctx.state !== 'running') return;
  switch (sound) {
    case 'tick':
      tone(880, 0, 0.09, 0.2, 'triangle');
      break;
    case 'go':
      tone(1175, 0, 0.16, 0.26, 'triangle');
      tone(1568, 0.1, 0.28, 0.26, 'triangle');
      break;
    case 'round':
      tone(1175, 0, 0.12, 0.28, 'triangle');
      tone(1568, 0.14, 0.12, 0.28, 'triangle');
      tone(1568, 0.3, 0.2, 0.24, 'triangle');
      break;
    case 'rest':
      tone(660, 0, 0.18, 0.26, 'sine');
      tone(440, 0.17, 0.34, 0.26, 'sine');
      break;
    case 'finish':
      tone(880, 0, 0.16, 0.28, 'triangle');
      tone(1108, 0.16, 0.16, 0.28, 'triangle');
      tone(1318, 0.32, 0.18, 0.3, 'triangle');
      tone(1760, 0.52, 0.55, 0.32, 'triangle');
      break;
  }
}

export function playFinishNow(): void {
  playCueSound('finish');
}

/** Fala opcional (contagem 3-2-1, rounds, "Tempo!"). Não pausa música. */
export function speak(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';
    utterance.rate = 1.15;
    utterance.pitch = 1;
    utterance.volume = 1;
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('pt'));
    if (voice) utterance.voice = voice;
    synth.speak(utterance);
  } catch {
    // fala é opcional; bipes continuam funcionando
  }
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignora
  }
}

/** Pede "duck" rapidinho do áudio nativo (Android/iOS) para o bipe passar sem pausar a música. */
export async function duckMusic(ms = 900): Promise<void> {
  try {
    const { duckNativeAudio } = await import('./native');
    await duckNativeAudio(ms);
  } catch {
    // no navegador é no-op: nossos bipes já se misturam à saída de áudio
  }
}
