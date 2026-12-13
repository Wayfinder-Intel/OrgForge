import { getMineralLocationInfo } from '../data/mineralLocations';
import type { BlueprintItem, CraftingOrder, MiningBillRow } from '../types/ops';
import { formatBlueprintMeta } from './blueprintCopy';
import { formatMaterialAmount } from './miningBill';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawDiagonalHatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  const step = 11;
  for (let offset = -h; offset < w + h; offset += step) {
    ctx.beginPath();
    ctx.moveTo(x + offset, y + h);
    ctx.lineTo(x + offset + h * 0.75, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCornerTicks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  size: number,
  color: string,
  lineWidth = 3,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  // Top-left
  ctx.beginPath();
  ctx.moveTo(x, y + size);
  ctx.lineTo(x, y);
  ctx.lineTo(x + size, y);
  ctx.stroke();
  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + w - size, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + size);
  ctx.stroke();
  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x, y + h - size);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + size, y + h);
  ctx.stroke();
  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + w - size, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - size);
  ctx.stroke();
  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    let finalLine = current;
    while (ctx.measureText(finalLine).width > maxWidth && finalLine.length > 4) {
      finalLine = `${finalLine.slice(0, -2)}…`;
    }
    lines.push(finalLine);
  }
  return lines;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode PNG image.'));
    }, 'image/png');
  });
}

