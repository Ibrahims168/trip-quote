/** Identify an upload by its content (magic bytes), never by the browser-supplied type or name. */
export type SniffedKind = { type: "image"; mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif" } | { type: "pdf" };

export function sniff(b: Uint8Array): SniffedKind | null {
  const at = (i: number, ...v: number[]) => v.every((x, j) => b[i + j] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { type: "image", mediaType: "image/png" };
  if (at(0, 0xff, 0xd8, 0xff)) return { type: "image", mediaType: "image/jpeg" };
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return { type: "image", mediaType: "image/gif" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { type: "image", mediaType: "image/webp" };
  if (at(0, 0x25, 0x50, 0x44, 0x46)) return { type: "pdf" };
  return null;
}
