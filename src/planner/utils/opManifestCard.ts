import type { EventShip, PlannerEvent, ShipTemplate } from '../types/planner';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

/**
 * Orders ships so every carrier is immediately followed by its embarked ships
 * (flagged with `indented: true`) for crystal-clear hierarchy.
 */
function orderShipsHierarchically(
  ships: EventShip[],
): { ship: EventShip; indented: boolean; parent?: EventShip }[] {
  const shipById = new Map(ships.map((s) => [s.id, s]));
  const result: { ship: EventShip; indented: boolean; parent?: EventShip }[] = [];
  const placed = new Set<string>();

  const topLevel = ships.filter(
    (s) => !s.attachedToShipId || !shipById.has(s.attachedToShipId),
  );

  for (const ship of topLevel) {
    if (placed.has(ship.id)) continue;
    placed.add(ship.id);
    result.push({ ship, indented: false });

    const children = ships.filter((c) => c.attachedToShipId === ship.id);
    for (const child of children) {
      if (placed.has(child.id)) continue;
      placed.add(child.id);
      result.push({ ship: child, indented: true, parent: ship });
    }
  }

  // Fallback for any circular or orphaned references
  for (const ship of ships) {
    if (!placed.has(ship.id)) {
      result.push({ ship, indented: false });
    }
  }

  return result;
}

/**
 * Generates a Discord-ready plain-text / markdown mission brief for quick pasting.
 */
export function buildOpDiscordText(
  event: PlannerEvent,
  shipTemplates: ShipTemplate[],
  shareUrl: string,
): string {
  const startStr = new Date(event.startTimeUtc).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  const tentIds = new Set(
    event.attendees.filter((a) => a.status === 'tentative').map((a) => a.userId),
  );
  const attendingCount = event.attendees.filter(
    (a) => a.status === 'attending' || a.status === 'tentative',
  ).length;

  const lines: string[] = [
    `## [${event.opType.toUpperCase()}] ${event.title}`,
    `**Host:** ${event.hostUsername} · **When:** ${startStr} (${event.durationMinutes}m)`,
    `**Staging:** ${event.location}`,
  ];
  if (event.description) lines.push(`> ${event.description}`);

  lines.push('', `### Fleet & Crew (${event.ships.length} Ships · ${attendingCount} Attending)`);
  const ordered = orderShipsHierarchically(event.ships);

  for (const { ship, indented, parent } of ordered) {
    const tpl = shipTemplates.find((t) => t.id === ship.shipTemplateId);
    const prefix = indented ? '  └ ' : '- ';
    const parentNote = parent
      ? ` *(Aboard ${parent.callsign || shipTemplates.find((t) => t.id === parent.shipTemplateId)?.name})*`
      : '';
    lines.push(
      `${prefix}**${tpl?.name ?? 'Ship'}**${ship.callsign ? ` "${ship.callsign}"` : ''}${parentNote}`,
    );
    for (const slot of ship.slots.filter((s) => !s.isClosed)) {
      const slotPrefix = indented ? '      - ' : '  - ';
      if (slot.assignees.length === 0) {
        lines.push(`${slotPrefix}${slot.label}: *[OPEN]*`);
      } else {
        const names = slot.assignees
          .map((a) => `${a.username}${tentIds.has(a.userId) ? ' (Tentative)' : ''}`)
          .join(', ');
        lines.push(`${slotPrefix}${slot.label}: ${names}`);
      }
    }
  }

  for (const sq of event.squads) {
    const names =
      sq.assignees.length === 0
        ? '*[OPEN]*'
        : sq.assignees
            .map((a) => `${a.username}${tentIds.has(a.userId) ? ' (Tentative)' : ''}`)
            .join(', ');
    lines.push(`- **[${sq.teamType.toUpperCase()}] ${sq.name}:** ${names}`);
  }

  lines.push('', `**Join / Sign Up:** ${shareUrl}`);
  return lines.join('\n');
}

/**
 * Renders a compact, high-legibility (860px wide) OrgForge SC Refinery Op Manifest PNG
 * with larger readable typography, concise ship wireframes, and indented embarked craft
 * directly beneath their parent carrier.
 */
