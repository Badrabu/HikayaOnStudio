import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  AI_STUDIO_JSON_SCHEMA,
  STYLE_LOCK,
  SYSTEM_INSTRUCTION,
  type ParableStoryboard,
} from '../types/storyboard';
import { type FallbackImageApiKeys } from '../utils/apiSettings';
import {
  buildBatchPromptsText,
  buildMarkdownScript,
  triggerFileDownload,
} from '../utils/editorial';
import { FallbackApiKeysPanel } from './ApiSettingsModal';

interface AIStudioSetupViewProps {
  storyboard: ParableStoryboard;
  onFallbackKeysChanged?: (keys: FallbackImageApiKeys) => void;
}

export function AIStudioSetupView({
  storyboard,
  onFallbackKeysChanged,
}: AIStudioSetupViewProps) {
  const [copiedBlock, setCopiedBlock] = useState<'system' | 'schema' | 'lock' | null>(
    null
  );

  const schemaJson = JSON.stringify(AI_STUDIO_JSON_SCHEMA, null, 2);

  const handleCopy = async (id: 'system' | 'schema' | 'lock', text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedBlock(id);
    setTimeout(() => setCopiedBlock(null), 1800);
  };

  const slug = storyboard.title_en
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  return (
    <section className="mx-auto max-w-[1360px] px-6 py-10 space-y-10">
      <div className="border-b border-white/[0.08] pb-6">
        <div className="text-xs text-[#E8B24B]">
          Option A · Google AI Studio Parity & Production Export Desk
        </div>
        <h1 className="mt-2 font-display text-4xl font-semibold text-[#F3EFE6]">
          AI Studio Setup & Exports
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#9B9CA8]">
          Configure optional image fallback keys (NVIDIA NIM, Hugging Face SDXL, &amp; Cloudflare Workers AI) for 429-proof batch generation, copy the System Instructions and JSON Schema, or export the active {storyboard.scenes.length}-scene storyboard.
        </p>
      </div>

      {/* Image Fallback API Configuration Panel */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6 space-y-4">
        <div>
          <div className="text-xs text-[#E8B24B]">
            API Configuration · 4-Tier Automatic 429 / 503 Image Fallback
          </div>
          <h2 className="mt-1 font-display text-2xl font-semibold text-[#F3EFE6]">
            Fallback Image Providers (NVIDIA NIM, Hugging Face SDXL &amp; Cloudflare AI)
          </h2>
        </div>
        <FallbackApiKeysPanel onKeysChanged={onFallbackKeysChanged} />
      </div>

      {/* Production Export Desk */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-[#F3EFE6]">
            Export Active Storyboard
          </h2>
          <span className="text-xs text-[#9B9CA8]">
            {storyboard.title_en} · {storyboard.scenes.length} Scenes
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                `${slug}-storyboard.json`,
                JSON.stringify(storyboard, null, 2),
                'application/json;charset=utf-8'
              )
            }
            className="flex flex-col items-start rounded-xl border border-white/[0.1] bg-[#0B0D14] p-4 text-left transition-colors hover:border-[#D99B26]/60 cursor-pointer"
          >
            <Download className="h-4 w-4 text-[#E8B24B]" aria-hidden="true" />
            <span className="mt-3 text-sm font-semibold text-[#F3EFE6]">
              Structured JSON
            </span>
            <span className="mt-1 text-xs text-[#9B9CA8]">
              Full {storyboard.scenes.length}-scene schema payload
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                `${slug}-script.md`,
                buildMarkdownScript(storyboard),
                'text/markdown;charset=utf-8'
              )
            }
            className="flex flex-col items-start rounded-xl border border-white/[0.1] bg-[#0B0D14] p-4 text-left transition-colors hover:border-[#D99B26]/60 cursor-pointer"
          >
            <Download className="h-4 w-4 text-[#E8B24B]" aria-hidden="true" />
            <span className="mt-3 text-sm font-semibold text-[#F3EFE6]">
              Director’s Script
            </span>
            <span className="mt-1 text-xs text-[#9B9CA8]">
              Markdown Arabic master + English reference
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                `${slug}-prompts.txt`,
                buildBatchPromptsText(storyboard),
                'text/plain;charset=utf-8'
              )
            }
            className="flex flex-col items-start rounded-xl border border-white/[0.1] bg-[#0B0D14] p-4 text-left transition-colors hover:border-[#D99B26]/60 cursor-pointer"
          >
            <Download className="h-4 w-4 text-[#E8B24B]" aria-hidden="true" />
            <span className="mt-3 text-sm font-semibold text-[#F3EFE6]">
              Image & Motion Prompts
            </span>
            <span className="mt-1 text-xs text-[#9B9CA8]">
              All {storyboard.scenes.length} style-locked prompts
            </span>
          </button>
        </div>
      </div>

      {/* 3-Step AI Studio Setup Reference */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#9B9CA8]">Step 01 · Top Bar</div>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#F3EFE6]">
                  System Instructions
                </h2>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('system', SYSTEM_INSTRUCTION)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3.5 py-1.5 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.05] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedBlock === 'system' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#E8B24B]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Instructions
                  </>
                )}
              </button>
            </div>
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-[#0B0D14] p-4 font-mono text-xs leading-relaxed text-[#D5D0C5]">
              {SYSTEM_INSTRUCTION}
            </pre>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#9B9CA8]">Mandatory Suffix</div>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#F3EFE6]">
                  Visual Style Lock
                </h2>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('lock', STYLE_LOCK)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3.5 py-1.5 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.05] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedBlock === 'lock' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#E8B24B]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Lock
                  </>
                )}
              </button>
            </div>
            <p className="mt-3 rounded-xl border border-white/[0.07] bg-[#0B0D14] p-4 font-mono text-xs leading-relaxed text-[#E8B24B]">
              {STYLE_LOCK}
            </p>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="flex h-full flex-col rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#9B9CA8]">
                  Step 02 · Right Panel → Structured Output → JSON Schema
                </div>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#F3EFE6]">
                  Structured Output JSON Schema
                </h2>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('schema', schemaJson)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D99B26] px-3.5 py-1.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedBlock === 'schema' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy JSON Schema
                  </>
                )}
              </button>
            </div>

            <pre className="mt-4 max-h-[560px] flex-1 overflow-auto rounded-xl border border-white/[0.07] bg-[#0B0D14] p-4 font-mono text-[11.5px] leading-relaxed text-[#C9C6BE]">
              {schemaJson}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
