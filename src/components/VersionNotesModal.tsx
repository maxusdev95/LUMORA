import { useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronUp, Copy, FileText, X } from 'lucide-react';
import { formatDevelopmentReport, VERSION_NOTES } from '../data/versionNotes';

interface VersionNotesModalProps {
  isOpen: boolean;
  onBackToSettings: () => void;
  onClose: () => void;
}

export function VersionNotesModal({
  isOpen,
  onBackToSettings,
  onClose,
}: VersionNotesModalProps) {
  const [expandedVersion, setExpandedVersion] = useState<string>(
    VERSION_NOTES[0].version
  );
  const [copiedReport, setCopiedReport] = useState(false);
  const [showRawReport, setShowRawReport] = useState(false);

  if (!isOpen) return null;

  const latestNote = VERSION_NOTES[0];
  const reportText = formatDevelopmentReport(latestNote);

  const handleCopyReport = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(reportText);
      } else {
        setShowRawReport(true);
      }
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      setShowRawReport(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="version-notes-title"
    >
      <div className="w-full sm:max-w-2xl rounded-2xl bg-[#11131A] border border-white/15 p-4 sm:p-6 space-y-4 max-h-full flex flex-col shadow-2xl shadow-black/70">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToSettings}
              aria-label="Back to Settings"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-xl hover:bg-white/5 text-slate-300 flex items-center justify-center transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2
                id="version-notes-title"
                className="font-display text-xl font-semibold text-white truncate"
              >
                Version Notes & Dev Log
              </h2>
              <p className="text-xs text-slate-400">
                Current milestone: {latestNote.version} · {latestNote.date}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Version Notes"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#181B24] hover:bg-[#202430] text-slate-300 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Copy Development Report Action Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 p-3.5 rounded-xl bg-[#0B0D12] border border-white/10 shrink-0">
          <div className="min-w-0">
            <p className="text-sm font-medium text-white">
              Development Status Report
            </p>
            <p className="text-xs text-slate-400">
              Generates plain-text summary for review and milestone handoff
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowRawReport((prev) => !prev)}
              className="min-h-[42px] px-3 rounded-xl bg-[#171A24] hover:bg-[#1E2230] border border-white/10 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span>{showRawReport ? 'Hide Text' : 'Preview Text'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyReport}
              className="min-h-[42px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {copiedReport ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied Report</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Development Report</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          {showRawReport && (
            <div className="rounded-xl bg-[#090A0E] border border-cyan-500/30 p-3.5 space-y-2">
              <p className="text-xs font-medium text-cyan-400">
                Plain-Text Report Preview ({latestNote.version})
              </p>
              <textarea
                readOnly
                value={reportText}
                rows={12}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-lg bg-[#050608] border border-white/10 p-3 font-mono text-[11px] leading-relaxed text-slate-200 focus:outline-none focus:border-cyan-400"
              />
            </div>
          )}

          {VERSION_NOTES.map((note) => {
            const isExpanded = expandedVersion === note.version;
            return (
              <section
                key={note.version}
                className="rounded-xl border border-white/10 bg-[#0C0E13] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedVersion(isExpanded ? '' : note.version)
                  }
                  className="w-full min-h-[60px] px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#141720] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-bold text-cyan-400">
                        {note.version}
                      </span>
                      <span className="text-xs text-slate-500">·</span>
                      <span className="font-mono text-xs text-slate-400">
                        {note.date}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-white mt-0.5 truncate">
                      {note.title}
                    </p>
                  </div>
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {isExpanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-white/10 space-y-4 text-xs">
                    <p className="text-slate-300 leading-relaxed">
                      {note.summary}
                    </p>

                    <NoteSection
                      title="Completed Features"
                      accentClass="text-emerald-400"
                      items={note.completedFeatures}
                    />
                    <NoteSection
                      title="Partially Implemented"
                      accentClass="text-cyan-400"
                      items={note.partiallyImplemented}
                    />
                    <NoteSection
                      title="Simulated Features / Placeholders"
                      accentClass="text-amber-400"
                      items={note.simulatedPlaceholders}
                    />
                    <NoteSection
                      title="Known Issues"
                      accentClass="text-rose-400"
                      items={note.knownIssues}
                    />
                    <NoteSection
                      title="Tests Performed"
                      accentClass="text-slate-200"
                      items={note.testsPerformed}
                    />
                    <NoteSection
                      title="Next Development Objectives"
                      accentClass="text-slate-300"
                      items={note.nextObjectives}
                    />
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function NoteSection({
  title,
  accentClass,
  items,
}: {
  title: string;
  accentClass: string;
  items: string[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h3 className={`text-xs font-semibold ${accentClass}`}>{title}</h3>
      <ul className="space-y-1 text-slate-300 list-disc pl-4">
        {items.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
