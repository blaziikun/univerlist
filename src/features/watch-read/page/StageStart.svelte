<!--
    src/features/watch-read/page/StageStart.svelte
    ─────────────────────────────────────────────────────────────────
      Where your videos or books come from: shown on Watch or Read until you've set one up. Three ways in, each one
      button: a server of your own, files on this computer, and (Watch) a link on your own network or (Read) free
      books. The buttons go through the same data-act as the bar at the top (watch-servers, watch-files…).
    ─────────────────────────────────────────────────────────────────
-->

<script lang="ts">
    let { kind }: { kind: "watch" | "read" } = $props();
    const w = $derived(kind === "watch");
</script>

<section class="panel sstart">
    <h3>{w ? "Where your videos come from" : "Where your books come from"}</h3>
    <p class="hint">{w ? "UniverList plays what's yours: it never looks for streams. Pick one way in; you can add the others later." : "UniverList reads what's yours, and books nobody owns any more. Pick one way in; you can add the others later."}</p>
    <div class="sways">
        <div class="sway"><b>{w ? "A media server" : "A reading server"}</b><p>{w ? "Jellyfin, Emby, Plex, or a shared folder of your own videos. Every show and film on it is found by name." : "Komga, Kavita, Calibre-web or any OPDS catalogue. Your manga, light novels and books, matched by name."}</p><button class="btn sm gold" data-act={w ? "watch-servers" : "rl-servers"}>Connect a server</button></div>
        <div class="sway"><b>Files on this computer</b><p>{w ? "Video files or a whole folder of episodes. Nothing is uploaded: they play from where they are." : "EPUB, PDF, CBZ, or a folder of pages. Nothing is uploaded: they open from where they are."}</p><button class="btn sm" data-act={w ? "watch-files" : "read-files"}>Open files</button></div>
        {#if w}<div class="sway"><b>A link of your own</b><p>A file on your home network, a Tailscale address, or YouTube. Open any show, then Paste a link in the player.</p></div>
        {:else}<div class="sway"><b>Free books</b><p>Project Gutenberg and Standard Ebooks: classics, ready to read, below.</p></div>{/if}
    </div>
</section>
