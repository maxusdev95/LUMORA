import { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Mic,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { VERSION_NOTES } from '../data/versionNotes';
import {
  AppPermissionsSnapshot,
  BrowserPermissionState,
  checkAppPermissions,
  requestCameraTorchPermission,
  requestMicrophonePermission,
} from '../hardware/permissions';
import {
  getSavedBackendUrl,
  setSavedBackendUrl,
  testBackendConnection,
} from '../services/sessionApi';
import { AppSettings, OutputTarget } from '../types/lumora';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onResetDefaults: () => void;
  onOpenVersionNotes: () => void;
  onClose: () => void;
}

const OUTPUT_OPTIONS: { value: OutputTarget; label: string }[] = [
  { value: 'flashlight', label: 'Flashlight' },
  { value: 'screen', label: 'Screen' },
  { value: 'both', label: 'Both' },
];

function permissionBadgeStyle(state: BrowserPermissionState | 'supported') {
  if (state === 'granted' || state === 'supported') {
    return 'text-emerald-300 border-emerald-500/35 bg-emerald-500/15';
  }
  if (state === 'denied') {
    return 'text-rose-300 border-rose-500/35 bg-rose-500/15';
  }
  if (state === 'unsupported') {
    return 'text-slate-400 border-white/15 bg-white/5';
  }
  return 'text-amber-300 border-amber-400/35 bg-amber-500/15';
}

function permissionLabel(state: BrowserPermissionState | 'supported'): string {
  switch (state) {
    case 'granted':
      return 'Allowed';
    case 'supported':
      return 'Ready';
    case 'denied':
      return 'Blocked';
    case 'unsupported':
      return 'Unavailable';
    case 'prompt':
    default:
      return 'Ask';
  }
}

