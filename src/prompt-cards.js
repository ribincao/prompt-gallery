// Calendar-day ages avoid daylight-saving changes shifting a result into yesterday.
export function promptCardMeta(prompt, now = new Date()) {
  const dates = prompt.results.map((r) => new Date(r.createdAt)).filter((d) => Number.isFinite(d.getTime()));
  const newest = dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;
  const parts = [...(prompt.categories || [])];
  if (newest) {
    const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const days = Math.max(0, Math.round((day(now) - day(newest)) / 86400000));
    parts.push(days === 0 ? "today" : days < 7 ? `${days}d ago` : days < 60 ? `${Math.floor(days / 7)}w ago` : newest.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(newest.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) }));
  }
  return parts.join(" · ") || "No results yet";
}

// Prompt-grid presentation and transient targeting state; no library data is changed here.
export function createPromptGrid({ main, asset, esc, button, copyIcon, mediaBadge, audioPlaceholder }) {
  let selected = null;
  let hovered = null;
  let dropCard = null;
  let cachedRoot = null;
  const cachedCards = new Map();
  const cards = () => [...main.querySelectorAll(".prompt-card")];
  const find = (id) => cards().find((card) => card.dataset.promptId === id);
  const cardAt = (target) => target?.closest?.(".prompt-card");

  function select(card) {
    selected = card?.dataset.promptId || null;
    for (const item of cards()) item.classList.toggle("is-selected", item === card);
  }
  main.addEventListener("focusin", (event) => {
    const card = cardAt(event.target);
    if (card) select(card);
  });
  main.addEventListener("mousedown", (event) => {
    if (event.button === 0) select(cardAt(event.target));
  });
  main.addEventListener("mouseover", (event) => {
    hovered = cardAt(event.target)?.dataset.promptId || null;
  });
  main.addEventListener("mouseout", (event) => {
    const card = cardAt(event.target);
    if (card && !(event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) hovered = null;
  });

  function thumbnail(result, cls = "") {
    // A failed thumbnail must not make the grid decode a full-resolution original.
    return result.thumbnail
      ? `<img class="${cls}" src="${asset(result.thumbnail)}" alt="" loading="lazy" decoding="async" draggable="false">`
      : result.kind === "audio" ? `<span class="audio-stack ${cls}">${audioPlaceholder(result, esc)}</span>` : `<span class="thumbnail-missing ${cls}" aria-hidden="true">Preview unavailable</span>`;
  }
  function card(prompt) {
    const results = prompt.results;
    const preview =
      results.length >= 2
        ? `<div class="result-stack" aria-hidden="true">${results
            .slice(0, 3)
            .map((result, i) => thumbnail(result, `stack-photo stack-layer-${i}`))
            .join("")}</div>`
        : results.length === 1
          ? thumbnail(results[0], "single-result")
          : `<div class="placeholder">${esc(prompt.text.slice(0, 200) || "An idea starts here.")}</div>`;
    const count =
      results.length >= 2
        ? `<span class="result-count" aria-label="${results.length} results">${results.length}</span>`
        : "";
    return `<article class="card prompt-card ${selected === prompt.id ? "is-selected" : ""}" data-prompt-id="${prompt.id}"><button type="button" class="prompt-card-open" data-action="prompt" data-id="${prompt.id}" aria-label="Open ${esc(prompt.title)}${results.length ? `, ${results.length} result${results.length === 1 ? "" : "s"}` : ""}"><div class="prompt-cover">${preview}${results[0] ? mediaBadge(results[0]) : ""}${count}</div><div class="card-body"><h3>${esc(prompt.title)}</h3><div class="prompt-card-meta">${esc(promptCardMeta(prompt))}</div></div></button><div class="card-tools">
      ${button("favorite-prompt", prompt.favorite ? "★" : "☆", "card-favorite", `data-id="${prompt.id}" aria-label="${prompt.favorite ? "Remove from" : "Add to"} favorites" aria-pressed="${!!prompt.favorite}"`)}
      ${button("card-pick-results", "+", "card-add-result", `data-id="${prompt.id}" aria-label="Add result to ${esc(prompt.title)}" title="Add result"`)}
      ${button("copy-prompt", copyIcon + "<span>Copy</span>", "card-copy", `data-id="${prompt.id}" aria-label="Copy prompt text for ${esc(prompt.title)}"`)}
    </div></article>`;
  }
  function target() {
    // Only visible cards can receive paste, so filters/navigation cannot leave a stale target.
    return (
      main.querySelector(".prompt-card:hover")?.dataset.promptId ||
      find(hovered)?.dataset.promptId ||
      cardAt(document.activeElement)?.dataset.promptId ||
      find(selected)?.dataset.promptId ||
      null
    );
  }
  function mount(container, prompts, root, allIds) {
    if (root !== cachedRoot) {
      cachedCards.clear();
      cachedRoot = root;
    }
    const liveIds = new Set(allIds);
    for (const id of cachedCards.keys()) if (!liveIds.has(id)) cachedCards.delete(id);
    const width = main.clientWidth || Math.max(170, window.innerWidth - 200);
    const columns = window.innerWidth <= 700 ? 1 : window.innerWidth <= 1100 ? 2 : 3;
    const cardWidth = Math.max(1, (width - 64 - 28 * (columns - 1)) / columns);
    const rows = Math.ceil((main.clientHeight || window.innerHeight) / (cardWidth * 11 / 16 + 82));
    const fragment = document.createDocumentFragment();
    prompts.forEach((prompt, index) => {
      const signature = JSON.stringify(prompt) + promptCardMeta(prompt);
      let cached = cachedCards.get(prompt.id);
      if (!cached || cached.signature !== signature) {
        const template = document.createElement("template");
        template.innerHTML = card(prompt);
        cached = { signature, node: template.content.firstElementChild };
        cachedCards.set(prompt.id, cached);
      }
      cached.node.classList.toggle("is-selected", selected === prompt.id);
      for (const img of cached.node.querySelectorAll("img")) {
        img.setAttribute("loading", index < columns * rows ? "eager" : "lazy");
        img.setAttribute("decoding", index < columns * rows ? "auto" : "async");
      }
      fragment.append(cached.node);
    });
    container.replaceChildren(fragment);
  }
  function hitTest(position) {
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
    const scale = window.devicePixelRatio || 1;
    const card = cardAt(document.elementFromPoint(position.x / scale, position.y / scale));
    return card && main.contains(card) ? card : null;
  }
  function clearDrop() {
    dropCard?.classList.remove("is-drop-target");
    dropCard = null;
  }
  function highlightDrop(position) {
    const next = hitTest(position);
    if (dropCard !== next) {
      clearDrop();
      dropCard = next;
      dropCard?.classList.add("is-drop-target");
    }
  }
  function afterRender() {
    hovered = null;
    clearDrop();
    if (!find(selected)) selected = null;
  }
  return { card, mount, target, hitTest, highlightDrop, clearDrop, afterRender, select };
}
