import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type {
  ActiveSession,
  CompletionReason,
  DiaryRecord,
  ExerciseDraft,
  GhostSnapshot,
  PrRecord,
  SessionDraftMeta,
  Settings,
  TimerConfig,
  TimerMode,
  Unit,
  WodTag,
  WorkoutExercise,
} from '../types';
import {
  addManualRound,
  computeResult,
  createSession,
  findBestGhost,
  finishSession,
  pauseSession,
  resumeSession,
  sourceToGhost,
} from '../lib/timerEngine';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  sound: true,
  spokenCues: false,
  haptics: true,
  unit: 'kg',
  bar: 'male',
  plateUnit: 'kg',
  lastBackupAt: null,
  backupReminderDays: 7,
};

function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Limpa e limita exercícios opcionais antes de iniciar o treino. */
export function normalizeExercises(drafts: ExerciseDraft[] | undefined): WorkoutExercise[] {
  if (!drafts) return [];
  const clean: WorkoutExercise[] = [];
  for (const draft of drafts) {
    const name = (draft.name ?? '').trim().slice(0, 48);
    if (!name) continue;
    const targetReps = Math.max(1, Math.min(9999, Math.round(Number((draft as any).targetReps) || 0)));
    if (!targetReps) continue;
    clean.push({ id: uid(), name, targetReps, repsDone: 0 });
    if (clean.length >= 24) break;
  }
  return clean;
}

/** Normaliza exercícios legados (quantity/rounds/done) para o formato de repetições. */
export function normalizeLegacyExercises(exercises: WorkoutExercise[] | undefined): WorkoutExercise[] {
  if (!exercises) return [];
  return exercises.map((ex: any) => {
    if (typeof ex.targetReps === 'number') {
      return {
        id: String(ex.id ?? uid()),
        name: String(ex.name ?? '').trim() || 'Exercício',
        targetReps: Math.max(1, Math.round(ex.targetReps) || 1),
        repsDone: Math.max(0, Math.round(ex.repsDone) || 0),
      } as WorkoutExercise;
    }
    // legado: rounds/done
    const rounds = Math.max(1, Math.round(Number(ex.rounds) || 1));
    const done = Math.max(0, Math.round(Number(ex.done) || 0));
    const qty = String(ex.quantity ?? '').trim();
    const qtyNum = parseInt(qty, 10);
    const targetReps = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum * rounds : rounds;
    const repsDone = Number.isFinite(qtyNum) && qtyNum > 0 ? Math.min(targetReps, done * qtyNum) : Math.min(targetReps, done);
    return { id: String(ex.id ?? uid()), name: String(ex.name ?? 'Exercício'), targetReps, repsDone } as WorkoutExercise;
  });
}

export interface StartWorkoutInput {
  config: TimerConfig;
  workoutName: string;
  benchmarkId: string | null;
  ghostEnabled: boolean;
  /** Checklist opcional de exercícios/quantidades/rounds. */
  exercises?: ExerciseDraft[];
  /** Quantos rounds do WOD o checklist deve repetir (For Time). */
  exercisesRoundTarget?: number;
}

export interface SaveWorkoutInput extends SessionDraftMeta {
  id?: string;
}

export interface AddPrInput {
  liftId: PrRecord['liftId'];
  repMax: PrRecord['repMax'];
  weight: number;
  unit: Unit;
  date: string;
  notes?: string;
}

interface PersistedData {
  records: DiaryRecord[];
  prs: PrRecord[];
  settings: Settings;
  activeSession: ActiveSession | null;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  app: 'wodly';
  data: PersistedData;
}

