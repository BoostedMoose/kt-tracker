// KTDash → ktpack adapter (user-triggered import only, decision D5). Owner: KTDash workstream.
// Stub: signatures are the contract used by the roster screens; the implementation replaces this file.
export const KTDASH_SEED_URL = '';
/** @returns {boolean} true if `json` looks like KTDash data (seed-data.json or the nested kt24/full shape) */
export function isKtdashData(json) { return false; }
/** @returns {object} a ktpack (docs/DATA_FORMAT.md) */
export function ktdashToKtpack(json, opts = {}) { throw new Error('ktdash adapter not implemented yet'); }
/** User-triggered fetch of the KTDash seed data. @returns {Promise<object>} raw KTDash JSON */
export async function fetchKtdashSeed(fetchImpl = fetch) { throw new Error('ktdash adapter not implemented yet'); }
