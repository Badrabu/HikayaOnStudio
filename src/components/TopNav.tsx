import { FileJson, FolderCheck, FolderOpen, KeyRound } from 'lucide-react';

export type StudioTab = 'storyboard' | 'shorts' | 'voiceover' | 'setup';

interface TopNavProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  onOpenComposer: () => void;
  onOpenImportJson: () => void;
  onOpenApiSettings: () => void;
  configuredFallbackCount: number;
  baseDriveFolderName: string | null;
  driveFallbackActive: boolean;
  onSelectBaseDriveFolder: () => void;
}

const NAV_ITEMS: { id: StudioTab; label: string }[] = [
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'shorts', label: 'Shorts Cut' },
  { id: 'voiceover', label: 'Voiceover' },
  { id: 'setup', label: 'AI Studio Setup' },
];

export function TopNav({
  activeTab,
  onSelectTab,
  onOpenComposer,
  onOpenImportJson,
  onOpenApiSettings,
  configuredFallbackCount,
  baseDriveFolderName,
  driveFallbackActive,
  onSelectBaseDriveFolder,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0B0D14]/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1360px] min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <button
          type="button"
          onClick={() => onSelectTab('storyboard')}
          className="font-display text-2xl font-semibold tracking-tight text-[#F3EFE6] transition-opacity hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B26] rounded"
        >
          Hikayah
        </button>

        <nav
          aria-label="Primary studio sections"
          className="hidden lg:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B26] rounded ${
                  isActive
                    ? 'text-[#F3EFE6]'
                    : 'text-[#9B9CA8] hover:text-[#F3EFE6]'
                }`}
              >
                {item.label}
                <span
                  className={`absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#D99B26] transition-opacity duration-150 ${
                    isActive ? 'opacity-100' : 'opacity-0'
                  }`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </nav>

        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onOpenApiSettings}
            title="Configure optional NVIDIA NIM & Hugging Face fallback image keys"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium tracking-wide transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B26] ${
              configuredFallbackCount > 0
                ? 'border-emerald-400/45 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                : 'border-white/[0.14] bg-transparent text-[#F3EFE6] hover:border-[#D99B26]/65 hover:text-[#E8B24B]'
            }`}
          >
            <KeyRound
              className={`h-3.5 w-3.5 ${
                configuredFallbackCount > 0 ? 'text-emerald-300' : ''
              }`}
              aria-hidden="true"
            />
            <span className="hidden xl:inline">
              {configuredFallbackCount > 0
                ? `API Keys (${configuredFallbackCount})`
                : 'API Keys'}
            </span>
          </button>

          <button
            type="button"
            onClick={onSelectBaseDriveFolder}
            title={
              baseDriveFolderName
                ? `Saving episode versions directly to local folder: ${baseDriveFolderName}`
                : driveFallbackActive
                  ? 'Direct folder picking is blocked by iframe permissions; Save Episode Version will export a versioned ZIP automatically.'
                  : 'Select your local Google Drive folder (e.g., Hikayah_Studio) to save versioned episode folders directly.'
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium tracking-wide transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B26] ${
              baseDriveFolderName
                ? 'border-emerald-400/50 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                : 'border-white/[0.14] bg-transparent text-[#F3EFE6] hover:border-[#D99B26]/65 hover:text-[#E8B24B]'
            }`}
          >
            {baseDriveFolderName ? (
              <FolderCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden max-w-[170px] truncate sm:inline">
              {baseDriveFolderName
                ? `Drive: ${baseDriveFolderName}`
                : 'Select Base Drive Folder'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenImportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-transparent px-3 py-2 text-xs font-medium tracking-wide text-[#F3EFE6] transition-colors duration-150 hover:border-[#D99B26]/65 hover:text-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B26]"
          >
            <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Import Storyboard JSON</span>
            <span className="sm:hidden">Import JSON</span>
          </button>

          <button
            type="button"
            onClick={onOpenComposer}
            className="rounded-lg bg-[#D99B26] px-3.5 py-2 text-xs font-semibold tracking-wide text-[#0B0D14] transition-colors duration-150 hover:bg-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B24B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0D14]"
          >
            New Parable
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile studio sections"
        className="flex md:hidden items-center gap-5 overflow-x-auto border-t border-white/[0.06] px-6 py-2.5 text-xs font-medium"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive ? 'text-[#E8B24B]' : 'text-[#9B9CA8]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
