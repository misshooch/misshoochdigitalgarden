// Hashtags written anywhere in a note (#sadgirl, #UpClose) or in its
// frontmatter tags. Builds the index behind the tag pages (/tags/<slug>/,
// /tags/) and the "// related" sidebar list, and tells the taggify filter
// which tags have a page so a link never points at a 404.
//
// The pure functions take plain objects so they can be tested without
// Eleventy; loadNotes() reads the published notes from disk.

const fs = require("fs");
const path = require("path");

// Same rules as the core taggify filter, plus the markdown characters that
// sit before a tag in source but turn into ">" once rendered (**#tag**, _#tag_).
const SOURCE_TAG = /(^|[\s>*_~=(\[])#([^\s!@#$%^&*()=+.,\[{\]};:'"?><`|\\~]+)(?!([^<]*>))/g;
const IGNORED = new Set(["note", "gardenentry"]);

function tagSlug(tag) {
  const raw = String(tag).replace(/^#/, "").trim().toLowerCase();
  const slug = raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || encodeURIComponent(raw);
}

function tagUrl(tag) {
  return "/tags/" + tagSlug(tag) + "/";
}

// Obsidian tags need at least one non-digit (#2026 is not a tag).
function isRealTag(name) {
  return name.length > 0 && !/^\d+$/.test(name) && !IGNORED.has(name.toLowerCase());
}

function extractTags(body, frontmatterTags) {
  const found = [];
  const text = String(body || "");
  let m;
  SOURCE_TAG.lastIndex = 0;
  while ((m = SOURCE_TAG.exec(text))) {
    const name = m[2].replace(/[-_/]+$/, "");
    if (isRealTag(name)) found.push(name);
  }
  const fm = Array.isArray(frontmatterTags)
    ? frontmatterTags
    : frontmatterTags
    ? [frontmatterTags]
    : [];
  for (const t of fm) {
    const name = String(t).replace(/^#/, "");
    if (isRealTag(name)) found.push(name);
  }
  // One entry per slug, keeping the first spelling used in this note.
  const seen = new Map();
  for (const name of found) {
    const slug = tagSlug(name);
    if (!seen.has(slug)) seen.set(slug, name);
  }
  return [...seen].map(([slug, name]) => ({ slug, name }));
}

// Daily entries are named like 30-11-2026; newest first, everything else after.
function dateKey(name) {
  const m = String(name).match(/(\d{1,2})[-.](\d{1,2})[-.](\d{4})/);
  return m ? Number(m[3] + m[2].padStart(2, "0") + m[1].padStart(2, "0")) : 0;
}

/**
 * notes: [{ file, url, title, description, tags: [{slug, name}] }]
 * Returns { tags, bySlug, byUrl } where tags is sorted by note count.
 */
function buildIndex(notes) {
  const bySlug = new Map();
  const byUrl = {};
  for (const note of notes) {
    byUrl[note.url] = note;
    for (const t of note.tags) {
      if (!bySlug.has(t.slug)) {
        bySlug.set(t.slug, { slug: t.slug, url: "/tags/" + t.slug + "/", spellings: {}, notes: [] });
      }
      const entry = bySlug.get(t.slug);
      entry.spellings[t.name] = (entry.spellings[t.name] || 0) + 1;
      entry.notes.push(note);
    }
  }
  const tags = [...bySlug.values()].map((entry) => {
    const name = Object.entries(entry.spellings).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    const notesSorted = entry.notes
      .slice()
      .sort((a, b) => dateKey(b.title) - dateKey(a.title) || a.title.localeCompare(b.title));
    // Tags that appear alongside this one: the threads leading out of the nexus.
    const neighbours = new Map();
    for (const n of entry.notes) {
      for (const t of n.tags) {
        if (t.slug === entry.slug) continue;
        neighbours.set(t.slug, (neighbours.get(t.slug) || 0) + 1);
      }
    }
    return {
      slug: entry.slug,
      url: entry.url,
      name,
      count: entry.notes.length,
      notes: notesSorted.map((n) => ({ url: n.url, title: n.title, description: n.description })),
      neighbourSlugs: [...neighbours].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    };
  });
  const finalBySlug = {};
  for (const t of tags) finalBySlug[t.slug] = t;
  for (const t of tags) {
    t.neighbours = t.neighbourSlugs.map(([slug, shared]) => ({
      slug,
      url: finalBySlug[slug].url,
      name: finalBySlug[slug].name,
      shared,
    }));
    delete t.neighbourSlugs;
  }
  tags.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { tags, bySlug: finalBySlug, byUrl };
}

/**
 * Notes sharing hashtags with the note at `url`, most shared tags first.
 * Ties go to the note whose shared tags are rarer (a shared #bdsmp says more
 * than a shared #thoughts), then newest.
 */
function relatedNotes(index, url, limit) {
  const self = index && index.byUrl[url];
  if (!self || self.tags.length === 0) return [];
  const mine = new Set(self.tags.map((t) => t.slug));
  const scores = new Map();
  for (const slug of mine) {
    const tag = index.bySlug[slug];
    if (!tag) continue;
    for (const n of tag.notes) {
      if (n.url === url) continue;
      if (!scores.has(n.url)) scores.set(n.url, { note: n, shared: [], weight: 0 });
      const s = scores.get(n.url);
      s.shared.push({ slug, name: tag.name, url: tag.url });
      s.weight += 1 / tag.count;
    }
  }
  return [...scores.values()]
    .sort(
      (a, b) =>
        b.shared.length - a.shared.length ||
        b.weight - a.weight ||
        dateKey(b.note.title) - dateKey(a.note.title) ||
        a.note.title.localeCompare(b.note.title)
    )
    .slice(0, limit || 8)
    .map((s) => ({ url: s.note.url, title: s.note.title, description: s.note.description, shared: s.shared }));
}

function walk(dir) {
  let out = [];
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walk(full));
    else if (/\.md$/i.test(e.name)) out.push(full);
  }
  return out;
}

/** Published, visible notes from src/site/notes, with their hashtags. */
function loadNotes(notesDir) {
  const matter = require("gray-matter");
  const matterOptions = require("./matterOptions");
  const notes = [];
  for (const file of walk(notesDir)) {
    let parsed;
    try {
      parsed = matter(fs.readFileSync(file, "utf8"), matterOptions);
    } catch (e) {
      continue;
    }
    const data = parsed.data || {};
    const fmTags = Array.isArray(data.tags) ? data.tags : data.tags ? [data.tags] : [];
    if (!data["dg-publish"] || data.hide || !data.permalink) continue;
    if (fmTags.includes("gardenEntry")) continue;
    const props = data["dg-note-properties"] || {};
    notes.push({
      file,
      url: data.permalink,
      title: String(data.title || path.basename(file, path.extname(file))),
      description: data.description || props.description || "",
      tags: extractTags(parsed.content, fmTags),
    });
  }
  return notes;
}

let current = null;
const NOTES_DIR = path.join(__dirname, "..", "site", "notes");

/** Rebuilt on every build (and every rebuild in dev) by _data/hashtags.js. */
function refreshIndex() {
  current = buildIndex(loadNotes(NOTES_DIR));
  return current;
}

function getIndex() {
  return current || refreshIndex();
}

module.exports = {
  tagSlug,
  tagUrl,
  extractTags,
  buildIndex,
  relatedNotes,
  loadNotes,
  refreshIndex,
  getIndex,
};
