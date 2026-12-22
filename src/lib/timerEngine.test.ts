import { describe, expect, it } from 'vitest';
import type { ActiveSession, TimerConfig, TimerPreset } from '../types';
import {
  activeMs,
  addManualRound,
  autoFinishReason,
  buildCueSchedule,
  computeResult,
  createSession,
  cuesBetween,
  finishSession,
  getFrame,
  makeConfig,
  pauseSession,
  resumeSession,
  totalDurationMs,
  wallTimeAtActiveMs,
} from './timerEngine';

function cfg(preset: TimerPreset, prepOverride?: number): TimerConfig {
  return makeConfig(preset, prepOverride);
}

function newSession(config: TimerConfig, now = 0, ghost = false): ActiveSession {
  return createSession({
    id: 's1',
    config,
    workoutName: 'Teste',
    benchmarkId: null,
    ghost: null,
    ghostEnabled: ghost,
    now,
  });
}

/** Sessão já em andamento: criada em `createdAt` sem preparação, com `elapsed` ms de relógio ativo. */
function running(config: TimerConfig, elapsed: number, extra: Partial<ActiveSession> = {}): ActiveSession {
  const created = newSession({ ...config, prepSeconds: 0 }, 1000);
  const base: ActiveSession = { ...created, ...extra };
  const current = resumeIfPaused(base, 1000 + elapsed);
  return current;
}

function resumeIfPaused(session: ActiveSession, now: number): ActiveSession {
  if (session.pausedAt == null) return session;
  // Simula que a pausa ocorreu no instante atual se ainda estiver pausada.
  return { ...session, pausedAt: null, startedAt: session.startedAt + (now - session.pausedAt) };
}

describe('configuração e duração', () => {
  it('aplica padrões por modo e limita a preparação', () => {
    const ft = makeConfig({ mode: 'fortime' });
    expect(ft.forTimeCapSeconds).toBe(720);
    expect(ft.prepSeconds).toBe(10);
    expect(makeConfig({ mode: 'amrap' }, 99).prepSeconds).toBe(60);
  });

  it('respeita overrides do preset', () => {
    const tab = cfg({ mode: 'tabata', tabataRounds: 10, tabataWorkSeconds: 30, tabataRestSeconds: 15, prepSeconds: 5 });
    expect(tab.tabataRounds).toBe(10);
    expect(tab.tabataWorkSeconds).toBe(30);
    expect(tab.tabataRestSeconds).toBe(15);
    expect(tab.prepSeconds).toBe(5);
    expect(totalDurationMs(tab)).toBe(10 * 45 * 1000);
  });

  it('calcula a duração total por modo', () => {
    expect(totalDurationMs(cfg({ mode: 'fortime', forTimeCapSeconds: 720 }))).toBe(720000);
    expect(totalDurationMs(cfg({ mode: 'amrap', amrapSeconds: 600 }))).toBe(600000);
    expect(totalDurationMs(cfg({ mode: 'emom', emomIntervalSeconds: 90, emomRounds: 10 }))).toBe(900000);
    // Tabata inclui o descanso final no total.
    expect(totalDurationMs(cfg({ mode: 'tabata', tabataRounds: 8, tabataWorkSeconds: 20, tabataRestSeconds: 10 }))).toBe(240000);
  });
});

