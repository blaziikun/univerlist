// Blur behind a bar or a menu is written twice, for Safari before 18 (-webkit-backdrop-filter) and for everything else
// (backdrop-filter). The build's minifier keeps the pair only when the standard one comes last and it's told which
// browsers the styles are for (vite.config.ts, cssTarget): written the other way round it kept the -webkit- line
// alone, and Chrome and Firefox drew no blur anywhere. This holds the order in every style the app has.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(import.meta.dirname, "../../src");
const styles = fs
    .readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter(f => /\.(scss|svelte)$/.test(f))
    .map(f => path.join(SRC, f));

describe("backdrop-filter", () => {
    it("is never followed by its -webkit- twin in the same rule", () => {
        const wrong: string[] = [];
        for (const f of styles) {
            const text = fs.readFileSync(f, "utf8");
            for (const rule of text.match(/\{[^{}]*backdrop-filter[^{}]*\}/g) || []) {
                const order = rule.match(/(-webkit-backdrop-filter|(?<![-\w])backdrop-filter)\s*:/g) || [];
                if (order.length && order[order.length - 1].startsWith("-webkit-"))
                    wrong.push(path.relative(SRC, f) + ": " + rule.slice(0, 80));
            }
        }
        expect(wrong).toEqual([]);
    });

    it("is built for named browsers, so the minifier keeps both lines", () => {
        const config = fs.readFileSync(path.resolve(SRC, "../vite.config.ts"), "utf8");
        expect(config).toMatch(/cssTarget:\s*\[[^\]]*"safari15\.4"/);
    });
});
