import { useEffect, useRef, useState } from 'react';
import { normalizeText } from './format';

export type VoiceStatus = 'unsupported' | 'idle' | 'listening' | 'denied' | 'error';

export interface VoiceHandlers {
  onRound: () => void;
  onPause?: () => void;
  onResume?: () => void;
}

function getRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

export function isVoiceSupported(): boolean {
  return getRecognitionCtor() != null;
}

/** Comandos de voz simples (Web Speech API): "round", "feito", "pausar", "continuar". */
export function useVoiceCommands(enabled: boolean, handlers: VoiceHandlers): { status: VoiceStatus; lastPhrase: string } {
  const [status, setStatus] = useState<VoiceStatus>(() => (isVoiceSupported() ? 'idle' : 'unsupported'));
  const [lastPhrase, setLastPhrase] = useState('');
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    const Ctor = getRecognitionCtor();
    if (!enabled) {
      setStatus(Ctor ? 'idle' : 'unsupported');
      return;
    }
    if (!Ctor) {
      setStatus('unsupported');
      return;
    }

    let stopped = false;
    let fatal = false;
    let recognition: SpeechRecognition | null = null;

    const start = () => {
      if (stopped || !enabledRef.current) return;
      try {
        recognition = new Ctor();
      } catch {
        setStatus('error');
        return;
      }
      recognition.lang = 'pt-BR';
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => setStatus('listening');
      recognition.onresult = (event: SpeechRecognitionEvent) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (!result.isFinal) continue;
          const phrase = normalizeText(result[0]?.transcript ?? '');
          if (!phrase) continue;
          setLastPhrase(phrase);
          if (/\b(pausar|pausa|parar|para o treino)\b/.test(phrase)) {
            handlersRef.current.onPause?.();
          } else if (/\b(continuar|retomar|voltar|segue)\b/.test(phrase)) {
            handlersRef.current.onResume?.();
          } else if (/\b(round|rond|rondi|feito|completei|completo|proximo|mais|adicionar|marca|ponto)\b/.test(phrase)) {
            handlersRef.current.onRound();
          }
        }
      };
      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        const err = event.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          fatal = true;
          setStatus('denied');
        } else if (err === 'audio-capture') {
          fatal = true;
          setStatus('error');
        }
        // 'no-speech' / 'network' / 'aborted': onend tenta reiniciar
      };
      recognition.onend = () => {
        if (stopped || fatal) return;
        setStatus('listening');
        // Alguns navegadores encerram após silêncio; reinicia com um pequeno atraso.
        window.setTimeout(() => {
          if (!stopped && enabledRef.current && !fatal) start();
        }, 350);
      };
      try {
        recognition.start();
      } catch {
        // start() duplicado em alguns casos; tenta de novo
        window.setTimeout(() => {
          if (!stopped && enabledRef.current && !fatal) start();
        }, 500);
      }
    };

    start();
    return () => {
      stopped = true;
      try {
        recognition?.stop();
      } catch {
        // ignora
      }
    };
  }, [enabled]);

  return { status, lastPhrase };
}

/** Fallback para ambientes sem Web Speech API: nunca disponível, sem quebrar a UI. */
export function voiceUnavailableReason(): string {
  return 'Seu navegador não oferece reconhecimento de voz. Use o toque na tela ou o teclado (Espaço/Enter).';
}