describe('relógio ativo, preparação, pausa e retomada', () => {
  it('começa negativo durante a preparação e zera no início', () => {
    const s = newSession(cfg({ mode: 'fortime' }, 10), 5000);
    expect(s.startedAt).toBe(15000);
    expect(activeMs(s, 5000)).toBe(-10000);
    expect(activeMs(s, 12000)).toBe(-3000);
    expect(activeMs(s, 15000)).toBe(0);
    expect(activeMs(s, 21000)).toBe(6000);
  });

  it('exclui o tempo pausado', () => {
    let s = newSession(cfg({ mode: 'fortime' }, 0), 0);
    expect(activeMs(s, 1000)).toBe(1000);
    s = pauseSession(s, 2000);
    expect(activeMs(s, 5000)).toBe(2000);
    expect(activeMs(s, 9000)).toBe(2000);
    s = resumeSession(s, 5000);
    expect(s.pausedAt).toBeNull();
    expect(s.pausedTotalMs).toBe(3000);
    expect(activeMs(s, 6000)).toBe(3000);
    // Pausar duas vezes é idempotente.
    expect(pauseSession(s, 7000).pausedAt).toBe(7000);
    expect(resumeSession({ ...s, pausedAt: null }, 7000).pausedTotalMs).toBe(3000);
  });

  it('pausar durante a preparação mantém a contagem restante', () => {
    let s = newSession(cfg({ mode: 'amrap' }, 10), 0); // startedAt = 10000
    s = pauseSession(s, 4000); // 6s de preparação decorridos, 4s restantes
    s = resumeSession(s, 9000); // pausa de 5s
    expect(s.pausedTotalMs).toBe(5000);
    expect(activeMs(s, 9000)).toBe(-6000); // retoma com 6s restantes? não: startedAt 10000 + 5000 = 15000
  });

  it('wallTimeAtActiveMs aponta o instante de parede de um tempo ativo', () => {
    const s = newSession(cfg({ mode: 'fortime' }, 10), 5000);
    expect(wallTimeAtActiveMs(s, 0)).toBe(15000);
    expect(wallTimeAtActiveMs(s, 65000)).toBe(80000);
    const paused = { ...s, pausedTotalMs: 4000 };
    expect(wallTimeAtActiveMs(paused, 1000)).toBe(20000);
  });
});

describe('For Time', () => {
  const base = cfg({ mode: 'fortime', forTimeCapSeconds: 720, prepSeconds: 10 });

  it('ignora toques durante a preparação', () => {
    const s = newSession(base, 0);
    expect(addManualRound(s, 5000)).toBeNull();
    expect(addManualRound(s, 9999)).toBeNull();
  });

  it('sem alvo: toques viram splits e encerramento manual é tempo decorrido', () => {
    const s0 = newSession(cfg({ mode: 'fortime', forTimeCapSeconds: 720, prepSeconds: 0 }), 0);
    const r1 = addManualRound(s0, 30000);
    expect(r1).toEqual({ splitsMs: [30000], reachedTarget: false, splitAtMs: 30000 });
    const s1 = { ...s0, splitsMs: r1!.splitsMs };
    const r2 = addManualRound(s1, 52000)!;
    expect(r2.splitsMs).toEqual([30000, 52000]);
    expect(r2.reachedTarget).toBe(false);

    const done = finishSession({ ...s1, splitsMs: r2.splitsMs }, 'finished', 70000);
    const res = computeResult(done, 70000);
    expect(res).toEqual({ scoreType: 'time', resultTimeMs: 70000, elapsedMs: 70000, rounds: 2, dnf: false });
  });

  it('com alvo: encerra ao atingir os rounds e usa o tempo do último split', () => {
    const conf = cfg({ mode: 'fortime', forTimeCapSeconds: 720, targetRounds: 3, prepSeconds: 0 });
    const s0 = newSession(conf, 0);
    const rounds = [15000, 35000, 60000];
    let s = s0;
    rounds.forEach((at, i) => {
      const out = addManualRound(s, at)!;
      s = { ...s, splitsMs: out.splitsMs };
      expect(out.reachedTarget).toBe(i === 2);
    });
    const done = finishSession(s, 'target', 60010);
    expect(done.status).toBe('completed');
    expect(done.completedAt).toBe(60010);
    const res = computeResult(done, 99999);
    expect(res).toEqual({ scoreType: 'time', resultTimeMs: 60000, elapsedMs: 60000, rounds: 3, dnf: false });
  });

  it('com alvo: finalizar antes vira DNF com rounds + reps', () => {
    const conf = cfg({ mode: 'fortime', forTimeCapSeconds: 720, targetRounds: 3, prepSeconds: 0 });
    let s = newSession(conf, 0);
    s = { ...s, splitsMs: addManualRound(s, 20000)!.splitsMs };
    const done = finishSession(s, 'finished', 45000);
    const res = computeResult(done, 45000);
    expect(done.completedAt).toBe(45000);
    expect(res).toEqual({ scoreType: 'rounds_reps', resultTimeMs: 45000, elapsedMs: 45000, rounds: 1, dnf: true });
  });

  it('estouro do time cap encerra automaticamente e congela o tempo no cap', () => {
    const conf = cfg({ mode: 'fortime', forTimeCapSeconds: 60, prepSeconds: 0 });
    const s = newSession(conf, 1000); // startedAt 1000
    expect(autoFinishReason(s, 60999)).toBeNull();
    expect(autoFinishReason(s, 61000)).toBe('time_cap');
    // Mesmo que o app só perceba 5s depois, o resultado congela em 01:00.
    const done = finishSession(s, 'time_cap', 66000);
    expect(done.completedAt).toBe(61000);
    const res = computeResult(done, 66000);
    expect(res).toEqual({ scoreType: 'time', resultTimeMs: 60000, elapsedMs: 60000, rounds: 0, dnf: false });
  });

  it('com alvo não atingido, o cap também vira DNF', () => {
    const conf = cfg({ mode: 'fortime', forTimeCapSeconds: 60, targetRounds: 3, prepSeconds: 0 });
    let s = newSession(conf, 0);
    s = { ...s, splitsMs: addManualRound(s, 25000)!.splitsMs };
    const done = finishSession(s, 'time_cap', 70000);
    expect(done.completedAt).toBe(60000);
    const res = computeResult(done, 70000);
    expect(res).toEqual({ scoreType: 'rounds_reps', resultTimeMs: 60000, elapsedMs: 60000, rounds: 1, dnf: true });
  });

  it('ignora toques com a sessão pausada ou já concluída', () => {
    const s = newSession(cfg({ mode: 'fortime', prepSeconds: 0 }), 0);
    const paused = pauseSession(s, 5000);
    expect(addManualRound(paused, 8000)).toBeNull();
    const done = finishSession(s, 'finished', 5000);
    expect(addManualRound(done, 9000)).toBeNull();
    expect(finishSession(done, 'finished', 12000)).toBe(done);
  });
});

