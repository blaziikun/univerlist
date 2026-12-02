// src/features/account/nudge.ts
// ─────────────────────────────────────────────────────────────────
//  Account: a nudge, once, to put the library on your other devices too
//
//  Someone who has added a few things and isn't signed in gets one small toast offering to sync. Said once per browser,
//  and never again once they've signed in or dismissed it.
//
//  And a library that lives only here, with no backup for a month, is said to be so: at most once a fortnight, a little
//  after the page opens. Safari clears what a site keeps after a week away unless it's on the Home Screen, so there it
//  says that too.
// ─────────────────────────────────────────────────────────────────

import { changeListeners, items, meta, toast } from "../core/core";
import { goSettings } from "../core/navigation";

const SAID = "ul-sync-nudged";

export function nudgeToSync() {
    try {
        if (localStorage.getItem(SAID)) return;
    } catch {
        return; // no storage here (private mode): better to say nothing than to say it every time
    }
    const listener = () => {
        if (items.size < 5) return;
        changeListeners.splice(changeListeners.indexOf(listener), 1);
        try {
            localStorage.setItem(SAID, "1");
        } catch {}
        setTimeout(
            () =>
                toast("Want your library on your phone too?", {
                    label: "Set up sync",
                    fn: () => goSettings("account"),
                }),
            1500
        );
    };
    changeListeners.push(listener);
}

const BACKUP_SAID = "ul-backup-nudged";
const DAY = 864e5;

/** whether it's time to say so: a real library, no backup in 30 days, and not said in the last 14 */
export function backupDue(now: number, size: number, lastBackup: string | null, said: number): boolean {
    if (size < 10 || now - said < 14 * DAY) return false;
    const at = lastBackup ? Date.parse(lastBackup) : 0;
    return !at || now - at > 30 * DAY;
}
export function nudgeToBackup() {
    let said = 0;
    try {
        said = Number(localStorage.getItem(BACKUP_SAID)) || 0;
    } catch {
        return;
    }
    setTimeout(() => {
        if (!backupDue(Date.now(), items.size, meta.settings.lastBackup, said)) return;
        try {
            localStorage.setItem(BACKUP_SAID, String(Date.now()));
        } catch {}
        const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent),
            installed = matchMedia("(display-mode: standalone)").matches;
        toast(
            safari && !installed
                ? "Your library is only in this browser, and Safari clears it after a week away. Keep a backup."
                : "Your library is only in this browser, with no backup this month.",
            { label: "Back it up", fn: () => goSettings("data") }
        );
    }, 6000);
}
