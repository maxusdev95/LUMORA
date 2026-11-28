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
        message: 'Cleared custom server URL (using current app origin).',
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
        message: `Connected (${result.version || 'OK'}) — ready to sync.`,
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
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#11131A] border border-white/15 p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-4">
          <div>
            <h2
              id="settings-title"
              className="font-display text-xl font-semibold text-white"
            >
              Console Settings
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">
              Permissions, display preferences, and sync server.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#181B24] hover:bg-[#202430] text-slate-300 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Device Permissions Section */}
        <div className="rounded-xl border border-white/10 bg-[#0C0E13] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
              <span className="text-xs font-semibold text-white">
                Device Permissions
              </span>
            </div>
            {perms && !perms.secureContext && (
              <span className="text-[10px] font-mono text-rose-300">
                HTTPS required
              </span>
            )}
          </div>

          <div className="space-y-2">
            {/* Microphone Permission */}
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0E] border border-white/10 px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Mic className="w-4 h-4 text-fuchsia-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white">Microphone</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    Live beat detection
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border ${permissionBadgeStyle(
                    perms?.microphone ?? 'prompt'
                  )}`}
                >
                  {permissionLabel(perms?.microphone ?? 'prompt')}
                </span>
                <button
                  type="button"
                  onClick={() => void handleRequestMic()}
                  disabled={requestingMic}
                  className="min-h-[32px] px-2.5 rounded-lg bg-[#161926] hover:bg-[#1E2334] border border-white/15 text-[11px] font-semibold text-cyan-300 inline-flex items-center gap-1 disabled:opacity-60"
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

            {/* Camera / Flashlight LED Permission */}
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0E] border border-white/10 px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Camera className="w-4 h-4 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white">
                    Camera &amp; LED
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    Rear flashlight strobe
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border ${permissionBadgeStyle(
                    perms?.camera ?? 'prompt'
                  )}`}
                >
                  {permissionLabel(perms?.camera ?? 'prompt')}
                </span>
                <button
                  type="button"
                  onClick={() => void handleRequestCamera()}
                  disabled={requestingCam}
                  className="min-h-[32px] px-2.5 rounded-lg bg-[#161926] hover:bg-[#1E2334] border border-white/15 text-[11px] font-semibold text-cyan-300 inline-flex items-center gap-1 disabled:opacity-60"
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

            {/* Screen Wake Lock Status */}
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0E] border border-white/10 px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white">
                    Screen Wake Lock
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    Prevents screen sleep during shows
                  </p>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border shrink-0 ${permissionBadgeStyle(
                  perms?.wakeLock ?? 'unsupported'
                )}`}
              >
                {permissionLabel(perms?.wakeLock ?? 'unsupported')}
              </span>
            </div>
          </div>

          {permFeedback && (
            <p className="text-[11px] text-cyan-200 leading-snug">
              {permFeedback}
            </p>
          )}

          {perms?.insideIframe && (
            <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-amber-300/90">
              <span>Running inside preview frame.</span>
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
        <div className="space-y-2.5">
          <span className="text-xs font-medium text-slate-300">
            Default Light Output
          </span>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#090A0E] border border-white/10">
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
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#141720] transition-colors"
          >
            <div>
              <p className="text-sm font-medium text-white">Keep Screen Awake</p>
              <p className="text-xs text-slate-400">
                Prevent dimming during active shows
              </p>
            </div>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                settings.keepScreenAwake ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                  settings.keepScreenAwake ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleField('hapticBeatFeedback')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#141720] transition-colors"
          >
            <div>
              <p className="text-sm font-medium text-white">
                Haptic Beat Feedback
              </p>
              <p className="text-xs text-slate-400">
                Subtle pulse on tempo taps and cues
              </p>
            </div>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                settings.hapticBeatFeedback ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                  settings.hapticBeatFeedback ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleField('highContrastLabels')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#141720] transition-colors"
          >
            <div>
              <p className="text-sm font-medium text-white">
                High-Contrast Console Labels
              </p>
              <p className="text-xs text-slate-400">
                Boost readability in dark venues
              </p>
            </div>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                settings.highContrastLabels ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                  settings.highContrastLabels ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Optional Remote Sync Server URL (for GitHub Pages / static hosting) */}
        <div className="rounded-xl border border-white/10 bg-[#0C0E13] p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
            <label
              htmlFor="sync-server-url"
              className="text-xs font-semibold text-white"
            >
              Sync Server URL (Optional for GitHub Pages)
            </label>
          </div>
          <p className="text-[11px] text-slate-400 leading-snug">
            Leave blank when hosted directly on your Node server. If opening via
            GitHub Pages, enter your Render/Node server URL to enable Host &amp;
            Guest sync.
          </p>
          <div className="flex items-center gap-2">
            <input
              id="sync-server-url"
              type="url"
              value={serverInput}
              onChange={(e) => setServerInput(e.target.value)}
              placeholder="https://your-service.onrender.com"
              className="flex-1 min-w-0 min-h-[40px] px-3 rounded-lg bg-[#090A0E] border border-white/15 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={() => void handleSaveServerUrl()}
              disabled={testingServer}
              className="min-h-[40px] px-3.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-300 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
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

        {/* Version Notes & Development Log Entry */}
        <button
          type="button"
          onClick={onOpenVersionNotes}
          className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-white/10 bg-[#0C0E13] hover:bg-[#151822] flex items-center justify-between gap-3 text-left transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">
                Version Notes & Development Log
              </p>
              <p className="text-xs text-slate-400 truncate">
                Current: {VERSION_NOTES[0]?.version ?? 'v0.3.16'} · View changelog & copy report
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        {/* Install App & Reset / Done */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[44px] px-3.5 rounded-xl border border-white/10 bg-[#171A24] hover:bg-[#1E2230] text-slate-300 text-xs font-medium inline-flex items-center gap-2 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>

          <div className="flex items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-semibold transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
