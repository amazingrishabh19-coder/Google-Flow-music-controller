import JSZip from 'jszip';
import { generateWorkspaceFiles } from './pluginGenerator';
import type { PluginConfig, ProductionPlan } from '../types/orchestrator';

export async function downloadAntigravityPluginZip(
  config: PluginConfig,
  plan: ProductionPlan,
  overrides?: Record<string, string>
): Promise<void> {
  const zip = new JSZip();
  const rootFolder = zip.folder(config.workspaceDir || 'music-video-studio');
  if (!rootFolder) return;

  const files = {
    ...generateWorkspaceFiles(config, plan),
    ...(overrides ?? {}),
  };

  for (const [relativePath, content] of Object.entries(files)) {
    rootFolder.file(relativePath, content);
  }

  // Include placeholder directories matching rules/AGENTS.md asset paths
  rootFolder.file('assets/audio/.gitkeep', '# Place Flow Music downloaded track.wav / track.mp3 here\n');
  rootFolder.file('assets/video/.gitkeep', '# Place Google Flow downloaded scene_01.mp4 ... clips here\n');
  rootFolder.file('output/.gitkeep', '# Final muxed music video outputs appear here\n');

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${config.workspaceDir || 'flow-av-orchestrator'}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
