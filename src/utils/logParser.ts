import type { BlueprintItem } from '../types/ops';

export interface ReconciledBlueprint {
  rawName: string;
  blueprintId: string;
  blueprintName: string;
  matchType: 'exact' | 'normalized';
}

export interface LogParseResult {
  matchedIds: string[];
  matchedTerms: Record<string, string[]>;
  reconciled: ReconciledBlueprint[];
  unmatchedBlueprints: string[];
  rawBlueprintCount: number;
  filesScanned: number;
  detectedHandle?: string;
}

export interface ScanProgress {
  scannedFiles: number;
  totalFiles: number;
  currentFile: string;
}

const CHUNK_SIZE_BYTES = 2 * 1024 * 1024;
const RECEIVED_BP_REGEX = /Received Blueprint:\s*([^:\r\n]+)/gi;
const SC_ENGINE_LOG_REGEX = /(?:^<\d{4}-\d{2}-\d{2}T|\bReceived Blueprint:|\[Notice\]|CryEngine)/im;
const SUPPORTED_EXTENSIONS = ['.log', '.txt', '.json', '.csv'];

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAliasPattern(alias: string): RegExp {
  const escaped = escapeRegex(alias.trim());
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
}

function normalizeBlueprintKey(input: string): string {
  return input
    .toLowerCase()
    .replace(
      /\b(blueprint|shield generator|quantum drive|power plant|mining laser|cooler|laser cannon|ballistic cannon|ship weapon)\b/g,
      ' ',
    )
    .replace(/[^a-z0-9]+/g, '');
}

function flattenJsonValues(value: unknown, out: string[]): void {
  if (typeof value === 'string' || typeof value === 'number') {
    out.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      flattenJsonValues(item, out);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      out.push(key);
      flattenJsonValues(nested, out);
    }
  }
}

function extractStructuredCorpus(rawText: string, fileName?: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '';

  const isJson =
    fileName?.toLowerCase().endsWith('.json') ||
    ((trimmed.startsWith('{') || trimmed.startsWith('[')) &&
      (trimmed.endsWith('}') || trimmed.endsWith(']')));

  if (isJson) {
    try {
      const parsed = JSON.parse(trimmed);
      const tokens: string[] = [];
      flattenJsonValues(parsed, tokens);
      return `${trimmed}\n${tokens.join('\n')}`;
    } catch {
      // Fall back to raw text if JSON is malformed
    }
  }

  return rawText;
}

function reconcileSingleName(
  rawName: string,
  catalog: BlueprintItem[],
): ReconciledBlueprint | null {
  // Pass 1: exact alias / name boundary match
  for (const item of catalog) {
    const candidates = Array.from(new Set([item.name, item.id, ...item.aliases].filter(Boolean)));
    for (const candidate of candidates) {
      if (candidate.length < 3) continue;
      if (buildAliasPattern(candidate).test(rawName)) {
        return {
          rawName,
          blueprintId: item.id,
          blueprintName: item.name,
          matchType: 'exact',
        };
      }
    }
  }

  // Pass 2: normalized key match (handles punctuation/hyphen/underscore/suffix variations
  // such as "VaporBlock", "FR66_Shield", "Helix-I", "Hofstede_S1")
  const normalizedTarget = normalizeBlueprintKey(rawName);
  if (normalizedTarget.length >= 3) {
    for (const item of catalog) {
      const candidates = Array.from(new Set([item.name, ...item.aliases].filter(Boolean)));
      for (const candidate of candidates) {
        const normalizedCandidate = normalizeBlueprintKey(candidate);
        if (
          normalizedCandidate.length >= 3 &&
          (normalizedTarget === normalizedCandidate ||
            normalizedTarget.includes(normalizedCandidate) ||
            normalizedCandidate.includes(normalizedTarget))
        ) {
          return {
            rawName,
            blueprintId: item.id,
            blueprintName: item.name,
            matchType: 'normalized',
          };
        }
      }
    }
  }

  return null;
}