describe('AMRAP', () => {
  const conf = cfg({ mode: 'amrap', amrapSeconds: 60, prepSeconds: 0 });

  it('conta rounds por toque e encerra no tempo', () => {
    const s = newSession(conf, 0);
    let splits: number[] = [];
    for (const at of [12000, 25000, 41000, 58000]) {
      splits = addManualRound({ ...s, splitsMs: splits }, at)!.splitsMs;
    }
    expect(splits).toEqual([12000, 25000, 41000, 58000]);
    expect(autoFinishReason({ ...s, splitsMs: splits }, 59000)).toBeNull();
    expect(autoFinishReason({ ...s, splitsMs: splits }, 60000)).toBe('time_cap');
    const done = finishSession({ ...s, splitsMs: splits }, 'time_cap', 60500);
    expect(done.completedAt).toBe(60000);
    const res = computeResult(done, 60500);
    expect(res).toEqual({ scoreType: 'rounds_reps', resultTimeMs: null, elapsedMs: 60000, rounds: 4, dnf: false });
  });

  it('não conta rounds antes do início', () => {
    const s = newSession(cfg({ mode: 'amrap', amrapSeconds: 60, prepSeconds: 10 }), 0);
    expect(addManualRound(s, 8000)).toBeNull();
    expect(addManualRound(s, 11000)).toEqual({ splitsMs: [1000], reachedTarget: false, splitAtMs: 1000 });
  });
});

describe('EMOM', () => {
  const conf = cfg({ mode: 'emom', emomIntervalSeconds: 60, emomRounds: 3, prepSeconds: 0 });

  it('conta rounds automaticamente pelo intervalo', () => {
    const s = newSession(conf, 0);
    expect(autoFinishReason(s, 179999)).toBeNull();
    expect(autoFinishReason(s, 180000)).toBe('auto');
    const done = finishSession(s, 'auto', 180400);
    expect(done.completedAt).toBe(180000);

    expect(computeResult({ ...s, status: 'completed', completedAt: 60000 }, 60000).rounds).toBe(1);
    expect(computeResult({ ...s, status: 'completed', completedAt: 119999 }, 119999).rounds).toBe(1);
    expect(computeResult({ ...s, status: 'completed', completedAt: 120000 }, 120000).rounds).toBe(2);
    expect(computeResult(done, 180400)).toEqual({
      scoreType: 'rounds_reps',
      resultTimeMs: null,
      elapsedMs: 180000,
      rounds: 3,
      dnf: false,
    });
  });

  it('suporta intervalos diferentes de 60s (E90s / E2MOM)', () => {
    const e90 = newSession(cfg({ mode: 'emom', emomIntervalSeconds: 90, emomRounds: 4, prepSeconds: 0 }), 0);
    expect(autoFinishReason(e90, 359999)).toBeNull();
    expect(autoFinishReason(e90, 360000)).toBe('auto');
    expect(computeResult({ ...e90, status: 'completed', completedAt: 270000 }, 270000).rounds).toBe(3);
    expect(totalDurationMs(e90.config)).toBe(360000);
  });

  it('não usa toques manuais', () => {
    const s = newSession(conf, 0);
    // A função aceita, mas a UI não oferece toque em EMOM; o resultado ignora splits.
    const out = addManualRound(s, 10000)!;
    expect(out.splitsMs).toEqual([10000]);
    const res = computeResult({ ...s, splitsMs: out.splitsMs, status: 'completed', completedAt: 60000 }, 60000);
    expect(res.rounds).toBe(1);
  });
});