interface AppActions {
  startWorkout: (input: StartWorkoutInput) => void;
  pauseActive: (now?: number) => void;
  resumeActive: (now?: number) => void;
  addRound: (now?: number) => void;
  /** Soma repetições em um exercício (For Time). */
  addExerciseReps: (id: string, delta: number) => void;
  /** Desfaz a última soma de repetições. */
  undoExerciseRep: () => void;
  /** Zera as repetições de um exercício. */
  resetExercise: (id: string) => void;
  finishActive: (reason?: CompletionReason, now?: number) => void;
  saveActive: (input: SaveWorkoutInput) => DiaryRecord | null;
  /** Limpa a sessão ativa somente se ainda for a sessão salva (chamado ao sair do resumo). */
  clearSession: (id: string) => void;
  discardActive: () => void;
  addPr: (input: AddPrInput) => PrRecord;
  deletePr: (id: string) => void;
  deleteRecord: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  exportBackup: () => BackupPayload;
  importBackup: (payload: unknown) => { ok: true } | { ok: false; error: string };
  markBackupDone: () => void;
  resetAll: () => void;
}

type ExerciseUndo = { id: string; delta: number };

export type AppStore = PersistedData & AppActions & { exerciseUndo: ExerciseUndo[] };

/** Fantasma disponível para um conjunto de configuração + WOD. */
export function ghostPreview(
  records: DiaryRecord[],
  input: { mode: TimerMode; benchmarkId: string | null; workoutName: string; config: TimerConfig },
): GhostSnapshot | null {
  if (input.mode !== 'fortime' && input.mode !== 'amrap') return null;
  const best = findBestGhost(records, input);
  return best ? sourceToGhost(best) : null;
}

