// @vitest-environment happy-dom
// Where you are, in the address (core/address.ts): each place is written and read back the same, anything that isn't
// one of the app's places is left to whoever owns it (the player, a sign-in link), and a made-up one is refused.
// And when the library is reminded to be backed up (account/nudge.ts).
import { describe, expect, it } from "vitest";
import { spotHash, spotOf, type Spot } from "../../src/features/core/address";
import { backupDue } from "../../src/features/account/nudge";

const spot = (o: Partial<Spot>): Spot => ({ page: "profile", mode: "", tab: "", sec: "", item: null, ...o });

describe("a place in the address", () => {
    it("reads back what it wrote: a tab, a card over it, Settings and Watch", () => {
        for (const s of [
            spot({ mode: "animanga", tab: "library" }),
            spot({ mode: "universal", tab: "overview", item: "anime-frieren-beyond-journey-s-end" }),
            spot({ mode: "novels", tab: "stats", item: "the brothers karamazov/1880" }),
            spot({ page: "settings", sec: "account" }),
            spot({ page: "watch" }),
        ])
            expect(spotOf(spotHash(s))).toEqual(s);
    });

    it("leaves the player's address and a sign-in link to their owners", () => {
        expect(spotOf("#watch/i.frieren/1/3")).toBeNull();
        expect(spotOf("#link=abc.def")).toBeNull();
        expect(spotOf("")).toBeNull();
    });

    it("refuses what isn't a place: odd names, too many parts", () => {
        expect(spotOf("#/<script>/library")).toBeNull();
        expect(spotOf("#/animanga/library/x/y")).toBeNull();
        expect(spotOf("#/settings/../../x")).toBeNull();
        expect(spotOf("#/%E0%A4%A")).toBeNull();
    });
});

describe("the backup reminder", () => {
    const now = Date.parse("2026-12-02T12:00:00Z"),
        day = 864e5;
    it("waits for a real library, then speaks when there's no backup this month", () => {
        expect(backupDue(now, 4, null, 0)).toBe(false);
        expect(backupDue(now, 40, null, 0)).toBe(true);
        expect(backupDue(now, 40, new Date(now - 10 * day).toISOString(), 0)).toBe(false);
        expect(backupDue(now, 40, new Date(now - 45 * day).toISOString(), 0)).toBe(true);
    });
    it("says it at most once a fortnight", () => {
        expect(backupDue(now, 40, null, now - 3 * day)).toBe(false);
        expect(backupDue(now, 40, null, now - 15 * day)).toBe(true);
    });
});
