<!--
    src/features/watch-read/page/FreeBooks.svelte
    ─────────────────────────────────────────────────────────────────
      Free books on the Read page: search Project Gutenberg, or browse Standard Ebooks' newest releases, and read one
      here. Opening one adds it to your library as a book you're reading (freebooks.ts). Folds away, and remembers
      whether it was open for this tab. Only on the site: a file opened from disk has no Worker to ask.
    ─────────────────────────────────────────────────────────────────
-->

<script lang="ts">
    import { type FreeBook, freeBooksHere, readFree, searchGutenberg, standardNew } from "../freebooks";

    const wasOpen = () => {
        try {
            return sessionStorage.getItem("ul-free-open") === "1";
        } catch (_) {
            return false;
        }
    };
    let open = $state(wasOpen()),
        src = $state<"gutenberg" | "standard">("gutenberg"),
        q = $state(""),
        books = $state<FreeBook[] | null>(null),
        busy = $state(false),
        err = $state("");
    const here = freeBooksHere();

    async function load(f: () => Promise<FreeBook[]>) {
        busy = true;
        err = "";
        try {
            books = await f();
        } catch (_) {
            books = [];
            err = "Couldn't reach the library just now. Try again in a moment.";
        }
        busy = false;
    }
    function search(e: SubmitEvent) {
        e.preventDefault();
        if (q.trim()) load(() => searchGutenberg(q));
    }
    function pick(k: "gutenberg" | "standard") {
        src = k;
        books = null;
        err = "";
        if (k === "standard") load(standardNew);
    }
    function toggled(e: Event & { currentTarget: HTMLDetailsElement }) {
        open = e.currentTarget.open;
        try {
            sessionStorage.setItem("ul-free-open", open ? "1" : "0");
        } catch (_) {}
    }
</script>

<details class="panel freebooks" {open} ontoggle={toggled}>
    <summary><h3>Free books</h3><span class="hint">public domain, to read here</span></summary>
    {#if !here}<p class="hint">Free books come through the site. Open UniverList at its address to read them.</p>
    {:else}
        <div class="seg fbsrc" role="tablist" aria-label="Library">
            <button role="tab" aria-selected={src === "gutenberg"} onclick={() => pick("gutenberg")}>Project Gutenberg</button><button role="tab" aria-selected={src === "standard"} onclick={() => pick("standard")}>Standard Ebooks · new</button>
        </div>
        {#if src === "gutenberg"}<form class="fbq" onsubmit={search}><input class="inp" id="fb-q" placeholder="A title or an author: Middlemarch, Dostoevsky…" bind:value={q} autocomplete="off" aria-label="Search Project Gutenberg"><button class="btn sm" type="submit">Search</button></form>{/if}
        {#if busy}<p class="hint">Looking…</p>
        {:else if err}<p class="hint">{err}</p>
        {:else if books && !books.length}<p class="hint">Nothing found there.</p>
        {:else if books}<div class="fblist">{#each books as b (b.src + b.ref)}<button class="fbrow" data-free={b.ref} onclick={() => readFree(b)}><span class="fbc">{#if b.cover}<img src={b.cover} alt="" loading="lazy" referrerpolicy="no-referrer">{/if}</span><span class="fbt"><b>{b.title}</b><small>{[b.author, b.year].filter(Boolean).join(" · ")}</small></span><span class="fbgo">Read</span></button>{/each}</div>{/if}
        <p class="hint fbnote">{src === "gutenberg" ? "From Project Gutenberg, through Gutendex." : "Standard Ebooks' newest releases; their whole catalogue is for their patrons."} Books open as EPUBs in the reader and go on your shelf as reading.</p>
    {/if}
</details>
