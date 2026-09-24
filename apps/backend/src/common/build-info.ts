/** Runtime build metadata (dev-only: no production image baking). */
export type BuildInfo = {
  gitSha: string;
  gitShaShort: string;
  buildTime: string | null;
  dirty: boolean;
};

export function getBuildInfo(): BuildInfo {
  const gitSha = process.env.GIT_SHA?.trim() || 'unknown';
  const gitShaShort = process.env.GIT_SHA_SHORT?.trim() || (gitSha === 'unknown' ? 'unknown' : gitSha.slice(0, 12));
  const buildTime = process.env.BUILD_TIME?.trim() || null;
  const dirty = process.env.GIT_DIRTY === '1' || process.env.GIT_DIRTY === 'true';
  return { gitSha, gitShaShort, buildTime: buildTime === 'unknown' ? null : buildTime, dirty };
}
