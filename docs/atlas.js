// Shared by the offline game and the campaign guide. Positions are in the
// 760 x 590 national grid. Only the terrain moves. Text stays upright.
(() => {
  // The standalone Japanese guide uses the source labels.
  const tr = (text, values) => NationalMap.translate
    ? NationalMap.translate(text, values)
    : text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  const frontier =
    "M100 163 124 144 148 146 170 112 207 111 246 76 272 81 300 55 341 77 365 66 397 86 448 71 474 93 502 85 537 111 570 118 605 146";
  // Approximate front at the start of each battle, in the relief's coordinates.
  // Both ends lie north of the border. Closing the path and clipping it to
  // Eldoria also allows the three initial advances to stay disconnected.
  const fronts = {
    "01": "M265 0L274 84 285 91 291 108 304 103 309 89 321 81 323 0",
    "02": "M172 0L177 122 192 133 213 129 223 93 251 53 270 107 291 124 306 120 325 139 342 128 352 107 368 98 381 56 408 53 419 107 441 123 461 112 475 0",
    "03": "M158 0L169 131 199 146 213 143 232 123 249 144 266 151 272 178 288 184 302 162 324 155 348 160 366 131 389 113 401 126 416 134 436 132 455 146 474 121 492 0",
    "04": "M134 0L156 150 180 166 194 184 228 183 248 198 267 191 286 202 311 189 337 191 360 211 375 206 391 184 405 158 425 148 449 167 464 157 483 165 510 136 530 0",
    "05": "M125 0L143 156 171 172 199 209 228 204 245 224 265 220 285 233 304 229 329 215 346 224 364 214 379 222 397 200 414 196 435 179 454 187 479 181 501 193 521 175 549 0",
    "06": "M104 0L140 181 165 195 185 227 211 224 233 246 263 237 290 257 310 246 334 243 356 260 383 253 406 224 431 216 454 226 471 238 494 227 522 250 552 238 577 196 591 0",
    // The eastern front folds back around the lake as the central force
    // counterattacks. The pins trace the company's journey, not the front.
    "07": "M130 0L138 153 122 166 129 182 123 193 159 226 186 237 209 269 237 255 259 278 281 273 301 287 334 285 358 308 384 293 411 301 441 277 464 269 486 282 511 266 529 270 554 227 573 207 586 185 569 166 583 141 598 0",
    "08": "M130 0L138 153 122 166 129 182 118 199 122 208 145 219 175 256 199 263 221 290 247 279 270 302 299 294 326 313 348 306 374 325 394 308 412 285 432 304 451 297 466 257 497 244 528 251 559 224 580 212 574 194 590 179 575 148 599 0",
    "09": "M115 0L132 153 112 172 122 190 113 205 124 219 150 231 178 270 204 279 224 306 253 294 275 315 296 306 316 332 339 320 354 308 372 299 389 280 408 262 428 273 452 253 472 259 502 237 531 241 563 216 576 193 565 176 581 157 572 136 599 0",
    "10": "M115 0L132 153 112 172 122 190 106 211 118 223 162 259 179 290 213 286 234 310 262 302 283 329 306 324 328 342 346 333 359 297 378 263 404 248 428 257 455 244 472 255 503 245 530 274 565 258 571 233 598 220 581 190 589 164 578 139 611 0",
    // A: the flanks give way, then two columns close on the southern tunnel.
    "11A": "M119 0L125 151 102 168 112 190 94 206 98 230 107 243 147 269 161 308 191 322 223 307 248 334 265 341 285 323 307 312 328 295 357 304 388 288 413 308 448 291 479 318 504 298 535 311 565 264 576 234 608 221 583 193 593 159 582 140 612 0",
    "12A": "M119 0L125 151 102 168 112 190 94 206 98 230 120 249 107 269 140 289 156 325 178 326 202 357 226 355 242 372 261 353 285 340 307 317 343 320 370 302 393 322 422 314 446 343 472 330 503 344 536 321 565 270 592 232 615 213 583 193 593 159 582 140 612 0",
    "13A": "M119 0L125 151 102 168 112 190 94 206 98 230 120 249 105 275 142 304 165 337 195 350 219 327 239 346 264 356 280 382 298 391 315 368 322 339 348 349 375 319 407 344 438 340 461 367 491 356 516 366 544 316 580 260 592 232 615 213 583 193 593 159 582 140 612 0",
    "14A": "M119 0L125 151 102 168 112 190 94 206 98 230 120 249 106 283 143 307 161 337 199 354 222 335 251 353 278 347 302 368 324 357 343 377 357 370 381 361 397 379 423 365 446 380 479 363 517 372 546 324 582 259 592 232 615 213 583 193 593 159 582 140 612 0",
    "15A": "M119 0L125 151 102 168 112 190 94 206 98 230 120 249 104 290 138 316 164 345 193 362 230 339 263 363 295 358 323 379 351 389 377 414 387 395 406 409 423 392 446 388 465 368 514 376 549 328 584 259 592 232 615 213 583 193 593 159 582 140 612 0",
    // B: the relief columns reopen the railway and road to the border.
    "11B": "M104 0L138 198 174 234 202 246 228 269 254 263 273 282 294 290 316 278 335 285 356 253 381 247 400 233 431 246 449 227 479 234 501 219 531 227 576 170 601 0",
    "12B": "M115 0L154 182 177 221 206 218 223 246 249 235 269 248 298 237 326 256 351 236 374 241 397 213 426 223 449 203 478 218 502 198 533 195 577 0",
    "13B": "M127 0L160 161 196 194 217 186 240 204 259 197 280 216 303 213 329 224 352 216 370 229 390 207 416 202 431 183 456 185 485 166 514 177 555 0",
    "14B": "M144 0L173 145 198 162 224 155 244 172 277 161 297 180 315 171 335 190 350 187 366 208 384 185 406 177 417 157 442 162 462 135 489 143 521 0",
    "15B": "M202 0L229 98 253 105 266 90 284 112 297 108 313 121 332 104 350 111 366 92 394 106 417 93 437 101 454 0",
  };
  const border =
    frontier +
    " 598 167 625 188 637 176 671 204 696 204 679 221 632 222 601 240 567 240 535 255 584 253 610 268 638 265 655 279 633 297 655 310 650 329 618 357 592 351 562 373 551 393 566 403 555 431 537 426 504 459 501 478 471 488 451 515 416 516 394 536 360 521 332 532 311 513 281 508 251 487 202 473 186 439 158 434 142 408 116 389 121 356 94 328 102 295 79 278 95 254 65 228 80 211 77 177Z";
  const towns = [
    [197, 180],
    [258, 197],
    [415, 166],
    [179, 303],
    [220, 388],
    [362, 373],
    [523, 375],
    [576, 310],
    [392, 233],
    [469, 380],
  ];
  const places = () => [
    // x, y, label, preferred zoom, category, optional stage code
    [378, 34, tr("ドラヴェン国"), 1, "foreign"],
    [201, 243, tr("エルディア共和国"), 1, "realm"],
    [380, 449, tr("首都 レイナ"), 1, "capital"],
    [664, 415, tr("ラゼル海"), 1, "water"],
    [188, 375, tr("ノルン山脈"), 1, "ridge"],
    [280, 218, tr("ルーゼ湖"), 1, "water"],
    [506, 286, tr("ラウ湖"), 1.6, "water"],
    [459, 225, tr("オルド川"), 1.25, "water"],
    [284, 323, tr("ミル支谷"), 1.65, "detail", "11A"],
    [243, 371, tr("フェル峡谷"), 1.65, "detail", "12A"],
    [298, 391, tr("ノルン山脈南斜面"), 2.4, "detail", "13A"],
    [357, 370, tr("シルバ盆地"), 1.5, "detail", "14A"],
    [386, 413, tr("ノルン峠"), 1.25, "detail", "15A"],
    [294, 290, tr("グレン尾根"), 1.45, "detail", "11B"],
    [223, 246, tr("エナ盆地"), 1.6, "detail", "12B"],
    [308, 111, tr("第7監視所"), 2.5, "detail", "01"],
    [314, 145, tr("鉄道引込線"), 3, "detail", "02"],
    [348, 207, tr("旧街道"), 2.5, "detail", "04"],
    [443, 194, tr("送信所"), 2.5, "detail", "05"],
    [527, 242, tr("東桟橋"), 2.5, "detail", "06"],
    [491, 270, tr("西水門"), 3, "detail", "07"],
    [428, 318, tr("貯木場"), 2.5, "detail", "08"],
    [390, 265, tr("観測線"), 3, "detail", "09"],
    [329, 351, tr("北部街道"), 2.4, "detail", "10"],
  ];
  const rivers = [
    "M187 126 Q202 130 228 119 T272 130 Q298 155 318 151 C332 152 324 163 345 166 S343 186 363 197 Q370 201 366 207 C360 217 377 211 385 216 S405 222 422 214 S439 223 450 220 S463 221 472 232 Q478 240 492 239 C501 233 516 253 527 248 L544 249",
    "M454 112 Q473 127 459 152 Q450 158 455 170 T436 191 Q425 197 425 213 M462 145Q479 150 483 137T495 122 M416 134Q397 162 398 178T385 216",
    "M403 261Q406 249 396 242Q386 231 392 218 M292 121Q313 126 318 151 M201 190Q231 180 243 194T268 214 M282 229Q263 237 263 254 T228 281 Q208 274 199 287 T166 296 Q141 309 130 297T97 299",
    "M315 340 C332 332 339 343 348 327 S367 313 363 298 M336 335 Q345 359 331 365 T346 385 C374 389 343 417 379 446 Q397 459 414 451 T444 463 Q461 489 493 477 L505 478 M253 354 Q267 365 281 392 T342 416 L364 427 M156 413 Q181 385 204 402 T247 399 L259 371",
    "M392 306 Q415 282 436 288 T475 279 M497 277 Q505 267 525 272 T557 264 L580 252 M485 327 Q476 312 489 287 M502 241 Q517 227 529 238 L542 243 M414 451 Q398 432 408 414 Q424 399 430 379T465 348",
  ];
  const lakes =
    "M256 212 Q267 211 266 201 Q270 198 272 203 T282 205 Q290 203 293 209 C297 212 306 204 309 207 Q302 211 303 215 T295 218 Q290 218 290 225 C288 232 279 221 275 233 Q271 240 270 230 T260 228 Q268 219 261 217Z M469 282 Q480 279 472 275 Q477 270 483 274 T496 270 Q500 279 507 278 L517 283 Q500 288 516 293 Q507 295 495 290 T481 297 Q477 295 478 289Z M397 305l7 -5 1 4 -7 5z M206 299l9 -3 6 2 -9 4Z";
  const roads =
    "M174 116 197 180 258 197 302 146 328 136 372 130 415 166 482 155 516 201 523 248 576 310 523 375 415 426 377 449 273 432 220 388 179 303 132 251 197 180M179 303 242 271 301 252 392 233 462 257 523 248 M377 449 386 413 362 373 337 335 301 252 302 239 306 221 316 202 302 188 280 180 258 197 M392 233 415 166M220 388 243 371 298 391 362 373 469 380 523 375M280 180L302 146 295 103M301 252L284 323 243 371 M389 280L432 304 474 305 487 281M366 207L392 233 389 280 337 335M415 166L436 179 462 257M223 246L242 271 294 290 337 335";
  const icons = () => ({
    plus: [tr("拡大"), "M5 12h14M12 5v14"],
    minus: [tr("縮小"), "M5 12h14"],
    left: [tr("左に回転"), "M4 4v6h6M4 10a8 8 0 1 1 2 8"],
    right: [tr("右に回転"), "M20 4v6h-6m6 0a8 8 0 1 0-2 8"],
    reset: [tr("全景に戻す"), "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M10 12h4m-2-2v4"],
    expand: [
      tr("全域図を拡大表示"),
      "M9 4H4v5M4 4l6 6m5 10h5v-5m0 5-6-6M15 4h5v5m0-5-6 6M9 20H4v-5m0 5 6-6",
    ],
  });
  function button(key) {
    const [label, d] = icons()[key];
    return `<button type="button" data-map="${key}" title="${label}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  }
  let sequence = 0;
  function landscape(id, sites) {
    const route = sites.map((s) => s.xy.join(",")).join(" ");
    return `<defs>
  <clipPath id="${id}"><path d="${border}"/></clipPath>
  <pattern id="${id}grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#b0daed" stroke-opacity=".16" stroke-width=".65"/></pattern>
  <pattern id="${id}hatch" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 7L7 0" stroke="#fdb39c" opacity=".21"/></pattern>
  <pattern id="${id}control" width="10" height="10" patternUnits="userSpaceOnUse">
    <rect width="10" height="10" fill="#bc302f" fill-opacity=".53"/>
    <path d="M-1 1L1 -1M0 10L10 0M9 11L11 9" stroke="#ffb39d" stroke-opacity=".34" stroke-width="1.25"/>
  </pattern>
 </defs>
 <g class="terrain">
  <path d="${border}" fill="#538b91" stroke="#2a7384" stroke-opacity=".32" stroke-width="28"/>
  <path d="${border}" stroke="#55b8b0" stroke-opacity=".33" stroke-width="10"/>
  <path d="${frontier} L647 107 755 42 840 -100H-200V32L-25 83Z" fill="#553139"/>
  <path d="${frontier} L647 107 755 42 840 -100H-200V32L-25 83Z" fill="url(#${id}hatch)"/>
  <image width="760" height="590" clip-path="url(#${id})"/>
  <path d="${border}" fill="none" stroke="#b8dbbd" stroke-width="1.45"/>
  <g clip-path="url(#${id})">
    <path class="enemyArea" fill="url(#${id}control)" stroke="#ff8473" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <path d="${rivers.join(" ")}" stroke="#295b6b" stroke-width="2.8" fill="none"/>
    <path d="${rivers.join(" ")}" stroke="#71c5d9" stroke-width="1.6" fill="none"/>
    <path d="${lakes}" fill="#16627a" stroke="#97d2ca" stroke-width="1.1"/>
    <path d="${roads}" fill="none" stroke="#453e29" stroke-width="2.2" opacity=".68"/>
    <path d="${roads}" fill="none" stroke="#f1d197" stroke-width="1.1" opacity=".95"/>
    ${towns.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.3" fill="#f4e6c8" stroke="#503f32" stroke-width=".8"/>`).join("")}
  </g>
  <path d="${frontier}" fill="none" stroke="#ffe2ce" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>
  <rect x="-500" y="-500" width="1760" height="1590" fill="url(#${id}grid)"/>
  ${sites
    .filter((s) => s.origin)
    .map(
      (s) =>
        `<path d="M${s.origin}L${s.xy}" fill="none" stroke="#fff0ca" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`,
    )
    .join("")}
  <polyline points="${route}" fill="none" stroke="#193130" stroke-opacity=".8" stroke-width="4" vector-effect="non-scaling-stroke"/>
  <polyline points="${route}" fill="none" stroke="#ffde91" stroke-width="2" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>
 </g>`;
  }
  const clip = (n, min, max) => Math.min(max, Math.max(min, n));
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const length = (a, b) => Math.hypot(b[1] - a[1], b[0] - a[0]);
  const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const initial = () => ({ x: 380, y: 295, zoom: 1, angle: 0, labels: true });

  // The component is also used in the file:// guide. It requires no server,
  // map tiles or external libraries.
  class NationalMap extends HTMLElement {
    static texture = "eldoria-relief.webp";
    pointers = new Map();
    camera = initial();
    connectedCallback() {
      if (!this.observer) this.build();
      this.observer.observe(this.plane);
      this.draw();
    }
    disconnectedCallback() {
      this.observer.disconnect();
      cancelAnimationFrame(this.frame);
      this.pointers.clear();
      this.frame = 0;
    }
    build() {
      const { mode, stages, selected } = this.dataset;
      this.mode = mode;
      this.sites = JSON.parse(decodeURIComponent(stages));
      this.preview = mode === "preview";
      if (this.preview && this.sites.length === 2) {
        const [from, to] = this.sites;
        const [x, y] = middle(from.xy, to.xy);
        this.camera = { x, y, angle: 0, zoom: 2.2, labels: false };
      }
      this.classList.add("geoMap");
      this.innerHTML = `<svg class="geoScene" role="img" aria-label="${tr("エルディア共和国全図")}" xmlns="http://www.w3.org/2000/svg">
     ${landscape("relief" + ++sequence, this.sites)}
     <g class="regionNames"></g>
     <g class="symbols"></g>
     <g class="markers"></g>
     <g class="compass"><circle r="17" fill="#061721c9" stroke="#abc5c770"/>
     <g class="needle"><path d="M0 -13L6 6 0 3 -6 6Z" fill="#fff1cf"/><path d="M0 3L6 6 0 13 -6 6Z" fill="#709ba7"/></g>
     <text fill="white" font-size="11" text-anchor="middle" y="30">N</text></g>
     <g class="scaleBar"><path fill="none" stroke="#d2e5e6" stroke-width="2"/><text x="0" y="-7" fill="#ecfafa" font-size="11"></text></g>
     </svg>`;
      const make = (parent, tag, attrs = {}, text = "") => {
        const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
        for (const key in attrs) el.setAttribute(key, attrs[key]);
        el.textContent = text;
        parent.append(el);
        return el;
      };
      this.scene = this.querySelector(".geoScene");
      this.plane = this;
      if (mode === "menu") {
        // The legend and controls stay at screen size when the list scrolls.
        this.plane = document.createElement("div");
        this.plane.className = "geoPlane";
        this.prepend(this.plane);
        this.plane.append(this.scene);
        const key = make(this, "svg", { class: "geoKey", "aria-hidden": true });
        key.append(
          this.querySelector(".compass"),
          this.querySelector(".scaleBar"),
        );
      }
      this.terrain = this.querySelector(".terrain");
      if (!this.preview) {
        this.insertAdjacentHTML(
          "beforeend",
          `<div class="frontKey"><span class="frontDate"></span><span class="frontArea">${tr("敵勢力圏")}</span><span class="frontBorder">${tr("国境")}</span></div>`,
        );
        this.frontKey = this.querySelector(".frontKey");
      }
      this.showFront(selected);
      this.terrain
        .querySelector("image")
        .setAttribute("href", NationalMap.texture);
      const visibleSites = new Set(this.sites.map((s) => s.id));
      const regions = places().filter(
        ([, , , , , stage]) => !stage || mode === "guide" || visibleSites.has(stage),
      );
      this.regions = regions.map(([x, y, name, min, type]) => ({
        x,
        y,
        name,
        min,
        type,
        el: make(
          this.querySelector(".regionNames"),
          "text",
          { class: "geoText " + type, "text-anchor": "middle" },
          name,
        ),
      }));
      this.capital = make(this.querySelector(".symbols"), "path", {
        d: "M0 -6L6 0 0 6 -6 0Z",
        stroke: "#ffe7a4",
        fill: "#152930",
        "stroke-width": "2",
      });
      this.nodes = this.sites.map(({ id, name, place, xy, index }, i) => {
        const g = make(this.querySelector(".markers"), "g", { class: "site" });
        make(g, "circle", { r: 16, class: "rim" });
        make(g, "circle", { r: 12, class: "pin" });
        make(
          g,
          "text",
          { class: "pinNumber", "text-anchor": "middle", y: 4 },
          id.slice(0, 2),
        );
        const title = make(
          g,
          "text",
          { class: "mapText geoText", "text-anchor": "middle" },
          name,
        );
        const label = make(
          g,
          "text",
          { class: "locality geoText", "text-anchor": "middle" },
          place,
        );
        let hit;
        if (!this.preview) {
          hit = document.createElement(mode === "guide" ? "a" : "button");
          hit.className = "mapPoint";
          hit.setAttribute("aria-label", id + " " + place + "　" + name);
          hit.title = place + "　" + name;
          hit.dataset.i = index ?? i;
          if (mode === "guide") hit.href = "#" + id;
          else if (mode === "menu") hit.dataset.do = "stage";
          else
            hit.onclick = () => {
              this.showFront(id);
              this.camera.zoom = Math.max(this.camera.zoom, 2);
              this.focusSite(xy);
            };
          this.plane.append(hit);
        }
        const spacing = Math.min(
          ...this.sites.filter((s) => s.id !== id).map((s) => length(s.xy, xy)),
        );
        return { g, hit, title, label, xy, id, place, name, spacing };
      });
      if (!this.preview) {
        this.insertAdjacentHTML(
          "beforeend",
          `<div class="geoControls" role="group" aria-label="${tr("全域図の操作")}">
       <button type="button" data-map="labels" aria-label="${tr("地名の表示")}" aria-pressed="true">${tr("地名")}</button>
       ${["minus", "plus", "left", "right", "reset", ...(mode === "menu" ? ["expand"] : [])].map(button).join("")}
     </div>`,
        );
        this.controls = this.querySelector(".geoControls");
        this.controls.onclick = (e) => {
          const op = e.target.closest("button")?.dataset.map;
          if (op === "expand") return;
          if (op === "reset") this.camera = initial();
          if (op === "labels") this.camera.labels = !this.camera.labels;
          if (op === "plus" || op === "minus")
            this.camera.zoom = clip(
              this.camera.zoom * (op === "plus" ? 1.4 : 1 / 1.4),
              1,
              6,
            );
          if (op === "left" || op === "right")
            this.camera.angle += ((op === "left" ? -1 : 1) * Math.PI) / 6;
          this.draw();
        };
        if (mode === "menu")
          this.querySelector('[data-map="expand"]').dataset.do = "atlas";
        this.bindGestures();
      }
      this.observer = new ResizeObserver(() => this.draw());
    }
    showFront(id) {
      this.selected = id;
      this.terrain.querySelector(".enemyArea").setAttribute("d", fronts[id]);
      const date = tr("第{stage}戦 開始時",{stage:id.replace(/^0/, "")});
      if (this.frontKey) this.frontKey.querySelector(".frontDate").textContent = date;
      this.scene.setAttribute(
        "aria-label",
        tr("エルディア共和国全図　{date}。赤い斜線はドラヴェン軍の勢力圏、赤い実線は前線、白い破線は国境。",{date}),
      );
    }
    restore(camera, follow = false) {
      if (!camera) return;
      this.camera = { ...camera };
      this.draw();
      if (!follow || !this.w || (this.camera.zoom === 1 && !this.camera.angle))
        return;
      const site = this.nodes.find((n) => n.id === this.selected);
      if (!site) return;
      const [x, y] = this.project(...site.xy);
      if (x < 24 || y < 24 || x > this.w - 24 || y > this.h - 50)
        this.focusSite(site.xy);
    }
    focusSite([x, y]) {
      this.camera.x = x;
      this.camera.y = y;
      this.draw();
    }
    project(x, y) {
      const dx = x - this.camera.x,
        dy = y - this.camera.y;
      return [
        this.w / 2 + this.a * dx - this.b * dy,
        this.h / 2 + this.b * dx + this.a * dy,
      ];
    }
    draw() {
      const w = (this.w = this.plane.clientWidth),
        h = (this.h = this.plane.clientHeight);
      if (!w || !h) return;
      const folding =
        this.mode === "menu" &&
        getComputedStyle(this.plane).getPropertyValue("--map-height") !== "";
      const c = this.camera;
      if (this.mode === "menu")
        this.plane.style.setProperty("--map-zoom", c.zoom);
      c.angle = Math.atan2(Math.sin(c.angle), Math.cos(c.angle));
      const s = (this.scale = Math.min(w / 760, h / 590) * c.zoom);
      const pad = 1 - 0.84 / c.zoom;
      // Keep a part of the country reachable, including when turning the map.
      c.x = clip(c.x, 380 - 364 * pad, 380 + 364 * pad);
      c.y = clip(c.y, 295 - 290 * pad, 295 + 290 * pad);
      this.a = s * Math.cos(c.angle);
      this.b = s * Math.sin(c.angle);
      const [tx, ty] = this.project(0, 0);
      this.scene.setAttribute("viewBox", `0 0 ${w} ${h}`);
      this.terrain.setAttribute(
        "transform",
        `matrix(${this.a} ${this.b} ${-this.b} ${this.a} ${tx} ${ty})`,
      );
      const tiny = w < 320,
        compact = w < 510;
      // On narrow phones even 6x can be below three pixels per map unit.
      // Still reveal the smallest names and let the collision check decide.
      const detailScale = Math.max(s, c.zoom / 2);
      const r = this.preview
        ? 6
        : clip(s * 13, tiny ? 6.5 : compact ? 7.5 : 10, 15);
      const minFont = folding ? (tiny ? 13 : 15) : compact ? 11 : 12;
      const font = clip(12 * s + 2, minFont, 16);
      const ctrlWidth = this.controls?.offsetWidth || 0,
        ctrlHeight = this.controls?.offsetHeight || 0;
      const taken = [
        folding
          ? [w - ctrlWidth - 9, 0, w, ctrlHeight + 10]
          : [w - ctrlWidth - 15, h - ctrlHeight - 14, w, h],
        [0, h - (folding ? 75 : 38), 100, h],
        folding ? [0, 0, 60, 60] : [w - 67, 0, w, 66],
      ];
      if (this.frontKey && !folding) {
        const key = this.frontKey;
        taken.push([0, 0, key.offsetLeft + key.offsetWidth, key.offsetTop + key.offsetHeight]);
      }
      this.capital.setAttribute(
        "transform",
        `translate(${this.project(377, 449)}) scale(${compact ? 0.7 : 1})`,
      );
      const north = this.querySelector(".compass");
      north.setAttribute("transform", `translate(${w - 33} 33)`);
      north
        .querySelector(".needle")
        .setAttribute("transform", `rotate(${(c.angle * 180) / Math.PI})`);
      const letter = north.querySelector("text");
      letter.setAttribute("x", 24 * Math.sin(c.angle));
      letter.setAttribute("y", 4 - 24 * Math.cos(c.angle));
      const bar = this.querySelector(".scaleBar");
      const km =
        [100, 50, 25, 10, 5, 2].find(
          (n) => n * 1.92 * s < Math.min(w * 0.19, 92),
        ) || 2;
      bar.setAttribute("transform", `translate(13 ${h - 12})`);
      bar
        .querySelector("path")
        .setAttribute("d", `M0 -4V0h${km * 1.92 * s}v-4`);
      bar.querySelector("text").textContent = km + " km";
      bar.style.display = north.style.display = this.preview ? "none" : "";
      if (this.controls) {
        this.controls
          .querySelector('[data-map="labels"]')
          .setAttribute("aria-pressed", c.labels);
        this.controls.querySelector('[data-map="minus"]').disabled =
          c.zoom <= 1;
        this.controls.querySelector('[data-map="plus"]').disabled = c.zoom >= 6;
      }
      // Place markers first, then reserve an unobstructed rectangle per label.
      // Adjacent stages can share a valley, especially on the return route.
      const visible = [];
      for (const n of this.nodes) {
        const [x, y] = this.project(...n.xy);
        const active = n.id === this.selected;
        // Keep the selected number above nearby points on the compact map.
        if (active && folding && n.g.nextSibling) n.g.parentNode.append(n.g);
        n.g.setAttribute("transform", `translate(${x} ${y})`);
        n.g.classList.toggle("current", active);
        n.g.classList.toggle("branch", n.id.length > 2);
        const radius = active && folding ? Math.max(11, r) : r;
        n.g.setAttribute("font-size", Math.max(8, radius * 0.92));
        n.g.children[0].setAttribute("r", radius + 3.5);
        n.g.children[1].setAttribute("r", radius);
        n.g.children[2].setAttribute("y", radius * 0.32);
        n.title.style.display = n.label.style.display = "none";
        if (n.hit) {
          n.hit.style.left = x + "px";
          n.hit.style.top = y + "px";
          // A neighbouring tap target must not cover the centre of this point.
          const size = folding
            ? Math.min(2 * r + 10, n.spacing * s * 1.4)
            : 2 * r + 10;
          n.hit.style.width = n.hit.style.height = size + "px";
          // The scaled plane exposes more of the terrain at both sides.
          n.hit.hidden = y < 0 || y > h || (!folding && (x < 0 || x > w));
          n.hit.setAttribute("aria-current", String(active));
        }
        if (x < -r || x > w + r || y < -r || y > h + r) continue;
        const pad = radius + 4;
        taken.push([x - pad, y - pad, x + pad, y + pad]);
        const position = { n, x, y, active, radius };
        if (active) visible.unshift(position);
        else visible.push(position);
      }
      const fits = (x, y, width, height) => {
        const left = x - width / 2,
          right = x + width / 2,
          top = y - height / 2,
          bottom = y + height / 2;
        if (
          left < 4 ||
          right > w - 4 ||
          top < 4 ||
          bottom > h - 4 ||
          taken.some(
            ([l, t, r, b]) => l < right && r > left && t < bottom && b > top,
          )
        )
          return false;
        taken.push([left, top, right, bottom]);
        return true;
      };
      function show(el, x, y, size) {
        el.style.display = "";
        el.setAttribute("font-size", size);
        el.setAttribute("x", x);
        el.setAttribute("y", y + size * 0.34);
      }
      const labels = c.labels;
      const shown = new Set();
      for (const { n, x, y, active, radius } of visible) {
        if (
          !labels ||
          shown.has(n.place) ||
          (!active && (this.preview || s < 0.48))
        )
          continue;
        const size = font + (active ? 1 : 0);
        const detail =
          (active && (!compact || c.zoom >= 2)) || detailScale > 2.3;
        const sign = [1, 3, 9, 10, 11, 12, 13].includes(
          Number(n.id.slice(0, 2)),
        )
          ? -1
          : 1;
        for (const subtitle of detail ? [true, false] : [false]) {
          const width =
            Math.max(
              n.place.length * size,
              subtitle ? n.name.length * (size - 2) : 0,
            ) + 9;
          const height = subtitle ? 2 * size + 7 : size + 6;
          const d = radius + 6 + width / 2,
            t = radius + 6 + height / 2;
          const offsets = [
            [sign * d, 0],
            [-sign * d, 0],
            [0, t],
            [0, -t],
            [sign * d, t],
            [sign * d, -t],
            [-sign * d, t],
            [-sign * d, -t],
          ];
          const slot = offsets.find(([dx, dy]) =>
            fits(x + dx, y + dy, width, height),
          );
          if (!slot) continue;
          shown.add(n.place);
          show(n.label, slot[0], slot[1] - (subtitle ? size * 0.54 : 0), size);
          if (subtitle) show(n.title, slot[0], slot[1] + size * 0.58, size - 2);
          break;
        }
      }
      for (const { el, x, y, name, min, type } of this.regions) {
        el.style.display = "none";
        if (
          !labels ||
          shown.has(name) ||
          this.preview ||
          (min > 1 && detailScale < min) ||
          (tiny && c.zoom < 1.3 && type !== "capital")
        )
          continue;
        const [cx, cy] = this.project(x, y);
        const size = font + (type === "realm" ? 2 : 0);
        const width = name.length * size + 10;
        const choices =
          type === "capital"
            ? [
                [width / 2 + 9, 0],
                [-width / 2 - 9, 0],
                [0, 19],
                [0, -19],
              ]
            : [
                [0, 0],
                [0, 18],
                [0, -18],
                [17, 0],
                [-17, 0],
              ];
        const found = choices.find(([dx, dy]) =>
          fits(cx + dx, cy + dy, width, size + 6),
        );
        if (found) show(el, cx + found[0], cy + found[1], size);
      }
    }
    // Map the old screen anchor to the new one. This also handles a moving
    // midpoint when a pinch simultaneously translates and rotates the map.
    transform(from, to, factor = 1, turn = 0) {
      const c = this.camera;
      const offset = ([x, y]) => {
        const dx = x - this.w / 2,
          dy = y - this.h / 2,
          s = Math.min(this.w / 760, this.h / 590);
        return [
          (Math.cos(c.angle) * dx + Math.sin(c.angle) * dy) / s,
          (-Math.sin(c.angle) * dx + Math.cos(c.angle) * dy) / s,
        ];
      };
      const [x, y] = offset(from);
      const zoom = clip(c.zoom * factor, 1, 6);
      c.angle += turn;
      const [u, v] = offset(to);
      c.x += x / c.zoom - u / zoom;
      c.y += y / c.zoom - v / zoom;
      c.zoom = zoom;
      if (!this.frame)
        this.frame = requestAnimationFrame(() => {
          this.frame = 0;
          this.draw();
        });
    }
    bindGestures() {
      const local = (e) => {
        const box = this.plane.getBoundingClientRect();
        return [
          ((e.clientX - box.left) * this.w) / box.width,
          ((e.clientY - box.top) * this.h) / box.height,
        ];
      };
      const points = this.pointers;
      this.oncontextmenu = (e) => e.preventDefault();
      this.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const p = local(e);
          this.transform(
            p,
            p,
            Math.exp(
              -clip(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -160, 160) *
                0.0025,
            ),
          );
        },
        { passive: false },
      );
      this.onpointerdown = (e) => {
        if (e.target.closest(".geoControls") || points.size === 2) return;
        if (!points.size) {
          this.dragged = false;
          this.rotate = e.button === 2 || e.altKey;
        } else this.dragged = true;
        e.target.setPointerCapture(e.pointerId);
        points.set(e.pointerId, local(e));
      };
      this.onpointermove = (e) => {
        const before = points.get(e.pointerId);
        if (!before) return;
        const next = local(e);
        if (!this.dragged && length(before, next) < 5) return;
        this.dragged = true;
        const other = [...points.values()].find((p) => p !== before);
        points.set(e.pointerId, next);
        if (other) {
          this.transform(
            middle(before, other),
            middle(next, other),
            Math.max(8, length(other, next)) /
              Math.max(8, length(other, before)),
            angle(other, next) - angle(other, before),
          );
        } else if (this.rotate) {
          const center = [this.w / 2, this.h / 2];
          this.transform(center, center, 1, (next[0] - before[0]) * 0.009);
        } else this.transform(before, next);
      };
      this.onpointerup =
        this.onpointercancel =
        this.onlostpointercapture =
          (e) => points.delete(e.pointerId);
      this.addEventListener(
        "click",
        (e) => {
          if (this.dragged && e.detail && !e.target.closest(".geoControls")) {
            e.stopImmediatePropagation();
            e.preventDefault();
          }
        },
        true,
      );
    }
  }
  customElements.define("frontbound-atlas", NationalMap);
})();
