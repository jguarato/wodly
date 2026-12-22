import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Check,
  Ghost,
  Info,
  Keyboard,
  ListChecks,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Vibrate,
  Volume2,
} from 'lucide-react';
import type { ActiveSession, TimerConfig, WorkoutExercise } from '../types';
import { useAppStore } from '../store/useAppStore';
import { useUiStore } from '../store/useUiStore';
import {
  activeMs,
  autoFinishReason,
  buildCueSchedule,
  cuesBetween,
  getFrame,
  totalDurationMs,
  type TimerFrame,
} from '../lib/timerEngine';
import { formatMs, describeConfig, modeScoreText, intervalLabel } from '../lib/format';
import { computeGhostDelta } from '../lib/ghost';
import { duckMusic, playCueSound, speak, stopSpeaking, unlockAudio } from '../lib/audio';
import { haptic, isNativeApp, setNativeWorkoutAudio, startNativeControls } from '../lib/native';
import { useNow } from '../lib/useNow';
import { useWakeLock } from '../lib/useWakeLock';
import { useVoiceCommands } from '../lib/voice';
import { HoldButton, Sheet, Toggle } from '../components/ui';
import { LogoMark } from '../components/Logo';
import { WorkoutSummary } from './WorkoutSummary';

/* -------------------------------------------------------------------------- */
/*                             Conclusão: bipes finais                        */
/* -------------------------------------------------------------------------- */

export function WorkoutScreen() {
  const session = useAppStore((s) => s.activeSession);
  const settings = useAppStore((s) => s.settings);
  const prevStatus = useRef<ActiveSession['status'] | undefined>(session?.status);

  // O componente pai permanece montado na transição ativo → concluído,
  // então o bipe final toca uma única vez em qualquer forma de encerramento.
  useEffect(() => {
    const status = session?.status;
    if (status === 'completed' && prevStatus.current === 'active') {
      if (settings.sound) {
        playCueSound('finish');
        void duckMusic(1600);
      }
      if (settings.spokenCues) speak('Tempo!');
      if (settings.haptics) void haptic([140, 80, 140, 80, 260]);
    }
    prevStatus.current = status;
  }, [session?.status, settings.sound, settings.spokenCues, settings.haptics]);

  if (!session) return <Navigate to="/" replace />;
  if (session.status === 'completed') return <WorkoutSummary session={session} />;
  return <ActiveWorkout session={session} />;
}

/* -------------------------------------------------------------------------- */
/*                                  Em execução                               */
/* -------------------------------------------------------------------------- */

function modeLine(config: TimerConfig): string {
  switch (config.mode) {
    case 'fortime':
      return `For Time · cap ${formatMs(config.forTimeCapSeconds * 1000)}${config.targetRounds ? ` · ${config.targetRounds} rounds` : ''}`;
    case 'amrap':
      return `AMRAP · ${formatMs(config.amrapSeconds * 1000)}`;
    case 'emom':
      return `EMOM · ${intervalLabel(config.emomIntervalSeconds)} × ${config.emomRounds} rounds`;
    case 'tabata':
      return `Tabata · ${config.tabataRounds} × ${config.tabataWorkSeconds}s / ${config.tabataRestSeconds}s`;
  }
}

function stageEyebrow(frame: TimerFrame): string {
  if (frame.phase === 'prep') return 'PREPARAÇÃO';
  if (frame.mode === 'fortime') return 'TEMPO DECORRIDO';
  if (frame.mode === 'amrap') return 'TEMPO RESTANTE';
  if (frame.mode === 'emom') return `ROUND ${frame.roundIndex} DE ${frame.totalRounds}`;
  return frame.phase === 'rest' ? 'DESCANSO' : 'TRABALHO';
}

function stageSubline(session: ActiveSession, frame: TimerFrame): string {
  const c = session.config;
  const rounds = session.splitsMs.length;
  if (frame.phase === 'prep') return 'Respire fundo. O relógio começa no zero.';
  if (c.mode === 'fortime') {
    const remaining = Math.max(0, totalDurationMs(c) - frame.elapsedMs);
    const target = c.targetRounds ? ` · ${rounds}/${c.targetRounds} rounds` : '';
    return `Cap ${formatMs(totalDurationMs(c))} · restam ${formatMs(remaining)}${target}`;
  }
  if (c.mode === 'amrap') return `AMRAP de ${formatMs(totalDurationMs(c))} · ${rounds} ${rounds === 1 ? 'round' : 'rounds'} marcados`;
  if (c.mode === 'emom') return `${intervalLabel(c.emomIntervalSeconds)} · ${formatMs(totalDurationMs(c))} no total`;
  return `${c.tabataWorkSeconds}s de trabalho · ${c.tabataRestSeconds}s de descanso`;
}

