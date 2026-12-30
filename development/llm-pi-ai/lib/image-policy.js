// Generated from runtime/alpha3/compat/llm-pi-ai/src/image-policy.ts; edit the TypeScript source.
/** Resolve pi-ai image resize metadata and route-owned overrides. */
import { LlmError } from 'dsh-nexttavern-native-llm';
import { DEFAULT_REQUEST_IMAGE_MAX_BYTES, DEFAULT_REQUEST_IMAGE_MAX_HEIGHT, DEFAULT_REQUEST_IMAGE_MAX_WIDTH } from './config.js';
/**
 * Resolve one model's image dimensions and hard raw encoded-byte limit.
 * @param model - selected pi-ai catalog model.
 * @param profile - validated route with optional overrides.
 * @returns resize limits shared by request serialization and screenshot coordinates.
 */
export function resolveImageRequestBudget(model, profile) {
    const resize = model.inputLimits?.images?.resize;
    // Each four base64 characters carry at most three raw bytes, including padding.
    const catalogBytes = resize?.maxBytes === undefined ? undefined : Math.floor(resize.maxBytes / 4) * 3;
    const allocatedBytes = Math.floor(profile.maxRequestImageBytes / profile.requestImageBudgetCount / 4) * 3;
    const maxImageBytes = Math.min(allocatedBytes, profile.maxImageBytes ?? catalogBytes ?? DEFAULT_REQUEST_IMAGE_MAX_BYTES);
    if (maxImageBytes < 1) {
        throw new LlmError('pi-ai image byte budget cannot encode a nonempty base64 image; increase the image byte limits.', 'INVALID_CONFIG');
    }
    return {
        maxPixels: profile.requestImagePixelBudget,
        maxImageBytes,
        maxWidth: profile.requestImageMaxDimension ?? resize?.maxWidth ?? DEFAULT_REQUEST_IMAGE_MAX_WIDTH,
        maxHeight: profile.requestImageMaxDimension ?? resize?.maxHeight ?? DEFAULT_REQUEST_IMAGE_MAX_HEIGHT,
    };
}
