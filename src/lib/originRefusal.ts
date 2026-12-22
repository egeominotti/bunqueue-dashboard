/** Bunqueue's answer to a change whose browser Origin it does not trust. */
const REFUSED = 'Forbidden: origin not allowed';

/**
 * A proxy that rewrites Host but forwards Origin leaves reads working and every
 * change refused. Name the setting that fixes it instead of the bare refusal.
 */
export function explainOriginRefusal(
  message: string,
  origin: string | undefined = globalThis.location?.origin
): string {
  if (message !== REFUSED) return message;
  return `Bunqueue refuses changes from ${origin ?? 'this origin'}. Add this origin to CORS_ALLOW_ORIGIN on the Bunqueue server.`;
}