export function SettingsModal({
  isOpen,
  settings,
  onUpdateSettings,
  onResetDefaults,
  onOpenVersionNotes,
  onClose,
}: SettingsModalProps) {
  const [serverInput, setServerInput] = useState(() => getSavedBackendUrl());
  const [testingServer, setTestingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [perms, setPerms] = useState<AppPermissionsSnapshot | null>(null);
  const [requestingMic, setRequestingMic] = useState(false);
  const [requestingCam, setRequestingCam] = useState(false);
  const [permFeedback, setPermFeedback] = useState('');

  const refreshPermissions = useCallback(async () => {
    const snapshot = await checkAppPermissions();
    setPerms(snapshot);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setPermFeedback('');
    void refreshPermissions();
  }, [isOpen, refreshPermissions]);

  if (!isOpen) return null;

  const toggleField = (
    key: 'keepScreenAwake' | 'hapticBeatFeedback' | 'highContrastLabels'
  ) => {
    onUpdateSettings({
      ...settings,
      [key]: !settings[key],
    });
  };

  const handleRequestMic = async () => {
    setRequestingMic(true);
    setPermFeedback('');
    const res = await requestMicrophonePermission();
    setRequestingMic(false);
    setPermFeedback(res.message);
    await refreshPermissions();
  };

  const handleRequestCamera = async () => {
    setRequestingCam(true);
    setPermFeedback('');
    const res = await requestCameraTorchPermission();
    setRequestingCam(false);
    setPermFeedback(res.message);
    await refreshPermissions();
  };

  const handleSaveServerUrl = async () => {
    const trimmed = serverInput.trim();
    if (!trimmed) {
      setSavedBackendUrl('');
      setServerInput('');
      setServerStatus({
        ok: true,
        message: 'Cleared custom URL.',
      });
      return;
    }

    setTestingServer(true);
    setServerStatus(null);
    const result = await testBackendConnection(trimmed);
    setTestingServer(false);
    if (result.ok) {
      const normalized = setSavedBackendUrl(trimmed);
      setServerInput(normalized);
      setServerStatus({
        ok: true,
        message: `Connected (${result.version || 'OK'})`,
      });
    } else {
      setServerStatus({
        ok: false,
        message: result.error || 'Could not verify sync server.',
      });
    }
  };

  const standaloneUrl =
    typeof window !== 'undefined' ? window.location.href : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#10121B] border border-white/15 px-3.5 pt-2.5 pb-4 sm:p-4 space-y-2.5 max-h-[88dvh] overflow-y-auto pb-safe">
        <div className="w-9 h-1 rounded-full bg-white/20 mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <h2
            id="settings-title"
            className="font-display text-base font-semibold text-white"
          >
            Console Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#181B24] hover:bg-[#202430] text-slate-300 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Device Permissions Section */}
        <div className="rounded-xl border border-white/10 bg-[#0C0E13] p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-200">
                Permissions
              </span>
            </div>
            {perms && !perms.secureContext && (
              <span className="text-[10px] font-mono text-rose-300">
                HTTPS required
              </span>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0E] border border-white/10 px-2.5 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <Mic className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
                <span className="text-xs font-medium text-white truncate">
                  Microphone
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${permissionBadgeStyle(
                    perms?.microphone ?? 'prompt'
                  )}`}
                >
                  {permissionLabel(perms?.microphone ?? 'prompt')}
                </span>
                <button
                  type="button"
                  onClick={() => void handleRequestMic()}
                  disabled={requestingMic}
                  className="min-h-[28px] px-2 rounded-md bg-[#161926] hover:bg-[#1E2334] border border-white/15 text-[11px] font-semibold text-cyan-300 inline-flex items-center gap-1 disabled:opacity-60"
                >
                  {requestingMic ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : perms?.microphone === 'granted' ? (
                    'Test'
                  ) : (
                    'Allow'
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0E] border border-white/10 px-2.5 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <Camera className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-xs font-medium text-white truncate">
                  Camera &amp; LED
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${permissionBadgeStyle(
                    perms?.camera ?? 'prompt'
                  )}`}
                >
                  {permissionLabel(perms?.camera ?? 'prompt')}
                </span>
                <button
                  type="button"
                  onClick={() => void handleRequestCamera()}
                  disabled={requestingCam}
                  className="min-h-[28px] px-2 rounded-md bg-[#161926] hover:bg-[#1E2334] border border-white/15 text-[11px] font-semibold text-cyan-300 inline-flex items-center gap-1 disabled:opacity-60"
                >
                  {requestingCam ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : perms?.camera === 'granted' ? (
                    'Test'
                  ) : (
                    'Allow'
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0E] border border-white/10 px-2.5 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-xs font-medium text-white truncate">
                  Wake Lock
                </span>
              </div>
              <span
                className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${permissionBadgeStyle(
                  perms?.wakeLock ?? 'unsupported'
                )}`}
              >
                {permissionLabel(perms?.wakeLock ?? 'unsupported')}
              </span>
            </div>
          </div>

          {permFeedback && (
            <p className="text-[11px] text-cyan-200 leading-snug px-0.5">
              {permFeedback}
            </p>
          )}

          {perms?.insideIframe && (
            <div className="pt-0.5 px-0.5 flex items-center justify-between gap-2 text-[11px] text-amber-300/90">
              <span>Preview frame</span>
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-cyan-300 hover:underline shrink-0"
              >
                <span>Open Standalone</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>

        {/* Default Output Hardware */}
        <div className="rounded-xl border border-white/10 bg-[#0C0E13] p-2.5 space-y-1.5">
          <span className="block text-[11px] font-semibold text-slate-300 px-0.5">
            Default Light Output
          </span>
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#08090E] border border-white/10">
            {OUTPUT_OPTIONS.map((option) => {
              const active = settings.defaultOutputTarget === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      defaultOutputTarget: option.value,
                    })
                  }
                  className={`min-h-[34px] px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Preference Switches */}
        <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0C0E13]">
          <button
            type="button"
            onClick={() => toggleField('keepScreenAwake')}
            className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-3 text-left hover:bg-[#141720] transition-colors"
          >
            <span className="text-xs font-medium text-white">
              Keep Screen Awake
            </span>
            <span
              className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                settings.keepScreenAwake ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.keepScreenAwake ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleField('hapticBeatFeedback')}
            className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-3 text-left hover:bg-[#141720] transition-colors"
          >
            <span className="text-xs font-medium text-white">
              Haptic Beat Feedback
            </span>
            <span
              className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                settings.hapticBeatFeedback ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.hapticBeatFeedback ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleField('highContrastLabels')}
            className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-3 text-left hover:bg-[#141720] transition-colors"
          >
            <span className="text-xs font-medium text-white">
              High-Contrast Labels
            </span>
            <span
              className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                settings.highContrastLabels ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.highContrastLabels ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Optional Remote Sync Server URL */}
        <div className="rounded-xl border border-white/10 bg-[#0C0E13] p-2.5 space-y-1.5">
          <div className="flex items-center gap-1.5 px-0.5">
            <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <label
              htmlFor="sync-server-url"
              className="text-[11px] font-semibold text-slate-200"
            >
              Custom Sync Server (Optional)
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="sync-server-url"
              type="url"
              value={serverInput}
              onChange={(e) => setServerInput(e.target.value)}
              placeholder="https://your-service.onrender.com"
              className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg bg-[#090A0E] border border-white/15 text-base text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={() => void handleSaveServerUrl()}
              disabled={testingServer}
              className="min-h-[38px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-300 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
            >
              {testingServer ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <span>Apply</span>
              )}
            </button>
          </div>
          {serverStatus && (
            <p
              className={`text-[11px] flex items-center gap-1.5 ${
                serverStatus.ok ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {serverStatus.ok && (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{serverStatus.message}</span>
            </p>
          )}
        </div>

        {/* Version Notes Row */}
        <button
          type="button"
          onClick={onOpenVersionNotes}
          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-white/10 bg-[#0C0E13] hover:bg-[#151822] flex items-center justify-between gap-3 text-left transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="text-xs font-medium text-white truncate">
              Version Notes
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-mono text-slate-400">
              {VERSION_NOTES[0]?.version ?? 'v0.3.19'}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
        </button>

        {/* Bottom Actions */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[40px] px-3 rounded-xl border border-white/10 bg-[#171A24] hover:bg-[#1E2230] text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>

          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