export async function renderWorkOrderManifestPng(params: {
  order: CraftingOrder;
  blueprint?: BlueprintItem;
  wireframeSrc?: string;
  orgName?: string;
}): Promise<Blob> {
  const { order, blueprint, wireframeSrc, orgName } = params;
  const W = 1200;
  const H = 640;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const isDelivered = order.status === 'Delivered';
  const accent = '#9DA938';
  const accentLight = '#DCE67A';

  // Outer background + frame
  ctx.fillStyle = '#0E1014';
  ctx.fillRect(0, 0, W, H);

  const pad = 28;
  const bx = pad;
  const by = pad;
  const bw = W - pad * 2;
  const bh = H - pad * 2;

  ctx.fillStyle = '#15171C';
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = 'rgba(154, 162, 175, 0.72)';
  ctx.lineWidth = 2;
  ctx.strokeRect(bx, by, bw, bh);
  drawCornerTicks(ctx, bx, by, bw, bh, 18, '#FFFFFF', 4);

  // Top hatch + COMPLETED / DELIVERED title
  const statusTitle = isDelivered ? 'DELIVERED' : 'COMPLETED';
  ctx.font = '700 40px "Barlow", "Segoe UI", sans-serif';
  const titleW = ctx.measureText(statusTitle).width;
  drawDiagonalHatch(ctx, bx + 32, by + 32, bw - 64 - titleW - 28, 26, accent);
  ctx.fillStyle = accentLight;
  ctx.textBaseline = 'top';
  ctx.fillText(statusTitle, bx + bw - 32 - titleW, by + 23);

  // Sub-header metadata
  const shortId = order.id.replace(/^ord-/, '').slice(-6).toUpperCase();
  ctx.font = '600 18px "JetBrains Mono", Consolas, monospace';
  ctx.fillStyle = '#8B929E';
  ctx.fillText(`ORGFORGE // WORK ORDER #OF-${shortId}`, bx + 32, by + 74);
  const orgLabel = (orgName || 'PRODUCTION CENTER').toUpperCase();
  const orgW = ctx.measureText(orgLabel).width;
  ctx.fillText(orgLabel, bx + bw - 32 - orgW, by + 74);

  // Steel strip
  const stripY = by + 108;
  ctx.fillStyle = '#3B4352';
  ctx.fillRect(bx + 1, stripY, bw - 2, 42);
  ctx.font = '700 18px "JetBrains Mono", Consolas, monospace';
  ctx.fillStyle = '#E6E8EC';
  ctx.fillText('// PRODUCTION MANIFEST', bx + 32, stripY + 12);
  const rightTag = isDelivered ? 'COLLECTED // VERIFIED' : 'READY FOR PICKUP';
  const rightTagW = ctx.measureText(rightTag).width;
  ctx.fillStyle = accentLight;
  ctx.fillText(rightTag, bx + bw - 32 - rightTagW, stripY + 12);

  // Right wireframe reticle viewport
  const retSize = 264;
  const retX = bx + bw - 36 - retSize;
  const retY = stripY + 72;
  ctx.fillStyle = '#101216';
  ctx.fillRect(retX, retY, retSize, retSize);
  // Subtle grid inside reticle
  ctx.strokeStyle = 'rgba(139, 146, 158, 0.09)';
  ctx.lineWidth = 1;
  for (let gx = retX + 22; gx < retX + retSize; gx += 22) {
    ctx.beginPath();
    ctx.moveTo(gx, retY);
    ctx.lineTo(gx, retY + retSize);
    ctx.stroke();
  }
  for (let gy = retY + 22; gy < retY + retSize; gy += 22) {
    ctx.beginPath();
    ctx.moveTo(retX, gy);
    ctx.lineTo(retX + retSize, gy);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(59, 67, 82, 0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(retX, retY, retSize, retSize);
  drawCornerTicks(ctx, retX + 8, retY + 8, retSize - 16, retSize - 16, 12, accent, 2.5);

  if (wireframeSrc) {
    const img = await loadImage(wireframeSrc);
    if (img) {
      const imgPad = 24;
      ctx.save();
      ctx.shadowColor = 'rgba(34, 211, 238, 0.28)';
      ctx.shadowBlur = 12;
      ctx.drawImage(img, retX + imgPad, retY + 14, retSize - imgPad * 2, retSize - imgPad * 2 - 14);
      ctx.restore();
    }
  }

  // Micro spec stamp at bottom of reticle
  const specTag = blueprint
    ? [blueprint.size, blueprint.grade].filter(Boolean).join(' · ').toUpperCase() ||
      blueprint.category.toUpperCase()
    : 'SCHEMATIC';
  ctx.font = '600 14px "JetBrains Mono", Consolas, monospace';
  ctx.fillStyle = '#8B929E';
  const specW = ctx.measureText(specTag).width;
  ctx.fillText(specTag, retX + retSize - 14 - specW, retY + retSize - 24);

  // Left body details
  const leftX = bx + 36;
  const leftMaxW = retX - leftX - 36;
  const metaLine = blueprint ? formatBlueprintMeta(blueprint).toUpperCase() : 'PRODUCTION ITEM';
  ctx.font = '700 18px "JetBrains Mono", Consolas, monospace';
  ctx.fillStyle = '#C86428';
  ctx.fillText(metaLine, leftX, stripY + 72);

  ctx.font = '700 42px "Barlow", "Segoe UI", sans-serif';
  ctx.fillStyle = '#F5F7FA';
  const itemLines = wrapText(ctx, `${order.quantity}× ${order.itemName.toUpperCase()}`, leftMaxW, 2);
  itemLines.forEach((line, i) => {
    ctx.fillText(line, leftX, stripY + 104 + i * 48);
  });

  // Key-value grid
  const gridY = stripY + 104 + itemLines.length * 48 + 20;
  ctx.strokeStyle = '#2B323E';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftX, gridY);
  ctx.lineTo(leftX + leftMaxW, gridY);
  ctx.stroke();

  const col2X = leftX + Math.floor(leftMaxW * 0.52);
  const drawField = (fx: number, fy: number, label: string, val: string, valColor = '#E6E8EC') => {
    ctx.font = '600 16px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#6E7685';
    ctx.fillText(label, fx, fy);
    ctx.font = '700 22px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = valColor;
    ctx.fillText(val, fx, fy + 22);
  };

  drawField(leftX, gridY + 18, 'REQUESTER', order.requesterName.toUpperCase(), '#FFFFFF');
  drawField(
    col2X,
    gridY + 18,
    'CRAFTER',
    (order.assignedCrafter || 'ORG CRAFTER').toUpperCase(),
    accentLight,
  );
  drawField(
    leftX,
    gridY + 84,
    'QUALITY TARGET',
    order.qualityPreference === 'High-Q (800+q)' ? 'HIGH-Q (800+Q)' : 'STANDARD',
    order.qualityPreference === 'High-Q (800+q)' ? '#F2A679' : '#B8C0CC',
  );
  drawField(
    col2X,
    gridY + 84,
    'PICKUP STATION',
    (order.pickupLocation || 'UNSPECIFIED').toUpperCase(),
    '#FFFFFF',
  );

  // Note line
  const noteText = order.crafterNote || order.note;
  if (noteText) {
    const noteY = gridY + 154;
    ctx.font = '500 17px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#9AA2AF';
    const wrapped = wrapText(ctx, `NOTE // “${noteText}”`, leftMaxW, 2);
    wrapped.forEach((line, i) => {
      ctx.fillText(line, leftX, noteY + i * 24);
    });
  }

  // Footer strip
  const footY = by + bh - 56;
  ctx.fillStyle = '#101216';
  ctx.fillRect(bx + 1, footY, bw - 2, 55);
  ctx.strokeStyle = '#2B323E';
  ctx.beginPath();
  ctx.moveTo(bx + 1, footY);
  ctx.lineTo(bx + bw - 1, footY);
  ctx.stroke();

  ctx.font = '600 16px "JetBrains Mono", Consolas, monospace';
  ctx.fillStyle = '#6E7685';
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  ctx.fillText(`VERIFIED // ORGFORGE OF-V1.2 · ${dateStr.toUpperCase()}`, bx + 32, footY + 20);

  // Stylised barcode bars on right
  const barEndX = bx + bw - 32;
  const barWidths = [3, 6, 2, 4, 2, 7, 3, 2, 5, 2, 4, 6, 2, 3];
  let cursorX = barEndX;
  ctx.fillStyle = accent;
  for (const w of barWidths) {
    cursorX -= w;
    ctx.fillRect(cursorX, footY + 15, w, 24);
    cursorX -= 4;
  }

  return canvasToBlob(canvas);
}

export async function renderMiningOpManifestPng(params: {
  rows: MiningBillRow[];
  useCscu: boolean;
  scopeLabel: string;
  orgName?: string;
  operatorName?: string;
}): Promise<Blob> {
  const { rows, useCscu, scopeLabel, orgName, operatorName } = params;
  const visibleRows = rows.filter((r) => r.remainingAmount > 0).slice(0, 14);
  const W = 1200;
  const rowH = 54;
  const H = Math.max(460, 290 + visibleRows.length * rowH + 80);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.fillStyle = '#0E1014';
  ctx.fillRect(0, 0, W, H);

  const pad = 28;
  const bx = pad;
  const by = pad;
  const bw = W - pad * 2;
  const bh = H - pad * 2;

  ctx.fillStyle = '#15171C';
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = 'rgba(200, 100, 40, 0.72)';
  ctx.lineWidth = 2;
  ctx.strokeRect(bx, by, bw, bh);
  drawCornerTicks(ctx, bx, by, bw, bh, 18, '#E07839', 4);

  // Header
  const title = 'EXTRACTION OP';
  ctx.font = '700 40px "Barlow", "Segoe UI", sans-serif';
  const titleW = ctx.measureText(title).width;
  drawDiagonalHatch(ctx, bx + 32, by + 32, bw - 64 - titleW - 28, 26, '#C86428');
  ctx.fillStyle = '#F2A679';
  ctx.textBaseline = 'top';
  ctx.fillText(title, bx + bw - 32 - titleW, by + 23);

  ctx.font = '600 18px "JetBrains Mono", Consolas, monospace';
  ctx.fillStyle = '#8B929E';
  ctx.fillText(`ORGFORGE // ${scopeLabel.toUpperCase()}`, bx + 32, by + 74);
  const orgLabel = (orgName || 'PRODUCTION CENTER').toUpperCase();
  const orgW = ctx.measureText(orgLabel).width;
  ctx.fillText(orgLabel, bx + bw - 32 - orgW, by + 74);

  // Strip
  const stripY = by + 108;
  ctx.fillStyle = '#3B4352';
  ctx.fillRect(bx + 1, stripY, bw - 2, 42);
  ctx.font = '700 18px "JetBrains Mono", Consolas, monospace';
  ctx.fillStyle = '#E6E8EC';
  ctx.fillText(`// MATERIAL TARGETS (${useCscu ? 'CSCU' : 'SCU'})`, bx + 32, stripY + 12);
  const opr = `OPR // ${(operatorName || 'CREW').toUpperCase()}`;
  const oprW = ctx.measureText(opr).width;
  ctx.fillStyle = '#DCE67A';
  ctx.fillText(opr, bx + bw - 32 - oprW, stripY + 12);

  // Rows
  let y = stripY + 64;
  if (visibleRows.length === 0) {
    ctx.font = '600 22px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#9DA938';
    ctx.fillText('ALL REQUIRED MATERIALS COVERED IN STOCKPILE.', bx + 36, y + 20);
  } else {
    for (let i = 0; i < visibleRows.length; i++) {
      const row = visibleRows[i];
      const isHq = row.qualityBucket === 'high';
      const loc = getMineralLocationInfo(row.material, row.materialType);
      const bestSpot = loc.stanton[0] ?? loc.pyro[0] ?? loc.nyx[0] ?? 'Stanton / Pyro';

      // Badge
      ctx.fillStyle = isHq ? 'rgba(200, 100, 40, 0.22)' : 'rgba(59, 67, 82, 0.5)';
      ctx.fillRect(bx + 34, y + 4, 58, 28);
      ctx.strokeStyle = isHq ? '#C86428' : '#525D70';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + 34, y + 4, 58, 28);
      ctx.font = '700 16px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = isHq ? '#F2A679' : '#B8C0CC';
      ctx.fillText(isHq ? 'HQ' : 'LQ', bx + 52, y + 10);

      // Material name + location
      ctx.font = '700 22px "Barlow", "Segoe UI", sans-serif';
      ctx.fillStyle = '#F0F2F5';
      const matLabel = `${row.material.toUpperCase()} ${row.materialType.toUpperCase()}`;
      ctx.fillText(matLabel, bx + 110, y + 5);
      const matW = ctx.measureText(matLabel).width;

      ctx.font = '500 16px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#6E7685';
      const spotText = `· ${bestSpot.toUpperCase()}`;
      const maxSpotW = bw - 340 - matW;
      if (maxSpotW > 80) {
        const clippedSpot = wrapText(ctx, spotText, maxSpotW, 1)[0] ?? '';
        ctx.fillText(clippedSpot, bx + 124 + matW, y + 10);
      }

      // Amount on right
      const amtText = formatMaterialAmount(row.remainingAmount, row.unit, useCscu);
      ctx.font = '700 24px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = isHq ? '#DCE67A' : '#E6E8EC';
      const amtW = ctx.measureText(amtText).width;
      ctx.fillText(amtText, bx + bw - 36 - amtW, y + 5);

      // Divider
      if (i < visibleRows.length - 1) {
        ctx.strokeStyle = '#252A34';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx + 34, y + rowH - 8);
        ctx.lineTo(bx + bw - 34, y + rowH - 8);
        ctx.stroke();
      }
      y += rowH;
    }
  }

  // Footer
  const footY = by + bh - 56;
  ctx.fillStyle = '#101216';
  ctx.fillRect(bx + 1, footY, bw - 2, 55);
  ctx.strokeStyle = '#2B323E';
  ctx.beginPath();
  ctx.moveTo(bx + 1, footY);
  ctx.lineTo(bx + bw - 1, footY);
  ctx.stroke();

  ctx.font = '600 16px "JetBrains Mono", Consolas, monospace';
  ctx.fillStyle = '#6E7685';
  ctx.fillText(
    `DROP IN #MINING-OPS · ORGFORGE OF-V1.2 · ${visibleRows.length} TARGET(S)`,
    bx + 32,
    footY + 20,
  );

  const barEndX = bx + bw - 32;
  const barWidths = [3, 6, 2, 4, 2, 7, 3, 2, 5, 2, 4, 6, 2, 3];
  let cursorX = barEndX;
  ctx.fillStyle = '#C86428';
  for (const w of barWidths) {
    cursorX -= w;
    ctx.fillRect(cursorX, footY + 15, w, 24);
    cursorX -= 4;
  }

  return canvasToBlob(canvas);
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  try {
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
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
