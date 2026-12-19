(() => {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const menu = document.querySelector("#mobileNav");
  const menuButton = document.querySelector("#menuToggle");
  const phone = document.querySelector(".phone-dropdown");
  const narrow = matchMedia("(max-width: 960px)");

  function setMenu(open) {
    menu.classList.toggle("open", open);
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", (open ? "Close" : "Open") + " navigation menu");
  }
  menuButton.addEventListener("click", () => {
    setMenu(!menu.classList.contains("open"));
    if (menu.classList.contains("open")) menu.querySelector("a").focus({ preventScroll: true });
  });
  narrow.addEventListener("change", () => setMenu(false));
  document.addEventListener("click", (event) => {
    if (!menuButton.contains(event.target)) setMenu(false);
    if (phone && !phone.contains(event.target)) phone.open = false;
  });
  document.addEventListener("focusin", (event) => {
    if (!menu.contains(event.target) && !menuButton.contains(event.target)) setMenu(false);
    if (phone && !phone.contains(event.target)) phone.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (menu.classList.contains("open")) {
      setMenu(false);
      menuButton.focus();
    }
    if (phone?.open) {
      phone.open = false;
      phone.querySelector("summary").focus();
    }
  });

  // Tilt towards the pointer without moving the clickable area.
  for (const face of document.querySelectorAll(".button-face")) {
    const control = face.parentElement;
    // Keep fast taps visible even when a touch browser delays the :active state.
    let release;
    control.addEventListener(
      "pointerdown",
      (event) => {
        if (event.pointerType === "mouse") return;
        clearTimeout(release);
        control.classList.add("pressed");
      },
      { passive: true },
    );
    control.addEventListener(
      "pointerup",
      () => {
        if (control.classList.contains("pressed"))
          release = setTimeout(() => control.classList.remove("pressed"), 120);
      },
      { passive: true },
    );
    control.addEventListener("pointercancel", () => control.classList.remove("pressed"));
    control.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType === "touch" || reduced.matches) return;
        const box = control.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - 0.5;
        const y = (event.clientY - box.top) / box.height - 0.5;
        face.style.setProperty("--tilt-x", 5 - y * 16 + "deg");
        face.style.setProperty("--tilt-y", x * 14 + "deg");
      },
      { passive: true },
    );
    control.addEventListener("pointerleave", () => {
      face.style.removeProperty("--tilt-x");
      face.style.removeProperty("--tilt-y");
    });
  }
  // Moving layers are separate from both the entrance and pointer transforms.
  const artwork = document.querySelector(".stage, .art");
  if (artwork) {
    let visible = true;
    function syncArtwork() {
      artwork.classList.toggle("floating", visible && !document.hidden && !reduced.matches);
    }
    syncArtwork();
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        syncArtwork();
      }).observe(artwork);
    }
    document.addEventListener("visibilitychange", syncArtwork);
    reduced.addEventListener("change", syncArtwork);
  }

  // Preserve the three-minute cadence when following links within the site.
  const contact = document.querySelector(".topbar > .button");
  if (contact) {
    const interval = 180000;
    let timer,
      deadline = 0;
    function arm() {
      clearTimeout(timer);
      if (document.hidden) return;
      const now = Date.now();
      try {
        deadline = Number(sessionStorage.getItem("portfolio-next-glow")) || deadline;
      } catch {}
      if (deadline <= now || deadline > now + interval) {
        deadline = now + interval;
        try {
          sessionStorage.setItem("portfolio-next-glow", String(deadline));
        } catch {}
      }
      timer = setTimeout(() => {
        if (!document.hidden) contact.classList.add("lit");
        deadline = 0;
        arm();
      }, deadline - now);
    }
    contact.addEventListener("animationend", (e) => {
      if (e.animationName === "contact-glow") contact.classList.remove("lit");
    });
    document.addEventListener("visibilitychange", arm);
    window.addEventListener("pagehide", () => clearTimeout(timer));
    window.addEventListener("pageshow", arm);
    arm();
  }
})();
