import { describe, expect, it } from 'vitest';
import {
  shouldEscalateToFlash,
  type RawVisionPayload,
} from '../../netlify/functions/_lib/vaultVisionServer';
import { matchMaterialName, snapToValidMaterialQuality } from '../vault/data/materialsCatalog';
import {
  addLotsToVault,
  applyDeductionPlan,
  getVaultMaterialCoverage,
  moveLotsToStation,
  planCraftDeduction,
  removeLotsAtStation,
} from '../vault/utils/vaultLedger';
import {
  mergeRefineryCards,
  normalizeVisionPayload,
} from '../vault/utils/vaultParser';

describe('Material Vault Gemini Vision & Ledger', () => {
  it('canonicalizes SC 4.x ores, multi-word materials, gems, and salvage', () => {
    expect(matchMaterialName('STILERON')?.name).toBe('Stileron');
    expect(matchMaterialName('PRESSURIZED ICE')?.name).toBe('Pressurized Ice');
    expect(matchMaterialName('CONSTRUCTION MATERIALS')?.category).toBe('salvage');
    expect(matchMaterialName('SADARYX')?.unit).toBe('units');
    expect(matchMaterialName('INERT MATERIALS')).toBeNull();

    // Discrete ore & gem quality snapping (starcitizen.tools/Ore_quality)
    expect(snapToValidMaterialQuality('Torite', 282)).toBe(262);
    expect(snapToValidMaterialQuality('Aluminum', 310)).toBe(318);
    expect(snapToValidMaterialQuality('Bexalite', 382)).toBe(302);
    expect(snapToValidMaterialQuality('Bexalite', 832)).toBe(632);
    expect(snapToValidMaterialQuality('Borase', 504)).toBe(584);
    expect(snapToValidMaterialQuality('Feynmaline', 769)).toBe(769);
    expect(snapToValidMaterialQuality('Construction Materials', 0)).toBe(0);
  });

  it('keeps clean Pyro/Fabricator scans on Flash-Lite and escalates Levski/overlays/mismatches to Flash', () => {
    const cleanPyro: RawVisionPayload = {
      mode: 'refinery',
      station: 'Pyro Gateway',
      cards: [
        {
          workOrderNumber: 1,
          status: 'completed',
          reportedTotalCscu: 199,
          rows: [
            { material: 'Torite', quality: 661, quantity: 122 },
            { material: 'Corundum', quality: 665, quantity: 76 },
          ],
        },
      ],
    };
    expect(shouldEscalateToFlash(cleanPyro)).toBe(false);

    // Levski with a mismatched sum (1135 vs 3781) escalates to Flash; exact sum stays on Flash-Lite
    const levskiMismatch: RawVisionPayload = {
      mode: 'refinery',
      station: 'Levski',
      cards: [
        {
          workOrderNumber: 1,
          status: 'completed',
          reportedTotalCscu: 3781,
          rows: [{ material: 'Torite', quality: 262, quantity: 1135 }],
        },
      ],
    };
    expect(shouldEscalateToFlash(levskiMismatch)).toBe(true);

    const mismatchShot: RawVisionPayload = {
      mode: 'refinery',
      station: 'Pyro Gateway',
      cards: [
        {
          workOrderNumber: 2,
          status: 'completed',
          reportedTotalCscu: 220,
          rows: [{ material: 'Pressurized Ice', quality: 659, quantity: 173 }],
        },
      ],
    };
    expect(shouldEscalateToFlash(mismatchShot)).toBe(true);

    const overlayShot: RawVisionPayload = {
      mode: 'refinery',
      station: 'Ruin Station',
      confirmDeliveryDetected: true,
      cards: [
        {
          workOrderNumber: 1,
          status: 'completed',
          reportedTotalCscu: 13115,
          rows: [
            { material: 'Construction Materials', quality: 0, quantity: 7520 },
            { material: 'Construction Materials', quality: 0, quantity: 5595 },
          ],
        },
      ],
    };
    expect(shouldEscalateToFlash(overlayShot)).toBe(true);

    const cleanFab: RawVisionPayload = {
      mode: 'fabricator',
      craft: {
        itemName: 'Helix II Mining Laser',
        quantity: 1,
        slots: [
          { slotName: 'FRAME', material: 'Iron', avgQuality: 664, amount: 64, unit: 'cSCU' },
          { slotName: 'EMITTER', material: 'Sadaryx', avgQuality: 767, amount: 13, unit: 'units' },
        ],
      },
    };
    expect(shouldEscalateToFlash(cleanFab)).toBe(false);
    expect(shouldEscalateToFlash({ mode: 'unknown', reason: 'Unclear' })).toBe(true);
  });

  it('normalizes refinery Vision payloads (skipping processing/setup, keeping salvage quality 0)', () => {
    const res = normalizeVisionPayload(
      {
        mode: 'refinery',
        station: 'Pyro Gateway',
        hasMoreCompletedCardsRight: true,
        cards: [
          {
            workOrderNumber: 1,
            status: 'completed',
            reportedTotalCscu: 199,
            rows: [
              { material: 'Torite', quality: 661, quantity: 122 },
              { material: 'Corundum', quality: 665, quantity: 76 },
              { material: 'Inert Materials', quality: 0, quantity: 50 },
            ],
          },
          {
            workOrderNumber: 2,
            status: 'processing',
            rows: [],
          },
          {
            workOrderNumber: 0,
            status: 'setup',
            rows: [],
          },
        ],
      },
      {
        knownFingerprints: new Set(),
        modelUsed: 'gemini-2.5-flash-lite',
        escalated: false,
        elapsedMs: 1100,
      },
    );

    expect(res.mode).toBe('refinery');
    if (res.mode !== 'refinery') return;
    expect(res.station).toBe('Pyro Gateway');
    expect(res.cards).toHaveLength(1);
    expect(res.cards[0].rows).toHaveLength(2);
    expect(res.skippedProcessingCount).toBe(1);
    expect(res.skippedSetupCount).toBe(1);
    // Because a processing card was seen, clipped right cards are not completed
    expect(res.hasMoreCardsRight).toBe(false);
  });

  it('stitches vertically scrolled Levski work orders cleanly while preserving two Iron rows', () => {
    const topRes = normalizeVisionPayload(
      {
        mode: 'refinery',
        station: 'Levski',
        cards: [
          {
            workOrderNumber: 1,
            status: 'completed',
            reportedTotalCscu: 1916,
            looksScrolled: true,
            rows: [
              { material: 'Iron', quality: 325, quantity: 113 },
              { material: 'Iron', quality: 521, quantity: 31 },
              { material: 'Bexalite', quality: 382, quantity: 181 },
              { material: 'Bexalite', quality: 632, quantity: 44 },
              { material: 'Torite', quality: 262, quantity: 721 },
              { material: 'Torite', quality: 661, quantity: 106 },
              { material: 'Borase', quality: 504, quantity: 11 },
              { material: 'Pressurized Ice', quality: 322, quantity: 120 },
              { material: 'Pressurized Ice', quality: 659, quantity: 114 },
              { material: 'Pressurized Ice', quality: 873, quantity: 106 },
            ],
          },
        ],
      },
      { knownFingerprints: new Set(), modelUsed: 'gemini-2.5-flash', escalated: true, elapsedMs: 1800 },
    );

    const botRes = normalizeVisionPayload(
      {
        mode: 'refinery',
        station: 'Levski',
        cards: [
          {
            workOrderNumber: 1,
            status: 'completed',
            reportedTotalCscu: 1916,
            rows: [
              { material: 'Iron', quality: 521, quantity: 31 },
              { material: 'Bexalite', quality: 382, quantity: 181 },
              { material: 'Bexalite', quality: 632, quantity: 44 },
              { material: 'Torite', quality: 262, quantity: 721 },
              { material: 'Torite', quality: 661, quantity: 106 },
              { material: 'Borase', quality: 504, quantity: 11 },
              { material: 'Pressurized Ice', quality: 322, quantity: 120 },
              { material: 'Pressurized Ice', quality: 659, quantity: 114 },
              { material: 'Pressurized Ice', quality: 873, quantity: 106 },
              { material: 'Aluminum', quality: 318, quantity: 364 },
            ],
          },
        ],
      },
      { knownFingerprints: new Set(), modelUsed: 'gemini-2.5-flash', escalated: true, elapsedMs: 1700 },
    );

    expect(topRes.mode).toBe('refinery');
    expect(botRes.mode).toBe('refinery');
    if (topRes.mode !== 'refinery' || botRes.mode !== 'refinery') return;
    expect(topRes.cards[0].looksScrolled).toBe(true);

    // Works in either order (bottom pasted first or top pasted first)
    const { merged, stitchedCount } = mergeRefineryCards(botRes.cards, topRes.cards);
    expect(stitchedCount).toBe(1);
    expect(merged).toHaveLength(1);
    expect(merged[0].rows).toHaveLength(11);
    expect(merged[0].rows.filter((r) => r.material === 'Iron')).toHaveLength(2);
    expect(merged[0].rowsSumCscu).toBe(1911);
    expect(merged[0].looksScrolled).toBe(false);

    // Checksum tie-breaker: when Bexalite 302 (101 vs 181) disagrees on yield between screenshots,
    // deduplicates by (material, quality) and auto-picks 181 to match reportedTotalCscu (1916)!
    const botWithJitter = structuredClone(botRes.cards);
    botWithJitter[0].rows[1].quantity = 101; // Bexalite 302 misread 181 as 101
    const jitterMerged = mergeRefineryCards(botWithJitter, topRes.cards);
    expect(jitterMerged.merged[0].rows).toHaveLength(11);
    expect(jitterMerged.merged[0].rows.find((r) => r.material === 'Bexalite' && r.quality === 302)?.quantity).toBe(181);
    expect(jitterMerged.merged[0].rowsSumCscu).toBe(1911);
  });

  it('deduplicates overlapping work orders when horizontally scrolling right', () => {
    const s1 = normalizeVisionPayload(
      {
        mode: 'refinery',
        station: 'Pyro Gateway',
        hasMoreCompletedCardsRight: true,
        cards: [
          {
            workOrderNumber: 3,
            status: 'completed',
            reportedTotalCscu: 82,
            rows: [{ material: 'Iron', quality: 664, quantity: 82 }],
          },
        ],
      },
      { knownFingerprints: new Set(), modelUsed: 'gemini-2.5-flash-lite', escalated: false, elapsedMs: 900 },
    );
    const s2 = normalizeVisionPayload(
      {
        mode: 'refinery',
        station: 'Pyro Gateway',
        cards: [
          {
            workOrderNumber: 3,
            status: 'completed',
            reportedTotalCscu: 82,
            rows: [{ material: 'Iron', quality: 664, quantity: 82 }],
          },
          {
            workOrderNumber: 4,
            status: 'completed',
            reportedTotalCscu: 213,
            rows: [
              { material: 'Tungsten', quality: 530, quantity: 68 },
              { material: 'Pressurized Ice', quality: 659, quantity: 144 },
            ],
          },
        ],
      },
      { knownFingerprints: new Set(), modelUsed: 'gemini-2.5-flash-lite', escalated: false, elapsedMs: 950 },
    );
    if (s1.mode !== 'refinery' || s2.mode !== 'refinery') return;

    const { merged, dedupedCount, addedCount } = mergeRefineryCards(s1.cards, s2.cards);
    expect(dedupedCount).toBe(1);
    expect(addedCount).toBe(1);
    expect(merged).toHaveLength(2);
  });

  it('normalizes Fabrication Kiosk payloads with both cSCU ores and units gems', () => {
    const res = normalizeVisionPayload(
      {
        mode: 'fabricator',
        craft: {
          itemName: 'Helix II Mining Laser',
          quantity: 1,
          slots: [
            { slotName: 'FRAME', material: 'Iron', avgQuality: 664, amount: 64, unit: 'cSCU' },
            { slotName: 'EMITTER', material: 'Sadaryx', avgQuality: 767, amount: 13, unit: 'units' },
            { slotName: 'BUS BARS', material: 'Copper', avgQuality: 855, amount: 19, unit: 'cSCU' },
          ],
        },
      },
      { knownFingerprints: new Set(), modelUsed: 'gemini-2.5-flash-lite', escalated: false, elapsedMs: 950 },
    );
    expect(res.mode).toBe('fabricator');
    if (res.mode !== 'fabricator') return;
    expect(res.craft.itemName).toBe('Helix II Mining Laser');
    expect(res.craft.slots).toHaveLength(3);
    expect(res.craft.slots[1]).toMatchObject({
      slotName: 'EMITTER',
      material: 'Sadaryx',
      avgQuality: 767,
      amount: 13,
      unit: 'units',
    });
  });

  it('merges identical lots and deducts optimally (best core / worst shell) or exact Avg. Q', () => {
    const lots = addLotsToVault([], [
      { material: 'Iron', quality: 970, quantity: 100, location: 'Pyro Gateway' },
      { material: 'Iron', quality: 510, quantity: 100, location: 'Pyro Gateway' },
      { material: 'Iron', quality: 510, quantity: 50, location: 'Pyro Gateway' },
    ]);
    expect(lots).toHaveLength(2);
    expect(lots.find((l) => l.quality === 510)?.quantity).toBe(150);

    const optimalPlan = planCraftDeduction(
      lots,
      [
        { slotName: 'CORE', material: 'Iron', unit: 'cSCU', amount: 40, qualityTier: 'High-Q' },
        { slotName: 'SHELL', material: 'Iron', unit: 'cSCU', amount: 60, qualityTier: 'Low-Q' },
      ],
      'optimal',
    );
    expect(optimalPlan.shortfalls).toHaveLength(0);
    expect(optimalPlan.allocations[0]).toMatchObject({ quality: 970, deductAmount: 40 });
    expect(optimalPlan.allocations[1]).toMatchObject({ quality: 510, deductAmount: 60 });

    const after = applyDeductionPlan(lots, optimalPlan.allocations);
    const cov = getVaultMaterialCoverage(after, 'Iron');
    expect(cov.totalAvailable).toBe(150);
    expect(cov.highQAvailable).toBe(60);
    expect(cov.bestQuality).toBe(970);
  });

  it('moves single or all lots between stations (merging identical lots) and clears stations', () => {
    const lots = addLotsToVault([], [
      { material: 'Iron', quality: 664, quantity: 100, location: 'Levski' },
      { material: 'Torite', quality: 830, quantity: 250, location: 'Levski' },
      { material: 'Iron', quality: 664, quantity: 40, location: 'Seraphim' },
    ]);

    const levskiIron = lots.find((l) => l.material === 'Iron' && l.location === 'Levski')!;
    const afterSingleMove = moveLotsToStation(lots, new Set([levskiIron.id]), 'Seraphim');
    // Iron 664q at Seraphim should merge 100 + 40 = 140
    expect(afterSingleMove).toHaveLength(2);
    expect(
      afterSingleMove.find((l) => l.material === 'Iron' && l.location === 'Seraphim')?.quantity,
    ).toBe(140);

    // Move remaining Levski lots to Seraphim
    const levskiIds = new Set(
      afterSingleMove.filter((l) => l.location === 'Levski').map((l) => l.id),
    );
    const afterMoveAll = moveLotsToStation(afterSingleMove, levskiIds, 'Seraphim');
    expect(afterMoveAll.every((l) => l.location === 'Seraphim')).toBe(true);

    // Clear Seraphim
    const { remaining, removed } = removeLotsAtStation(afterMoveAll, 'Seraphim');
    expect(remaining).toHaveLength(0);
    expect(removed).toHaveLength(2);
  });
});
