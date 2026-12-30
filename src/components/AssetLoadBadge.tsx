import React, { useEffect, useState } from 'react';
import { getAssetState, subscribeAssetProgress, type AssetLoadState } from '../three/assetLoader';

interface AssetLoadBadgeProps {
  urls: string[];
  className?: string;
}

/**
 * Displays real byte-level download progress for active GLB car assets.
 * Automatically hides once all tracked assets finish loading.
 */
export const AssetLoadBadge: React.FC<AssetLoadBadgeProps> = ({ urls, className = '' }) => {
  const [states, setStates] = useState<Record<string, AssetLoadState>>(() => {
    const init: Record<string, AssetLoadState> = {};
    for (const url of urls) {
      init[url] = getAssetState(url);
    }
    return init;
  });

  useEffect(() => {
    const urlSet = new Set(urls);
    const sync: Record<string, AssetLoadState> = {};
    for (const url of urls) {
      sync[url] = getAssetState(url);
    }
    setStates(sync);

    return subscribeAssetProgress((st) => {
      if (!urlSet.has(st.url)) return;
      setStates((prev) => ({ ...prev, [st.url]: st }));
    });
  }, [urls.join('|')]);

  const loadingList = urls
    .map((u) => states[u])
    .filter((s): s is AssetLoadState => Boolean(s) && s.status === 'loading');

  if (loadingList.length === 0) return null;

  const avgPct = Math.round(
    loadingList.reduce((acc, s) => acc + s.progress, 0) / loadingList.length
  );
  const totalMb =
    loadingList.reduce((acc, s) => acc + s.totalBytes, 0) / (1024 * 1024);
  const loadedMb =
    loadingList.reduce((acc, s) => acc + s.loadedBytes, 0) / (1024 * 1024);

  return (
    <div
      className={`pointer-events-none glass-panel rounded-xl px-3 py-2 flex items-center gap-2.5 text-[11px] border border-[#00e5ff]/40 ${className}`}
    >
      <div className="w-3.5 h-3.5 rounded-full border-2 border-[#00e5ff]/30 border-t-[#00e5ff] animate-spin shrink-0" />
      <div className="min-w-[140px]">
        <div className="flex items-center justify-between gap-2 font-mono-tech">
          <span className="text-zinc-200 font-semibold uppercase tracking-wider text-[10px]">
            Loading {loadingList.length > 1 ? `${loadingList.length} Cars` : 'Car GLB'}
          </span>
          <span className="text-[#00e5ff] font-bold">{avgPct}%</span>
        </div>
        <div className="h-1 bg-zinc-900 rounded-full overflow-hidden mt-1">
          <div
            className="h-full bg-[#00e5ff] transition-all duration-150"
            style={{ width: `${avgPct}%` }}
          />
        </div>
        {totalMb > 0 && (
          <div className="text-[9px] text-zinc-400 font-mono-tech mt-0.5">
            {loadedMb.toFixed(1)} / {totalMb.toFixed(1)} MB
          </div>
        )}
      </div>
    </div>
  );
};