function matchCatalogInStructuredText(
  corpus: string,
  catalog: BlueprintItem[],
): ReconciledBlueprint[] {
  const hits: ReconciledBlueprint[] = [];
  for (const item of catalog) {
    const candidates = Array.from(new Set([item.name, item.id, ...item.aliases].filter(Boolean)));
    for (const candidate of candidates) {
      if (candidate.length < 3) continue;
      if (buildAliasPattern(candidate).test(corpus)) {
        hits.push({
          rawName: candidate,
          blueprintId: item.id,
          blueprintName: item.name,
          matchType: 'exact',
        });
        break;
      }
    }
  }
  return hits;
}

function extractReceivedBlueprintsFromText(text: string): string[] {
  const found: string[] = [];
  RECEIVED_BP_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = RECEIVED_BP_REGEX.exec(text)) !== null) {
    const bpName = match[1]?.trim();
    if (bpName) {
      found.push(bpName);
    }
  }
  return found;
}

function isStarCitizenEngineLog(rawText: string, fileName?: string): boolean {
  const lower = fileName?.toLowerCase() ?? '';
  if (lower.endsWith('.json') || lower.endsWith('.csv')) return false;
  if (SC_ENGINE_LOG_REGEX.test(rawText)) return true;
  if (lower.endsWith('.log') && rawText.length > 32 * 1024) return true;
  return false;
}

export function parseBlueprintLog(
  rawText: string,
  catalog: BlueprintItem[],
  fileName?: string,
): LogParseResult {
  const matchedSet = new Set<string>();
  const matchedTerms: Record<string, string[]> = {};
  const reconciledMap = new Map<string, ReconciledBlueprint>();
  const unmatchedSet = new Set<string>();
  const rawBlueprints = extractReceivedBlueprintsFromText(rawText);

  const recordReconciled = (entry: ReconciledBlueprint) => {
    matchedSet.add(entry.blueprintId);
    const existing = matchedTerms[entry.blueprintId] ?? [];
    if (!existing.includes(entry.rawName)) {
      matchedTerms[entry.blueprintId] = [...existing, entry.rawName];
    }
    const dedupeKey = `${entry.blueprintId}::${entry.rawName.toLowerCase()}`;
    if (!reconciledMap.has(dedupeKey)) {
      reconciledMap.set(dedupeKey, entry);
    }
  };

  if (rawBlueprints.length > 0 || isStarCitizenEngineLog(rawText, fileName)) {
    const uniqueRawNames = Array.from(new Set(rawBlueprints));
    for (const bpName of uniqueRawNames) {
      const match = reconcileSingleName(bpName, catalog);
      if (match) {
        recordReconciled(match);
      } else {
        unmatchedSet.add(bpName);
      }
    }
  } else {
    const corpus = extractStructuredCorpus(rawText, fileName);
    if (corpus) {
      for (const hit of matchCatalogInStructuredText(corpus, catalog)) {
        recordReconciled(hit);
      }
    }
  }

  const handleMatch = rawText.match(
    /(?:character|miner|handle|player|user)\s*[:=]\s*["']?([a-z0-9_@.-]{2,32})["']?/i,
  );

  return {
    matchedIds: Array.from(matchedSet),
    matchedTerms,
    reconciled: Array.from(reconciledMap.values()),
    unmatchedBlueprints: Array.from(unmatchedSet).sort((a, b) => a.localeCompare(b)),
    rawBlueprintCount: rawBlueprints.length,
    filesScanned: 1,
    detectedHandle: handleMatch?.[1],
  };
}

function readBlobSliceViaFileReader(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(new Error('Failed to read log chunk locally via FileReader.'));
    };
    reader.readAsText(blob);
  });
}