describe('Tabata', () => {
  const conf = cfg({ mode: 'tabata', tabataRounds: 2, tabataWorkSeconds: 20, tabataRestSeconds: 10, prepSeconds: 0 });

  it('inclui o descanso final e encerra sozinho', () => {
    const s = newSession(conf, 0);
    expect(totalDurationMs(conf)).toBe(60000);
    expect(autoFinishReason(s, 59999)).toBeNull();
    expect(autoFinishReason(s, 60000)).toBe('auto');
    const done = finishSession(s, 'auto', 60000);
    expect(done.completedAt).toBe(60000);
    expect(computeResult(done, 60000)).toEqual({
      scoreType: 'rounds_reps',
      resultTimeMs: null,
      elapsedMs: 60000,
      rounds: 2,
      dnf: false,
    });
  });

  it('conta um round ao concluir o bloco de trabalho', () => {
    const s = newSession(conf, 0);
    const at = (ms: number) => computeResult({ ...s, status: 'completed', completedAt: ms }, ms).rounds;
    expect(at(0)).toBe(0);
    expect(at(19999)).toBe(0);
    expect(at(20000)).toBe(1);
    expect(at(29999)).toBe(1);
    expect(at(30000)).toBe(1);
    expect(at(49999)).toBe(1);
    expect(at(50000)).toBe(2);
    expect(at(60000)).toBe(2);
  });

  it('suporta descanso 0 sem rounds fantasma', () => {
    const zeroRest = cfg({ mode: 'tabata', tabataRounds: 3, tabataWorkSeconds: 20, tabataRestSeconds: 0, prepSeconds: 0 });
    const s = newSession(zeroRest, 0);
    expect(totalDurationMs(zeroRest)).toBe(60000);
    expect(autoFinishReason(s, 60000)).toBe('auto');
    const at = (ms: number) => computeResult({ ...s, status: 'completed', completedAt: ms }, ms).rounds;
    expect(at(19999)).toBe(0);
    expect(at(20000)).toBe(1);
    expect(at(39999)).toBe(1);
    expect(at(40000)).toBe(2);
    expect(at(59999)).toBe(2);
    expect(at(60000)).toBe(3);
  });
});

