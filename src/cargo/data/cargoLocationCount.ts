/**
 * Precomputed count of CARGO_LOCATIONS entries (PLANET_ORBITAL_ANCHORS + NYX_I_SITES + starmap nodes).
 * Kept in a tiny standalone module so Hub telemetry does not bundle the 110KB cargoLocations dataset.
 */
export const CARGO_LOCATION_COUNT = 619;