async function scanLargeLogFile(
  file: File,
  catalog: BlueprintItem[],
): Promise<LogParseResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.json') || lower.endsWith('.csv') || file.size <= CHUNK_SIZE_BYTES) {
    const text = await readBlobSliceViaFileReader(file);
    return parseBlueprintLog(text, catalog, file.name);
  }

  const matchedSet = new Set<string>();
  const matchedTerms: Record<string, string[]> = {};
  const reconciledMap = new Map<string, ReconciledBlueprint>();
  const unmatchedSet = new Set<string>();
  let rawBlueprintCount = 0;
  let detectedHandle: string | undefined;
  let remainder = '';

  for (let offset = 0; offset < file.size; offset += CHUNK_SIZE_BYTES) {
    const slice = file.slice(offset, Math.min(offset + CHUNK_SIZE_BYTES, file.size));
    const chunkText = await readBlobSliceViaFileReader(slice);
    const combined = remainder + chunkText;
    const isLastChunk = offset + CHUNK_SIZE_BYTES >= file.size;

    let processText = combined;
    if (!isLastChunk) {
      const lastNewline = combined.lastIndexOf('\n');
      if (lastNewline >= 0) {
        processText = combined.slice(0, lastNewline + 1);
        remainder = combined.slice(lastNewline + 1);
      } else {
        remainder = combined;
        continue;
      }
    } else {
      remainder = '';
    }

    const foundInChunk = extractReceivedBlueprintsFromText(processText);
    rawBlueprintCount += foundInChunk.length;

    for (const bpName of foundInChunk) {
      const match = reconcileSingleName(bpName, catalog);
      if (match) {
        matchedSet.add(match.blueprintId);
        const existing = matchedTerms[match.blueprintId] ?? [];
        if (!existing.includes(bpName)) {
          matchedTerms[match.blueprintId] = [...existing, bpName];
        }
        const dedupeKey = `${match.blueprintId}::${bpName.toLowerCase()}`;
        if (!reconciledMap.has(dedupeKey)) {
          reconciledMap.set(dedupeKey, match);
        }
      } else {
        unmatchedSet.add(bpName);
      }
    }

    if (!detectedHandle) {
      const handleMatch = processText.match(
        /(?:character|miner|handle|player|user)\s*[:=]\s*["']?([a-z0-9_@.-]{2,32})["']?/i,
      );
      detectedHandle = handleMatch?.[1];
    }
  }

  return {
    matchedIds: Array.from(matchedSet),
    matchedTerms,
    reconciled: Array.from(reconciledMap.values()),
    unmatchedBlueprints: Array.from(unmatchedSet).sort((a, b) => a.localeCompare(b)),
    rawBlueprintCount,
    filesScanned: 1,
    detectedHandle,
  };
}

export function isSupportedLogFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export async function scanLogFiles(
  files: File[],
  catalog: BlueprintItem[],
  onProgress?: (progress: ScanProgress) => void,
): Promise<LogParseResult> {
  const eligible = files.filter(isSupportedLogFile);
  const matchedSet = new Set<string>();
  const matchedTerms: Record<string, string[]> = {};
  const reconciledMap = new Map<string, ReconciledBlueprint>();
  const unmatchedSet = new Set<string>();
  let rawBlueprintCount = 0;
  let detectedHandle: string | undefined;

  for (let i = 0; i < eligible.length; i += 1) {
    const file = eligible[i];
    onProgress?.({
      scannedFiles: i,
      totalFiles: eligible.length,
      currentFile: file.name,
    });

    const partial = await scanLargeLogFile(file, catalog);
    rawBlueprintCount += partial.rawBlueprintCount;
    if (!detectedHandle && partial.detectedHandle) {
      detectedHandle = partial.detectedHandle;
    }

    for (const id of partial.matchedIds) {
      matchedSet.add(id);
      const merged = new Set([...(matchedTerms[id] ?? []), ...(partial.matchedTerms[id] ?? [])]);
      matchedTerms[id] = Array.from(merged);
    }

    for (const entry of partial.reconciled) {
      const dedupeKey = `${entry.blueprintId}::${entry.rawName.toLowerCase()}`;
      if (!reconciledMap.has(dedupeKey)) {
        reconciledMap.set(dedupeKey, entry);
      }
    }

    for (const extra of partial.unmatchedBlueprints) {
      unmatchedSet.add(extra);
    }
  }

  onProgress?.({
    scannedFiles: eligible.length,
    totalFiles: eligible.length,
    currentFile: '',
  });

  return {
    matchedIds: Array.from(matchedSet),
    matchedTerms,
    reconciled: Array.from(reconciledMap.values()),
    unmatchedBlueprints: Array.from(unmatchedSet).sort((a, b) => a.localeCompare(b)),
    rawBlueprintCount,
    filesScanned: eligible.length,
    detectedHandle,
  };
}
