import {
  computeConcentricFleetLayout,
  type FleetMassShipItem,
} from '../components/FleetMassView';
import type { AggregatedHull, OrgFleetStats } from '../types/hangar';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function copyOrDownloadBlob(
  blob: Blob | null,
  filename: string,
): Promise<'copied' | 'downloaded' | 'failed'> {
  if (!blob) return 'failed';

  try {
    if (navigator.clipboard && 'ClipboardItem' in window) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    }
  } catch {
    // Fall back to download
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export function buildFleetDiscordText(
  orgName: string,
  hulls: AggregatedHull[],
  stats: OrgFleetStats,
): string {
  const lines: string[] = [
    `## // ORGFORGE FLEET MANIFEST — ${orgName.toUpperCase()}`,
    `**${stats.totalHulls} Hulls** · **${stats.uniqueModels} Models** · **${stats.capitalCount} Capitals** · **${stats.pilotCount} Pilots** (${stats.pledgeCount} Pledge / ${stats.auecCount} In-Game)`,
    '',
  ];

  for (const h of hulls) {
    const ownerNames = Array.from(new Set(h.owners.map((o) => o.username)));
    const ownerPreview =
      ownerNames.length <= 4
        ? ownerNames.join(', ')
        : `${ownerNames.slice(0, 4).join(', ')} +${ownerNames.length - 4}`;
    lines.push(
      `- **${h.totalCount}× ${h.template.manufacturer} ${h.template.name}** _(${h.template.roleTags.join(', ')})_ — ${ownerPreview}`,
    );
  }

  return lines.join('\n');
}

export async function renderFleetCardPng(
  orgName: string,
  hulls: AggregatedHull[],
  stats: OrgFleetStats,
): Promise<Blob | null> {
  const cols = 4;
  const maxTiles = Math.min(hulls.length, 24);
  const shown = hulls.slice(0, maxTiles);
  const overflowCount = hulls.length - shown.length;
  const rows = Math.max(1, Math.ceil(shown.length / cols));

  const width = 1120;
  const headerH = 118;
  const padX = 28;
  const gap = 14;
  const tileW = Math.floor((width - padX * 2 - gap * (cols - 1)) / cols);
  const tileH = 146;
  const footerH = overflowCount > 0 ? 58 : 42;
  const height = headerH + rows * tileH + (rows - 1) * gap + footerH + 20;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#121316';
  ctx.fillRect(0, 0, width, height);

  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, 'rgba(138, 52, 38, 0.32)');
  grad.addColorStop(0.5, 'rgba(59, 67, 82, 0.25)');
  grad.addColorStop(1, 'rgba(23, 25, 30, 0.9)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headerH);

  ctx.fillStyle = '#3B4352';
  ctx.fillRect(0, 0, width, 28);
  ctx.fillStyle = '#E6E8EC';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText('// ORGFORGE · FLEET HANGAR REGISTRY', padX, 18);
  ctx.fillStyle = '#B8C0CC';
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const rightTag = `SNAPSHOT · ${dateStr.toUpperCase()}`;
  ctx.fillText(rightTag, width - padX - ctx.measureText(rightTag).width, 18);

  ctx.fillStyle = '#89A7C7';
  ctx.fillRect(0, 28, width, 3);

  ctx.fillStyle = '#ECEEF2';
  ctx.font = '700 28px "Barlow", system-ui, sans-serif';
  ctx.fillText(`${orgName.toUpperCase()} // FLEET MANIFEST`, padX, 68);

  const statItems = [
    { label: 'TOTAL HULLS', value: String(stats.totalHulls), color: '#DCE67A' },
    { label: 'MODELS', value: String(stats.uniqueModels), color: '#89A7C7' },
    { label: 'CAPITALS', value: String(stats.capitalCount), color: '#F2A679' },
    { label: 'PILOTS', value: String(stats.pilotCount), color: '#E6E8EC' },
    { label: 'PLEDGE / IN-GAME', value: `${stats.pledgeCount} / ${stats.auecCount}`, color: '#B8C0CC' },
  ];

  let sx = padX;
  ctx.font = '600 11px "JetBrains Mono", monospace';
  for (const item of statItems) {
    const labelText = `${item.label}: `;
    ctx.fillStyle = '#8B929E';
    ctx.fillText(labelText, sx, 96);
    sx += ctx.measureText(labelText).width;
    ctx.fillStyle = item.color;
    ctx.fillText(item.value, sx, 96);
    sx += ctx.measureText(item.value).width + 24;
  }

  ctx.strokeStyle = 'rgba(139, 146, 158, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, headerH);
  ctx.lineTo(width, headerH);
  ctx.stroke();

  const images = await Promise.all(shown.map((h) => loadImage(h.template.wireframeUrl)));

  for (let i = 0; i < shown.length; i++) {
    const hull = shown[i];
    const img = images[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (tileW + gap);
    const y = headerH + 16 + row * (tileH + gap);

    ctx.fillStyle = '#17191E';
    ctx.fillRect(x, y, tileW, tileH);
    ctx.strokeStyle = 'rgba(139, 146, 158, 0.24)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, tileW - 1, tileH - 1);

    ctx.fillStyle = '#101216';
    ctx.fillRect(x + 1, y + 1, tileW - 2, 86);

    if (img) {
      const maxW = tileW - 14;
      const maxH = 78;
      const scale = Math.min(maxW / img.width, maxH / img.height, 1);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, x + (tileW - dw) / 2, y + 1 + (86 - dh) / 2, dw, dh);
    }

    const countLabel = `×${hull.totalCount}`;
    ctx.font = '700 12px "JetBrains Mono", monospace';
    const badgeW = Math.max(30, ctx.measureText(countLabel).width + 12);
    ctx.fillStyle = '#89A7C7';
    ctx.fillRect(x + tileW - badgeW - 6, y + 6, badgeW, 20);
    ctx.fillStyle = '#121316';
    ctx.fillText(countLabel, x + tileW - badgeW, y + 20);

    ctx.fillStyle = '#ECEEF2';
    ctx.font = '700 13px "Barlow", system-ui, sans-serif';
    ctx.fillText(hull.template.name.toUpperCase().slice(0, 26), x + 10, y + 105);

    ctx.fillStyle = '#8B929E';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    const sub = `${hull.template.manufacturer} · ${hull.template.roleTags[0] ?? 'Ship'}`;
    ctx.fillText(sub.slice(0, 32), x + 10, y + 121);

    const uniqueOwners = Array.from(new Set(hull.owners.map((o) => o.username)));
    const ownersStr =
      uniqueOwners.length <= 2
        ? uniqueOwners.join(', ')
        : `${uniqueOwners.slice(0, 2).join(', ')} +${uniqueOwners.length - 2}`;
    ctx.fillStyle = '#9DA938';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillText(ownersStr.slice(0, 32), x + 10, y + 137);
  }

  const footerY = height - 18;
  ctx.fillStyle = '#6E7685';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  if (overflowCount > 0) {
    ctx.fillText(
      `+${overflowCount} additional hull model${overflowCount === 1 ? '' : 's'} in OrgForge Hangar`,
      padX,
      footerY - 16,
    );
  }
  ctx.fillText('ORGFORGE // STAR CITIZEN OPERATIONS SUITE', padX, footerY);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function renderPersonalCardsPng(
  pilotName: string,
  items: FleetMassShipItem[],
): Promise<Blob | null> {
  const cols = 4;
  const maxTiles = Math.min(items.length, 24);
  const shown = items.slice(0, maxTiles);
  const overflowCount = items.length - shown.length;
  const rows = Math.max(1, Math.ceil(shown.length / cols));

  const width = 1120;
  const headerH = 112;
  const padX = 28;
  const gap = 14;
  const tileW = Math.floor((width - padX * 2 - gap * (cols - 1)) / cols);
  const tileH = 142;
  const footerH = overflowCount > 0 ? 58 : 42;
  const height = headerH + rows * tileH + (rows - 1) * gap + footerH + 20;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#121316';
  ctx.fillRect(0, 0, width, height);

  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, 'rgba(138, 52, 38, 0.3)');
  grad.addColorStop(0.5, 'rgba(59, 67, 82, 0.25)');
  grad.addColorStop(1, 'rgba(23, 25, 30, 0.9)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headerH);

  ctx.fillStyle = '#3B4352';
  ctx.fillRect(0, 0, width, 28);
  ctx.fillStyle = '#E6E8EC';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText('// ORGFORGE · PERSONAL HANGAR', padX, 18);
  ctx.fillStyle = '#B8C0CC';
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const rightTag = `SNAPSHOT · ${dateStr.toUpperCase()}`;
  ctx.fillText(rightTag, width - padX - ctx.measureText(rightTag).width, 18);

  ctx.fillStyle = '#9DA938';
  ctx.fillRect(0, 28, width, 3);

  ctx.fillStyle = '#ECEEF2';
  ctx.font = '700 28px "Barlow", system-ui, sans-serif';
  ctx.fillText(`${pilotName.toUpperCase()} // PERSONAL HANGAR`, padX, 68);

  const pledgeCount = items.filter((i) => i.ownership === 'pledge').length;
  const capitalCount = items.filter((i) => i.template.roleTags.includes('Capital')).length;
  const statLine = `TOTAL HULLS: ${items.length}    CAPITALS: ${capitalCount}    PLEDGE: ${pledgeCount}    IN-GAME: ${items.length - pledgeCount}`;
  ctx.fillStyle = '#DCE67A';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText(statLine, padX, 94);

  const images = await Promise.all(shown.map((s) => loadImage(s.template.wireframeUrl)));

  for (let i = 0; i < shown.length; i++) {
    const item = shown[i];
    const img = images[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (tileW + gap);
    const y = headerH + 16 + row * (tileH + gap);

    ctx.fillStyle = '#17191E';
    ctx.fillRect(x, y, tileW, tileH);
    ctx.strokeStyle = 'rgba(139, 146, 158, 0.24)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, tileW - 1, tileH - 1);

    ctx.fillStyle = '#101216';
    ctx.fillRect(x + 1, y + 1, tileW - 2, 84);

    if (img) {
      const maxW = tileW - 14;
      const maxH = 76;
      const scale = Math.min(maxW / img.width, maxH / img.height, 1);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, x + (tileW - dw) / 2, y + 1 + (84 - dh) / 2, dw, dh);
    }

    if (item.ownership === 'pledge') {
      ctx.fillStyle = '#89A7C7';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillText('$ PLEDGE', x + tileW - 60, y + 18);
    }

    ctx.fillStyle = '#ECEEF2';
    ctx.font = '700 13px "Barlow", system-ui, sans-serif';
    ctx.fillText(item.template.name.toUpperCase().slice(0, 26), x + 10, y + 102);

    ctx.fillStyle = '#8B929E';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillText(
      `${item.template.manufacturer} · ${item.template.roleTags[0] ?? 'Ship'}`.slice(0, 32),
      x + 10,
      y + 118,
    );

    if (item.callsign) {
      ctx.fillStyle = '#DCE67A';
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillText(`"${item.callsign}"`.slice(0, 30), x + 10, y + 133);
    }
  }

  const footerY = height - 18;
  ctx.fillStyle = '#6E7685';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  if (overflowCount > 0) {
    ctx.fillText(
      `+${overflowCount} additional ship${overflowCount === 1 ? '' : 's'} in OrgForge Hangar`,
      padX,
      footerY - 16,
    );
  }
  ctx.fillText('ORGFORGE // STAR CITIZEN OPERATIONS SUITE', padX, footerY);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function renderFleetMassPng(
  title: string,
  subtitle: string,
  items: FleetMassShipItem[],
  accentHex = '#89A7C7',
): Promise<Blob | null> {
  const width = 1600;
  const headerH = 98;
  const footerH = 34;
  const stageH = 868;
  const height = headerH + stageH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Base dark holotable background
  ctx.fillStyle = '#0E1014';
  ctx.fillRect(0, 0, width, height);

  // Subtle grid on stage
  ctx.strokeStyle = 'rgba(139, 146, 158, 0.05)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < width; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx, headerH);
    ctx.lineTo(gx, headerH + stageH);
    ctx.stroke();
  }
  for (let gy = headerH; gy < headerH + stageH; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  // Radial glow
  const cxStage = width / 2;
  const cyStage = headerH + stageH / 2;
  const radial = ctx.createRadialGradient(cxStage, cyStage, 20, cxStage, cyStage, width * 0.45);
  radial.addColorStop(0, 'rgba(137, 167, 199, 0.11)');
  radial.addColorStop(1, 'rgba(14, 16, 20, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, headerH, width, stageH);

  // Compute exact same concentric armada layout
  const { placed, bounds } = computeConcentricFleetLayout(items);
  const scaleX = (width - 64) / bounds.width;
  const scaleY = (stageH - 48) / bounds.height;
  const scale = Math.min(scaleX, scaleY, 3.6);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;

  // Concentric radar rings centered on armada core
  const coreX = cxStage - centerX * scale;
  const coreY = cyStage - centerY * scale;
  ctx.save();
  ctx.strokeStyle = 'rgba(90, 101, 119, 0.22)';
  ctx.setLineDash([6, 6]);
  for (const r of [180, 340, 520, 720]) {
    ctx.beginPath();
    ctx.ellipse(coreX, coreY, r * 1.5 * scale, r * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Deduplicate image loads by URL
  const uniqueUrls = Array.from(new Set(placed.map((p) => p.item.template.wireframeUrl)));
  const loadedPairs = await Promise.all(
    uniqueUrls.map(async (u) => [u, await loadImage(u)] as const),
  );
  const imgMap = new Map(loadedPairs);

  // Draw all unique ships
  for (const p of placed) {
    const img = imgMap.get(p.item.template.wireframeUrl);
    if (!img) continue;
    const drawBoxW = p.w * scale;
    const drawBoxH = p.h * scale;
    const imgScale = Math.min(drawBoxW / img.width, drawBoxH / img.height);
    const dw = img.width * imgScale;
    const dh = img.height * imgScale;
    const dx = cxStage + (p.x - centerX) * scale - dw / 2;
    const dy = cyStage + (p.y - centerY) * scale - dh / 2;

    ctx.save();
    if (p.rank === 0) {
      ctx.shadowColor = 'rgba(200, 100, 40, 0.35)';
      ctx.shadowBlur = 14;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  // Header bar
  const padX = 32;
  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, 'rgba(138, 52, 38, 0.38)');
  grad.addColorStop(0.5, 'rgba(59, 67, 82, 0.28)');
  grad.addColorStop(1, 'rgba(23, 25, 30, 0.96)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headerH);

  ctx.fillStyle = '#3B4352';
  ctx.fillRect(0, 0, width, 28);
  ctx.fillStyle = '#E6E8EC';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText('// ORGFORGE · FLEET ARMADA VIEW', padX, 18);

  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const rightTag = `SNAPSHOT · ${dateStr.toUpperCase()}`;
  ctx.fillStyle = '#B8C0CC';
  ctx.fillText(rightTag, width - padX - ctx.measureText(rightTag).width, 18);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 28, width, 3);

  ctx.fillStyle = '#ECEEF2';
  ctx.font = '700 28px "Barlow", system-ui, sans-serif';
  ctx.fillText(title.toUpperCase(), padX, 66);

  ctx.fillStyle = '#DCE67A';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, padX, 86);

  // Footer
  ctx.fillStyle = '#14161B';
  ctx.fillRect(0, height - footerH, width, footerH);
  ctx.fillStyle = '#6E7685';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.fillText('ORGFORGE // STAR CITIZEN OPERATIONS SUITE', padX, height - 13);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function copyOrDownloadFleetCard(
  orgName: string,
  hulls: AggregatedHull[],
  stats: OrgFleetStats,
): Promise<'copied' | 'downloaded' | 'failed'> {
  const blob = await renderFleetCardPng(orgName, hulls, stats);
  return copyOrDownloadBlob(
    blob,
    `orgforge-fleet-${orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
  );
}

export async function copyOrDownloadPersonalCards(
  pilotName: string,
  items: FleetMassShipItem[],
): Promise<'copied' | 'downloaded' | 'failed'> {
  const blob = await renderPersonalCardsPng(pilotName, items);
  return copyOrDownloadBlob(
    blob,
    `orgforge-hangar-${pilotName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
  );
}

export async function copyOrDownloadFleetMassPng(
  title: string,
  subtitle: string,
  items: FleetMassShipItem[],
  slug: string,
  accentHex = '#89A7C7',
): Promise<'copied' | 'downloaded' | 'failed'> {
  const blob = await renderFleetMassPng(title, subtitle, items, accentHex);
  return copyOrDownloadBlob(
    blob,
    `orgforge-armada-${slug.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
  );
}
