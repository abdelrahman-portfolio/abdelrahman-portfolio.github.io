(() => {
  "use strict";

  const root = document.documentElement;
  const hero = document.querySelector(".hero");
  const scene = document.querySelector(".scene");
  const stage = document.querySelector(".stage");
  const brands = document.querySelector(".brand-wall");
  const rows = [...brands.querySelectorAll(".marquee")];

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  let frame = 0;
  let targetX = 0,
    targetY = 0,
    x = 0,
    y = 0;

  // Phone, stabilizer arm and control grip have independent pivot points.
  // Build each mesh once. The DOM screen uses the very same projection as its bezel.
  // Use one projection for both the static and interactive camera, including during startup.
  function pose(x, y) {
    const lean = 4.5 * x - 2.2;
    const grip = new DOMMatrix()
      .translate(50 + 15 * x, -633 + 8 * y, -115)
      .rotate(0, 0, lean)
      .rotate(0, 5 * x, 0);
    const arm = grip.translate(0, 183, 0).rotate(0, 14 * x - 5, 0);
    const mount = arm.translate(0, 614, 0).rotate(9 * y - 1, 0, 0);
    const phone = mount.translate(0, 0, 25).rotate(0, 0, -lean * 0.91);

    return [grip, arm, mount, phone];
  }
  function placeScreen(screen, phone, width, height) {
    const local = phone.translate(-249, 528, 135).scale(1, -1, 1);
    const projection = new DOMMatrix();
    projection.m34 = -1 / 3600;
    const matrixCSS = new DOMMatrix()
      .translate(width / 2, height / 2, 0)
      .scale(width / 1200, -height / 1500, 1)
      .multiply(projection)
      .multiply(local);
    matrixCSS.m13 = matrixCSS.m23 = matrixCSS.m31 = matrixCSS.m32 = matrixCSS.m34 = matrixCSS.m43 = 0;
    matrixCSS.m33 = 1;

    screen.style.transform = matrixCSS.toString();
  }
  function showPoster() {
    if (!window.DOMMatrix) return;
    const rig = canvas.parentElement;
    placeScreen(rig.querySelector(".phone-screen"), pose(0, 0)[3], rig.clientWidth, rig.clientHeight);
    rig.classList.add("projected");
  }
  function createGimbal(canvas) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" });
    if (!gl || !window.DOMMatrix) return null;
    const rig = canvas.parentNode;
    const screen = rig.querySelector(".phone-screen");
    const program = gl.createProgram();
    function shader(type, source) {
      const part = gl.createShader(type);
      gl.shaderSource(part, source);
      gl.compileShader(part);
      if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part));
      gl.attachShader(program, part);
      gl.deleteShader(part);
    }
    shader(
      gl.VERTEX_SHADER,
      `
      attribute vec3 pos,normal;
      attribute vec2 material;
      uniform mat4 model;
      varying vec3 N,P;
      varying vec2 finish;
      void main(){
        P=(model*vec4(pos,1.)).xyz;
        N=mat3(model)*normal;
        finish=material;
        gl_Position=vec4(P.xy/vec2(600.,750.),-P.z/1400.,1.-P.z/3600.);
      }`,
    );
    shader(
      gl.FRAGMENT_SHADER,
      `
      precision mediump float;
      varying vec3 N,P;
      varying vec2 finish;
      float band(float x,float w){return exp(-x*x/(w*w));}
      void main(){
        vec3 n=normalize(N);
        vec3 v=normalize(vec3(0.,0.,1.)-P/3600.);
        vec3 r=reflect(-v,n);
        float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
        float base=finish.x,shine=finish.y;
        float d=dot(n,normalize(vec3(-.65,.98,.51)));
        float a=(1.-shine)*.24;
        float light=.66*band(r.x+.17*r.y+.72,.09+a)
                   +.58*band(r.x+.27*r.y-.5,.036+a)
                   +.8*band(r.y-.82,.07+a)+.32*band(r.y+.98,.05+a)
                   +.36*band(r.x+.31,.28)*band(r.y-.22,.39);
        float gray=base*(.54+.55*d+.38*edge+light*(.48+shine))
                  +light*(.065+.41*shine)+edge*.12+.21*smoothstep(.6,1.,abs(n.x-.14*n.y));
        vec3 color=gray*vec3(.975,.99,1.03);
        color+=vec3(.41,.23,.022)*smoothstep(.72,1.,n.x-.12*n.z)*(.24+shine);
        if(base>1.)color=vec3(1.,.18,.06);
        gl_FragColor=vec4(color,1.);
      }`,
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const matrix = gl.getUniformLocation(program, "model");
    const alloy = [0.23, 0.44],
      rubber = [0.024, 0.04],
      black = [0.078, 0.15],
      metal = [0.285, 0.74],
      silver = [0.52, 0.86],
      red = [2, 0];
    const data = [],
      indices = [],
      parts = [];
    const vert = (x, y, z, nx, ny, nz, m) => {
      data.push(x, y, z, nx, ny, nz, ...m);
    };
    function quad(i, j) {
      indices.push(i, i + 1, j, j, i + 1, j + 1);
    }
    function group() {
      const start = parts.length ? parts[parts.length - 1].end : 0;
      parts.push({ start, end: indices.length });
    }
    // Revolved profiles use local Y as their shaft. Side motors rotate around X.
    function revolve(profile, m, x = 0, y = 0, z = 0, axis = "Y", segments = 36) {
      for (let i = 1; i < profile.length; i++) {
        const [r0, h0] = profile[i - 1],
          [r1, h1] = profile[i];
        const len = Math.hypot(h1 - h0, r1 - r0),
          dr = (h1 - h0) / len,
          dh = (r0 - r1) / len;
        const start = data.length / 8;
        for (let j = 0; j < segments; j++) {
          const a = (j * 2 * Math.PI) / segments,
            c = Math.cos(a),
            s = Math.sin(a);
          for (const [r, h] of [profile[i - 1], profile[i]]) {
            if (axis === "Z") vert(x + c * r, y - s * r, z + h, c * dr, -s * dr, dh, m);
            else if (axis === "X") vert(x + h, y - c * r, z + s * r, dh, -c * dr, s * dr, m);
            else vert(x + c * r, y + h, z + s * r, c * dr, dh, s * dr, m);
          }
          quad(start + 2 * j, start + 2 * ((j + 1) % segments));
        }
      }
    }
    function disk(r, d, m, x, y, z, axis) {
      const h = d / 2,
        b = Math.min(2, h * 0.6, r * 0.2);
      revolve(
        [
          [0, -h],
          [r - b, -h],
          [r, -h + b],
          [r, h - b],
          [r - b, h],
          [0, h],
        ],
        m,
        x,
        y,
        z,
        axis,
        r < 45 ? 20 : 40,
      );
    }
    function box(w, h, d, r, b, m, x, y, z, angle = 0) {
      const start = data.length / 8,
        steps = 7,
        n = steps * 4;
      const co = Math.cos(angle),
        si = Math.sin(angle);
      const rings = [
        [-d / 2, b, -1],
        [-d / 2 + b, 0, 0],
        [d / 2 - b, 0, 0],
        [d / 2, b, 1],
      ];
      for (let k = 0; k < rings.length; k++) {
        const [depth, inset, normalZ] = rings[k];
        for (let i = 0; i < n; i++) {
          const corner = Math.floor(i / steps);
          const a = ((corner + (i % steps) / (steps - 1)) * Math.PI) / 2;
          const c = Math.cos(a),
            s = Math.sin(a);
          const u = (corner === 1 || corner === 2 ? -1 : 1) * (w / 2 - r) + c * (r - inset);
          const v = (corner > 1 ? -1 : 1) * (h / 2 - r) + s * (r - inset);
          const nx = normalZ ? 0 : c,
            ny = normalZ ? 0 : s;
          vert(
            x + co * u - si * v,
            y + co * v + si * u,
            z + depth,
            co * nx - si * ny,
            co * ny + si * nx,
            normalZ,
            m,
          );
          const p = start + k * n + i,
            next = start + k * n + ((i + 1) % n);
          if (k) indices.push(p, p - n, next, p - n, next - n, next);
          if ((k === 0 || k === 3) && i > 0 && i < n - 1) indices.push(start + k * n, p, next);
        }
      }
    }

    // Grip, thumb joystick and controls.
    revolve(
      [
        [104, -320],
        [108, -111],
        [116, -78],
        [134, -5],
        [137, 27],
        [137, 84],
        [131, 110],
        [109, 155],
        [99, 161],
        [0, 161],
      ],
      alloy,
      0,
      0,
      0,
      "Y",
      56,
    );
    box(177, 197, 26, 75, 7, black, 0, 32, 125);
    box(170, 190, 19, 72, 6, alloy, 0, 32, 131);
    for (const [x, y, r, m] of [
      [51, 28, 19, red],
      [51, 81, 18, metal],
      [0, -24, 23, metal],
    ]) {
      disk(r + 2, 6, rubber, x, y, 143, "Z");
      disk(r, 9, black, x, y, 147, "Z");
      disk(r * 0.54, 2, m, x, y, 152, "Z");
    }
    disk(45, 8, rubber, -21, 64, 144, "Z");
    disk(35, 24, black, -21, 64, 159, "Z");
    for (let r = 7; r < 34; r += 6)
      revolve(
        [
          [r - 1, 0],
          [r, 1.5],
          [r + 1, 0],
        ],
        rubber,
        -21,
        64,
        171,
        "Z",
        24,
      );
    for (const x of [-11, 0, 11]) disk(3.3, 4, silver, x, 111, 141, "Z");
    disk(99, 21, black, 0, 169, 0);
    disk(101, 13, silver, 0, 182, 0);
    group();

    // Pan arm and tilt motor.
    disk(102, 77, metal, 0, 48, 0);
    disk(88, 9, black, 0, 89, 0);
    box(259, 86, 130, 35, 10, alloy, -100, 66, 0, -0.045);
    box(99, 490, 132, 41, 11, alloy, -320, 220, 0, 0.666);
    box(94, 288, 134, 37, 11, alloy, -447, 466, 0);
    for (const [r, d, x, m] of [
      [108, 125, -444, metal],
      [86, 8, -510, black],
      [76, 8, -515, alloy],
      [60, 7, -518, black],
      [109, 6, -503, silver],
      [109, 11, -400, silver],
      [107, 6, -391, black],
      [96, 12, -377, black],
    ]) {
      disk(r, d, m, x, 614, 0, "X");
    }
    group();
    disk(76, 144, alloy, -306, 0, 0, "X");
    box(340, 131, 88, 27, 9, alloy, -140, 0, 0);
    disk(128, 74, black, 0, 0, 25, "Z");
    group();
    // Phone with aluminum frame, recessed glass and spring-loaded clamps.
    box(568, 160, 37, 19, 4, black, 0, 0, 34);
    box(536, 1022, 73, 76, 9, silver, 0, 36, 90);
    box(528, 1014, 12, 73, 4, rubber, 0, 36, 125);
    box(511, 997, 7, 67, 2, black, 0, 36, 130);
    for (const side of [-1, 1]) {
      box(36, 183, 127, 16, 5, alloy, side * 275, 0, 78);
      box(32, 174, 21, 13, 4, black, side * 270, 0, 136);
      box(21, 155, 8, 9, 2, alloy, side * 270, 0, 146);
    }
    for (const [x, y, h] of [
      [-269, 313, 52],
      [-269, 208, 78],
      [-269, 111, 78],
      [269, 170, 114],
    ]) {
      box(9, h, 25, 4, 2, silver, x, y + 36, 90);
    }
    group();
    for (const [target, values] of [
      [gl.ARRAY_BUFFER, new Float32Array(data)],
      [gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices)],
    ]) {
      gl.bindBuffer(target, gl.createBuffer());
      gl.bufferData(target, values, gl.STATIC_DRAW);
    }
    for (const [attribute, count, offset] of [
      ["pos", 3, 0],
      ["normal", 3, 12],
      ["material", 2, 24],
    ]) {
      const loc = gl.getAttribLocation(program, attribute);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, count, gl.FLOAT, false, 32, offset);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    let width, height;
    function resize() {
      width = rig.clientWidth;
      height = rig.clientHeight;
      const h = Math.max(
        1,
        Math.min(1050, Math.round(height * Math.max(1.3, Math.min(devicePixelRatio || 1, 1.8)))),
      );
      if (canvas.height !== h) {
        canvas.height = h;
        canvas.width = Math.round(h * 0.8);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    function draw(x, y) {
      const [grip, arm, mount, phone] = pose(x, y);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      [grip, arm, mount, phone].forEach((model, i) => {
        gl.uniformMatrix4fv(matrix, false, model.toFloat32Array());
        const { start, end } = parts[i];
        gl.drawElements(gl.TRIANGLES, end - start, gl.UNSIGNED_SHORT, 2 * start);
      });
      // Place the original camera overlay on the exact front face in CSS pixels.
      placeScreen(screen, phone, width, height);
    }
    resize();
    draw(x, y);
    rig.classList.add("ready");
    return { draw, resize };
  }

  const canvas = scene.querySelector(".rig canvas");
  showPoster();
  let gimbal = null,
    lastPaint = 0;
  function initGimbal() {
    try {
      gimbal = createGimbal(canvas);
    } catch (error) {
      console.warn("Static gimbal fallback", error);
    }
  }
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    canvas.parentElement.classList.remove("ready");
    showPoster();
    gimbal = null;
  });
  canvas.addEventListener("webglcontextrestored", initGimbal);
  // The poster is the neutral pose of this mesh. Keep it on screen until the
  // entrance finishes, so compiling the WebGL shaders cannot block the title.
  let bootPending = false;
  function scheduleGimbal() {
    if (!bootPending || reduced.matches || !hero.classList.contains("in-view")) return;
    bootPending = false;
    reduced.removeEventListener("change", scheduleGimbal);
    if ("requestIdleCallback" in window) requestIdleCallback(initGimbal, { timeout: 600 });
    else requestAnimationFrame(initGimbal);
  }
  setTimeout(() => {
    bootPending = true;
    reduced.addEventListener("change", scheduleGimbal);
    scheduleGimbal();
  }, 1300);

  if ("ResizeObserver" in window)
    new ResizeObserver(() => {
      if (gimbal) {
        gimbal.resize();
        gimbal.draw(x, y);
      } else showPoster();
    }).observe(canvas.parentNode);

  // Animate only while catching up with the pointer. The resting scene needs no JS loop.
  function update() {
    frame = 0;
    if (!hero.classList.contains("in-view")) return;
    x += (targetX - x) * 0.14;
    y += (targetY - y) * 0.14;
    if (Math.abs(x - targetX) + Math.abs(y - targetY) < 0.002) {
      x = targetX;
      y = targetY;
    } else {
      frame = requestAnimationFrame(update);
    }

    // Cap gimbal updates at 30 fps and always draw the final pose.
    const now = performance.now();
    if (gimbal && (!frame || now - lastPaint > 32)) {
      gimbal.draw(x, y);
      lastPaint = now;
    }
    scene.style.setProperty("--rx", (-y * 4).toFixed(2) + "deg");
    scene.style.setProperty("--ry", (x * 6).toFixed(2) + "deg");
  }
  function aim(horizontal, vertical) {
    if (reduced.matches || document.hidden) return;
    targetX = Math.max(-1, Math.min(1, horizontal));
    targetY = Math.max(-1, Math.min(1, vertical));
    if (!frame) frame = requestAnimationFrame(update);
  }
  function reset() {
    cancelAnimationFrame(frame);
    if (gimbal && (x !== 0 || y !== 0)) gimbal.draw(0, 0);
    frame = targetX = targetY = x = y = 0;
    scene.style.removeProperty("--rx");
    scene.style.removeProperty("--ry");
  }
  function point(event) {
    if (reduced.matches) return;
    const touch = event.pointerType === "touch";
    if (touch && !stage.contains(event.target)) return;
    const bounds = (touch ? stage : hero).getBoundingClientRect();
    aim(
      (2 * (event.clientX - bounds.left)) / bounds.width - 1,
      (2 * (event.clientY - bounds.top)) / bounds.height - 1,
    );
  }
  hero.addEventListener("pointermove", point, { passive: true });
  stage.addEventListener("pointerdown", point, { passive: true });
  hero.addEventListener("pointerleave", () => aim(0, 0));
  hero.addEventListener("pointercancel", () => aim(0, 0));
  hero.addEventListener("pointerup", (event) => {
    if (event.pointerType === "touch") aim(0, 0);
  });

  // Keep a stable target for hit testing while its cover tilts.
  for (const card of document.querySelectorAll(".project")) {
    const cover = card.querySelector(".project-visual");
    card.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType === "touch" || reduced.matches) return;
        const box = card.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - 0.5;
        const y = (event.clientY - box.top) / box.height - 0.5;
        cover.style.setProperty("--mx", (x + 0.5) * 100 + "%");
        cover.style.setProperty("--my", (y + 0.5) * 100 + "%");
        cover.style.setProperty("--rx", -y * 17 + "deg");
        cover.style.setProperty("--ry", x * 18 + "deg");
      },
      { passive: true },
    );
  }

  // Play each entrance once. Keep all content visible without scripting.
  if (!reduced.matches && "IntersectionObserver" in window) {
    const entrances = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          entrances.unobserve(target);
          target.classList.remove("awaiting-entry");
          if (reduced.matches || target.matches(":focus-within")) continue;
          target.classList.add("entering");
          function clear(event) {
            if (event.target !== target) return;
            target.classList.remove("entering");
            target.removeEventListener("animationend", clear);
            target.removeEventListener("animationcancel", clear);
          }
          target.addEventListener("animationend", clear);
          target.addEventListener("animationcancel", clear);
        }
      },
      { rootMargin: "0px 0px 12px" },
    );
    const blocks = [
      ...document.querySelectorAll(
        ".pitch, .hero-highlights, .hero-actions, .brand-wall-heading, .marquee, .section-title, .project, .industries-intro, .industries-grid, .contact-card",
      ),
    ];
    // Elements already on screen follow the hero timeline. Queue the rest for scrolling.
    const waiting = blocks.filter(
      (el) => !el.closest(".hero") || el.getBoundingClientRect().top >= innerHeight,
    );
    for (const el of waiting) {
      el.classList.add("deferred", "awaiting-entry");
      entrances.observe(el);
    }
    reduced.addEventListener(
      "change",
      () => {
        entrances.disconnect();
        for (const el of waiting) el.classList.remove("awaiting-entry", "entering");
      },
      { once: true },
    );
  }

  // Start on entry. Leave the final number in the HTML for no-JS visitors.
  const counter = document.getElementById("brand-counter");
  const goal = Number(counter.dataset.target);
  if (!reduced.matches && "IntersectionObserver" in window) {
    let countFrame = 0;
    function finishCount() {
      countObserver.disconnect();
      cancelAnimationFrame(countFrame);
      reduced.removeEventListener("change", finishCount);
      counter.textContent = String(goal);
    }
    const countObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        countObserver.disconnect();
        const start = performance.now();
        function count(now) {
          const t = Math.min(1, Math.max(0, (now - start) / 3000));
          if (t === 1) {
            finishCount();
            return;
          }
          const value = String(Math.floor(goal * (1 - (1 - t) ** 2)));
          if (counter.textContent !== value) counter.textContent = value;
          countFrame = requestAnimationFrame(count);
        }
        countFrame = requestAnimationFrame(count);
      },
      { threshold: 0.35 },
    );
    counter.textContent = "0";
    reduced.addEventListener("change", finishCount);
    countObserver.observe(counter);
  }

  // With reduced motion, show the original logos in scrollable rows instead.
  function syncMotion() {
    root.classList.toggle("no-motion", reduced.matches);
    if (reduced.matches) reset();
    for (const row of rows) {
      const originals = row.querySelector(".brand-set");
      if (reduced.matches) {
        row.tabIndex = 0;
        originals.nextElementSibling?.remove();
      } else if (!originals.nextElementSibling) {
        row.removeAttribute("tabindex");
        row.scrollLeft = 0;
        const copy = originals.cloneNode(true);
        copy.setAttribute("aria-hidden", "true");
        originals.after(copy);
      }
    }
  }
  reduced.addEventListener("change", syncMotion);
  syncMotion();

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        entry.target.classList.toggle("in-view", entry.isIntersecting);
        if (entry.target === hero) {
          if (entry.isIntersecting) scheduleGimbal();
          else reset();
        }
      }
    });
    observer.observe(hero);
    observer.observe(brands);
  } else {
    hero.classList.add("in-view");
    brands.classList.add("in-view");
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) reset();
  });
})();
