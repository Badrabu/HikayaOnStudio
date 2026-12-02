import { useMemo, useState } from 'react';
import { AlertCircle, Download, Loader2 } from 'lucide-react';
import {
  STORY_FILE_TEMPLATE,
  listAiFields,
  listOpenFields,
  parseStoryFileJson,
  storyFileToStoryboard,
  type StoryFileV1,
} from '../types/storyFile';
import { getAnimationEngineOption, type AnimationEngineId, type ParableStoryboard } from '../types/storyboard';

interface StoryFilePanelProps {
  animationEngine: AnimationEngineId;
  onUseStory: (storyboard: ParableStoryboard) => void;
}

function downloadTemplate() {
  const blob = new Blob([JSON.stringify(STORY_FILE_TEMPLATE, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'story-file-template.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function StoryFilePanel({ animationEngine, onUseStory }: StoryFilePanelProps) {
  const [mode, setMode] = useState<'text' | 'json'>('text');
  const [prose, setProse] = useState('');
  const [rawJson, setRawJson] = useState(JSON.stringify(STORY_FILE_TEMPLATE, null, 2));
  const [file, setFile] = useState<StoryFileV1 | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const engine = getAnimationEngineOption(animationEngine);
  const aiFields = file ? listAiFields(file) : [];
  const openFields = file ? listOpenFields(file) : [];
  const preview = useMemo(() => (file ? storyFileToStoryboard(file) : null), [file]);
  const heroCount =
    preview && preview.ok
      ? preview.storyboard.scenes.filter((scene) => scene.is_hero_clip).length
      : 0;
  const beatCount = preview && preview.ok ? preview.storyboard.scenes.length : 0;

  const applyParsed = (parsed: ReturnType<typeof parseStoryFileJson>, source: string) => {
    if (!parsed.ok) {
      setFile(null);
      setIssues(parsed.issues);
      setNotice(null);
      return;
    }
    setFile(parsed.file);
    setRawJson(JSON.stringify(parsed.file, null, 2));
    setIssues([]);
    setNotice(source);
  };

  const buildFromText = async () => {
    if (prose.trim().length < 8) {
      setIssues(['Paste a story of at least 8 characters.']);
      setFile(null);
      return;
    }
    setBusy(true);
    setIssues([]);
    try {
      const response = await fetch('/api/story/to-story-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: prose.trim() }),
      });
      const payload = (await response.json()) as {
        storyFile?: StoryFileV1;
        error?: string;
        issues?: string[];
      };
      if (!response.ok || !payload.storyFile) {
        setFile(null);
        setIssues(payload.issues?.length ? payload.issues : [payload.error || 'Story file was rejected.']);
        return;
      }
      const parsed = parseStoryFileJson(JSON.stringify(payload.storyFile));
      applyParsed(parsed, 'Built from the pasted story. Review it before any image or video call.');
    } catch (err) {
      setFile(null);
      setIssues([err instanceof Error ? err.message : 'Could not build the story file.']);
    } finally {
      setBusy(false);
    }
  };

  const validateJson = () => {
    applyParsed(parseStoryFileJson(rawJson), 'JSON checked locally. Nothing was sent to an API.');
  };

  const updateCharacter = (index: number, patch: Partial<NonNullable<StoryFileV1['characters']>[number]>) => {
    if (!file) return;
    const characters = (file.characters || []).map((character, characterIndex) =>
      characterIndex === index ? { ...character, ...patch, source: 'user' as const } : character
    );
    const next = { ...file, characters };
    setFile(next);
    setRawJson(JSON.stringify(next, null, 2));
  };

  const useStory = () => {
    if (!file) return;
    const merged = storyFileToStoryboard(file);
    if (!merged.ok) {
      setIssues([merged.error]);
      return;
    }
    onUseStory(merged.storyboard);
    setNotice('This story is now the episode. Image prompts use the character lines you edited.');
  };

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs text-[#E8B24B]">Story file v1</div>
          <h2 className="mt-1 font-display text-2xl font-semibold text-[#F3EFE6]">
            Check the story before you spend
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#9B9CA8]">
            Paste prose or a JSON story file. A bad file stops here. Empty optional fields stay empty for the prompt step. The plain-text parable button above still builds a full storyboard.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] px-3 py-2 text-xs font-medium text-[#D5D0C5] cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Download template
        </button>
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setMode('text')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${mode === 'text' ? 'bg-[#F3EFE6] text-[#0B0D14]' : 'border border-white/[0.12] text-[#D5D0C5]'}`}
        >
          Pasted story
        </button>
        <button
          type="button"
          onClick={() => setMode('json')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${mode === 'json' ? 'bg-[#F3EFE6] text-[#0B0D14]' : 'border border-white/[0.12] text-[#D5D0C5]'}`}
        >
          JSON file
        </button>
      </div>

      {mode === 'text' ? (
        <div className="mt-4 space-y-3">
          <textarea
            value={prose}
            onChange={(event) => setProse(event.target.value)}
            rows={5}
            placeholder="Paste a parable, outline, or idea. This call only builds the story file."
            className="w-full rounded-xl border border-white/[0.1] bg-[#0B0D14] px-3 py-2 text-sm text-[#F3EFE6]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={buildFromText}
            className="inline-flex items-center gap-2 rounded-lg bg-[#D99B26] px-4 py-2 text-xs font-semibold text-[#0B0D14] cursor-pointer disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Build story file
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <textarea
            value={rawJson}
            onChange={(event) => {
              setRawJson(event.target.value);
              setFile(null);
            }}
            rows={10}
            spellCheck={false}
            className="w-full rounded-xl border border-white/[0.1] bg-[#0B0D14] px-3 py-2 font-mono text-xs text-[#F3EFE6]"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={validateJson}
              className="rounded-lg border border-white/[0.14] px-3 py-2 text-xs font-medium text-[#D5D0C5] cursor-pointer"
            >
              Check JSON
            </button>
            <label className="cursor-pointer rounded-lg border border-white/[0.14] px-3 py-2 text-xs font-medium text-[#D5D0C5]">
              Upload JSON
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={async (event) => {
                  const picked = event.target.files?.[0];
                  if (!picked) return;
                  const text = await picked.text();
                  setRawJson(text);
                  applyParsed(parseStoryFileJson(text), 'Uploaded file checked locally. Nothing was sent to an API.');
                }}
              />
            </label>
          </div>
        </div>
      )}

      {issues.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100">
          <div className="mb-1 flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" />
            This file cannot continue
          </div>
          <ul className="list-disc space-y-1 pl-5 text-xs">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {file && preview && (
        <div className="mt-5 space-y-4 border-t border-white/[0.07] pt-4">
          {notice && <p className="text-xs text-[#9B9CA8]">{notice}</p>}
          <label className="block text-xs text-[#D5D0C5]">
            Title
            <input
              value={file.title}
              onChange={(event) => {
                const next = { ...file, title: event.target.value };
                setFile(next);
                setRawJson(JSON.stringify(next, null, 2));
              }}
              className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#0B0D14] px-3 py-2 text-sm text-[#F3EFE6]"
            />
          </label>

          {(file.characters || []).map((character, index) => (
            <div key={character.id || index} className="grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-[#D5D0C5]">
                Character {index + 1}
                <input
                  value={character.name || ''}
                  onChange={(event) => updateCharacter(index, { name: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#0B0D14] px-3 py-2 text-sm text-[#F3EFE6]"
                />
              </label>
              <label className="text-xs text-[#D5D0C5]">
                Wardrobe, comma separated
                <input
                  value={(character.wardrobe || []).join(', ')}
                  onChange={(event) =>
                    updateCharacter(index, {
                      wardrobe: event.target.value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#0B0D14] px-3 py-2 text-sm text-[#F3EFE6]"
                />
              </label>
            </div>
          ))}

          <div className="rounded-xl border border-white/[0.08] bg-[#0B0D14] p-4 text-sm text-[#D5D0C5]">
            <div className="text-xs text-[#E8B24B]">Review before spending</div>
            <p className="mt-2">
              {beatCount} {beatCount === 1 ? 'shot' : 'shots'} · {heroCount} hero{' '}
              {heroCount === 1 ? 'shot' : 'shots'} · animation label {engine.costLabel}
            </p>
            <p className="mt-1 text-xs text-[#9B9CA8]">
              Hero shots are the ones that can use a paid clip. This screen does not invent a dollar total.
            </p>
            {aiFields.length > 0 && (
              <p className="mt-2 text-xs">Fields marked as added by the model: {aiFields.join(', ')}</p>
            )}
            {openFields.length > 0 && (
              <p className="mt-2 text-xs">
                Still open, left for the prompt step: {openFields.slice(0, 8).join(', ')}
                {openFields.length > 8 ? ` and ${openFields.length - 8} more` : ''}
              </p>
            )}
            {!preview.ok && <p className="mt-2 text-xs text-red-200">{preview.error}</p>}
          </div>

          <details>
            <summary className="cursor-pointer text-xs text-[#9B9CA8]">Raw JSON</summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-[#0B0D14] p-3 text-xs text-[#D5D0C5]">
              {rawJson}
            </pre>
          </details>

          <button
            type="button"
            disabled={!preview.ok}
            onClick={useStory}
            className="rounded-lg bg-[#F3EFE6] px-4 py-2 text-xs font-semibold text-[#0B0D14] cursor-pointer disabled:opacity-40"
          >
            Use this story
          </button>
        </div>
      )}
    </section>
  );
}
