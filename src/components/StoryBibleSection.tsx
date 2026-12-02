import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  fetchMediaUrlAsBlob,
  type AnchorSubjectItem,
} from '../../services/mediaService';
import { triggerBlobDownload } from '../../services/exportService';
import {
  getImageProviderBadgeLabel,
  type ImageProviderId,
  type StoryBible,
} from '../types/storyboard';

function getProviderBadgeTone(provider: ImageProviderId): string {
  if (provider === 'nvidia-flux') {
    return 'border-emerald-400/45 bg-[#0B0D14]/84 text-emerald-300';
  }
  if (provider === 'hf-flux') {
    return 'border-sky-400/45 bg-[#0B0D14]/84 text-sky-300';
  }
  if (provider === 'cf-flux') {
    return 'border-orange-400/45 bg-[#0B0D14]/84 text-orange-300';
  }
  return 'border-[#D99B26]/45 bg-[#0B0D14]/84 text-[#E8B24B]';
}

export interface AnchorBatchProgress {
  current: number;
  total: number;
  message: string;
  retrying?: boolean;
}

interface StoryBibleSectionProps {
  storyBible?: StoryBible;
  generatingAnchorId: string | null;
  batchAnchorProgress: AnchorBatchProgress | null;
  onGenerateAnchor: (item: AnchorSubjectItem) => Promise<void>;
  onGenerateAllAnchors: () => Promise<void>;
  onCancelAnchorBatch: () => void;
  onLockCharacter: (characterId: string, visualTraits: string) => void;
}

function formatSubjectTypeLabel(type: string): string {
  switch (type) {
    case 'animal_companion':
      return 'Animal Companion';
    case 'symbolic_figure':
      return 'Symbolic Subject';
    default:
      return 'Ordinary Silhouette';
  }
}

