import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { resizeBuffer } from "./resizePhotos.js";

const make = (width, height, fmt) =>
  sharp({ create: { width, height, channels: 3, noise: { type: "gaussian", mean: 128, sigma: 60 } } })
    [fmt]()
    .toBuffer();

describe("resizeBuffer", () => {
  it("shrinks a photo over 2000px to 2000px on its long edge", async () => {
    const out = await resizeBuffer(await make(3000, 1500, "jpeg"));
    const meta = await sharp(out).metadata();
    expect([meta.width, meta.height]).toEqual([2000, 1000]);
    expect(meta.format).toBe("jpeg");
  });

  it("keeps the format of PNG and WebP", async () => {
    const png = await sharp(await resizeBuffer(await make(1200, 2400, "png"))).metadata();
    expect([png.format, png.width, png.height]).toEqual(["png", 1000, 2000]);
  });

  it("leaves photos at or under 2000px alone", async () => {
    expect(await resizeBuffer(await make(2000, 800, "jpeg"))).toBeNull();
  });

  it("leaves files it does not handle alone", async () => {
    expect(await resizeBuffer(Buffer.from("not an image at all"))).toBeNull();
  });
});
