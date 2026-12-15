import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { safeImagePath } from "../src/lib/image-path.ts";

test("image route only resolves manifest crop PNGs inside data/pages", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "tocfl-image-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  const dir = "data/pages/0123456789ab/crops";
  const rel = `${dir}/q1.png`;
  const file = path.join(root, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, "test");
  assert.equal(await safeImagePath(root, rel), await realpath(file));

  for (const invalid of [
    undefined, file, `${dir}/q2.png`, `${dir}/q1.jpg`, `${dir}/../crops/q1.png`,
    `${dir}/..\\crops\\q1.png`, "data/pages/0123456789ab/p001.png", "data/pages-other/q1.png",
  ]) {
    assert.equal(await safeImagePath(root, invalid), null);
  }

  const outside = path.join(root, "outside");
  await mkdir(outside);
  await writeFile(path.join(outside, "q1.png"), "test");
  const linked = "data/pages/abcdef012345/crops";
  await mkdir(path.dirname(path.join(root, linked)), { recursive: true });
  await symlink(outside, path.join(root, linked), "junction");
  assert.equal(await safeImagePath(root, `${linked}/q1.png`), null);
});