export function StoryBibleSection({
  storyBible,
  generatingAnchorId,
  batchAnchorProgress,
  onGenerateAnchor,
  onGenerateAllAnchors,
  onCancelAnchorBatch,
  onLockCharacter,
}: StoryBibleSectionProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [traitDrafts, setTraitDrafts] = useState<Record<string, string>>({});

  if (!storyBible) return null;

  const characters = storyBible.characters || [];
  const locations = storyBible.key_locations || [];
  const totalAnchors = characters.length + locations.length;

  if (totalAnchors === 0) return null;

  const generatedCount =
    characters.filter((c) => Boolean(c.reference_image_url)).length +
    locations.filter((l) => Boolean(l.reference_image_url)).length;
  const isBatching = Boolean(batchAnchorProgress);
  const batchPct =
    batchAnchorProgress && batchAnchorProgress.total > 0
      ? Math.round((batchAnchorProgress.current / batchAnchorProgress.total) * 100)
      : 0;

  const handleCopyPrompt = async (id: string, prompt: string) => {
    await navigator.clipboard.writeText(prompt);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleDownloadAnchorPng = async (item: AnchorSubjectItem) => {
    const url = item.data.reference_image_url;
    if (!url) return;
    setDownloadingId(item.data.id);
    try {
      const blob = await fetchMediaUrlAsBlob(url);
      const blobUrl = URL.createObjectURL(blob);
      triggerBlobDownload(blobUrl, item.data.anchor_filename);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section
      aria-labelledby="story-bible-heading"
      className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#E8B24B]">
            Story Bible · Visual Continuity Anchors · Passed as Reference Images to Scene Generation
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2
              id="story-bible-heading"
              className="font-display text-2xl font-semibold text-[#F3EFE6]"
            >
              Locked Subjects, Animal Companions & Landmarks
            </h2>
            <span className="text-xs text-[#9B9CA8] tabular-nums">
              {generatedCount}/{totalAnchors} Illustrated · {characters.length}{' '}
              {characters.length === 1 ? 'Subject' : 'Subjects'} · {locations.length}{' '}
              {locations.length === 1 ? 'Key Location' : 'Key Locations'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isBatching && batchAnchorProgress ? (
            <div className="flex items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 text-xs tabular-nums ${
                  batchAnchorProgress.retrying ? 'text-amber-300' : 'text-[#E8B24B]'
                }`}
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                {batchAnchorProgress.message}
              </span>
              <button
                type="button"
                onClick={onCancelAnchorBatch}
                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.14] px-2.5 py-1.5 text-xs font-medium text-[#D5D0C5] hover:bg-white/[0.06] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onGenerateAllAnchors}
              disabled={Boolean(generatingAnchorId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D99B26]/55 bg-[#D99B26]/12 px-3.5 py-1.5 text-xs font-semibold text-[#E8B24B] transition-colors hover:bg-[#D99B26]/22 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {generatedCount === totalAnchors
                ? `Regenerate All ${totalAnchors} Anchors`
                : `Generate All ${totalAnchors} Anchor Images`}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs font-medium text-[#D5D0C5] transition-colors hover:bg-white/[0.05] hover:text-[#F3EFE6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExpanded ? (
              <>
                Hide Anchors
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Show {totalAnchors} Anchors
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      {isBatching && batchAnchorProgress && (
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-[#9B9CA8] tabular-nums">
            <span>{batchAnchorProgress.message}</span>
            <span>{batchPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className={`h-full transition-all duration-300 ${
                batchAnchorProgress.retrying ? 'bg-amber-400' : 'bg-[#D99B26]'
              }`}
              style={{ width: `${Math.max(5, batchPct)}%` }}
            />
          </div>
        </div>
      )}

      {isExpanded && (
        <div className="mt-5 space-y-6 border-t border-white/[0.07] pt-5">
          {/* Recurring Characters & Animal Companions */}
          {characters.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-medium text-[#D5D0C5]">
                Recurring Subjects & Animal Companions
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {characters.map((character) => {
                  const isGenerating = generatingAnchorId === character.id;
                  const anchorItem: AnchorSubjectItem = {
                    kind: 'character',
                    data: character,
                  };
                  return (
                    <div
                      key={character.id}
                      className="flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0D14]"
                    >
                      {/* 16:9 Generated Cartoon Illustration Frame */}
                      <div className="relative aspect-video w-full overflow-hidden border-b border-white/[0.07] bg-[#0F1320]">
                        {character.reference_image_url ? (
                          <img
                            src={character.reference_image_url}
                            alt={`Story Bible reference illustration for ${character.name}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-5 text-center">
                            <ImageIcon
                              className="h-6 w-6 text-[#6E707D]"
                              aria-hidden="true"
                            />
                            <p className="max-w-xs text-xs text-[#9B9CA8]">
                              No anchor illustration generated yet. Generate to lock{' '}
                              {character.name} across scenes.
                            </p>
                            <button
                              type="button"
                              disabled={isGenerating || isBatching}
                              onClick={() => onGenerateAnchor(anchorItem)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D99B26] px-3 py-1.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#E8B24B] whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                              Generate Illustration
                            </button>
                          </div>
                        )}

                        {(character.image_provider ||
                          (character.reference_image_url &&
                            character.reference_image_url.startsWith('data:image/'))) && (() => {
                          const provider: ImageProviderId = character.image_provider || 'gemini';
                          const label = getImageProviderBadgeLabel(provider);
                          return (
                            <span
                              title={`Anchor rendered by ${label}`}
                              className={`pointer-events-none absolute top-3 right-3 z-10 inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-semibold tracking-wide backdrop-blur-xs ${getProviderBadgeTone(
                                provider
                              )}`}
                            >
                              {label}
                            </span>
                          );
                        })()}

                        {isGenerating && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0B0D14]/82 backdrop-blur-xs">
                            <Loader2
                              className="h-6 w-6 animate-spin text-[#E8B24B]"
                              aria-hidden="true"
                            />
                            <span className="text-xs font-medium text-[#F3EFE6]">
                              Generating cartoon anchor...
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9B9CA8]">
                            <span className="font-medium text-[#E8B24B]">
                              {formatSubjectTypeLabel(character.subject_type)}
                            </span>
                            <span className="font-mono text-[11px]">
                              {character.anchor_filename}
                            </span>
                          </div>

                          <h3 className="mt-1.5 font-display text-lg font-semibold text-[#F3EFE6]">
                            {character.name}
                          </h3>

                          <label className="mt-1.5 block text-[11px] text-[#9B9CA8]" htmlFor={`traits-${character.id}`}>
                            {character.description_locked ? 'Locked description' : 'Description'}
                          </label>
                          <textarea
                            id={`traits-${character.id}`}
                            value={traitDrafts[character.id] ?? character.visual_traits}
                            onChange={(event) =>
                              setTraitDrafts((prev) => ({
                                ...prev,
                                [character.id]: event.target.value,
                              }))
                            }
                            rows={3}
                            className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#121520] px-2.5 py-2 text-xs leading-relaxed text-[#F3EFE6] focus:border-[#D99B26] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onLockCharacter(
                                character.id,
                                traitDrafts[character.id] ?? character.visual_traits
                              )
                            }
                            className="mt-2 rounded-lg border border-[#D99B26]/50 px-2.5 py-1.5 text-xs font-medium text-[#E8B24B] hover:bg-[#D99B26]/10 cursor-pointer"
                          >
                            Lock description
                          </button>

                          <p className="mt-2.5 border-t border-white/[0.06] pt-2.5 font-mono text-[11px] leading-relaxed text-[#9B9CA8]">
                            {character.reference_prompt}
                          </p>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyPrompt(character.id, character.reference_prompt)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-2.5 py-1.5 text-xs text-[#D5D0C5] hover:border-white/25 hover:text-[#F3EFE6] whitespace-nowrap cursor-pointer"
                          >
                            {copiedId === character.id ? (
                              <>
                                <Check
                                  className="h-3.5 w-3.5 text-[#E8B24B]"
                                  aria-hidden="true"
                                />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                Copy Prompt
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isGenerating || isBatching}
                            onClick={() => onGenerateAnchor(anchorItem)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D99B26]/50 bg-[#D99B26]/10 px-2.5 py-1.5 text-xs font-medium text-[#E8B24B] hover:bg-[#D99B26]/20 whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            {isGenerating ? (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : character.reference_image_url ? (
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {character.reference_image_url ? 'Regenerate' : 'Generate'}
                          </button>

                          {character.reference_image_url && (
                            <button
                              type="button"
                              disabled={downloadingId === character.id}
                              onClick={() => handleDownloadAnchorPng(anchorItem)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-2.5 py-1.5 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.06] whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              PNG
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Key Locations & Architectural Landmarks */}
          {locations.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-medium text-[#D5D0C5]">
                Locked Architectural & Landmark Locations
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {locations.map((location) => {
                  const isGenerating = generatingAnchorId === location.id;
                  const anchorItem: AnchorSubjectItem = {
                    kind: 'location',
                    data: location,
                  };
                  return (
                    <div
                      key={location.id}
                      className="flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0D14]"
                    >
                      {/* 16:9 Generated Cartoon Landmark Frame */}
                      <div className="relative aspect-video w-full overflow-hidden border-b border-white/[0.07] bg-[#0F1320]">
                        {location.reference_image_url ? (
                          <img
                            src={location.reference_image_url}
                            alt={`Story Bible landmark illustration for ${location.name}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
                            <ImageIcon
                              className="h-5 w-5 text-[#6E707D]"
                              aria-hidden="true"
                            />
                            <p className="text-xs text-[#9B9CA8]">
                              Generate landmark reference
                            </p>
                            <button
                              type="button"
                              disabled={isGenerating || isBatching}
                              onClick={() => onGenerateAnchor(anchorItem)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D99B26] px-2.5 py-1.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#E8B24B] whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                              Generate
                            </button>
                          </div>
                        )}

                        {(location.image_provider ||
                          (location.reference_image_url &&
                            location.reference_image_url.startsWith('data:image/'))) && (() => {
                          const provider: ImageProviderId = location.image_provider || 'gemini';
                          const label = getImageProviderBadgeLabel(provider);
                          return (
                            <span
                              title={`Landmark rendered by ${label}`}
                              className={`pointer-events-none absolute top-3 right-3 z-10 inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-semibold tracking-wide backdrop-blur-xs ${getProviderBadgeTone(
                                provider
                              )}`}
                            >
                              {label}
                            </span>
                          );
                        })()}

                        {isGenerating && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0B0D14]/82 backdrop-blur-xs">
                            <Loader2
                              className="h-5 w-5 animate-spin text-[#E8B24B]"
                              aria-hidden="true"
                            />
                            <span className="text-xs font-medium text-[#F3EFE6]">
                              Generating landmark...
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9B9CA8]">
                            <span className="font-medium text-[#E8B24B]">Key Location</span>
                            <span className="font-mono text-[11px] truncate max-w-[180px]">
                              {location.anchor_filename}
                            </span>
                          </div>

                          <h3 className="mt-1.5 font-display text-lg font-semibold text-[#F3EFE6]">
                            {location.name}
                          </h3>

                          <p className="mt-1.5 text-xs leading-relaxed text-[#C9C6BE]">
                            {location.architecture_and_palette}
                          </p>

                          <div className="mt-2 text-xs text-[#9B9CA8]">
                            <span className="font-medium text-[#D5D0C5]">Lighting: </span>
                            {location.lighting_mood}
                          </div>

                          <p className="mt-2.5 border-t border-white/[0.06] pt-2.5 font-mono text-[11px] leading-relaxed text-[#9B9CA8]">
                            {location.reference_prompt}
                          </p>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyPrompt(location.id, location.reference_prompt)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-2.5 py-1.5 text-xs text-[#D5D0C5] hover:border-white/25 hover:text-[#F3EFE6] whitespace-nowrap cursor-pointer"
                          >
                            {copiedId === location.id ? (
                              <>
                                <Check
                                  className="h-3.5 w-3.5 text-[#E8B24B]"
                                  aria-hidden="true"
                                />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                Copy
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isGenerating || isBatching}
                            onClick={() => onGenerateAnchor(anchorItem)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D99B26]/50 bg-[#D99B26]/10 px-2.5 py-1.5 text-xs font-medium text-[#E8B24B] hover:bg-[#D99B26]/20 whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            {isGenerating ? (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : location.reference_image_url ? (
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {location.reference_image_url ? 'Regenerate' : 'Generate'}
                          </button>

                          {location.reference_image_url && (
                            <button
                              type="button"
                              disabled={downloadingId === location.id}
                              onClick={() => handleDownloadAnchorPng(anchorItem)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-2.5 py-1.5 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.06] whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              PNG
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
