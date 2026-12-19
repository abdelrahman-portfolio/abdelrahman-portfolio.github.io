(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const fine = matchMedia("(hover:hover) and (pointer:fine)");
  const hero = $(".showcase");
  function tilt(hit, surface, axis, amount) {
    hit.addEventListener(
      "pointermove",
      (e) => {
        if (reduced.matches || !fine.matches || e.pointerType === "touch") return;
        const b = hit.getBoundingClientRect();
        const x = (e.clientX - b.left) / b.width - 0.5,
          y = (e.clientY - b.top) / b.height - 0.5;
        surface.style.setProperty("--" + axis + "x", -y * amount + "deg");
        surface.style.setProperty("--" + axis + "y", x * amount + "deg");
      },
      { passive: true },
    );
    function reset() {
      surface.style.removeProperty("--" + axis + "x");
      surface.style.removeProperty("--" + axis + "y");
    }
    hit.addEventListener("pointerleave", reset);
    hit.addEventListener("pointercancel", reset);
  }
  tilt(hero, $(".art-plane"), "a", 16);
  document.querySelectorAll(".tile,.campaign-card").forEach((node) => tilt(node, node, "c", 10));
  if ("IntersectionObserver" in window) {
    const entrance = new IntersectionObserver(
      (entries, obs) => {
        let n = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const node = entry.target;
          obs.unobserve(node);
          node.classList.remove("awaiting-entry");
          if (reduced.matches || node.matches(":focus-within")) continue;
          node.style.setProperty("--delay", Math.min(n++, 3) * 65 + "ms");
          node.classList.add("enter");
          node.addEventListener("animationend", () => node.classList.remove("enter"), { once: true });
        }
      },
      { rootMargin: "0px 0px 18px" },
    );
    for (const node of document.querySelectorAll("[data-enter]")) {
      if (!reduced.matches) node.classList.add("awaiting-entry");
      entrance.observe(node);
    }
  }
  const dialog = $(".viewer");
  if (dialog) {
    dialog.addEventListener("close", () => {
      if (!mobile.matches || !dialog.querySelector("img")) return;
      const selected = document.querySelector(
        ".deck .current-slide .zoom[data-image='" + dialog.querySelector("img").getAttribute("src") + "']",
      );
      selected?.focus({ preventScroll: true });
    });
    dialog.querySelector(".close").onclick = () => dialog.close();
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
  }
  if ($(".zoom")) {
    const image = dialog.querySelector("img");
    let gallery = [],
      position = 0;
    function show(delta) {
      position = (position + delta + gallery.length) % gallery.length;
      const zoom = gallery[position];
      decks.get(zoom.closest(".stills"))?.(position, true);
      image.src = zoom.dataset.image;
      image.alt = zoom.querySelector("img").alt;
      const caption = zoom.nextElementSibling;

      dialog.querySelector("h3").textContent = caption.querySelector("h3").textContent;
    }
    document.querySelectorAll(".zoom").forEach((btn) => {
      btn.onclick = () => {
        gallery = Array.from(btn.closest(".stills").querySelectorAll(".zoom"));
        position = gallery.indexOf(btn);
        show(0);
        dialog.showModal();
      };
    });
    dialog.querySelector(".next").onclick = () => show(1);
    dialog.querySelector(".prev").onclick = () => show(-1);
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight") show(1);
      if (event.key === "ArrowLeft") show(-1);
    });
    let start;
    image.addEventListener("touchstart", (e) => (start = e.touches[0].clientX), { passive: true });
    image.addEventListener(
      "touchend",
      (e) => {
        const distance = e.changedTouches[0].clientX - start;
        if (Math.abs(distance) > 50) show(distance < 0 ? 1 : -1);
      },
      { passive: true },
    );
  }
  // Load only the requested film, and remember its position when switching cards.
  const positions = new Map();
  let active;
  function release() {
    if (!active) return;
    const { el, holder, btn, wide } = active;
    active = null;
    positions.set(btn, el.ended ? 0 : el.currentTime);
    el.pause();
    el.removeAttribute("src");
    el.load();
    if (!wide) el.remove();
    holder.classList.remove("playing");
    btn.hidden = false;
    if (wide && dialog.open) dialog.close();
  }
  // Use the fragment as a shareable filter, while keeping the controls in view.
  const brandNav = $(".brand-nav");
  if (brandNav) {
    const links = [...brandNav.querySelectorAll(".filters a")];
    const groups = [...document.querySelectorAll(".collection")];
    function applyFilter() {
      const selected = groups.find((group) => "#" + group.id === location.hash);
      if (selected) {
        for (const img of [...selected.querySelectorAll("img")].slice(0, 2)) img.loading = "eager";
      }
      for (const group of groups) {
        group.hidden = !!selected && group !== selected;
        if (group.hidden && active && group.contains(active.holder)) release();
      }
      for (const link of links) {
        if (link.hash === (selected ? "#" + selected.id : "#all"))
          link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }
    for (const link of links)
      link.addEventListener("click", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        if (link.hash !== location.hash) history.pushState(null, "", link.hash);
        applyFilter();
        brandNav.scrollIntoView({ block: "start", behavior: reduced.matches ? "instant" : "smooth" });
      });
    applyFilter();
    window.addEventListener("popstate", applyFilter);
    window.addEventListener("hashchange", applyFilter);
  }
  const mobile = matchMedia("(max-width: 760px)");
  const decks = new Map();
  // Each mobile row centers one card. The edges of adjacent cards act as tap targets.
  function initDeck(track) {
    const extra = track.nextElementSibling?.matches(".reel-section") ? track.nextElementSibling : null;
    const slides = Array.from(track.children);
    if (extra) slides.push(extra);
    if (slides.length < 2) return;
    track.classList.add("deck");
    let current = 0;
    function select(index) {
      if (active && track.contains(active.holder) && !slides[index].contains(active.holder)) release();
      current = index;
      slides.forEach((slide, n) => slide.classList.toggle("current-slide", n === index));
    }
    function stride() {
      return (track.scrollWidth - track.clientWidth) / (slides.length - 1);
    }
    function move(index, instant = false) {
      if (!mobile.matches || !track.clientWidth) return;
      track.scrollTo({ left: index * stride(), behavior: instant || reduced.matches ? "instant" : "smooth" });
      if (instant || reduced.matches) select(index);
    }
    function sync() {
      if (!mobile.matches || !track.clientWidth) return;
      const step = stride();
      if (step <= 0) return;
      const i = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / step)));
      if (i !== current) select(i);
    }
    track.addEventListener("scroll", sync, { passive: true });
    if ("ResizeObserver" in window) new ResizeObserver(sync).observe(track);
    track.addEventListener(
      "click",
      (e) => {
        if (!mobile.matches) return;
        const i = slides.findIndex((slide) => slide.contains(e.target));
        if (i < 0 || i === current) return;
        e.preventDefault();
        e.stopPropagation();
        move(i);
      },
      true,
    );
    track.addEventListener("keydown", (e) => {
      if (!mobile.matches || e.target.tagName === "VIDEO" || !["ArrowLeft", "ArrowRight"].includes(e.key))
        return;
      e.preventDefault();
      const i = (current + (e.key === "ArrowRight" ? 1 : -1) + slides.length) % slides.length;
      move(i, true);
      slides[i].querySelector("button:not([hidden]),video")?.focus({ preventScroll: true });
    });
    function adapt() {
      if (extra) {
        if (mobile.matches) track.appendChild(extra);
        else track.after(extra);
      }
      if (mobile.matches) move(current, true);
    }
    select(0);
    mobile.addEventListener("change", adapt);
    adapt();
    decks.set(track, move);
  }
  document
    .querySelectorAll(
      ".posts .stills,.videos .clips,.case-study .stills,.case-study .clips,.personal-branding .swipe",
    )
    .forEach(initDeck);

  if ($(".cinema"))
    dialog.addEventListener("close", () => {
      if (active?.wide && !dialog.open) release();
    });
  window.addEventListener("pagehide", release);
  document.querySelectorAll("[data-clip]").forEach((btn) => {
    const holder = btn.parentElement;
    const wide = holder.classList.contains("wide");
    btn.onclick = () => {
      release();
      holder.querySelector(".retry")?.remove();
      const title =
        holder.closest("article,.reel-section")?.querySelector("h3,.product-name,h2")?.textContent.trim() ||
        btn.getAttribute("aria-label");
      const el = wide ? dialog.querySelector("video") : document.createElement("video");
      if (wide) {
        dialog.querySelector("h3").textContent = title;
        dialog.showModal();
      } else {
        holder.appendChild(el);
        holder.classList.add("playing");
        btn.hidden = true;
      }
      const session = (active = { el, holder, btn, wide });
      el.controls = true;
      el.playsInline = true;
      el.setAttribute("aria-label", title);
      el.poster = btn.querySelector("img").src;
      el.src = btn.dataset.clip;
      if (positions.get(btn)) el.currentTime = positions.get(btn);
      function failure() {
        if (active !== session) return;
        release();
        const link = document.createElement("a");
        link.className = "retry";
        link.textContent = "Open video directly";
        link.href = btn.dataset.clip;
        holder.appendChild(link);
      }
      el.onerror = failure;
      el.onended = () => {
        if (active === session) release();
      };
      el.play().catch((e) => {
        if (e.name !== "AbortError" && e.name !== "NotAllowedError") failure();
      });
      el.focus({ preventScroll: true });
    };
  });
})();
