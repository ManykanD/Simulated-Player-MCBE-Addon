import assetIndex from '../data/PersonaAssetIndex.js';

const byIdentifier = new Map();
for (const asset of assetIndex) {
    for (const value of [asset.pieceId, asset.id, asset.packId, asset.catalogItemId, asset.offerId]) {
        if (value != null && String(value).length) byIdentifier.set(String(value).toLowerCase(), asset);
    }
}

/**
 * Resolve a native PlayerPersonaPiece or one of its known identifiers to catalog metadata.
 * `previewUrl` is an external catalog thumbnail URL, not a wearable texture.
 */
export function resolvePersonaAsset(pieceOrIdentifier) {
    if (pieceOrIdentifier == null) return null;
    if (typeof pieceOrIdentifier === 'object') {
        for (const value of [pieceOrIdentifier.id, pieceOrIdentifier.packId,
            pieceOrIdentifier.productId, pieceOrIdentifier.offerId]) {
            if (value == null) continue;
            const found = byIdentifier.get(String(value).toLowerCase());
            if (found) return found;
        }
        return null;
    }
    return byIdentifier.get(String(pieceOrIdentifier).toLowerCase()) ?? null;
}

/** Resolve the Hair/Eyes records used by a native player skin. */
export function resolvePersonaAssetsForSkin(personaPieces = []) {
    if (!Array.isArray(personaPieces)) return [];
    return personaPieces
        .filter((piece) => piece?.type === 'Hair' || piece?.type === 'Eyes')
        .map((piece) => ({ personaPiece: piece, catalogAsset: resolvePersonaAsset(piece) }));
}

/** List locally indexed assets for Hair or Eyes. */
export function listPersonaAssets(type = null) {
    if (type == null) return [...assetIndex];
    const wanted = String(type).toLowerCase();
    return assetIndex.filter((asset) => String(asset.type).toLowerCase() === wanted);
}
