import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("Claimia user clarity", () => {
  it("landing answers the first time visitor questions in plain language", () => {
    const html = read("public/index.html");
    expect(html).toContain("Paste a crypto claim. Claimia checks the evidence and shows you what it supports.");
    expect(html).toContain("EVERY CLAIM LEAVES A TRAIL.");
    expect(html).toContain("You paste");
    expect(html).toContain("approved Blockchain IQ catalog");
    expect(html).toContain("blacklist and freeze history");
    expect(html).toContain("You receive");
    expect(html).toContain("Not every claim can be verified");
    expect(html).toContain("never a guarantee");
  });

  it("workspace asks what to check and does not imply automatic import", () => {
    const html = read("public/workspace.html");
    expect(html).toContain("What do you want to");
    expect(html).toContain("Paste a statement from an X post, article, project announcement, or another source.");
    expect(html).toContain("Solana network activity increased significantly this week.");
    expect(html).toContain("does not automatically import or read the original post");
  });

  it("evidence and results explain categories, relations and verdict limits", () => {
    expect(read("public/evidence.html")).toContain("approved evidence catalog");
    expect(read("public/evidence.js")).toContain("Blacklist and freeze history");
    const results = read("public/results.js");
    expect(results).toContain("Confidence guide, not a guarantee of truth");
    expect(results).toContain("Supports the related claim part");
    expect(results).toContain("Contradicts the related claim part");
    expect(results).toContain("Missing or unavailable evidence");
    expect(results).toContain("Source:");
    expect(results).toContain("Investigation date:");
  });

  it("landing has no mint strip above the navigation", () => {
    const css = read("public/landing.css");
    expect(css).not.toContain("radial-gradient(circle at 85% 0%");
    expect(css).not.toContain("top:-92px");
    expect(css).toContain(".hero:before{content:\"\";position:absolute;z-index:-1;top:0;");
  });

  it("Share on X prefers native image sharing and keeps an honest fallback", () => {
    const js = read("public/receipt.js");
    expect(js).toContain("navigator.canShare(shareData)");
    expect(js).toContain('new File([blob], "Claimia-Evidence-Receipt.png"');
    expect(js).toContain("Image downloaded. Attach it to your X post.");
    expect(read("public/receipt.html")).toContain("Choose X, then post or ignore");
  });
});
