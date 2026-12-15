import { realpath } from "node:fs/promises";
import path from "node:path";

function strictlyInside(dir: string, file: string): boolean {
  const inside = path.relative(dir, file);
  return !!inside && inside !== ".." && !inside.startsWith(`..${path.sep}`) && !path.isAbsolute(inside);
}

/** Only accept crop PNGs, checking both the manifest path and its real location. */
export async function safeImagePath(root: string, rel: string | undefined): Promise<string | null> {
  if (!rel || !/^data\/pages\/[0-9a-f]{12}\/crops\/[^/\\]+\.png$/u.test(rel) || !rel.endsWith(".png")) return null;
  const dir = path.resolve(root, "data", "pages");
  const abs = path.resolve(root, rel);
  if (!strictlyInside(dir, abs)) return null;
  try {
    const [realDir, file] = await Promise.all([realpath(dir), realpath(abs)]);
    return file.endsWith(".png") && strictlyInside(realDir, file) ? file : null;
  } catch {
    return null;
  }
}