export async function generateOpManifestPng(
  event: PlannerEvent,
  shipTemplates: ShipTemplate[],
  shareUrl: string,
): Promise<Blob> {
  const W = 860;
  const pad = 30;
  const indentPx = 38;

  const tentIds = new Set(
    event.attendees.filter((a) => a.status === 'tentative').map((a) => a.userId),
  );
  const attendingCount = event.attendees.filter(
    (a) => a.status === 'attending' || a.status === 'tentative',
  ).length;

  // Preload unique ship wireframe images
  const imageMap = new Map<string, HTMLImageElement>();
  const uniqueUrls = Array.from(
    new Set(
      event.ships
        .map((s) => shipTemplates.find((t) => t.id === s.shipTemplateId)?.wireframeUrl)
        .filter((u): u is string => Boolean(u)),
    ),
  );
  await Promise.all(
    uniqueUrls.map(async (url) => {
      const img = await loadImage(url);
      if (img) imageMap.set(url, img);
    }),
  );

  const orderedShips = orderShipsHierarchically(event.ships);

  // Use a 2-column slot grid for ships with >3 open stations so the card stays tight & readable
  const shipRowMetrics = orderedShips.map(({ ship, indented }) => {
    const openSlots = ship.slots.filter((sl) => !sl.isClosed);
    const twoCol = openSlots.length > 3;
    const slotRows = twoCol ? Math.ceil(openSlots.length / 2) : Math.max(1, openSlots.length);
    const minH = indented ? 84 : 104;
    const rowH = Math.max(minH, 46 + slotRows * 24 + 10);
    return { openSlots, twoCol, rowH };
  });

  const totalShipsH = shipRowMetrics.reduce((acc, m, idx) => {
    const gap = orderedShips[idx + 1]?.indented ? 8 : 12;
    return acc + m.rowH + gap;
  }, 0);
  const totalSquadsH = event.squads.length > 0 ? event.squads.length * 64 + 34 : 0;
  const descH = event.description ? 56 : 10;
  const H = Math.max(460, 214 + descH + totalShipsH + totalSquadsH + 62);

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Background matte graphite + smooth vertical warm top sheen (no hard seam)
  ctx.fillStyle = '#121316';
  ctx.fillRect(0, 0, W, H);
  const topGrad = ctx.createLinearGradient(0, 0, 0, 215);
  topGrad.addColorStop(0, 'rgba(138, 52, 38, 0.34)');
  topGrad.addColorStop(0.55, 'rgba(72, 38, 36, 0.14)');
  topGrad.addColorStop(1, 'rgba(18, 19, 22, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, 215);

  // Outer frame + olive corner registration ticks
  ctx.strokeStyle = 'rgba(139, 146, 158, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = '#9DA938';
  ctx.lineWidth = 2;
  const tk = 13;
  ctx.beginPath();
  ctx.moveTo(10, 10 + tk); ctx.lineTo(10, 10); ctx.lineTo(10 + tk, 10);
  ctx.moveTo(W - 10 - tk, 10); ctx.lineTo(W - 10, 10); ctx.lineTo(W - 10, 10 + tk);
  ctx.moveTo(10, H - 10 - tk); ctx.lineTo(10, H - 10); ctx.lineTo(10 + tk, H - 10);
  ctx.moveTo(W - 10 - tk, H - 10); ctx.lineTo(W - 10, H - 10); ctx.lineTo(W - 10, H - 10 - tk);
  ctx.stroke();

  // Header Strip
  ctx.fillStyle = '#3B4352';
  ctx.fillRect(pad, 24, W - pad * 2, 28);
  ctx.fillStyle = '#E6E8EC';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText(`// ORGFORGE OPS PLANNER  ·  MISSION MANIFEST`, pad + 10, 42);
  ctx.fillStyle = '#9DA938';
  ctx.textAlign = 'right';
  ctx.fillText(
    `${event.opType.toUpperCase()}  ·  ${event.ships.length} SHIPS  ·  ${attendingCount} CREW`,
    W - pad - 10,
    42,
  );
  ctx.textAlign = 'left';

  // Op Title (bold & easy to read)
  ctx.fillStyle = '#ECEEF2';
  ctx.font = '700 28px "Barlow", "Inter", sans-serif';
  ctx.fillText(event.title.toUpperCase(), pad, 86);

  // Metadata 2 clean lines (large, readable even on mobile Discord)
  const startStr = new Date(event.startTimeUtc).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillStyle = '#9DA938';
  ctx.fillText(`HOST: ${event.hostUsername}`, pad, 114);
  ctx.fillStyle = '#D3D8E0';
  ctx.fillText(`WHEN: ${startStr} (${event.durationMinutes}m)`, pad + 215, 114);

  ctx.fillStyle = '#F2A679';
  ctx.fillText(`STAGING: ${event.location}`, pad, 136);

  // Concise description
  let y = 160;
  if (event.description) {
    ctx.fillStyle = '#B0B8C5';
    ctx.font = '400 14px "Inter", sans-serif';
    const descLines = wrapText(ctx, event.description, W - pad * 2, 2);
    for (const line of descLines) {
      ctx.fillText(line, pad, y);
      y += 20;
    }
    y += 10;
  }

  // Divider
  ctx.fillStyle = '#262C36';
  ctx.fillRect(pad, y, W - pad * 2, 1);
  y += 22;

  // FLEET & CREW SECTION
  ctx.fillStyle = '#9DA938';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText('// FLEET & ROLE ASSIGNMENTS', pad, y);
  y += 12;

  for (let i = 0; i < orderedShips.length; i++) {
    const { ship, indented, parent } = orderedShips[i];
    const tpl = shipTemplates.find((t) => t.id === ship.shipTemplateId);
    const { openSlots, twoCol, rowH } = shipRowMetrics[i];

    const rowX = indented ? pad + indentPx : pad;
    const rowW = W - pad - rowX;

    // Subtle L-bracket connector for embarked hangar ships
    if (indented) {
      ctx.strokeStyle = 'rgba(110, 163, 196, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pad + 16, y - 10);
      ctx.lineTo(pad + 16, y + Math.round(rowH / 2));
      ctx.lineTo(rowX - 4, y + Math.round(rowH / 2));
      ctx.stroke();
      ctx.fillStyle = '#6EA3C4';
      ctx.beginPath();
      ctx.arc(rowX - 4, y + Math.round(rowH / 2), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ship card panel
    ctx.fillStyle = indented ? '#141820' : '#171A20';
    ctx.fillRect(rowX, y, rowW, rowH);
    ctx.strokeStyle = indented ? 'rgba(110, 163, 196, 0.35)' : 'rgba(139, 146, 158, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(rowX, y, rowW, rowH);

    // Compact Wireframe thumbnail
    const wfW = indented ? 86 : 114;
    const wfH = rowH - 16;
    const wfX = rowX + 8;
    const wfY = y + 8;
    ctx.fillStyle = '#0D0F13';
    ctx.fillRect(wfX, wfY, wfW, wfH);
    ctx.strokeStyle = '#262C36';
    ctx.strokeRect(wfX, wfY, wfW, wfH);

    const img = tpl ? imageMap.get(tpl.wireframeUrl) : undefined;
    if (img) {
      const ratio = Math.min((wfW - 8) / img.width, (wfH - 8) / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(img, wfX + (wfW - dw) / 2, wfY + (wfH - dh) / 2, dw, dh);
    }

    // Ship Title
    const textX = wfX + wfW + 14;
    ctx.fillStyle = '#ECEEF2';
    ctx.font = indented
      ? '700 16px "Barlow", "Inter", sans-serif'
      : '700 19px "Barlow", "Inter", sans-serif';
    const shipTitle = `${tpl?.name ?? 'Ship'}${ship.callsign ? `  "${ship.callsign}"` : ''}`;
    ctx.fillText(shipTitle.toUpperCase(), textX, y + 26);

    // Right-side badge (Embarked or Carrier Hangar count)
    ctx.textAlign = 'right';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    if (indented && parent) {
      const parentName =
        parent.callsign ||
        shipTemplates.find((t) => t.id === parent.shipTemplateId)?.name ||
        'CARRIER';
      ctx.fillStyle = '#7DD3FC';
      ctx.fillText(`HANGAR · ${parentName.toUpperCase()}`, rowX + rowW - 12, y + 24);
    } else if (ship.carrierCapacity) {
      const embarkedCount = event.ships.filter((s) => s.attachedToShipId === ship.id).length;
      ctx.fillStyle = '#9DA938';
      ctx.fillText(`CARRIER ${embarkedCount}/${ship.carrierCapacity}`, rowX + rowW - 12, y + 24);
    }
    ctx.textAlign = 'left';

    // Crew & Role assignments (bold, readable 13px font; 2 columns if >3 stations)
    const availW = rowX + rowW - textX - 12;
    const colW = twoCol ? Math.floor(availW / 2) : availW;
    ctx.font = '600 13px "JetBrains Mono", monospace';

    openSlots.forEach((slot, idx) => {
      const col = twoCol ? idx % 2 : 0;
      const r = twoCol ? Math.floor(idx / 2) : idx;
      const sx = textX + col * colW;
      const sy = y + 48 + r * 24;

      const shortLabel =
        slot.label.length > 18 && twoCol ? `${slot.label.slice(0, 17)}…` : slot.label;
      ctx.fillStyle = '#8B929E';
      ctx.fillText(`${shortLabel}:`, sx, sy);

      const labelW = ctx.measureText(`${shortLabel}: `).width;
      if (slot.assignees.length === 0) {
        ctx.fillStyle = '#F2A679';
        ctx.fillText('OPEN', sx + labelW, sy);
      } else {
        const names = slot.assignees
          .map((a) => `${a.username}${tentIds.has(a.userId) ? ' [TENT]' : ''}`)
          .join(', ');
        const anyTent = slot.assignees.some((a) => tentIds.has(a.userId));
        ctx.fillStyle = anyTent ? '#C084FC' : '#DCE67A';
        ctx.fillText(names, sx + labelW, sy);
      }
    });

    const gap = orderedShips[i + 1]?.indented ? 8 : 12;
    y += rowH + gap;
  }

  // Standalone Squads
  if (event.squads.length > 0) {
    y += 6;
    ctx.fillStyle = '#F2A679';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText('// STANDALONE SQUADS', pad, y);
    y += 10;

    for (const sq of event.squads) {
      ctx.fillStyle = '#171A20';
      ctx.fillRect(pad, y, W - pad * 2, 54);
      ctx.strokeStyle = 'rgba(200, 100, 40, 0.45)';
      ctx.strokeRect(pad, y, W - pad * 2, 54);

      ctx.fillStyle = '#F2A679';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.fillText(`[${sq.teamType.toUpperCase()}] ${sq.name}`, pad + 12, y + 22);

      ctx.font = '600 13px "JetBrains Mono", monospace';
      if (sq.assignees.length === 0) {
        ctx.fillStyle = '#8B929E';
        ctx.fillText('OPEN STAGING BUCKET', pad + 12, y + 43);
      } else {
        const names = sq.assignees
          .map((a) => `${a.username}${tentIds.has(a.userId) ? ' [TENT]' : ''}`)
          .join(' · ');
        ctx.fillStyle = '#ECEEF2';
        ctx.fillText(names, pad + 12, y + 43);
      }
      y += 62;
    }
  }

  // Footer
  ctx.fillStyle = '#262C36';
  ctx.fillRect(pad, H - 46, W - pad * 2, 1);
  ctx.fillStyle = '#8B929E';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText(`JOIN: ${shareUrl}`, pad, H - 23);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9DA938';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText('ORGFORGE // OPS PLANNER', W - pad, H - 23);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate Op Manifest PNG'));
    }, 'image/png');
  });
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<boolean> {
  try {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export function downloadPngBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
