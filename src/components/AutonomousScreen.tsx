import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Flashlight,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  Settings,
  Zap,
} from 'lucide-react';
import {
  microphoneAnalyzer,
  MicrophoneStatus,
} from '../audio/microphoneAnalyzer';
import {
  COLOR_PRESETS,
  LIGHTING_TEMPLATES,
  RHYTHM_DIVISIONS,
} from '../data/presets';
import { torchController, TorchStatus } from '../hardware/torchController';
import { AutonomousState, OutputTarget, RhythmDivision } from '../types/lumora';
import { LightOutputPreview } from './LightOutputPreview';

interface AutonomousScreenProps {
  state: AutonomousState;
  onUpdateState: (next: AutonomousState) => void;
  onExit: () => void;
  onOpenSettings: () => void;
}

const OUTPUT_TARGETS: {
  value: OutputTarget;
  label: string;
  icon: typeof Flashlight;
}[] = [
  { value: 'flashlight', label: 'Flashlight', icon: Flashlight },
  { value: 'screen', label: 'Screen', icon: Monitor },
  { value: 'both', label: 'Both', icon: Zap },
];

export function AutonomousScreen({
  state,
  onUpdateState,
  onExit,
  onOpenSettings,
}: AutonomousScreenProps) {
  const [micStatus, setMicStatus] = useState<MicrophoneStatus>('idle');
  const [micMessage, setMicMessage] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [detectedBpm, setDetectedBpm] = useState<number | null>(null);
  const [beatIndicatorActive, setBeatIndicatorActive] = useState(false);
  const [beatTick, setBeatTick] = useState(0);
  const [torchStatus, setTorchStatus] = useState<TorchStatus>('idle');
  const [torchMessage, setTorchMessage] = useState('');
  const [lightLit, setLightLit] = useState(false);

  const beatCounterRef = useRef(0);
  const beatIndicatorTimerRef = useRef<number | null>(null);
  const echoTimersRef = useRef<number[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;

  const detectedBpmRef = useRef<number | null>(null);
  detectedBpmRef.current = detectedBpm;

  const selectedColor =
    COLOR_PRESETS.find((c) => c.id === state.colorId) ?? {
      id: 'custom',
      name: 'Custom',
      hex: state.customHex || '#06B6D4',
    };
  const selectedTemplate =
    LIGHTING_TEMPLATES.find((t) => t.id === state.templateId) ??
    LIGHTING_TEMPLATES[0];

  const clearEchoTimers = () => {
    for (const id of echoTimersRef.current) {
      window.clearTimeout(id);
    }
    echoTimersRef.current = [];
  };

  const flashBeatIndicator = () => {
    setBeatIndicatorActive(true);
    if (beatIndicatorTimerRef.current !== null) {
      window.clearTimeout(beatIndicatorTimerRef.current);
    }
    beatIndicatorTimerRef.current = window.setTimeout(() => {
      setBeatIndicatorActive(false);
    }, 180);
  };

  const triggerRhythmicOutput = (rhythm: RhythmDivision, bpm: number | null) => {
    beatCounterRef.current += 1;
    const count = beatCounterRef.current;

    if (rhythm === '2' && count % 2 !== 1) return;
    if (rhythm === '4' && count % 4 !== 1) return;

    setBeatTick((t) => t + 1);

    if (rhythm === '1/2' || rhythm === '1/4') {
      clearEchoTimers();
      const beatMs = 60000 / (bpm ?? 120);
      const subdivisions = rhythm === '1/2' ? 2 : 4;
      const stepMs = beatMs / subdivisions;
      for (let i = 1; i < subdivisions; i++) {
        const timer = window.setTimeout(() => {
          setBeatTick((t) => t + 1);
        }, Math.round(stepMs * i));
        echoTimersRef.current.push(timer);
      }
    }
  };

  // Sync sensitivity and cooldown live into the audio engine
  useEffect(() => {
    microphoneAnalyzer.updateConfig(state.sensitivity, state.cooldownMs);
  }, [state.sensitivity, state.cooldownMs]);

  // Drive rear camera LED torch in sync with LightOutputPreview beat pulses
  const wantsTorch = state.outputTarget !== 'screen';
  useEffect(() => {
    if (!wantsTorch || torchStatus !== 'ready') return;
    torchController.setTorch(lightLit);
  }, [wantsTorch, torchStatus, lightLit]);

  // Ensure full microphone, torch & timer cleanup when leaving Autonomous Screen
  useEffect(() => {
    return () => {
      microphoneAnalyzer.stop();
      void torchController.disable();
      clearEchoTimers();
      if (beatIndicatorTimerRef.current !== null) {
        window.clearTimeout(beatIndicatorTimerRef.current);
      }
    };
  }, []);

  const handleToggleListening = async () => {
    if (micStatus === 'listening' || micStatus === 'requesting') {
      microphoneAnalyzer.stop();
      clearEchoTimers();
      setMicStatus('idle');
      setMicMessage('');
      setAudioLevel(0);
      setBeatIndicatorActive(false);
      onUpdateState({ ...state, micActive: false });
      return;
    }

    microphoneAnalyzer.updateConfig(state.sensitivity, state.cooldownMs);
    await microphoneAnalyzer.start({
      onStatusChange: (status, message) => {
        setMicStatus(status);
        setMicMessage(message || '');
        const isListening = status === 'listening';
        onUpdateState({ ...stateRef.current, micActive: isListening });
        if (!isListening) {
          setAudioLevel(0);
          setBeatIndicatorActive(false);
          clearEchoTimers();
        }
      },
      onFrame: (frame) => {
        setAudioLevel(frame.audioLevel);
        setDetectedBpm(frame.estimatedBpm);
        if (frame.beatDetected) {
          flashBeatIndicator();
          triggerRhythmicOutput(
            stateRef.current.rhythm,
            frame.estimatedBpm ?? detectedBpmRef.current
          );
        }
      },
    });
  };

  const handleSelectOutputTarget = async (target: OutputTarget) => {
    onUpdateState({ ...state, outputTarget: target });
    if (target === 'screen') {
      setTorchStatus('idle');
      setTorchMessage('');
      await torchController.disable();
      return;
    }

    setTorchStatus('requesting');
    setTorchMessage('Enabling camera LED...');
    const res = await torchController.enable();
    setTorchStatus(res.status);
    setTorchMessage(res.message);
  };

  const handleExit = () => {
    microphoneAnalyzer.stop();
    void torchController.disable();
    clearEchoTimers();
    if (state.micActive) {
      onUpdateState({ ...state, micActive: false });
    }
    onExit();
  };

  const handleTestBeat = () => {
    flashBeatIndicator();
    setBeatTick((t) => t + 1);
  };

  const isListening = micStatus === 'listening';
  const isRequesting = micStatus === 'requesting';
  const hasMicError =
    micStatus === 'permission-denied' ||
    micStatus === 'unavailable' ||
    micStatus === 'error';

  const statusBadgeText =
    micStatus === 'listening'
      ? 'Listening'
      : micStatus === 'requesting'
      ? 'Requesting Mic...'
      : micStatus === 'permission-denied'
      ? 'Permission Denied'
      : micStatus === 'unavailable'
      ? 'Mic Unavailable'
      : micStatus === 'error'
      ? 'Mic Error'
      : 'Idle';

  return (
    <div className="min-h-[100dvh] pt-safe pb-safe flex flex-col bg-[#06060B] text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 h-12 border-b border-white/10 bg-[#06060B]/95 backdrop-blur-md">
        <div className="max-w-4xl mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleExit}
            className="min-h-[40px] px-2 -ml-1 rounded-xl text-slate-300 hover:text-white inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="text-center min-w-0">
            <h1 className="font-display text-sm sm:text-base font-semibold text-white truncate">
              Autonomous Mode
            </h1>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="min-h-[38px] min-w-[38px] rounded-xl border border-white/10 bg-[#12141B] hover:bg-[#191C26] text-slate-300 inline-flex items-center justify-center transition-colors shrink-0"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Top Section: Real Mic Input + Beat Response Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Microphone & Beat Detection Controls */}
          <section className="lg:col-span-6 rounded-2xl bg-[#11131A] border border-white/10 p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Microphone Beat Input
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {state.showName} · Web Audio live analysis
                </p>
              </div>
              <span
                className={`text-xs font-mono font-semibold shrink-0 ${
                  isListening
                    ? 'text-emerald-400'
                    : hasMicError
                    ? 'text-rose-400'
                    : isRequesting
                    ? 'text-amber-300'
                    : 'text-slate-500'
                }`}
              >
                {statusBadgeText}
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleListening}
              disabled={isRequesting}
              className={`w-full min-h-[56px] px-5 py-3.5 rounded-xl border font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors active:scale-[0.99] disabled:opacity-60 ${
                isListening
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-[#171A23] hover:bg-[#1E222E] text-white border-white/15'
              }`}
            >
              {isRequesting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                  <span>Requesting Microphone...</span>
                </>
              ) : isListening ? (
                <>
                  <Mic className="w-4 h-4" />
                  <span>Stop Listening</span>
                </>
              ) : (
                <>
                  <MicOff className="w-4 h-4 text-amber-400" />
                  <span>Start Listening</span>
                </>
              )}
            </button>

            {/* Permission / Hardware Error Alert */}
            {hasMicError && micMessage && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/50 p-3 flex items-start gap-2.5 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{micMessage}</span>
              </div>
            )}

            {/* Detected BPM & Beat Trigger Indicator */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#0B0D12] border border-white/10 p-3.5">
                <p className="text-[11px] text-slate-400">Detected BPM</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-white mt-0.5">
                  {detectedBpm !== null ? detectedBpm : '--'}
                  <span className="ml-1.5 text-xs font-normal text-slate-400">
                    BPM
                  </span>
                </p>
              </div>

              <div
                className={`rounded-xl border p-3.5 transition-colors duration-100 ${
                  beatIndicatorActive
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#0B0D12] border-white/10 text-slate-400'
                }`}
              >
                <p className="text-[11px] text-slate-400">Beat Transient</p>
                <p className="font-mono text-sm font-semibold mt-1.5">
                  {beatIndicatorActive
                    ? 'BEAT HIT'
                    : isListening
                    ? 'Monitoring'
                    : 'Standby'}
                </p>
              </div>
            </div>

            {/* Real Audio Level Meter */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Live Audio Level</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {audioLevel}%
                </span>
              </div>
              <div className="relative h-3 rounded-full bg-[#090A0E] border border-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    beatIndicatorActive ? 'bg-cyan-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${audioLevel}%` }}
                />
              </div>
            </div>

            {/* Sensitivity & Cooldown Sliders */}
            <div className="space-y-4 pt-2 border-t border-white/10">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="beat-sensitivity"
                    className="text-sm font-medium text-slate-200"
                  >
                    Beat Sensitivity
                  </label>
                  <span className="font-mono tabular-nums text-sm font-semibold text-amber-400">
                    {state.sensitivity}%
                  </span>
                </div>
                <input
                  id="beat-sensitivity"
                  type="range"
                  min={10}
                  max={100}
                  value={state.sensitivity}
                  onChange={(e) =>
                    onUpdateState({
                      ...state,
                      sensitivity: Number(e.target.value),
                    })
                  }
                  className="w-full console-slider"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="beat-cooldown"
                    className="text-sm font-medium text-slate-200"
                  >
                    Trigger Cooldown
                  </label>
                  <span className="font-mono tabular-nums text-xs font-semibold text-cyan-400">
                    {state.cooldownMs} ms
                  </span>
                </div>
                <input
                  id="beat-cooldown"
                  type="range"
                  min={140}
                  max={450}
                  step={10}
                  value={state.cooldownMs}
                  onChange={(e) =>
                    onUpdateState({
                      ...state,
                      cooldownMs: Number(e.target.value),
                    })
                  }
                  className="w-full console-slider"
                />
              </div>
            </div>
          </section>

          {/* Beat Response Preview */}
          <section className="lg:col-span-6 rounded-2xl bg-[#11131A] border border-white/10 p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Beat Response Preview
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Output: {state.outputTarget} · {selectedTemplate.name} ·{' '}
                  {state.rhythm} Beat
                </p>
              </div>
              <button
                type="button"
                onClick={handleTestBeat}
                className="min-h-[40px] px-3.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 active:scale-[0.97]"
              >
                Test Beat
              </button>
            </div>

            <LightOutputPreview
              active={isListening}
              reactiveOnly
              colorHex={selectedColor.hex}
              secondaryHex={selectedColor.secondaryHex}
              templatePattern={selectedTemplate.pattern}
              bpm={detectedBpm ?? 120}
              rhythm={state.rhythm}
              flashDurationMs={state.flashDurationMs}
              intensity={state.intensity}
              manualBeatTick={beatTick}
              onLitChange={setLightLit}
              label={selectedColor.name}
              sublabel={
                state.outputTarget === 'flashlight'
                  ? torchStatus === 'ready'
                    ? 'Camera LED torch synced to beat'
                    : torchMessage || 'Tap Flashlight to enable camera LED'
                  : state.outputTarget === 'screen'
                  ? 'Screen beat illumination active'
                  : torchStatus === 'ready'
                  ? 'Screen & Camera LED synced to beat'
                  : torchMessage || 'Screen active · Tap Both to arm LED'
              }
            />

            {/* Output Target Selection */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">
                  Output Target
                </span>
                {wantsTorch && torchMessage && (
                  <span
                    className={`text-[11px] font-medium truncate ${
                      torchStatus === 'ready'
                        ? 'text-emerald-400'
                        : torchStatus === 'requesting'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                    }`}
                  >
                    {torchMessage}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {OUTPUT_TARGETS.map((option) => {
                  const Icon = option.icon;
                  const active = state.outputTarget === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => void handleSelectOutputTarget(option.value)}
                      className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-[#161923] hover:bg-[#1C202D] text-slate-300 border-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Rhythm, Intensity & Flash Duration */}
        <section className="rounded-2xl bg-[#11131A] border border-white/10 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-300">
              Rhythm Subdivision
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {RHYTHM_DIVISIONS.map((div) => {
                const active = state.rhythm === div.value;
                return (
                  <button
                    key={div.value}
                    type="button"
                    onClick={() =>
                      onUpdateState({ ...state, rhythm: div.value })
                    }
                    className={`min-h-[42px] px-1 rounded-xl font-mono text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-[#171A23] hover:bg-[#1E222E] text-slate-300 border-white/10'
                    }`}
                  >
                    {div.value}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="auto-intensity"
                className="text-xs font-medium text-slate-300"
              >
                Lighting Intensity
              </label>
              <span className="font-mono tabular-nums text-xs font-semibold text-cyan-400">
                {state.intensity}%
              </span>
            </div>
            <input
              id="auto-intensity"
              type="range"
              min={10}
              max={100}
              value={state.intensity}
              onChange={(e) =>
                onUpdateState({ ...state, intensity: Number(e.target.value) })
              }
              className="w-full console-slider"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="auto-flash-duration"
                className="text-xs font-medium text-slate-300"
              >
                Flash Duration
              </label>
              <span className="font-mono tabular-nums text-xs font-semibold text-amber-400">
                {state.flashDurationMs} ms
              </span>
            </div>
            <input
              id="auto-flash-duration"
              type="range"
              min={40}
              max={500}
              step={10}
              value={state.flashDurationMs}
              onChange={(e) =>
                onUpdateState({
                  ...state,
                  flashDurationMs: Number(e.target.value),
                })
              }
              className="w-full console-slider"
            />
          </div>
        </section>

        {/* Templates & Color Selection */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl bg-[#11131A] border border-white/10 p-4 sm:p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-white">
              Lighting Templates
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {LIGHTING_TEMPLATES.map((tpl) => {
                const active = state.templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() =>
                      onUpdateState({ ...state, templateId: tpl.id })
                    }
                    className={`min-h-[56px] p-3 rounded-xl text-left border transition-colors ${
                      active
                        ? 'bg-[#1A1F2C] border-amber-400 text-white'
                        : 'bg-[#151821] hover:bg-[#1A1E29] border-white/10 text-slate-300'
                    }`}
                  >
                    <p className="text-xs font-semibold truncate">{tpl.name}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {tpl.pattern}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl bg-[#11131A] border border-white/10 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Color Selection
                </h2>
                <p className="text-xs text-slate-400">{selectedColor.name}</p>
              </div>
              <label className="min-h-[36px] px-2.5 rounded-lg bg-[#171A23] border border-white/10 inline-flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                <span>Custom</span>
                <input
                  type="color"
                  value={state.customHex}
                  onChange={(e) =>
                    onUpdateState({
                      ...state,
                      colorId: 'custom',
                      customHex: e.target.value,
                    })
                  }
                  aria-label="Custom Autonomous Color"
                  className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {COLOR_PRESETS.map((preset) => {
                const active = state.colorId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateState({ ...state, colorId: preset.id })
                    }
                    className={`min-h-[58px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-[#191E2A] border-white text-white'
                        : 'bg-[#151821] hover:bg-[#1A1E29] border-white/10 text-slate-400'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full border border-white/20 shrink-0"
                      style={{
                        background: preset.secondaryHex
                          ? `linear-gradient(135deg, ${preset.hex} 50%, ${preset.secondaryHex} 50%)`
                          : preset.hex,
                      }}
                    />
                    <span className="text-[10px] font-medium truncate max-w-full">
                      {preset.name.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