function ActiveWorkout({ session }: { session: ActiveSession }) {
  const navigate = useNavigate();
  const now = useNow(80, true);
  const settings = useAppStore((s) => s.settings);
  const pauseActive = useAppStore((s) => s.pauseActive);
  const resumeActive = useAppStore((s) => s.resumeActive);
  const addRound = useAppStore((s) => s.addRound);
  const addExerciseReps = useAppStore((s) => s.addExerciseReps);
  const undoExerciseRep = useAppStore((s) => s.undoExerciseRep);
  const finishActive = useAppStore((s) => s.finishActive);
  const discardActive = useAppStore((s) => s.discardActive);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const openSettings = useUiStore((s) => s.openSettings);
  const exerciseUndoLen = useAppStore((s) => s.exerciseUndo.length);

  const [controlsOpen, setControlsOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [volumeOn, setVolumeOn] = useState(false);
  const [proximityOn, setProximityOn] = useState(false);
  const [nativeAvail, setNativeAvail] = useState<{ volume: boolean | null; proximity: boolean | null }>({ volume: null, proximity: null });
  const native = useMemo(() => isNativeApp(), []);

  const raw = activeMs(session, now);
  const frame = useMemo(() => getFrame(session, now), [session, now]);
  const paused = session.pausedAt != null;
  const inPrep = frame.phase === 'prep';
  const isManual = session.config.mode === 'fortime' || session.config.mode === 'amrap';
  const rounds = session.splitsMs.length;
  const exercises = session.exercises ?? [];
  const isForTime = session.config.mode === 'fortime';
  const hasExercises = isForTime && exercises.length > 0;
  const allExercisesDone = hasExercises && exercises.every((ex: any) => (ex.repsDone ?? 0) >= (ex.targetReps ?? 0));
  const addReps = (id: string, delta: number) => {
    void haptic(10);
    addExerciseReps(id, delta);
  };
  const doUndoRep = () => {
    void haptic(10);
    undoExerciseRep();
  };

  useWakeLock(true);

  // ---------- Ações atuais em refs (para voz, teclado e controles nativos) ----------
  const actionsRef = useRef({
    addRound: () => undefined as void,
    togglePause: () => undefined as void,
    pause: () => undefined as void,
    resume: () => undefined as void,
  });

  const doAddRound = () => {
    if (session.status !== 'active' || paused || raw < 0) return;
    void unlockAudio();
    void haptic(14);
    addRound(Date.now());
  };

  const togglePause = () => {
    const t = Date.now();
    if (paused) {
      void unlockAudio();
      resumeActive(t);
    } else {
      pauseActive(t);
    }
  };

  actionsRef.current = {
    addRound: doAddRound,
    togglePause,
    pause: () => {
      if (!paused) pauseActive(Date.now());
    },
    resume: () => {
      if (paused) resumeActive(Date.now());
    },
  };

  // ---------- Áudio nativo + liberação do AudioContext ----------
  useEffect(() => {
    void unlockAudio();
    void setNativeWorkoutAudio(true);
    return () => {
      void setNativeWorkoutAudio(false);
      stopSpeaking();
    };
  }, []);

  // ---------- Encerramento automático (cap, fim do AMRAP/EMOM/Tabata) ----------
  useEffect(() => {
    const reason = autoFinishReason(session, now);
    if (reason) finishActive(reason, now);
  }, [session, now, finishActive]);

  // ---------- Bipes e voz de contagem (schedule em ms de relógio ativo) ----------
  const schedule = useMemo(() => buildCueSchedule(session.config), [session.config]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const prevRawRef = useRef<number>(raw < 0 ? raw - 1 : -1);

  useEffect(() => {
    if (paused) return;
    const prev = prevRawRef.current;
    if (raw < prev) {
      prevRawRef.current = raw - 1;
      return;
    }
    const cues = cuesBetween(schedule, prev, raw).filter((cue) => cue.sound !== 'finish');
    for (const cue of cues) {
      const s = settingsRef.current;
      if (s.sound) {
        playCueSound(cue.sound);
        void duckMusic(750);
      }
      if (s.spokenCues && cue.speak) speak(cue.speak);
      if (s.haptics) void haptic(cue.vibrate);
    }
    prevRawRef.current = raw;
  }, [raw, paused, schedule]);

  // ---------- Voz (Web Speech API) ----------
  const voiceHandlersRef = useRef({ onRound: () => undefined as void, onPause: () => undefined as void, onResume: () => undefined as void });
  voiceHandlersRef.current = {
    onRound: () => actionsRef.current.addRound(),
    onPause: () => actionsRef.current.pause(),
    onResume: () => actionsRef.current.resume(),
  };
  const voice = useVoiceCommands(voiceEnabled, {
    onRound: () => voiceHandlersRef.current.onRound(),
    onPause: () => voiceHandlersRef.current.onPause(),
    onResume: () => voiceHandlersRef.current.onResume(),
  });

  // ---------- Controles nativos (botões de volume + proximidade) ----------
  const volumeOnRef = useRef(volumeOn);
  const proximityOnRef = useRef(proximityOn);
  volumeOnRef.current = volumeOn;
  proximityOnRef.current = proximityOn;

  useEffect(() => {
    if (!native || (!volumeOn && !proximityOn)) return;
    let cancelled = false;
    let sessionControls: Awaited<ReturnType<typeof startNativeControls>> | null = null;
    void startNativeControls({
      onVolumeUp: () => {
        if (volumeOnRef.current) actionsRef.current.addRound();
      },
      onProximity: () => {
        if (proximityOnRef.current) actionsRef.current.addRound();
      },
    }).then((res) => {
      if (cancelled) {
        void res.stop();
        return;
      }
      sessionControls = res;
      setNativeAvail({ volume: res.volumeAvailable, proximity: res.proximityAvailable });
      if (volumeOn && !res.volumeAvailable) setVolumeOn(false);
      if (proximityOn && !res.proximityAvailable) setProximityOn(false);
    });
    return () => {
      cancelled = true;
      if (sessionControls) void sessionControls.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [native, volumeOn, proximityOn]);

  // ---------- Atalhos de teclado (PC) ----------
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (controlsOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.code === 'Space' || e.key === 'Enter' || e.key === 'ArrowRight') {
        if (target?.closest('button')) return; // não roubar o clique de botões focados
        e.preventDefault();
        if (!e.repeat) actionsRef.current.addRound();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (!e.repeat) actionsRef.current.togglePause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controlsOpen]);

  // ---------- Fim por segurar 2s ----------
  const handleHoldFinish = () => {
    if (session.status !== 'active') return;
    void haptic([60, 40, 180]);
    if (inPrep) {
      discardActive();
      navigate('/');
    } else {
      finishActive('finished', Date.now());
    }
  };

  const ghostDelta = useMemo(() => computeGhostDelta(session, raw), [session, raw]);

  const display =
    frame.phase === 'prep'
      ? String(Math.max(1, Math.ceil(frame.prepRemainingMs / 1000)))
      : formatMs(frame.displayMs);

  const phaseClass = frame.phase === 'prep' ? 'prep' : frame.phase === 'rest' ? 'rest' : 'work';
  const progressPct = frame.phase === 'prep' ? 0 : Math.max(0, Math.min(100, frame.progress * 100));

  const tapLocked = paused || inPrep || !isManual;

  return (
    <div
      className={`workout phase-${phaseClass} mode-${session.config.mode} ${paused ? 'is-paused' : ''}`}
      onPointerDown={() => {
        if (settings.sound) void unlockAudio();
      }}
    >
      <div className="workout-progress" aria-hidden="true">
        <span style={{ width: `${progressPct}%` }} />
      </div>

      <header className="workout-top">
        <div className="workout-id">
          <LogoMark size={30} />
          <div>
            <strong>{session.workoutName}</strong>
            <small>{modeLine(session.config)}</small>
          </div>
        </div>
        <div className="workout-top-actions">
          {hasExercises && (
            <button
              type="button"
              className="w-icon-btn w-checklist-btn"
              onClick={() => setChecklistOpen(true)}
              aria-label="Abrir exercícios do treino"
            >
              <ListChecks size={20} />
            </button>
          )}
          <button type="button" className="w-icon-btn" onClick={togglePause} aria-label={paused ? 'Retomar treino' : 'Pausar treino'}>
            {paused ? <Play size={20} fill="currentColor" /> : <Pause size={20} fill="currentColor" />}
          </button>
          <button type="button" className="w-icon-btn" onClick={() => setControlsOpen(true)} aria-label="Controles do treino">
            <SlidersHorizontal size={20} />
          </button>
        </div>
      </header>

      <div className="workout-body">
        {session.ghost && ghostDelta && (
          <div className={`ghost-bar ghost-${ghostDelta.status}`}>
            <span className="ghost-bar-icon">
              <Ghost size={18} />
            </span>
            <div className="ghost-bar-copy">
              <strong>{ghostDelta.headline}</strong>
              <small>{ghostDelta.detail}</small>
            </div>
            <span className="ghost-bar-tag">FANTASMA</span>
          </div>
        )}

        <div className="workout-grid">
          <section className="stage-card" aria-label="Relógio do treino">
            <span className="stage-eyebrow">
              {paused ? 'TREINO PAUSADO' : stageEyebrow(frame)}
            </span>
            <div className="giant-time">{display}</div>
            <p className="stage-sub">{paused ? 'Respire. O relógio está congelado.' : stageSubline(session, frame)}</p>
            {paused && (
              <span className="paused-chip">
                <Pause size={14} fill="currentColor" /> PAUSADO
              </span>
            )}
          </section>

          {!hasExercises && (
          <section className="action-zone" aria-label="Zona de rounds">
            {isManual ? (
              <button
                type="button"
                className={`tap-zone ${tapLocked ? 'is-locked' : ''}`}
                disabled={tapLocked}
                onClick={doAddRound}
                aria-label={inPrep ? 'Aguardando o início do treino' : 'Somar um round'}
              >
                <span className="tap-eyebrow">{inPrep ? 'PREPARE-SE' : paused ? 'PAUSADO' : 'ZONA DE TOQUE'}</span>
                <span className="tap-title">{inPrep || paused ? (inPrep ? 'O RELÓGIO VAI COMEÇAR' : 'RETOME PARA CONTINUAR') : '+1 ROUND'}</span>
                <span className="tap-count">
                  {inPrep || paused ? (
                    'A contagem de rounds fica disponível durante o treino'
                  ) : (
                    <>
                      <strong>{rounds}</strong>
                      {session.config.mode === 'fortime' && session.config.targetRounds
                        ? ` de ${session.config.targetRounds} rounds`
                        : rounds === 1
                          ? ' round feito'
                          : ' rounds feitos'}
                    </>
                  )}
                </span>
                {!inPrep && !paused && <span className="tap-hint">Toque em qualquer lugar desta área</span>}
                <span className="tap-deco" aria-hidden="true" />
              </button>
            ) : session.config.mode === 'emom' ? (
              <div className="auto-zone">
                <span className="tap-eyebrow">CONTAGEM AUTOMÁTICA</span>
                <span className="auto-main">
                  ROUND <strong>{frame.roundIndex ?? 1}</strong>
                  <small>de {frame.totalRounds}</small>
                </span>
                <RoundTrack total={frame.totalRounds ?? 0} current={frame.roundIndex ?? 1} tone="lime" />
                <span className="tap-hint">O timer conta os rounds sozinho. Foque no movimento.</span>
              </div>
            ) : (
              <div className={`auto-zone auto-tabata ${frame.phase === 'rest' ? 'is-rest' : ''}`}>
                <span className="tap-eyebrow">{frame.phase === 'rest' ? 'DESCANSO' : 'TRABALHO'}</span>
                <span className="auto-main">
                  ROUND <strong>{frame.roundIndex ?? 1}</strong>
                  <small>de {frame.totalRounds}</small>
                </span>
                <RoundTrack total={frame.totalRounds ?? 0} current={frame.roundIndex ?? 1} tone={frame.phase === 'rest' ? 'blue' : 'lime'} />
                <span className="tap-hint">
                  {frame.phase === 'rest' ? 'Recupere o fôlego. O próximo round começa sozinho.' : 'Trabalhe até o bipe. O descanso vem automaticamente.'}
                </span>
              </div>
            )}
          </section>
          )}
        </div>

        {hasExercises && (
          <SetBreaker
            exercises={exercises}
            onAdd={addReps}
            onUndo={doUndoRep}
            canUndo={exerciseUndoLen > 0}
            roundDone={session.exercisesRoundDone ?? 0}
            roundTarget={session.exercisesRoundTarget ?? 1}
            className="workout-inline-checklist"
          />
        )}

        <footer className="workout-foot">
          {paused ? (
            <button type="button" className="btn btn-primary btn-xl btn-block workout-resume" onClick={togglePause}>
              <Play size={20} fill="currentColor" /> Continuar treino
            </button>
          ) : allExercisesDone && !inPrep ? (
            <button type="button" className="btn btn-primary btn-xl btn-block" onClick={() => finishActive('finished', Date.now())}>
              <Check size={20} /> Finalizar treino
            </button>
          ) : (
            <HoldButton
              label={inPrep ? 'Segure para cancelar a preparação' : isManual ? 'Segure para finalizar' : 'Segure para encerrar antes'}
              icon={<span className="hold-dot" aria-hidden="true" />}
              variant="outline"
              durationMs={1200}
              onComplete={handleHoldFinish}
              hint={
                inPrep
                  ? 'Toque acidental não cancela. Só 1,2 segundo pressionando.'
                  : 'Toque acidental não encerra. Só 1,2 segundo pressionando.'
              }
            />
          )}
        </footer>
      </div>

      {hasExercises && (
        <Sheet
          open={checklistOpen}
          onClose={() => setChecklistOpen(false)}
          eyebrow="WODly // EXERCÍCIOS"
          title="Contagem de reps."
          size="md"
        >
          <SetBreaker exercises={exercises} onAdd={addReps} onUndo={doUndoRep} canUndo={exerciseUndoLen > 0} roundDone={session.exercisesRoundDone ?? 0} roundTarget={session.exercisesRoundTarget ?? 1} className="workout-sheet-checklist" />
          <p className="field-note">Use +1/+5/+10/+20 para somar repetições. O botão Desfazer corrige um toque acidental.</p>
        </Sheet>
      )}

      <Sheet
        open={controlsOpen}
        onClose={() => setControlsOpen(false)}
        eyebrow="WODly // CONTROLES"
        title="Mãos suadas? A gente ajuda."
        size="md"
      >
        <div className="controls-summary">
          <span className="pill pill-lime">{modeScoreText(session.config, rounds)}</span>
          <span className="pill pill-dark">{describeConfig(session.config)}</span>
        </div>

        <div className="settings-section">
          <div className="settings-heading">
            <Mic size={16} />
            <h3>Controles alternativos</h3>
          </div>
          <div className="settings-card">
            <Toggle
              checked={voiceEnabled}
              onChange={(v) => setVoiceEnabled(v)}
              disabled={voice.status === 'unsupported'}
              label="Comandos de voz"
              description={
                voice.status === 'unsupported'
                  ? 'Reconhecimento de voz não disponível neste navegador. Use toque ou teclado.'
                  : 'Diga “round”, “feito”, “próximo”, “pausar” ou “continuar”. O microfone fica ativo só durante o treino.'
              }
            />
            {voiceEnabled && (
              <div className={`voice-status voice-${voice.status}`}>
                <span className="voice-dot" />
                {voice.status === 'listening' && <span>Ouvindo… {voice.lastPhrase ? `último comando: “${voice.lastPhrase}”` : 'pode falar normalmente.'}</span>}
                {voice.status === 'denied' && <span>Microfone bloqueado. Libere o acesso nas configurações do navegador e ative de novo.</span>}
                {voice.status === 'error' && <span>Não foi possível iniciar o microfone neste aparelho.</span>}
                {voice.status === 'idle' && <span>Iniciando microfone…</span>}
              </div>
            )}
            <Toggle
              checked={volumeOn}
              onChange={(v) => setVolumeOn(v)}
              disabled={!native || nativeAvail.volume === false}
              label="Botão de volume (+)"
              description={
                native
                  ? nativeAvail.volume === false
                    ? 'Não disponível neste aparelho.'
                    : 'Apertar o volume + soma um round, sem olhar para a tela.'
                  : 'Disponível no app nativo para Android e iPhone. No navegador, use teclado ou voz.'
              }
            />
            <Toggle
              checked={proximityOn}
              onChange={(v) => setProximityOn(v)}
              disabled={!native || nativeAvail.proximity === false}
              label="Sensor de proximidade"
              description={
                native
                  ? nativeAvail.proximity === false
                    ? 'Não disponível neste aparelho.'
                    : 'Aproxime o celular do corpo (ex.: testa) para somar um round.'
                  : 'Disponível no app nativo. No navegador, use teclado ou voz.'
              }
            />
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-heading">
            <ShieldCheck size={16} />
            <h3>Proteções do treino</h3>
          </div>
          <ul className="controls-list">
            <li>
              <strong>Encerrar ou zerar:</strong> só segurando o botão por 2 segundos. Toque acidental não finaliza.
            </li>
            <li>
              <strong>Tela acesa:</strong> o Wake Lock é ativado ao entrar no treino e liberado ao sair.
            </li>
            <li>
              <strong>Música:</strong> os bipes se misturam ao áudio; no app nativo, ele abaixa por menos de 1s e volta — sem pausar seu player.
            </li>
            <li>
              <strong>Tempo real:</strong> o relógio usa horário absoluto. Se o app for para segundo plano, ao voltar o tempo está correto.
            </li>
          </ul>
        </div>

        <div className="settings-section">
          <div className="settings-heading">
            <Keyboard size={16} />
            <h3>Atalhos no PC</h3>
          </div>
          <div className="shortcut-grid">
            <span className="kbd">Espaço</span>
            <span className="kbd">Enter</span>
            <span className="kbd">→</span>
            <span className="shortcut-desc">+1 round (For Time / AMRAP)</span>
            <span className="kbd">P</span>
            <span className="shortcut-desc shortcut-desc-wide">Pausar / continuar</span>
          </div>
        </div>

        <div className="controls-quick">
          <Toggle
            checked={settings.sound}
            onChange={(v) => updateSettings({ sound: v })}
            label="Bipes do timer"
            description="Ligados agora"
          />
          <Toggle
            checked={settings.haptics}
            onChange={(v) => updateSettings({ haptics: v })}
            label="Vibração"
            description="Feedback tátil nos rounds e avisos"
          />
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => {
            setControlsOpen(false);
            openSettings();
          }}
        >
          <Settings2 size={17} /> Abrir todos os ajustes
        </button>

        <div className="controls-footnote">
          <Info size={15} />
          <p>
            O microfone e os sensores só funcionam enquanto esta tela está aberta. Nenhum dado sai do aparelho; voz e sensores
            dependem do suporte do navegador ou do app nativo.
          </p>
        </div>
        <div className="controls-icons" aria-hidden="true">
          <Volume2 size={14} /> <Smartphone size={14} /> <Vibrate size={14} />
        </div>
      </Sheet>
    </div>
  );
}


function SetBreaker({
  exercises,
  onAdd,
  onUndo,
  canUndo,
  roundDone = 0,
  roundTarget = 1,
  className = '',
}: {
  exercises: WorkoutExercise[];
  onAdd: (id: string, delta: number) => void;
  onUndo: () => void;
  canUndo: boolean;
  roundDone?: number;
  roundTarget?: number;
  className?: string;
}) {
  const totalTarget = exercises.reduce((sum, ex) => sum + (ex.targetReps || 0), 0);
  const totalDone = exercises.reduce((sum, ex) => sum + Math.min(ex.repsDone || 0, ex.targetReps || 0), 0);
  const roundComplete = totalTarget > 0 && totalDone >= totalTarget;
  const allDone = roundComplete && roundDone >= roundTarget;
  const activeIndex = exercises.findIndex((ex) => (ex.repsDone || 0) < (ex.targetReps || 0));
  const current = activeIndex >= 0 ? exercises[activeIndex] : exercises[exercises.length - 1];
  const currentDone = Math.min(current?.repsDone || 0, current?.targetReps || 0);
  const currentTarget = current?.targetReps || 0;
  const currentRemaining = Math.max(0, currentTarget - currentDone);
  const currentPct = currentTarget > 0 ? Math.min(100, (currentDone / currentTarget) * 100) : 0;
  const showRounds = roundTarget > 1;
  const displayRound = Math.min(roundTarget, roundDone + (allDone ? 0 : 1));

  return (
    <section className={`set-breaker ${allDone ? 'is-complete' : ''} ${className}`} aria-label="Contador de repetições">
      <header className="set-breaker-head">
        <span className="eyebrow">
          <ListChecks size={14} /> {showRounds ? `Round ${displayRound} de ${roundTarget}` : 'Reps do treino'}
        </span>
        <div className="set-breaker-head-actions">
          <span className="pill pill-dark">{totalDone}/{totalTarget} reps</span>
          <button type="button" className="btn btn-ghost btn-sm undo-rep-btn" onClick={onUndo} disabled={!canUndo} aria-label="Desfazer última soma">
            <RotateCcw size={15} /> Desfazer
          </button>
        </div>
      </header>

      {current && (
        <div className="set-breaker-current">
          <div className="set-breaker-current-top">
            <div className="set-breaker-current-name">
              <span className="eyebrow">Exercício atual</span>
              <strong>{current.name}</strong>
            </div>
            <div className="set-breaker-current-nums">
              <span className="set-breaker-big">{currentDone}</span>
              <span className="set-breaker-of">/ {currentTarget}</span>
            </div>
          </div>
          <div className="set-breaker-bar" role="progressbar" aria-valuenow={currentDone} aria-valuemin={0} aria-valuemax={currentTarget} aria-label={`Progresso de ${current.name}`}>
            <span className="set-breaker-bar-fill" style={{ width: `${currentPct}%` }} />
          </div>
          <div className="set-breaker-meta">
            <span>{currentRemaining > 0 ? `Faltam ${currentRemaining} reps` : 'Meta batida!'}</span>
            <span>{Math.round(currentPct)}%</span>
          </div>
          <div className="set-breaker-adds" aria-label="Somar repetições">
            {[1, 5, 10, 15, 20].map((n) => (
              <button
                key={n}
                type="button"
                className={`rep-add-btn ${n === 1 ? 'rep-add-btn-alt' : ''}`}
                onClick={() => onAdd(current.id, n)}
                disabled={currentRemaining <= 0}
                aria-label={`Somar ${n} repetições`}
              >
                +{n}
              </button>
            ))}
          </div>
        </div>
      )}

      <ul className="set-breaker-list">
        {exercises.map((ex, i) => {
          const done = Math.min(ex.repsDone || 0, ex.targetReps || 0);
          const complete = done >= (ex.targetReps || 0);
          const active = i === activeIndex;
          const pct = ex.targetReps > 0 ? Math.min(100, (done / ex.targetReps) * 100) : 0;
          return (
            <li key={ex.id} className={`set-breaker-item ${complete ? 'is-done' : ''} ${active ? 'is-active' : ''}`}>
              <button
                type="button"
                className="set-breaker-item-main"
                onClick={() => { if (!complete) onAdd(ex.id, 1); }}
                aria-label={`${ex.name}: ${done} de ${ex.targetReps} repetições`}
              >
                <span className="set-breaker-item-check" aria-hidden="true">
                  {complete ? <Check size={14} /> : i + 1}
                </span>
                <span className="set-breaker-item-copy">
                  <strong>{ex.name}</strong>
                  <span className="set-breaker-mini-bar"><span style={{ width: `${pct}%` }} /></span>
                </span>
                <span className="set-breaker-item-nums">
                  <strong>{done}</strong>
                  <small>/{ex.targetReps}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
function RoundTrack({ total, current, tone }: { total: number; current: number; tone: 'lime' | 'blue' }) {
  const count = Math.max(1, Math.min(Math.max(total, 1), 16));
  const currentClamped = Math.max(1, Math.min(Math.max(total, 1), current));
  const scaled = Math.min(count - 1, Math.floor(((currentClamped - 1) / Math.max(total, 1)) * count));
  return (
    <div className={`round-track track-${tone}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`round-pip ${i < scaled ? 'is-done' : i === scaled ? 'is-now' : 'is-todo'}`} />
      ))}
    </div>
  );
}
