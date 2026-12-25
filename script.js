/* ============================================================
   VacancyGrid — Application Script
   ------------------------------------------------------------
   DATA SOURCE:
     posts/json/index.json   → manifest listing every org file
     posts/json/A1001.json   → one file per organisation
     posts/json/A1002.json
     ...
   ============================================================ */
(function () {
  "use strict";

  /* ---------- Config ---------- */
  const JSON_BASE = "posts/json/";
  const MANIFEST  = JSON_BASE + "index.json";
  const PAGE_SIZE = 12;

  /* ---------- Data holders ---------- */
  let VACANCIES = [];
  let byCode    = new Map();
  let dataReady = false;

  /* ---------- View state ---------- */
  const state = { q: "", stateName: "", sort: "newest" };
  let filteredList = [];
  let visibleCount = PAGE_SIZE;

  /* ---------- DOM ---------- */
  const grid          = document.getElementById("vacancyGrid");
  const searchInput   = document.getElementById("searchInput");
  const clearBtn      = document.getElementById("clearBtn");
  const stateFilter   = document.getElementById("stateFilter");
  const sortSelect    = document.getElementById("sortSelect");
  const countText     = document.getElementById("countText");
  const countBadge    = document.getElementById("countBadge");
  const headerCount   = document.getElementById("headerCount");
  const toastEl       = document.getElementById("toast");
  const toastMsg      = document.getElementById("toastMsg");
  const loadMoreWrap  = document.getElementById("loadMoreWrap");
  const loadMoreBtn   = document.getElementById("loadMoreBtn");
  const loadMoreLabel = document.getElementById("loadMoreLabel");
  const loadNote      = document.getElementById("loadNote");
  const themeToggles  = document.querySelectorAll(".theme-toggle");
  const toTop         = document.getElementById("toTop");
  const footerSlot    = document.querySelector(".footer-fab-slot");
  const footerEl      = document.querySelector(".site-footer");

  /* ---------- Icons ---------- */
  const ICONS = {
    pin:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
    brief:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2.5"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
    tag:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8Z"/><circle cx="7" cy="7" r="1.4"/></svg>',
    copy:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2.5"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    send:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7Z"/></svg>',
    clock:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    empty:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/><path d="M8 11h6"/></svg>',
    lock:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10.5" width="16" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>',
    warn:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/></svg>'
  };
  const icon = (name, cls) => `<span class="ic ${cls || ""}" aria-hidden="true">${ICONS[name]}</span>`;

  /* ---------- Helpers ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));

  const fmtDate = (iso) => {
    if (!iso) return "";
    const d = new Date(iso + "T00:00:00");
    if (isNaN(d)) return iso;
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  const fullAddress = (j) => [j.address, j.city, j.state].filter(Boolean).join(", ");

  /* ---------- Closing-date logic ---------- */
  const todayISO = () => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  };

  function isClosed(job) {
    if (!job.closingDate) return false;
    return todayISO() >= job.closingDate;
  }

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(message) {
    if (!toastEl || !toastMsg) return;
    toastMsg.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2400);
  }

  /* ============================================================
     THEME
     ============================================================ */
  function setTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem("vg-theme", theme); } catch (e) {}
    themeToggles.forEach(btn => {
      btn.setAttribute("aria-label",
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
      btn.setAttribute("title",
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    });
  }

  themeToggles.forEach(btn => {
    btn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      setTheme(current === "dark" ? "light" : "dark");
    });
  });

  setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");

  /* ============================================================
     GO-TO-TOP
     ============================================================ */
  function updateToTop() {
    const scrolled = window.scrollY || document.documentElement.scrollTop || 0;
    if (scrolled > 400) toTop.classList.add("show");
    else toTop.classList.remove("show");
  }
  window.addEventListener("scroll", updateToTop, { passive: true });
  updateToTop();

  if (toTop) {
    toTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  if (footerSlot && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) toTop.classList.add("lifted");
        else toTop.classList.remove("lifted");
      });
    }, { threshold: 0 });
    io.observe(footerSlot);
  }

  /* ============================================================
     DATA LOADING — posts/json
     ============================================================ */
  async function loadVacancies() {
    const manifestRes = await fetch(MANIFEST, { cache: "no-store" });
    if (!manifestRes.ok) {
      throw new Error("Manifest not found: " + MANIFEST + " (" + manifestRes.status + ")");
    }
    const manifest = await manifestRes.json();

    const files = Array.isArray(manifest.files) ? manifest.files : [];
    if (!files.length) throw new Error("Manifest contains no files.");

    const docs = await Promise.all(
      files.map(file =>
        fetch(JSON_BASE + file, { cache: "no-store" })
          .then(res => {
            if (!res.ok) throw new Error(file + " → HTTP " + res.status);
            return res.json();
          })
          .catch(err => {
            console.warn("[VacancyGrid] Skipped", file, ":", err.message);
            return null;
          })
      )
    );

    const all = [];
    docs.filter(Boolean).forEach(doc => {
      if (Array.isArray(doc.vacancies)) all.push(...doc.vacancies);
      else if (Array.isArray(doc)) all.push(...doc);
    });

    return all;
  }

  function loadingHTML() {
    return `
      <div class="empty">
        ${icon("clock")}
        <h3>Loading vacancies…</h3>
        <p>Fetching live listings from <code>posts/json</code>.</p>
      </div>`;
  }

  function errorHTML(msg) {
    return `
      <div class="empty">
        ${icon("warn")}
        <h3>Could not load vacancies</h3>
        <p>${esc(msg)}</p>
        <button type="button" id="retryLoad">Retry loading</button>
      </div>`;
  }

  /* ============================================================
     FILTER + SORT
     ============================================================ */
  function getFiltered() {
    const q = state.q.trim().toLowerCase();

    const list = VACANCIES.filter(job => {
      const haystack = [
        job.code, job.entryDate, job.designation, job.organisationName,
        job.location, job.experience, job.salary, job.jobType, job.address,
        job.city, job.state, job.contactPerson, job.email, job.phone, job.website
      ].join(" ").toLowerCase();

      const matchQuery = !q || haystack.includes(q);
      const matchState = !state.stateName || job.state === state.stateName;
      return matchQuery && matchState;
    });

    const byDateDesc = (a, b) => new Date(b.entryDate) - new Date(a.entryDate);

    switch (state.sort) {
      case "oldest": list.sort((a, b) => -byDateDesc(a, b)); break;
      case "az":     list.sort((a, b) => a.designation.localeCompare(b.designation)); break;
      case "za":     list.sort((a, b) => b.designation.localeCompare(a.designation)); break;
      default:       list.sort(byDateDesc);
    }
    return list;
  }

  /* ============================================================
     TEMPLATES
     ============================================================ */
  function cardHTML(job, delay) {
    const closed = isClosed(job);
    const initial = (job.organisationName || "?").trim().charAt(0).toUpperCase();

    if (closed) {
      return `
        <article class="card is-closed" style="animation-delay:${delay || 0}ms" data-code="${esc(job.code)}">

          <div class="card-top">
            <span class="code-chip">${esc(job.code)}</span>
            <span class="entry-date">${icon("clock")} ${esc(fmtDate(job.entryDate))}</span>
          </div>

          <div>
            <h3 class="designation">${esc(job.designation)}</h3>
          </div>

          <div class="meta-grid">
            <div class="meta">
              ${icon("pin")}
              <div class="meta-txt">
                <span class="k">Location</span>
                <span class="v">${esc(job.location)}</span>
              </div>
            </div>
            <div class="meta">
              ${icon("brief")}
              <div class="meta-txt">
                <span class="k">Experience</span>
                <span class="v">${esc(job.experience)}</span>
              </div>
            </div>
            <div class="meta">
              ${icon("tag")}
              <div class="meta-txt">
                <span class="k">Salary</span>
                <span class="v salary">${esc(job.salary)}</span>
              </div>
            </div>
            <div class="meta">
              ${icon("brief")}
              <div class="meta-txt">
                <span class="k">Job Type</span>
                <span class="v">${esc(job.jobType || "Full Time")}</span>
              </div>
            </div>
          </div>

          <div class="closed-banner">
            ${icon("lock")}
            <span>Position Closed</span>
          </div>

          <div class="actions">
            <button class="btn btn-ghost" type="button" disabled aria-disabled="true">
              ${icon("copy")} Copy details
            </button>
            <button class="btn btn-primary" type="button" disabled aria-disabled="true">
              ${icon("send")} Apply Now
            </button>
          </div>

        </article>`;
    }

    return `
      <article class="card" style="animation-delay:${delay || 0}ms" data-code="${esc(job.code)}">

        <div class="card-top">
          <span class="code-chip">${esc(job.code)}</span>
          <span class="entry-date">${icon("clock")} ${esc(fmtDate(job.entryDate))}</span>
        </div>

        <div>
          <h3 class="designation">${esc(job.designation)}</h3>
          <div class="org">
            <span class="org-avatar" aria-hidden="true">${esc(initial)}</span>
            <span class="org-name">${esc(job.organisationName)}</span>
          </div>
        </div>

        <div class="meta-grid">
          <div class="meta">
            ${icon("pin")}
            <div class="meta-txt">
              <span class="k">Location</span>
              <span class="v">${esc(job.location)}</span>
            </div>
          </div>
          <div class="meta">
            ${icon("brief")}
            <div class="meta-txt">
              <span class="k">Experience</span>
              <span class="v">${esc(job.experience)}</span>
            </div>
          </div>
          <div class="meta">
            ${icon("tag")}
            <div class="meta-txt">
              <span class="k">Salary</span>
              <span class="v salary">${esc(job.salary)}</span>
            </div>
          </div>
          <div class="meta">
            ${icon("brief")}
            <div class="meta-txt">
              <span class="k">Job Type</span>
              <span class="v">${esc(job.jobType || "Full Time")}</span>
            </div>
          </div>
        </div>

        <div class="address">
          ${icon("pin")}
          <div>
            <span class="k">Address</span>
            <span class="v">${esc(fullAddress(job))}</span>
          </div>
        </div>

        <div class="contact">
          <div class="kv">
            <span class="k">Contact Person</span>
            <span class="v">${esc(job.contactPerson)}</span>
          </div>
          <div class="kv">
            <span class="k">Email ID</span>
            <span class="v"><a class="link" href="mailto:${esc(job.email)}">${esc(job.email)}</a></span>
          </div>
          <div class="kv">
            <span class="k">Phone</span>
            <span class="v"><a class="link" href="tel:${esc(String(job.phone).replace(/\s/g, ""))}">${esc(job.phone)}</a></span>
          </div>
          <div class="kv">
            <span class="k">Website</span>
            <span class="v"><a class="link" href="https://${esc(job.website)}" target="_blank" rel="noopener">${esc(job.website)}</a></span>
          </div>
        </div>

        <div class="actions">
          <button class="btn btn-ghost" type="button" data-action="copy" data-code="${esc(job.code)}">
            ${icon("copy")} Copy details
          </button>
          <button class="btn btn-primary" type="button" data-action="apply" data-code="${esc(job.code)}">
            ${icon("send")} Apply Now
          </button>
        </div>

      </article>`;
  }

  function emptyHTML() {
    return `
      <div class="empty">
        ${icon("empty")}
        <h3>No vacancies matched your search</h3>
        <p>Try a different keyword, clear the state filter, or reset everything to see all live openings.</p>
        <button type="button" id="resetAll">Reset search &amp; filters</button>
      </div>`;
  }

  /* ============================================================
     RENDER
     ============================================================ */
  function renderGrid(appendFrom) {
    if (!dataReady) return;

    filteredList = getFiltered();
    const slice = filteredList.slice(0, visibleCount);

    if (appendFrom == null) {
      grid.innerHTML = slice.length
        ? slice.map((job, i) => cardHTML(job, Math.min(i, 11) * 40)).join("")
        : emptyHTML();
    } else {
      grid.insertAdjacentHTML("beforeend",
        slice.slice(appendFrom).map((job, i) => cardHTML(job, i * 45)).join("")
      );
    }
    updateCounts();
  }

  function updateCounts() {
    const total   = VACANCIES.length;
    const matched = filteredList.length;
    const showing = Math.min(visibleCount, matched);
    const closedCount = filteredList.filter(isClosed).length;

    countText.textContent  = `Showing ${showing} of ${matched} vacancies` +
      (closedCount ? ` · ${closedCount} closed` : "");
    countBadge.innerHTML   = `<strong>${matched}</strong> result${matched === 1 ? "" : "s"}`;
    if (headerCount) headerCount.textContent = `${total} live vacancies`;

    const remaining = matched - showing;

    if (matched === 0) {
      loadMoreWrap.style.display = "none";
      return;
    }

    loadMoreWrap.style.display = "";
    if (remaining > 0) {
      loadMoreBtn.style.display = "";
      loadMoreLabel.textContent = `Load ${Math.min(PAGE_SIZE, remaining)} more vacancies`;
      loadNote.textContent = `${remaining} more vacanc${remaining === 1 ? "y" : "ies"} available`;
    } else {
      loadMoreBtn.style.display = "none";
      loadNote.textContent = matched > PAGE_SIZE
        ? "You've reached the end — showing all matching vacancies."
        : "";
    }
  }

  /* ============================================================
     COPY DETAILS
     ============================================================ */
  function buildCopyText(job) {
    return [
      "VACANCY DETAILS — VacancyGrid",
      "--------------------------------",
      `Code            : ${job.code}`,
      `Entry Date      : ${fmtDate(job.entryDate)} (${job.entryDate})`,
      `Designation     : ${job.designation}`,
      `Organisation    : ${job.organisationName}`,
      `Location        : ${job.location}`,
      `Experience      : ${job.experience}`,
      `Salary          : ${job.salary}`,
      `Job Type        : ${job.jobType || "Full Time"}`,
      `Address         : ${job.address}`,
      `City            : ${job.city}`,
      `State           : ${job.state}`,
      `Contact Person  : ${job.contactPerson}`,
      `Email ID        : ${job.email}`,
      `Phone Number    : ${job.phone}`,
      `Website         : ${job.website}`,
      "--------------------------------",
      `Full Address    : ${fullAddress(job)}`,
      "Source: vacancygrid.com"
    ].join("\n");
  }

  async function copyJob(job) {
    if (isClosed(job)) {
      toast("This position is closed — details are no longer available");
      return;
    }
    const text = buildCopyText(job);
    try {
      await navigator.clipboard.writeText(text);
      toast(`Vacancy ${job.code} copied to clipboard`);
    } catch (err) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        toast(`Vacancy ${job.code} copied to clipboard`);
      } catch (e) {
        toast("Copy failed — please select and copy manually");
      }
      ta.remove();
    }
  }

  /* ============================================================
     APPLY NOW → Gmail compose
     ============================================================ */
  function applyJob(job) {
    if (isClosed(job)) {
      toast("This position is closed — applications are no longer accepted");
      return;
    }

    const subject = `Application for ${job.designation} - ${job.organisationName}`;

    const body = [
      `Dear ${job.contactPerson},`,
      "",
      `I am writing to apply for the position of ${job.designation} at ${job.organisationName} (Vacancy Code: ${job.code}), as listed on VacancyGrid.`,
      "",
      "A quick summary of the role I am applying for:",
      `• Designation   : ${job.designation}`,
      `• Organisation  : ${job.organisationName}`,
      `• Location      : ${job.location}`,
      `• Experience    : ${job.experience}`,
      `• Salary        : ${job.salary}`,
      `• Job Type      : ${job.jobType || "Full Time"}`,
      "",
      "I have attached my resume for your review and would welcome the opportunity to discuss my application further.",
      "",
      "Thank you for your time and consideration.",
      "",
      "Kind regards,",
      "[Your Name]",
      "[Your Phone Number]",
      "[Your Email ID]"
    ].join("\n");

    const gmailUrl =
      "https://mail.google.com/mail/?view=cm&fs=1" +
      `&to=${encodeURIComponent(job.email)}` +
      `&su=${encodeURIComponent(subject)}` +
      `&body=${encodeURIComponent(body)}`;

    window.open(gmailUrl, "_blank", "noopener");
    toast(`Opening Gmail — Application for ${job.designation}`);
  }

  /* ============================================================
     DYNAMIC UI BUILDERS
     ============================================================ */
  function buildStates() {
    const states = [...new Set(VACANCIES.map(v => v.state))].sort();
    stateFilter.insertAdjacentHTML("beforeend",
      states.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join("")
    );
  }

  function buildStateLinks() {
    const states = [...new Set(VACANCIES.map(v => v.state))].sort();
    const mid = Math.ceil(states.length / 2);
    const firstHalf = states.slice(0, mid);
    const secondHalf = states.slice(mid);

    const li = (s) =>
      `<li><a class="state-link" href="#results" data-state="${esc(s)}">Jobs in ${esc(s)}</a></li>`;

    const ul1 = document.getElementById("stateLinks1");
    const ul2 = document.getElementById("stateLinks2");

    if (ul1) ul1.insertAdjacentHTML("beforeend", firstHalf.map(li).join(""));
    if (ul2) ul2.insertAdjacentHTML("beforeend", secondHalf.map(li).join(""));
  }

  /* ============================================================
     STRUCTURED DATA — JobPosting ItemList
     ============================================================ */
  function injectJobSchema() {
    if (document.getElementById("vg-job-schema")) return;

    function parseSalary(s) {
      const m = String(s).match(/([\d.]+)\s*-\s*([\d.]+)\s*LPA/i);
      if (!m) return null;
      return {
        min: Math.round(parseFloat(m[1]) * 100000),
        max: Math.round(parseFloat(m[2]) * 100000)
      };
    }

    const items = VACANCIES.map((j, i) => {
      const sal = parseSalary(j.salary);
      const item = {
        "@type": "ListItem",
        "position": i + 1,
        "item": {
          "@type": "JobPosting",
          "title": j.designation,
          "description": `${j.designation} at ${j.organisationName} in ${j.location}. Experience: ${j.experience}. Salary: ${j.salary}. Job type: ${j.jobType || "Full Time"}. Vacancy code: ${j.code}.`,
          "identifier": { "@type": "PropertyValue", "name": "VacancyGrid", "value": j.code },
          "datePosted": j.entryDate,
          "employmentType": "FULL_TIME",
          "hiringOrganization": {
            "@type": "Organization",
            "name": j.organisationName,
            "sameAs": "https://" + j.website
          },
          "jobLocation": {
            "@type": "Place",
            "address": {
              "@type": "PostalAddress",
              "streetAddress": j.address,
              "addressLocality": j.city,
              "addressRegion": j.state,
              "addressCountry": "IN"
            }
          },
          "applicantLocationRequirements": { "@type": "Country", "name": "India" },
          "directApply": true,
          "url": "https://vacancygrid.com/#" + j.code
        }
      };

      if (sal) {
        item.item.baseSalary = {
          "@type": "MonetaryAmount",
          "currency": "INR",
          "value": {
            "@type": "QuantitativeValue",
            "minValue": sal.min,
            "maxValue": sal.max,
            "unitText": "YEAR"
          }
        };
      }
      if (/remote|work from home/i.test(j.location) || /remote/i.test(j.jobType || "")) {
        item.item.jobLocationType = "TELECOMMUTE";
      }
      return item;
    });

    const ld = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      "name": "Live Vacancies on VacancyGrid",
      "url": "https://vacancygrid.com/",
      "numberOfItems": items.length,
      "itemListElement": items
    };

    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = "vg-job-schema";
    script.textContent = JSON.stringify(ld);
    document.head.appendChild(script);
  }

  /* ============================================================
     EVENTS
     ============================================================ */
  grid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (btn) {
      const job = byCode.get(btn.dataset.code);
      if (!job) return;
      if (btn.dataset.action === "copy") copyJob(job);
      if (btn.dataset.action === "apply") applyJob(job);
      return;
    }
    if (e.target.closest("#resetAll")) {
      searchInput.value = "";
      state.q = "";
      state.stateName = "";
      stateFilter.value = "";
      state.sort = "newest";
      sortSelect.value = "newest";
      clearBtn.classList.remove("show");
      visibleCount = PAGE_SIZE;
      renderGrid(null);
    }
    if (e.target.closest("#retryLoad")) {
      boot();
    }
  });

  let searchTimer;
  searchInput.addEventListener("input", () => {
    state.q = searchInput.value;
    clearBtn.classList.toggle("show", searchInput.value.length > 0);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      visibleCount = PAGE_SIZE;
      renderGrid(null);
    }, 130);
  });

  clearBtn.addEventListener("click", () => {
    searchInput.value = "";
    state.q = "";
    clearBtn.classList.remove("show");
    searchInput.focus();
    visibleCount = PAGE_SIZE;
    renderGrid(null);
  });

  stateFilter.addEventListener("change", () => {
    state.stateName = stateFilter.value;
    visibleCount = PAGE_SIZE;
    renderGrid(null);
  });

  sortSelect.addEventListener("change", () => {
    state.sort = sortSelect.value;
    visibleCount = PAGE_SIZE;
    renderGrid(null);
  });

  loadMoreBtn.addEventListener("click", () => {
    const prev = Math.min(visibleCount, filteredList.length);
    visibleCount = Math.min(prev + PAGE_SIZE, filteredList.length);
    renderGrid(prev);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== searchInput) {
      e.preventDefault();
      searchInput.focus();
    }
    if (e.key === "Escape" && document.activeElement === searchInput) {
      searchInput.value = "";
      state.q = "";
      clearBtn.classList.remove("show");
      visibleCount = PAGE_SIZE;
      renderGrid(null);
    }
  });

  if (footerEl) {
    footerEl.addEventListener("click", (e) => {
      const link = e.target.closest(".state-link[data-state]");
      if (!link) return;

      e.preventDefault();
      const chosen = link.getAttribute("data-state");

      state.stateName = chosen;
      stateFilter.value = chosen;

      visibleCount = PAGE_SIZE;
      renderGrid(null);

      const resultsEl = document.getElementById("results");
      if (resultsEl) {
        resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }

      toast(`Showing jobs in ${chosen}`);
    });
  }

  /* ============================================================
     BOOT
     ============================================================ */
  async function boot() {
    dataReady = false;
    VACANCIES = [];
    byCode = new Map();

    grid.innerHTML = loadingHTML();
    countText.textContent = "Loading vacancies…";
    countBadge.innerHTML = `<strong>—</strong> results`;
    loadMoreWrap.style.display = "none";

    try {
      const all = await loadVacancies();

      if (!all.length) {
        grid.innerHTML = errorHTML("No vacancy files could be loaded from posts/json.");
        countText.textContent = "0 vacancies";
        countBadge.innerHTML = `<strong>0</strong> results`;
        return;
      }

      VACANCIES = all.filter(v => v && v.code).map(v => ({
        jobType: "Full Time",
        ...v
      }));
      byCode = new Map(VACANCIES.map(v => [v.code, v]));

      stateFilter.innerHTML = '<option value="">All States</option>';
      const ul1 = document.getElementById("stateLinks1");
      const ul2 = document.getElementById("stateLinks2");
      if (ul1) ul1.innerHTML = '<li><a class="state-link" href="#results">Browse all jobs</a></li>';
      if (ul2) ul2.innerHTML = "";

      buildStates();
      buildStateLinks();

      /* ---------- URL PARAM SUPPORT ----------
         e.g. index.html?state=Karnataka#results
         e.g. index.html?q=React
      ----------------------------------------- */
      const params = new URLSearchParams(window.location.search);
      const stateParam = params.get("state");
      const qParam = params.get("q");

      if (stateParam) {
        state.stateName = stateParam;
        stateFilter.value = stateParam;
      }
      if (qParam) {
        state.q = qParam;
        searchInput.value = qParam;
        clearBtn.classList.toggle("show", qParam.length > 0);
      }

      dataReady = true;
      visibleCount = PAGE_SIZE;
      renderGrid(null);
      injectJobSchema();

    } catch (err) {
      console.error("[VacancyGrid]", err);
      grid.innerHTML = errorHTML(
        err.message + " — make sure the site is served over http(s) and posts/json/ exists."
      );
      countText.textContent = "Unable to load vacancies";
      countBadge.innerHTML = `<strong>0</strong> results`;
    }
  }

  document.getElementById("year").textContent = new Date().getFullYear();
  boot();
})();