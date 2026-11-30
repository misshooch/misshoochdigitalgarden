/*
  Photo size: shrinks photos bigger than 2000px on their long edge to 2000px.

  Phone photos are often 4000px+ and 4-8 MB. Nobody sees that detail on a
  screen, but every visitor downloads it and every copy stays in the site's
  history on GitHub forever. 2000px still looks sharp full-screen.

  It runs on its own in the GitHub Action that cleans photos Obsidian uploads
  (.github/workflows/strip-photo-metadata.yml), before location data is
  stripped. The resized photo replaces the original under the same name, so
  every link and embed keeps working. Your originals in Obsidian are untouched.

  To run it yourself:  npm run resize-photos          (src/site)
                       node src/helpers/resizePhotos.js some/folder

  Only JPEG, PNG and WebP are resized (checked by their real format, not the
  extension). GIFs (could be animated), HEIC and anything else are left alone.
  A file is only replaced if the result is smaller. Rotation from the camera
  is applied first, so nothing turns sideways. Needs sharp (installed by
  npm ci; it comes with @11ty/eleventy-img).
*/
const fs = require("fs");
const path = require("path");
const { sniff } = require("./stripImageMetadata.js");

const MAX_EDGE = 2000;
const IMAGE_EXT = /\.(jpe?g|jfif|png|webp)$/i;
const SKIP_DIRS = new Set(["node_modules", ".git", "__fixtures__", "fonts"]);

function encoder(pipeline, kind) {
  if (kind === "jpeg") return pipeline.jpeg({ quality: 84, mozjpeg: true });
  if (kind === "png") return pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
  return pipeline.webp({ quality: 84 });
}

/** Resize one image buffer. Resolves to a smaller buffer, or null if it should stay as it is. */
async function resizeBuffer(buf, maxEdge = MAX_EDGE) {
  const kind = sniff(buf);
  if (kind !== "jpeg" && kind !== "png" && kind !== "webp") return null;
  const sharp = require("sharp");
  let meta;
  try {
    meta = await sharp(buf).metadata();
  } catch {
    return null;
  }
  if (meta.pages && meta.pages > 1) return null; // animated WebP
  if (!meta.width || !meta.height || Math.max(meta.width, meta.height) <= maxEdge) return null;
  try {
    const pipeline = sharp(buf)
      .rotate() // bake in the camera's orientation before the metadata is dropped
      .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true });
    const out = await encoder(pipeline, kind).toBuffer();
    return out.length < buf.length ? out : null;
  } catch {
    return null;
  }
}

/** Resize one file in place. Resolves to { before, after } bytes if changed, else null. */
async function resizeFile(file, maxEdge) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch {
    return null;
  }
  const out = await resizeBuffer(buf, maxEdge);
  if (!out) return null;
  fs.writeFileSync(file, out);
  return { before: buf.length, after: out.length };
}

function listImages(dir) {
  const files = [];
  const walk = (d) => {
    let entries = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (SKIP_DIRS.has(e.name)) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (IMAGE_EXT.test(e.name)) files.push(full);
    }
  };
  walk(dir);
  return files;
}

/** Resize every oversized image under a folder. Resolves to the changed files. */
async function resizeDirectory(dir, maxEdge) {
  const changed = [];
  for (const file of listImages(dir)) {
    const result = await resizeFile(file, maxEdge);
    if (result) changed.push({ file, ...result });
  }
  return changed;
}

module.exports = { resizeBuffer, resizeFile, resizeDirectory, MAX_EDGE };

if (require.main === module) {
  (async () => {
    const dirs = process.argv.slice(2);
    if (!dirs.length) dirs.push(path.join(__dirname, "..", "site"));
    let before = 0;
    let after = 0;
    let count = 0;
    for (const d of dirs) {
      for (const c of await resizeDirectory(d)) {
        console.log(
          `[photo size] ${c.file}: ${(c.before / 1048576).toFixed(1)} MB -> ${(c.after / 1048576).toFixed(1)} MB`
        );
        before += c.before;
        after += c.after;
        count++;
      }
    }
    console.log(
      `[photo size] ${count} photo(s) resized` +
        (count ? `, ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB` : "")
    );
  })();
}
