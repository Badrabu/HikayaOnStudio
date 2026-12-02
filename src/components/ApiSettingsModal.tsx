import { useEffect, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROXY_URL,
  clearFallbackImageApiKeys,
  getFallbackImageApiKeys,
  normalizeProxyUrl,
  saveFallbackImageApiKeys,
  type FallbackImageApiKeys,
} from '../utils/apiSettings';

interface FallbackApiKeysPanelProps {
  onKeysChanged?: (keys: FallbackImageApiKeys) => void;
  compact?: boolean;
}

export function FallbackApiKeysPanel({
  onKeysChanged,
  compact = false,
}: FallbackApiKeysPanelProps) {
  const [proxyUrlInput, setProxyUrlInput] = useState(DEFAULT_PROXY_URL);
  const [proxyError, setProxyError] = useState<string | null>(null);
  const [nvidiaApiKey, setNvidiaApiKey] = useState('');
  const [hfToken, setHfToken] = useState('');
  const [cloudflareAccountId, setCloudflareAccountId] = useState('');
  const [cloudflareApiToken, setCloudflareApiToken] = useState('');
  const [showNvidia, setShowNvidia] = useState(false);
  const [showHf, setShowHf] = useState(false);
  const [showCfToken, setShowCfToken] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [envStatus, setEnvStatus] = useState<{
    nvidiaEnvConfigured: boolean;
    hfEnvConfigured: boolean;
    cloudflareEnvConfigured: boolean;
    edgeTtsAvailable: boolean;
    nvidiaLlmAvailable: boolean;
  }>({
    nvidiaEnvConfigured: false,
    hfEnvConfigured: false,
    cloudflareEnvConfigured: false,
    edgeTtsAvailable: true,
    nvidiaLlmAvailable: false,
  });
  const [workerHealth, setWorkerHealth] = useState<{
    reachable: boolean;
    workersAiBinding: boolean;
    externalTtsConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    const stored = getFallbackImageApiKeys();
    setProxyUrlInput(stored.proxyUrl);
    setNvidiaApiKey(stored.nvidiaApiKey);
    setHfToken(stored.hfToken);
    setCloudflareAccountId(stored.cloudflareAccountId);
    setCloudflareApiToken(stored.cloudflareApiToken);

    let active = true;
    fetch('/api/media/fallback-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setEnvStatus({
          nvidiaEnvConfigured: Boolean(data.nvidiaEnvConfigured),
          hfEnvConfigured: Boolean(data.hfEnvConfigured),
          cloudflareEnvConfigured: Boolean(data.cloudflareEnvConfigured),
          edgeTtsAvailable: data.edgeTtsAvailable !== false,
          nvidiaLlmAvailable: Boolean(data.nvidiaLlmAvailable),
        });
      })
      .catch(() => {
        // Ignore optional status check errors
      });

    if (stored.proxyUrl) {
      fetch(`${stored.proxyUrl}/`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !data) return;
          const cfg = (data.configured || {}) as Record<string, unknown>;
          setWorkerHealth({
            reachable: Boolean(data.ok),
            workersAiBinding: Boolean(cfg.workersAiBinding),
            externalTtsConfigured: Boolean(
              cfg.elevenLabsTts || cfg.openAiTts || cfg.customTtsUrl
            ),
          });
        })
        .catch(() => {
          if (active) {
            setWorkerHealth({
              reachable: false,
              workersAiBinding: false,
              externalTtsConfigured: false,
            });
          }
        });
    }

    return () => {
      active = false;
    };
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const rawProxy = proxyUrlInput.trim();
    const normalizedProxy = rawProxy ? normalizeProxyUrl(rawProxy) : '';
    if (rawProxy && !normalizedProxy) {
      setProxyError(
        'Enter a valid https:// proxy URL (or leave blank to use the local server).'
      );
      return;
    }
    setProxyError(null);

    const saved = saveFallbackImageApiKeys({
      proxyUrl: normalizedProxy,
      nvidiaApiKey,
      hfToken,
      cloudflareAccountId,
      cloudflareApiToken,
    });
    setProxyUrlInput(saved.proxyUrl);
    setNvidiaApiKey(saved.nvidiaApiKey);
    setHfToken(saved.hfToken);
    setCloudflareAccountId(saved.cloudflareAccountId);
    setCloudflareApiToken(saved.cloudflareApiToken);
    onKeysChanged?.(saved);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2000);
  };

  const handleResetDefaultProxy = () => {
    setProxyUrlInput(DEFAULT_PROXY_URL);
    setProxyError(null);
    const saved = saveFallbackImageApiKeys({
      proxyUrl: DEFAULT_PROXY_URL,
      nvidiaApiKey,
      hfToken,
      cloudflareAccountId,
      cloudflareApiToken,
    });
    onKeysChanged?.(saved);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2000);
  };

  const handleClear = () => {
    clearFallbackImageApiKeys();
    setNvidiaApiKey('');
    setHfToken('');
    setCloudflareAccountId('');
    setCloudflareApiToken('');
    const activeProxy = normalizeProxyUrl(proxyUrlInput);
    onKeysChanged?.({
      proxyUrl: activeProxy,
      nvidiaApiKey: '',
      hfToken: '',
      cloudflareAccountId: '',
      cloudflareApiToken: '',
    });
    setSavedFeedback(false);
  };

  const activeProxyUrl = normalizeProxyUrl(proxyUrlInput);
  const hasNvidia = Boolean(nvidiaApiKey.trim() || envStatus.nvidiaEnvConfigured);
  const hasHf = Boolean(hfToken.trim() || envStatus.hfEnvConfigured);
  const hasCf = Boolean(
    activeProxyUrl ||
      (cloudflareAccountId.trim() && cloudflareApiToken.trim()) ||
      envStatus.cloudflareEnvConfigured
  );
  const hasAnyLocalInput = Boolean(
    nvidiaApiKey || hfToken || cloudflareAccountId || cloudflareApiToken
  );

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* 4-Tier Fallback Chain Summary */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0B0D14] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#E8B24B]">
            4-Tier Automatic Image Fallback Chain · 4s Paced Queue
          </span>
          <span className="font-mono text-[11px] text-[#9B9CA8]">
            Auto-failover on 429 / 503
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border border-[#D99B26]/35 bg-[#D99B26]/8 px-3 py-2">
            <div className="font-semibold text-[#E8B24B]">Tier 1 · Gemini</div>
            <div className="mt-0.5 text-[11px] text-[#D5D0C5]">
              Primary + Story Bible refs
            </div>
          </div>
          <div
            className={`rounded-lg border px-3 py-2 ${
              hasNvidia
                ? 'border-emerald-400/40 bg-emerald-500/10'
                : 'border-white/[0.08] bg-white/[0.02]'
            }`}
          >
            <div
              className={`font-semibold ${
                hasNvidia ? 'text-emerald-300' : 'text-[#9B9CA8]'
              }`}
            >
              Tier 2 · NVIDIA FLUX {hasNvidia ? '· Ready' : ''}
            </div>
            <div className="mt-0.5 text-[11px] text-[#9B9CA8]">
              flux.1-schnell (4 steps)
            </div>
          </div>
          <div
            className={`rounded-lg border px-3 py-2 ${
              hasHf
                ? 'border-sky-400/40 bg-sky-500/10'
                : 'border-white/[0.08] bg-white/[0.02]'
            }`}
          >
            <div
              className={`font-semibold ${hasHf ? 'text-sky-300' : 'text-[#9B9CA8]'}`}
            >
              Tier 3 · HF SDXL {hasHf ? '· Ready' : ''}
            </div>
            <div className="mt-0.5 text-[11px] text-[#9B9CA8]">
              SDXL 1.0 (1024×576)
            </div>
          </div>
          <div
            className={`rounded-lg border px-3 py-2 ${
              hasCf
                ? 'border-orange-400/40 bg-orange-500/10'
                : 'border-white/[0.08] bg-white/[0.02]'
            }`}
          >
            <div
              className={`font-semibold ${
                hasCf ? 'text-orange-300' : 'text-[#9B9CA8]'
              }`}
            >
              Tier 4 · CF FLUX {hasCf ? '· Ready' : ''}
            </div>
            <div className="mt-0.5 text-[11px] text-[#9B9CA8]">
              {activeProxyUrl ? 'Workers AI via Proxy' : 'Workers AI (4 steps)'}
            </div>
          </div>
        </div>

        {/* Zero-Quota Failover Coverage Strip */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/[0.06] pt-2.5 text-[11px] text-[#9B9CA8]">
          <span>
            <strong className="text-emerald-300">Audio TTS:</strong>{' '}
            {workerHealth?.externalTtsConfigured
              ? 'Worker TTS + Free Edge Neural WAV'
              : 'Free Edge Neural Arabic WAV (auto-fallback)'}
          </span>
          <span>
            <strong className="text-emerald-300">Video:</strong> Local 2.5D Motion ($0 auto-fallback)
          </span>
          {envStatus.nvidiaLlmAvailable && (
            <span>
              <strong className="text-emerald-300">Storyboard LLM:</strong> NVIDIA Llama 3.3 70B backup
            </span>
          )}
        </div>
      </div>

      {/* Media & TTS Proxy URL */}
      <div className="rounded-xl border border-[#D99B26]/25 bg-[#0B0D14] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="hikayah-media-proxy-url"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F3EFE6]"
          >
            <Globe className="h-3.5 w-3.5 text-[#E8B24B]" aria-hidden="true" />
            Media &amp; TTS Proxy URL
          </label>
          <div className="flex items-center gap-2">
            {activeProxyUrl && (
              <span
                className={`text-[11px] font-medium ${
                  workerHealth && !workerHealth.reachable
                    ? 'text-amber-300'
                    : 'text-emerald-300'
                }`}
              >
                {workerHealth?.workersAiBinding
                  ? 'Worker Online · CF AI Ready'
                  : workerHealth && !workerHealth.reachable
                    ? 'Proxy Unreachable (using local)'
                    : 'Proxy Active'}
              </span>
            )}
            {proxyUrlInput.trim() !== DEFAULT_PROXY_URL && (
              <button
                type="button"
                onClick={handleResetDefaultProxy}
                className="inline-flex items-center gap-1 rounded-md border border-white/[0.12] px-2 py-0.5 text-[11px] font-medium text-[#D5D0C5] transition-colors hover:border-[#D99B26]/60 hover:text-[#E8B24B] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset Default
              </button>
            )}
          </div>
        </div>
        <input
          id="hikayah-media-proxy-url"
          type="url"
          value={proxyUrlInput}
          onChange={(e) => {
            setProxyUrlInput(e.target.value);
            if (proxyError) setProxyError(null);
          }}
          placeholder={DEFAULT_PROXY_URL}
          autoComplete="off"
          spellCheck={false}
          className="mt-2 w-full rounded-lg border border-white/[0.12] bg-[#121520] px-3 py-2.5 font-mono text-xs text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none"
        />
        {proxyError ? (
          <p className="mt-1.5 text-[11px] text-red-300">{proxyError}</p>
        ) : (
          <p className="mt-1.5 text-[11px] text-[#9B9CA8]">
            Routes fallback image calls (<span className="font-mono text-[#D5D0C5]">/nvidia-flux</span>,{' '}
            <span className="font-mono text-[#D5D0C5]">/hf-flux</span>,{' '}
            <span className="font-mono text-[#D5D0C5]">/cf-flux</span>) and TTS (<span className="font-mono text-[#D5D0C5]">/tts</span>) automatically through your Cloudflare Worker with local fallback.
          </p>
        )}
      </div>

      {/* Input Fields */}
      <div className={`grid grid-cols-1 gap-4 ${compact ? 'sm:grid-cols-2' : 'lg:grid-cols-2'}`}>
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="nvidia-nim-api-key"
              className="block text-xs font-medium text-[#F3EFE6]"
            >
              NVIDIA NIM API Key <span className="font-normal text-[#9B9CA8]">(Tier 2)</span>
            </label>
            {envStatus.nvidiaEnvConfigured && !nvidiaApiKey.trim() && (
              <span className="text-[11px] text-emerald-300">Server Secret Active</span>
            )}
          </div>
          <div className="relative mt-1.5">
            <input
              id="nvidia-nim-api-key"
              type={showNvidia ? 'text' : 'password'}
              value={nvidiaApiKey}
              onChange={(e) => setNvidiaApiKey(e.target.value)}
              placeholder="nvapi-..."
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] py-2.5 pr-10 pl-3 font-mono text-xs text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowNvidia((v) => !v)}
              aria-label={showNvidia ? 'Hide NVIDIA NIM API Key' : 'Show NVIDIA NIM API Key'}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-[#9B9CA8] hover:text-[#F3EFE6] cursor-pointer"
            >
              {showNvidia ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[#9B9CA8]">
            Calls <span className="font-mono text-[#D5D0C5]">black-forest-labs/flux.1-schnell</span> (<span className="font-mono">steps: 4</span>).
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="hf-inference-token"
              className="block text-xs font-medium text-[#F3EFE6]"
            >
              Hugging Face Token <span className="font-normal text-[#9B9CA8]">(Tier 3)</span>
            </label>
            {envStatus.hfEnvConfigured && !hfToken.trim() && (
              <span className="text-[11px] text-sky-300">Server Secret Active</span>
            )}
          </div>
          <div className="relative mt-1.5">
            <input
              id="hf-inference-token"
              type={showHf ? 'text' : 'password'}
              value={hfToken}
              onChange={(e) => setHfToken(e.target.value)}
              placeholder="hf_..."
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] py-2.5 pr-10 pl-3 font-mono text-xs text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowHf((v) => !v)}
              aria-label={showHf ? 'Hide Hugging Face Token' : 'Show Hugging Face Token'}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-[#9B9CA8] hover:text-[#F3EFE6] cursor-pointer"
            >
              {showHf ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[#9B9CA8]">
            Calls <span className="font-mono text-[#D5D0C5]">stable-diffusion-xl-base-1.0</span> (1024×576).
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="cf-account-id"
              className="block text-xs font-medium text-[#F3EFE6]"
            >
              Cloudflare Account ID <span className="font-normal text-[#9B9CA8]">(Tier 4 · Optional)</span>
            </label>
            {envStatus.cloudflareEnvConfigured && !cloudflareAccountId.trim() && (
              <span className="text-[11px] text-orange-300">Server Secret Active</span>
            )}
          </div>
          <input
            id="cf-account-id"
            type="text"
            value={cloudflareAccountId}
            onChange={(e) => setCloudflareAccountId(e.target.value)}
            placeholder="32-char Cloudflare Account ID"
            autoComplete="off"
            spellCheck={false}
            className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] px-3 py-2.5 font-mono text-xs text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-[#9B9CA8]">
            Optional when using the Cloudflare Worker proxy; required for direct Workers AI calls.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="cf-api-token"
              className="block text-xs font-medium text-[#F3EFE6]"
            >
              Cloudflare API Token <span className="font-normal text-[#9B9CA8]">(Tier 4 · Optional)</span>
            </label>
            {envStatus.cloudflareEnvConfigured && !cloudflareApiToken.trim() && (
              <span className="text-[11px] text-orange-300">Server Secret Active</span>
            )}
          </div>
          <div className="relative mt-1.5">
            <input
              id="cf-api-token"
              type={showCfToken ? 'text' : 'password'}
              value={cloudflareApiToken}
              onChange={(e) => setCloudflareApiToken(e.target.value)}
              placeholder="Cloudflare Workers AI Bearer Token"
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] py-2.5 pr-10 pl-3 font-mono text-xs text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowCfToken((v) => !v)}
              aria-label={showCfToken ? 'Hide Cloudflare API Token' : 'Show Cloudflare API Token'}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-[#9B9CA8] hover:text-[#F3EFE6] cursor-pointer"
            >
              {showCfToken ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[#9B9CA8]">
            Calls <span className="font-mono text-[#D5D0C5]">@cf/black-forest-labs/flux-1-schnell</span> (<span className="font-mono">num_steps: 4</span>).
          </p>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
        <div className="flex items-center gap-1.5 text-[11px] text-[#9B9CA8]">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#E8B24B]" aria-hidden="true" />
          <span>
            Saved locally in this browser’s <span className="font-mono">localStorage</span> and routed via the configured proxy.
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasAnyLocalInput && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs font-medium text-[#9B9CA8] transition-colors hover:border-red-400/50 hover:text-red-200 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear Keys
            </button>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D99B26] px-4 py-1.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#E8B24B] cursor-pointer"
          >
            {savedFeedback ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Saved
              </>
            ) : (
              <>
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Save Settings
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}

interface ApiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeysChanged?: (keys: FallbackImageApiKeys) => void;
}

export function ApiSettingsModal({
  isOpen,
  onClose,
  onKeysChanged,
}: ApiSettingsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080E]/82 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#121520] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-6 py-5">
          <div>
            <div className="text-xs font-medium text-[#E8B24B]">
              Settings · Media Proxy &amp; 4-Tier Image Fallback Configuration
            </div>
            <h2
              id="api-settings-modal-title"
              className="mt-1 font-display text-2xl font-semibold text-[#F3EFE6]"
            >
              Proxy &amp; Quota-Proof Fallback APIs
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9B9CA8]">
              Fallback image calls and TTS route automatically through the configured Cloudflare Worker proxy. Add optional NVIDIA NIM, Hugging Face SDXL, or Cloudflare credentials for multi-tier failover on HTTP 429 or 503.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API settings modal"
            className="rounded-lg p-1.5 text-[#9B9CA8] transition-colors hover:bg-white/[0.06] hover:text-[#F3EFE6] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6">
          <FallbackApiKeysPanel compact onKeysChanged={onKeysChanged} />
        </div>
      </div>
    </div>
  );
}