describe('getFrame', () => {
  it('traduz a preparação', () => {
    const s = newSession(cfg({ mode: 'fortime', forTimeCapSeconds: 120, prepSeconds: 10 }), 0);
    const f = getFrame(s, 7500);
    expect(f.phase).toBe('prep');
    expect(f.prepRemainingMs).toBe(2500);
    expect(f.displayMs).toBe(2500);
    expect(f.displayDirection).toBe('down');
    expect(f.isFinished).toBe(false);
    expect(getFrame(s, 10000).phase).toBe('work');
  });

  it('For Time: contagem crescente e progresso', () => {
    const s = running(cfg({ mode: 'fortime', forTimeCapSeconds: 120, prepSeconds: 0 }), 30000);
    const f = getFrame(s, 31000);
    expect(f).toMatchObject({ phase: 'work', mode: 'fortime', displayMs: 30000, elapsedMs: 30000, totalMs: 120000, displayDirection: 'up', isFinished: false });
    expect(f.progress).toBeCloseTo(0.25);
    const f2 = getFrame(s, 131000);
    expect(f2.phase).toBe('done');
    expect(f2.isFinished).toBe(true);
    expect(f2.displayMs).toBe(120000);
  });

  it('AMRAP: contagem regressiva', () => {
    const s = running(cfg({ mode: 'amrap', amrapSeconds: 300, prepSeconds: 0 }), 120000);
    const f = getFrame(s, 121000);
    expect(f).toMatchObject({ phase: 'work', mode: 'amrap', displayMs: 180000, elapsedMs: 120000, displayDirection: 'down' });
    expect(f.progress).toBeCloseTo(0.4);
  });

  it('EMOM: round atual e tempo restante do intervalo', () => {
    const s = newSession(cfg({ mode: 'emom', emomIntervalSeconds: 60, emomRounds: 3, prepSeconds: 0 }), 0);
    const f0 = getFrame(s, 1000);
    expect(f0).toMatchObject({ phase: 'work', roundIndex: 1, totalRounds: 3, displayMs: 59000 });
    const f1 = getFrame(s, 61000);
    expect(f1).toMatchObject({ roundIndex: 2, displayMs: 59000 });
    const f2 = getFrame(s, 120000);
    expect(f2).toMatchObject({ roundIndex: 3, displayMs: 60000 });
    const fEnd = getFrame(s, 181000);
    expect(fEnd.isFinished).toBe(true);
    expect(fEnd.phase).toBe('done');
  });

  it('Tabata: alterna trabalho e descanso, rounds e fim', () => {
    const conf = cfg({ mode: 'tabata', tabataRounds: 2, tabataWorkSeconds: 20, tabataRestSeconds: 10, prepSeconds: 0 });
    const s = newSession(conf, 0);
    expect(getFrame(s, 1000)).toMatchObject({ phase: 'work', roundIndex: 1, totalRounds: 2, displayMs: 19000 });
    expect(getFrame(s, 19000)).toMatchObject({ phase: 'work', roundIndex: 1, displayMs: 1000 });
    expect(getFrame(s, 21000)).toMatchObject({ phase: 'rest', roundIndex: 1, displayMs: 9000 });
    expect(getFrame(s, 29000)).toMatchObject({ phase: 'rest', roundIndex: 1, displayMs: 1000 });
    expect(getFrame(s, 31000)).toMatchObject({ phase: 'work', roundIndex: 2, displayMs: 19000 });
    expect(getFrame(s, 51000)).toMatchObject({ phase: 'rest', roundIndex: 2, displayMs: 9000 });
    expect(getFrame(s, 61000)).toMatchObject({ phase: 'done', roundIndex: 2, totalRounds: 2, displayMs: 0, isFinished: true });
  });

  it('congela no instante exato após encerramento automático', () => {
    const conf = cfg({ mode: 'amrap', amrapSeconds: 60, prepSeconds: 0 });
    const s = finishSession(newSession(conf, 0), 'time_cap', 65000);
    const f = getFrame(s, 999999);
    expect(f.elapsedMs).toBe(60000);
    expect(f.displayMs).toBe(0);
    expect(f.phase).toBe('done');
  });

  it('respeita pausa: o frame fica parado', () => {
    let s = newSession(cfg({ mode: 'fortime', prepSeconds: 0 }), 1000);
    s = pauseSession(s, 6000);
    expect(activeMs(s, 6000)).toBe(5000);
    expect(activeMs(s, 20000)).toBe(5000);
    s = resumeSession(s, 20000);
    s = addRoundAndContinue(s, 21000);
    expect(activeMs(s, 21000)).toBe(6000);
  });
});

function addRoundAndContinue(session: ActiveSession, now: number): ActiveSession {
  const out = addManualRound(session, now)!;
  return { ...session, splitsMs: out.splitsMs };
}

