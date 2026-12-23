import { useState } from 'react';
import { Bell, Database, Download, Info, Moon, Palette, RotateCcw, Sun, Upload, Volume2, Weight } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useUiStore } from '../store/useUiStore';
import { HoldButton, Segmented, Sheet, Toggle } from './ui';
import type { BarType, Theme, Unit } from '../types';

export function SettingsSheet() {
  const open = useUiStore((s) => s.settingsOpen);
  const close = useUiStore((s) => s.closeSettings);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const resetAll = useAppStore((s) => s.resetAll);
  const exportBackup = useAppStore((s) => s.exportBackup);
  const importBackup = useAppStore((s) => s.importBackup);
  const markBackupDone = useAppStore((s) => s.markBackupDone);
  const [wiped, setWiped] = useState(false);
  const [backupMsg, setBackupMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  return (
    <Sheet
      open={open}
      onClose={() => {
        setWiped(false);
        close();
      }}
      eyebrow="WODly // AJUSTES"
      title="Do seu jeito."
      size="md"
    >
      <div className="settings-section">
        <div className="settings-heading">
          <Palette size={16} />
          <h3>Aparência</h3>
        </div>
        <div className="settings-card">
          <div className="settings-field">
            <span>Tema do app</span>
            <Segmented<Theme>
              ariaLabel="Tema do app"
              value={settings.theme === 'light' ? 'light' : 'dark'}
              onChange={(v) => updateSettings({ theme: v })}
              options={[
                { value: 'dark', label: 'Escuro', hint: 'foco total', icon: <Moon size={14} /> },
                { value: 'light', label: 'Claro', hint: 'dia a dia', icon: <Sun size={14} /> },
              ]}
            />
          </div>
          <p className="settings-inline-note">
            A cor de destaque e as cores de fase (descanso, preparação, alerta) se adaptam ao tema escolhido. A preferência fica salva
            neste dispositivo.
          </p>
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-heading">
          <Volume2 size={16} />
          <h3>Som e feedback</h3>
        </div>
        <div className="settings-card">
          <Toggle
            checked={settings.sound}
            onChange={(v) => updateSettings({ sound: v })}
            label="Bipes do timer"
            description="3-2-1, troca de round e fim. Misturam com a sua música — nunca pausam o player."
          />
          <Toggle
            checked={settings.spokenCues}
            onChange={(v) => updateSettings({ spokenCues: v })}
            label="Contagem falada"
            description="Fala “3, 2, 1”, rounds e “Tempo!”. Usa a voz do sistema; pode soar mais alto que a música."
          />
          <Toggle
            checked={settings.haptics}
            onChange={(v) => updateSettings({ haptics: v })}
            label="Vibração"
            description="Toque tátil ao marcar round e nos avisos (no iPhone, disponível no app nativo)."
          />
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-heading">
          <Weight size={16} />
          <h3>Unidades e barra</h3>
        </div>
        <div className="settings-card">
          <div className="settings-field">
            <span>Unidade padrão</span>
            <Segmented<Unit>
              ariaLabel="Unidade padrão"
              value={settings.unit}
              onChange={(v) => updateSettings({ unit: v, plateUnit: v })}
              options={[
                { value: 'kg', label: 'kg' },
                { value: 'lb', label: 'lb' },
              ]}
            />
          </div>
          <div className="settings-field">
            <span>Barra padrão</span>
            <Segmented<BarType>
              ariaLabel="Barra padrão"
              value={settings.bar}
              onChange={(v) => updateSettings({ bar: v })}
              options={[
                { value: 'male', label: 'Masc. 20 kg / 45 lb' },
                { value: 'female', label: 'Fem. 15 kg / 35 lb' },
              ]}
            />
          </div>
          <div className="settings-field">
            <span>Jogo de anilhas</span>
            <Segmented<Unit>
              ariaLabel="Jogo de anilhas"
              value={settings.plateUnit}
              onChange={(v) => updateSettings({ plateUnit: v })}
              options={[
                { value: 'kg', label: 'kg · 25 a 1,25' },
                { value: 'lb', label: 'lb · 45 a 2,5' },
              ]}
            />
          </div>
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-heading">
          <Bell size={16} />
          <h3>Backup</h3>
        </div>
        <div className="settings-card">
          <p className="settings-inline-note" style={{paddingTop: 12}}>
            Exporte um arquivo de backup e guarde no Google Drive/Arquivos. Para restaurar, importe o arquivo.
          </p>
          <div className="backup-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                const payload = exportBackup();
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                const day = new Date().toISOString().slice(0, 10);
                a.href = url;
                a.download = `wodly-backup-${day}.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
                markBackupDone();
                setBackupMsg({ kind: 'ok', text: 'Backup exportado. Guarde o arquivo no Drive ou em local seguro.' });
              }}
            >
              <Download size={16} /> Exportar
            </button>
            <label className="btn btn-outline btn-sm backup-import-label" style={{ position: 'relative', overflow: 'hidden' }}>
              <Upload size={16} /> Importar
              <input
                type="file"
                accept="application/json,.json,application/octet-stream,text/plain,*/*"
                style={{ position: 'absolute', inset: 0, opacity: 0.001, width: '100%', height: '100%', cursor: 'pointer' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  const ok = window.confirm('Importar este backup vai substituir os dados atuais deste aparelho. Continuar?');
                  if (!ok) return;
                  try {
                    const text = await file.text();
                    const payload = JSON.parse(text);
                    const res = importBackup(payload);
                    if (res.ok) setBackupMsg({ kind: 'ok', text: 'Backup importado com sucesso.' });
                    else setBackupMsg({ kind: 'err', text: res.error });
                  } catch {
                    setBackupMsg({ kind: 'err', text: 'Arquivo de backup inválido.' });
                  }
                }}
              />
            </label>
          </div>
          {backupMsg && <p className={backupMsg.kind === 'ok' ? 'form-success' : 'form-error'}>{backupMsg.text}</p>}
          <div className="settings-field" style={{marginTop: 10}}>
            <span>Lembrete de backup</span>
            <Segmented<string>
              ariaLabel="Lembrete de backup"
              value={String(settings.backupReminderDays ?? 7)}
              onChange={(v) => updateSettings({ backupReminderDays: Number(v) })}
              options={[
                { value: '7', label: '7 dias' },
                { value: '14', label: '14 dias' },
                { value: '30', label: '30 dias' },
                { value: '0', label: 'Desligado' },
              ]}
            />
          </div>
          <p className="settings-inline-note">
            {settings.lastBackupAt
              ? `Último backup: ${new Date(settings.lastBackupAt).toLocaleDateString('pt-BR')} às ${new Date(settings.lastBackupAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`
              : 'Nenhum backup exportado ainda.'}
          </p>
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-heading">
          <Database size={16} />
          <h3>Seus dados</h3>
        </div>
        <div className="settings-note">
          <Info size={16} />
          <p>
            Tudo é salvo <strong>somente neste dispositivo</strong>, em armazenamento local. Funciona offline, sem conta e sem
            servidor. Limpar os dados do navegador ou desinstalar o app apaga o histórico.
          </p>
        </div>
        {wiped ? (
          <div className="settings-wiped">
            <RotateCcw size={16} /> Dados apagados. Bons treinos do zero.
          </div>
        ) : (
          <HoldButton
            label="Segure para apagar todos os dados"
            icon={<RotateCcw size={18} />}
            variant="danger"
            durationMs={2000}
            onComplete={() => {
              resetAll();
              setWiped(true);
            }}
            hint="Diário, PRs e ajustes. Não dá para desfazer."
          />
        )}
      </div>

      <p className="settings-version">WODly 1.0 · PWA offline-first · feito para treinar sem sinal.</p>
    </Sheet>
  );
}
