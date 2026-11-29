import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileJson,
  Upload,
  X,
} from 'lucide-react';
import { type ParableStoryboard } from '../types/storyboard';
import { parseAndValidateStoryboardJson } from '../utils/importStoryboardJson';

interface ImportJsonModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (storyboard: ParableStoryboard) => void;
}

const EXAMPLE_PLACEHOLDER = `{
  "story_bible": {
    "series_art_style": "Warm Levantine painterly 2D cartoon animation style...",
    "characters": [ ... ],
    "key_locations": [ ... ]
  },
  "youtube_seo": {
    "title_en": "The People of the Cave",
    "title_ar": "أَصْحَابُ الكَهْفِ",
    "youtube_titles_en": [ ... ],
    "description_en": "..."
  },
  "scenes": [
    {
      "scene_number": 1,
      "chapter_title": "Act 1: The Decree",
      "title_en": "...",
      "narration_en": "...",
      "narration_ar": "...",
      "image_prompt": "...",
      "motion_prompt": "...",
      "is_hero_clip": true
    }
  ]
}`;

export function ImportJsonModal({
  isOpen,
  onClose,
  onImported,
}: ImportJsonModalProps) {
  const [rawJson, setRawJson] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const liveValidation = useMemo(() => {
    if (!rawJson.trim()) return null;
    return parseAndValidateStoryboardJson(rawJson);
  }, [rawJson]);

  if (!isOpen) return null;

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRawJson(text);
      setSubmitError(null);
    } catch {
      setSubmitError('Unable to read the selected JSON file.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleLoadIntoWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    const result = parseAndValidateStoryboardJson(rawJson);
    if (!result.ok) {
      setSubmitError(result.error);
      return;
    }

    onImported(result.data.storyboard);
    setRawJson('');
    setSubmitError(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-json-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06070B]/85 p-4 backdrop-blur-sm overflow-y-auto"
    >
      <div className="my-8 w-full max-w-3xl overflow-hidden rounded-2xl border border-white/[0.1] bg-[#121520] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-6 py-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#E8B24B]">
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Skip Stage 1 Text Generation · Direct Workspace Load</span>
            </div>
            <h2
              id="import-json-title"
              className="mt-1 font-display text-2xl font-semibold text-[#F3EFE6]"
            >
              Import Storyboard JSON
            </h2>
            <p className="mt-1 text-xs text-[#9B9CA8]">
              Paste JSON containing <code className="text-[#D5D0C5]">story_bible</code>,{' '}
              <code className="text-[#D5D0C5]">youtube_seo</code>, and{' '}
              <code className="text-[#D5D0C5]">scenes</code> (including{' '}
              <code className="text-[#D5D0C5]">is_hero_clip: true</code> markers) to jump straight into anchor PNGs, scene illustrations, hero video animation, and dual-language TTS.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close JSON importer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#9B9CA8] transition-colors hover:bg-white/[0.06] hover:text-[#F3EFE6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleLoadIntoWorkspace} className="space-y-4 p-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="storyboard-json-textarea"
                className="text-xs font-medium text-[#D5D0C5]"
              >
                Storyboard JSON Payload
              </label>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json,text/plain"
                  onChange={handleUploadFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-2.5 py-1.5 text-xs font-medium text-[#D5D0C5] transition-colors hover:border-[#D99B26]/60 hover:text-[#E8B24B] whitespace-nowrap cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload .json File
                </button>
                {rawJson.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawJson('');
                      setSubmitError(null);
                    }}
                    className="text-xs text-[#9B9CA8] hover:text-[#F3EFE6] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <textarea
              id="storyboard-json-textarea"
              rows={13}
              spellCheck={false}
              value={rawJson}
              onChange={(e) => {
                setRawJson(e.target.value);
                if (submitError) setSubmitError(null);
              }}
              placeholder={EXAMPLE_PLACEHOLDER}
              className="mt-2 w-full rounded-xl border border-white/[0.12] bg-[#0B0D14] p-3.5 font-mono text-xs leading-relaxed text-[#F3EFE6] placeholder:text-[#525566] focus:border-[#D99B26] focus:outline-none"
            />
          </div>

          {/* Live Validation Summary */}
          {liveValidation && liveValidation.ok && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-950/25 px-4 py-3 text-xs text-emerald-200 tabular-nums">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              <span className="font-medium text-emerald-100">
                Valid Storyboard JSON:
              </span>
              <span>{liveValidation.data.sceneCount} scenes</span>
              <span aria-hidden="true">·</span>
              <span>
                {liveValidation.data.characterAnchorCount + liveValidation.data.locationAnchorCount}{' '}
                Story Bible anchors ({liveValidation.data.characterAnchorCount} subjects,{' '}
                {liveValidation.data.locationAnchorCount} locations)
              </span>
              {liveValidation.data.heroClipCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#E8B24B]">
                    {liveValidation.data.heroClipCount} hero clips (is_hero_clip: true)
                  </span>
                </>
              )}
            </div>
          )}

          {(submitError || (liveValidation && !liveValidation.ok)) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-400/35 bg-red-950/30 px-4 py-3 text-xs text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
              <span>
                {submitError || (liveValidation && !liveValidation.ok ? liveValidation.error : '')}
              </span>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/[0.12] px-4 py-2 text-xs font-medium text-[#D5D0C5] transition-colors hover:bg-white/[0.05] hover:text-[#F3EFE6] whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!rawJson.trim() || Boolean(liveValidation && !liveValidation.ok)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D99B26] px-5 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#E8B24B] whitespace-nowrap cursor-pointer disabled:opacity-45"
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              Load Into Workspace
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