describe('agenda de bipes e voz', () => {
  it('preparação: bipes em -3s, -2s, -1s e "vai" em 0', () => {
    const sched = buildCueSchedule(cfg({ mode: 'fortime', prepSeconds: 5 }));
    expect(sched.filter((e) => e.atMs <= 0).map((e) => [e.atMs, e.sound, e.speak])).toEqual([
      [-3000, 'tick', '3'],
      [-2000, 'tick', '2'],
      [-1000, 'tick', '1'],
      [0, 'go', 'Vai!'],
    ]);
  });

  it('preparação curta (2s) só agenda os segundos existentes', () => {
    const sched = buildCueSchedule(cfg({ mode: 'amrap', amrapSeconds: 60, prepSeconds: 2 }));
    expect(sched.filter((e) => e.atMs <= 0).map((e) => e.atMs)).toEqual([-2000, -1000, 0]);
  });

  it('sem preparação não agenda bipes negativos', () => {
    const sched = buildCueSchedule(cfg({ mode: 'fortime', prepSeconds: 0 }));
    expect(sched.every((e) => e.atMs >= 0)).toBe(true);
    expect(sched[0]).toMatchObject({ atMs: 0, sound: 'go' });
  });

  it('For Time / AMRAP: 3-2-1 antes do fim e bipe final no cap', () => {
    const sched = buildCueSchedule(cfg({ mode: 'fortime', forTimeCapSeconds: 60, prepSeconds: 0 }));
    expect(sched.filter((e) => e.atMs > 0).map((e) => [e.atMs, e.sound])).toEqual([
      [57000, 'tick'],
      [58000, 'tick'],
      [59000, 'tick'],
      [60000, 'finish'],
    ]);
  });

  it('EMOM: round a cada intervalo, 3-2-1 antes de cada virada e finish no último', () => {
    const sched = buildCueSchedule(cfg({ mode: 'emom', emomIntervalSeconds: 60, emomRounds: 3, prepSeconds: 0 }));
    const boundary = sched.filter((e) => [60000, 120000, 180000].includes(e.atMs)).map((e) => [e.atMs, e.sound, e.speak]);
    expect(boundary).toEqual([
      [60000, 'round', 'Round 2'],
      [120000, 'round', 'Round 3'],
      [180000, 'finish', 'Tempo!'],
    ]);
    // 3 avisos antes de cada virada
    for (const end of [60000, 120000, 180000]) {
      const warns = sched.filter((e) => e.sound === 'tick' && e.atMs >= end - 3000 && e.atMs < end);
      expect(warns.map((e) => e.atMs)).toEqual([end - 3000, end - 2000, end - 1000]);
    }
    // Ordenado e sem chaves duplicadas
    expect(sched.map((e) => e.atMs)).toEqual([...sched.map((e) => e.atMs)].sort((a, b) => a - b));
    expect(new Set(sched.map((e) => e.key)).size).toBe(sched.length);
  });

  it('Tabata: início, descanso, novo trabalho, descanso final e finish', () => {
    const sched = buildCueSchedule(cfg({ mode: 'tabata', tabataRounds: 2, tabataWorkSeconds: 20, tabataRestSeconds: 10, prepSeconds: 0 }));
    const nonTick = sched.filter((e) => e.sound !== 'tick').map((e) => [e.atMs, e.sound, e.speak]);
    expect(nonTick).toEqual([
      [0, 'go', 'Trabalho'],
      [20000, 'rest', 'Descanso'],
      [30000, 'go', 'Round 2'],
      [50000, 'rest', 'Descanso'],
      [60000, 'finish', 'Tempo!'],
    ]);
    // Sem ticks duplicados no mesmo instante
    const tickTimes = sched.filter((e) => e.sound === 'tick').map((e) => e.atMs);
    expect(new Set(tickTimes).size).toBe(tickTimes.length);
  });

  it('Tabata com descanso 0 não agenda "Descanso" nem bipes duplicados', () => {
    const sched = buildCueSchedule(cfg({ mode: 'tabata', tabataRounds: 3, tabataWorkSeconds: 20, tabataRestSeconds: 0, prepSeconds: 0 }));
    expect(sched.some((e) => e.sound === 'rest')).toBe(false);
    expect(sched.filter((e) => e.sound !== 'tick').map((e) => [e.atMs, e.sound])).toEqual([
      [0, 'go'],
      [20000, 'round'],
      [40000, 'round'],
      [60000, 'finish'],
    ]);
    const times = sched.map((e) => e.atMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('cuesBetween entrega apenas eventos cruzados e evita rajada após salto grande', () => {
    const sched = buildCueSchedule(cfg({ mode: 'fortime', forTimeCapSeconds: 60, prepSeconds: 10 }));
    const tick = cuesBetween(sched, -3100, -2500);
    expect(tick.map((e) => [e.atMs, e.sound])).toEqual([[-3000, 'tick']]);
    // Intervalo normal de tick (80ms) não cruza nada
    expect(cuesBetween(sched, 990, 1070)).toEqual([]);
    // Ao voltar de segundo plano e cruzar 4 eventos, só o mais recente toca
    const jump = cuesBetween(sched, 56900, 60010);
    expect(jump.map((e) => [e.atMs, e.sound])).toEqual([[60000, 'finish']]);
    // Limite inferior é exclusivo e superior inclusivo
    expect(cuesBetween(sched, 57000, 58000).map((e) => e.atMs)).toEqual([58000]);
    expect(cuesBetween(sched, 58000, 58000)).toEqual([]);
    expect(cuesBetween(sched, 60000, 50000)).toEqual([]);
  });
});
