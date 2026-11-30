import { describe, it, expect } from "vitest";
import { extractTags, buildIndex, relatedNotes, tagSlug, tagUrl } from "./hashtags.js";

const note = (url, body, fm) => ({ url, title: url.replace(/\//g, ""), description: "", tags: extractTags(body, fm) });

describe("extractTags", () => {
  it("finds inline hashtags, once each, ignoring case for duplicates", () => {
    const tags = extractTags("feeling it #sadgirl #UpClose\n**#body** and #upclose again", []);
    expect(tags.map((t) => t.name)).toEqual(["sadgirl", "UpClose", "body"]);
  });

  it("skips headings, numbers, links and attributes", () => {
    const body = "# Heading\n## Sub\nday #2026\n[x](https://a.com/#frag)\n<span style=\"color:#fff\">hi</span>";
    expect(extractTags(body, [])).toEqual([]);
  });

  it("merges frontmatter tags but drops note and gardenEntry", () => {
    const tags = extractTags("#a", ["b", "note", "gardenEntry"]);
    expect(tags.map((t) => t.slug)).toEqual(["a", "b"]);
  });
});

describe("tagSlug", () => {
  it("makes url-safe slugs", () => {
    expect(tagSlug("#UpClose")).toBe("upclose");
    expect(tagSlug("art/history")).toBe("art-history");
    expect(tagUrl("#Café")).toBe("/tags/cafe/");
  });
});

describe("relatedNotes", () => {
  const index = buildIndex([
    note("/a/", "#x #y #z", []),
    note("/b/", "#x #y", []),
    note("/c/", "#x", []),
    note("/d/", "#z", []),
    note("/e/", "#q", []),
  ]);

  it("ranks by number of shared tags, then by rarity", () => {
    const r = relatedNotes(index, "/a/", 8);
    expect(r.map((n) => n.url)).toEqual(["/b/", "/d/", "/c/"]);
    expect(r[0].shared.map((t) => t.slug)).toEqual(["x", "y"]);
  });

  it("lists nothing for a note with no shared tags", () => {
    expect(relatedNotes(index, "/e/", 8)).toEqual([]);
  });

  it("builds tag pages with neighbouring tags", () => {
    expect(index.bySlug.x.count).toBe(3);
    expect(index.bySlug.x.neighbours.map((t) => [t.slug, t.shared])).toEqual([["y", 2], ["z", 1]]);
  });
});