export const useAppStore = create<AppStore>()(
  persist(
    (set, get) => ({
      records: [],
      prs: [],
      settings: { ...DEFAULT_SETTINGS },
      activeSession: null,
      exerciseUndo: [] as ExerciseUndo[],

      startWorkout: (input) => {
        const now = Date.now();
        const { records } = get();
        const best = input.ghostEnabled
          ? ghostPreview(records, {
              mode: input.config.mode,
              benchmarkId: input.benchmarkId,
              workoutName: input.workoutName,
              config: input.config,
            })
          : null;
        const session = createSession({
          id: uid(),
          config: input.config,
          workoutName: input.workoutName.trim() || 'Treino livre',
          benchmarkId: input.benchmarkId,
          ghost: best,
          ghostEnabled: input.ghostEnabled && best != null,
          exercises: normalizeExercises(input.exercises),
          exercisesRoundTarget: Math.max(1, Math.round(input.exercisesRoundTarget || 1)),
          exercisesRoundDone: 0,
          now,
        });
        set({ activeSession: session, exerciseUndo: [] } as any);
      },

      pauseActive: (now = Date.now()) => {
        const session = get().activeSession;
        if (!session || session.status !== 'active') return;
        set({ activeSession: pauseSession(session, now) });
      },

      resumeActive: (now = Date.now()) => {
        const session = get().activeSession;
        if (!session || session.status !== 'active' || session.pausedAt == null) return;
        set({ activeSession: resumeSession(session, now) });
      },

      addRound: (now = Date.now()) => {
        const session = get().activeSession;
        if (!session || session.status !== 'active') return;
        const outcome = addManualRound(session, now);
        if (!outcome) return;
        let next: ActiveSession = { ...session, splitsMs: outcome.splitsMs };
        if (outcome.reachedTarget) {
          next = finishSession(next, 'target', now);
        }
        set({ activeSession: next });
      },

      addExerciseReps: (id, delta) => {
        const session = get().activeSession;
        if (!session || session.status !== 'active') return;
        const list = normalizeLegacyExercises(session.exercises ?? []);
        const idx = list.findIndex((ex) => ex.id === id);
        if (idx < 0) return;
        const ex = list[idx];
        const remaining = Math.max(0, ex.targetReps - ex.repsDone);
        const applied = Math.max(0, Math.min(delta, remaining));
        if (applied === 0) return;
        let next = list.map((e) => (e.id === id ? { ...e, repsDone: e.repsDone + applied } : e));
        const undo = [...((get() as any).exerciseUndo as ExerciseUndo[]), { id, delta: applied }].slice(-50);

        // Se completou todos os exercícios do round atual, avança round do WOD (resetando reps) ou marca tudo concluído.
        const allDone = next.length > 0 && next.every((e) => e.repsDone >= e.targetReps);
        let nextSession: ActiveSession = { ...session, exercises: next };
        let nextUndo: ExerciseUndo[] = undo;
        if (allDone) {
          const roundTarget = Math.max(1, session.exercisesRoundTarget ?? 1);
          const roundDone = Math.max(0, session.exercisesRoundDone ?? 0);
          const completedRound = roundDone + 1;
          const now = Date.now();
          // Registra split do round do WOD (sem disparar auto-finish por targetRounds do timer).
          const elapsed = Math.max(0, now - session.startedAt - session.pausedTotalMs);
          const split = session.splitsMs.length === 0 ? elapsed : Math.max(0, elapsed - session.splitsMs.reduce((a,b)=>a+b,0));
          const splits = [...session.splitsMs, split];
          if (completedRound < roundTarget) {
            // Mais rounds pela frente: reseta reps para o próximo round.
            next = next.map((e) => ({ ...e, repsDone: 0 }));
            nextSession = { ...session, exercises: next, exercisesRoundDone: completedRound, splitsMs: splits };
            nextUndo = []; // novo round: limpa undo do round anterior
          } else {
            // Último round concluído: mantém reps completas.
            nextSession = { ...session, exercises: next, exercisesRoundDone: completedRound, splitsMs: splits };
          }
        }
        set({ activeSession: nextSession, exerciseUndo: nextUndo } as any);
      },

      undoExerciseRep: () => {
        const session = get().activeSession;
        if (!session || session.status !== 'active') return;
        const undo = [...((get() as any).exerciseUndo as ExerciseUndo[])];
        const last = undo.pop();
        if (!last) return;
        const list = normalizeLegacyExercises(session.exercises ?? []);
        const next = list.map((e) => (e.id === last.id ? { ...e, repsDone: Math.max(0, e.repsDone - last.delta) } : e));
        set({ activeSession: { ...session, exercises: next }, exerciseUndo: undo } as any);
      },

      resetExercise: (id) => {
        const session = get().activeSession;
        if (!session || session.status !== 'active') return;
        const list = normalizeLegacyExercises(session.exercises ?? []);
        if (!list.some((ex) => ex.id === id && ex.repsDone > 0)) return;
        set({
          activeSession: {
            ...session,
            exercises: list.map((ex) => (ex.id === id ? { ...ex, repsDone: 0 } : ex)),
          },
          exerciseUndo: [] as ExerciseUndo[],
        } as any);
      },

      finishActive: (reason, now = Date.now()) => {
        const session = get().activeSession;
        if (!session || session.status !== 'active') return;
        // Não permite encerrar manualmente com o cronômetro pausado (evita resultado distorcido).
        if (session.pausedAt != null) return;
        const resolved: CompletionReason = reason ?? (session.config.mode === 'fortime' ? 'finished' : 'finished');
        set({ activeSession: finishSession(session, resolved, now) });
      },

      saveActive: (input) => {
        const session = get().activeSession;
        if (!session || session.status !== 'completed') return null;
        const now = Date.now();
        const result = computeResult(session, now);
        const extraReps = session.config.mode === 'amrap' ? Math.max(0, Math.min(999, Math.round(input.extraReps || 0))) : 0;
        const tag: WodTag = input.tag;
        const record: DiaryRecord = {
          id: input.id ?? session.id,
          benchmarkId: session.benchmarkId,
          workoutName: session.workoutName,
          mode: session.config.mode,
          config: session.config,
          tag,
          notes: input.notes.trim(),
          completedAt: session.completedAt ?? now,
          elapsedMs: result.elapsedMs,
          scoreType: result.scoreType,
          resultTimeMs: result.resultTimeMs,
          rounds: result.rounds,
          extraReps,
          splitsMs: session.splitsMs,
          ghost: session.ghost,
          dnf: result.dnf,
          exercises: (session.exercises ?? []).map((ex) => ({ ...ex })),
        };
        // Mantém activeSession até a navegação para o diário terminar (clearSession no unmount do resumo).
        // Limpar aqui faria o WorkoutScreen redirecionar para "/" antes do navigate para /diario/:id.
        set((state) => ({
          records: [record, ...state.records.filter((r) => r.id !== record.id)],
        }));
        return record;
      },

      clearSession: (id) => {
        const session = get().activeSession;
        if (session && session.id === id) set({ activeSession: null });
      },

      discardActive: () => set({ activeSession: null, exerciseUndo: [] } as any),

      addPr: (input) => {
        const unit = input.unit;
        const weightKg = unit === 'kg' ? input.weight : input.weight * 0.45359237;
        const record: PrRecord = {
          id: uid(),
          liftId: input.liftId,
          repMax: input.repMax,
          weightKg,
          enteredWeight: input.weight,
          enteredUnit: unit,
          date: input.date,
          notes: (input.notes ?? '').trim(),
          createdAt: Date.now(),
        };
        set((state) => ({ prs: [record, ...state.prs] }));
        return record;
      },

      deletePr: (id) => set((state) => ({ prs: state.prs.filter((pr) => pr.id !== id) })),

      deleteRecord: (id) => set((state) => ({ records: state.records.filter((record) => record.id !== id) })),

      updateSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),

      exportBackup: () => {
        const s = get();
        return {
          version: 1,
          exportedAt: new Date().toISOString(),
          app: 'wodly',
          data: {
            records: s.records,
            prs: s.prs,
            settings: s.settings,
            activeSession: s.activeSession,
          },
        };
      },

      importBackup: (payload: unknown) => {
        try {
          const p = payload as any;
          const data = p?.data ?? p;
          if (!data || typeof data !== 'object') return { ok: false, error: 'Arquivo inválido.' };
          const records = Array.isArray(data.records) ? data.records : null;
          const prs = Array.isArray(data.prs) ? data.prs : null;
          const settings = data.settings && typeof data.settings === 'object' ? data.settings : null;
          if (!records || !prs || !settings) return { ok: false, error: 'Backup incompleto (faltam dados esperados).' };
          const nextSettings = { ...DEFAULT_SETTINGS, ...settings, lastBackupAt: Date.now() };
          const activeSessionRaw = data.activeSession && typeof data.activeSession === 'object' ? data.activeSession : null;
          const activeSession = activeSessionRaw
            ? { ...(activeSessionRaw as any), exercises: normalizeLegacyExercises((activeSessionRaw as any).exercises) }
            : null;
          const safeRecords = records.map((r: any) => ({ ...r, exercises: r?.exercises ? normalizeLegacyExercises(r.exercises) : r?.exercises }));
          set({
            records: safeRecords,
            prs,
            settings: nextSettings,
            activeSession,
            exerciseUndo: [],
          } as any);
          return { ok: true };
        } catch {
          return { ok: false, error: 'Não foi possível ler o backup.' };
        }
      },

      markBackupDone: () => set((state) => ({ settings: { ...state.settings, lastBackupAt: Date.now() } })),

      resetAll: () =>
        set({
          records: [],
          prs: [],
          activeSession: null,
          settings: { ...DEFAULT_SETTINGS },
          exerciseUndo: [] as any,
        } as any),
    }),
    {
      name: 'forja:v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): PersistedData => ({
        records: state.records,
        prs: state.prs,
        settings: state.settings,
        activeSession: state.activeSession,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<PersistedData>;
        const active = p.activeSession
          ? { ...p.activeSession, exercises: normalizeLegacyExercises((p.activeSession as any).exercises) }
          : p.activeSession ?? null;
        const records = Array.isArray(p.records)
          ? p.records.map((r: any) => ({ ...r, exercises: r?.exercises ? normalizeLegacyExercises(r.exercises) : r?.exercises }))
          : (p.records as any);
        return {
          ...current,
          ...p,
          records: records ?? (current as any).records,
          activeSession: active as any,
          settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) },
        };
      },
    },
  ),
);
