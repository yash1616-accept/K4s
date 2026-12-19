(function () {
  var cfg = window.KUBEDEPLOY_SITE || {};
  var github = cfg.github || {};
  var maintainer = cfg.maintainer || {};

  function setHref(id, url) {
    var el = document.getElementById(id);
    if (el && url) {
      el.setAttribute("href", url);
    }
  }

  function setText(id, value) {
    var el = document.getElementById(id);
    if (el && value !== undefined && value !== null) {
      el.textContent = String(value);
    }
  }

  // Hydrate brand, metadata, and GitHub navigation links from site.config.js
  setText("brand-title", cfg.projectName || "KubeDeploy");
  setText("brand-sub", cfg.tagline || "Open-Source Self-Hosted Kubernetes Control Plane");
  setText("meta-version", cfg.version || "v1.0.0");
  setText("meta-license", cfg.license || "Apache-2.0");
  setText("maintainer-name", maintainer.name || "KubeDeploy Contributors");
  setText("maintainer-handle", maintainer.handle || "@yash1616-accept");
  setText("maintainer-org", maintainer.orgLabel || "Open-Source Kubernetes Tooling");
  setText("clone-cmd", github.cloneCmd || "git clone https://github.com/yash1616-accept/K4s.git");

  setHref("btn-github-nav", github.repoUrl);
  setHref("btn-github-hero", github.repoUrl);
  setHref("btn-github-cta", github.repoUrl);
  setHref("link-github-repo", github.repoUrl);
  setHref("link-github-issues", github.issuesUrl);
  setHref("link-github-pulls", github.pullsUrl || github.repoUrl);
  setHref("link-github-releases", github.releasesUrl);
  setHref("link-github-contributing", github.contributingUrl);
  setHref("link-github-security", github.securityUrl);
  setHref("link-github-license", github.licenseUrl);
  setHref("link-maintainer-profile", maintainer.profileUrl || github.repoUrl);
  setHref("link-maintainer-contact", maintainer.contactUrl || github.discussionsUrl || github.repoUrl);

  // Copy clone command
  var copyCloneBtn = document.getElementById("btn-copy-clone");
  if (copyCloneBtn && navigator.clipboard) {
    copyCloneBtn.addEventListener("click", function () {
      var cmd = github.cloneCmd || "git clone https://github.com/yash1616-accept/K4s.git";
      navigator.clipboard.writeText(cmd).then(function () {
        copyCloneBtn.textContent = "Copied!";
        setTimeout(function () {
          copyCloneBtn.textContent = "Copy";
        }, 1600);
      });
    });
  }

  // Theme toggle (dark obsidian default, optional light sandstone)
  var themeToggle = document.getElementById("btn-theme-toggle");
  var savedTheme = window.localStorage.getItem("kubedeploy-landing-theme");
  if (savedTheme === "light") {
    document.documentElement.classList.add("light");
  }
  function updateThemeLabel() {
    if (themeToggle) {
      var isLight = document.documentElement.classList.contains("light");
      themeToggle.textContent = isLight ? "DARK" : "LIGHT";
    }
  }
  updateThemeLabel();
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      document.documentElement.classList.toggle("light");
      var isLight = document.documentElement.classList.contains("light");
      window.localStorage.setItem("kubedeploy-landing-theme", isLight ? "light" : "dark");
      updateThemeLabel();
    });
  }

  // Render Interactive Capabilities Showcase
  var screens = Array.isArray(cfg.showcaseScreens) ? cfg.showcaseScreens : [];
  var listEl = document.getElementById("showcase-list");
  var detailEl = document.getElementById("showcase-detail");
  var activeScreenId = screens.length ? screens[0].id : "";

  function renderShowcase() {
    if (!listEl || !detailEl || !screens.length) return;
    listEl.innerHTML = "";
    var active = screens[0];

    screens.forEach(function (screen) {
      if (screen.id === activeScreenId) active = screen;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "topo-btn" + (screen.id === activeScreenId ? " active" : "");
      btn.innerHTML =
        '<span class="font-mono" style="font-size:10px;color:var(--ember);letter-spacing:0.18em;">' +
        screen.tag +
        "</span>" +
        "<h4>" +
        screen.title +
        "</h4>";
      btn.addEventListener("click", function () {
        activeScreenId = screen.id;
        renderShowcase();
      });
      listEl.appendChild(btn);
    });

    var highlightsHtml = (active.highlights || [])
      .map(function (pt) {
        return "<li>" + pt + "</li>";
      })
      .join("");

    var tilesHtml = (active.telemetry || [])
      .map(function (t) {
        return (
          '<div class="mini-tile">' +
          '<span class="font-mono" style="text-transform:uppercase;">' +
          t.label +
          "</span>" +
          "<strong>" +
          t.value +
          "</strong>" +
          "</div>"
        );
      })
      .join("");

    detailEl.innerHTML =
      '<div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding-bottom:14px;border-bottom:1px solid var(--border-subtle);">' +
      '<div><span class="font-mono" style="font-size:11px;color:var(--ember);letter-spacing:0.18em;">' +
      active.tag +
      '</span><h3 class="font-display" style="margin:4px 0 0;font-size:24px;text-transform:uppercase;">' +
      active.title +
      "</h3></div>" +
      '<span class="pill"><span class="pill-dot emerald"></span>OPEN SOURCE FEATURE</span>' +
      "</div>" +
      '<p style="margin:16px 0 0;color:var(--fg-muted);font-size:15px;">' +
      active.description +
      "</p>" +
      '<div class="mini-grid" style="margin-top:18px;">' +
      tilesHtml +
      "</div>" +
      "</div>" +
      '<div><p class="font-mono" style="font-size:10px;color:var(--ember);letter-spacing:0.18em;margin:0 0 8px;">ARCHITECTURE HIGHLIGHTS</p>' +
      '<ul class="topo-detail-list">' +
      highlightsHtml +
      "</ul></div>";
  }

  renderShowcase();

  // Render Interactive Documentation Explorer
  var guides = Array.isArray(cfg.docGuides) ? cfg.docGuides : [];
  var docTabsEl = document.getElementById("docs-tabs");
  var docPanelEl = document.getElementById("docs-panel");
  var activeGuideId = guides.length ? guides[0].id : "";

  function renderDocs() {
    if (!docTabsEl || !docPanelEl || !guides.length) return;
    docTabsEl.innerHTML = "";
    var current = guides[0];

    guides.forEach(function (g) {
      if (g.id === activeGuideId) current = g;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "install-tab" + (g.id === activeGuideId ? " active" : "");
      btn.innerHTML =
        '<span class="install-badge">' + g.code + "</span><span>" + g.title + "</span>";
      btn.addEventListener("click", function () {
        activeGuideId = g.id;
        renderDocs();
      });
      docTabsEl.appendChild(btn);
    });

    var snippetText = (current.snippet || []).join("\n");
    var notesHtml = (current.notes || [])
      .map(function (note) {
        return "<li>" + note + "</li>";
      })
      .join("");

    docPanelEl.innerHTML =
      '<div class="terminal-head">' +
      '<div><span class="font-mono" style="font-size:10px;color:var(--ember);letter-spacing:0.18em;">' +
      current.code +
      " · " +
      current.githubLabel +
      '</span><h3 class="font-display" style="margin:4px 0 0;font-size:24px;text-transform:uppercase;">' +
      current.title +
      "</h3></div>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
      '<button id="btn-copy-doc-snippet" type="button" class="btn" style="padding:7px 12px;">Copy</button>' +
      '<a href="' +
      current.githubUrl +
      '" target="_blank" rel="noopener noreferrer" class="btn btn-primary" style="padding:7px 14px;">Open on GitHub →</a>' +
      "</div>" +
      "</div>" +
      '<p style="margin:14px 0 0;font-size:14px;color:var(--fg-muted);">' +
      current.summary +
      "</p>" +
      '<p class="font-mono" style="margin:16px 0 6px;font-size:10px;color:var(--ember);letter-spacing:0.18em;">' +
      current.snippetTitle +
      "</p>" +
      '<pre class="terminal-code"><code>' +
      snippetText +
      "</code></pre>" +
      '<ul class="topo-detail-list" style="margin-top:16px;">' +
      notesHtml +
      "</ul>";

    var copyBtn = document.getElementById("btn-copy-doc-snippet");
    if (copyBtn && navigator.clipboard) {
      copyBtn.addEventListener("click", function () {
        navigator.clipboard.writeText(snippetText).then(function () {
          copyBtn.textContent = "Copied!";
          setTimeout(function () {
            copyBtn.textContent = "Copy";
          }, 1600);
        });
      });
    }
  }

  renderDocs();

  // Render GitHub Repository Map Navigator
  var repoMapEl = document.getElementById("repo-map-grid");
  if (repoMapEl && Array.isArray(cfg.repoMap)) {
    repoMapEl.innerHTML = cfg.repoMap
      .map(function (entry) {
        return (
          '<a class="card" href="' +
          entry.href +
          '" target="_blank" rel="noopener noreferrer">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
          '<code class="font-mono" style="font-size:12px;color:var(--ember);font-weight:700;">' +
          entry.path +
          "</code>" +
          '<span class="font-mono" style="font-size:11px;color:var(--fg-muted);">↗</span>' +
          "</div>" +
          '<h4 class="font-display" style="margin:10px 0 4px;font-size:17px;text-transform:uppercase;">' +
          entry.role +
          "</h4>" +
          '<p style="margin:0;font-size:12px;color:var(--fg-muted);">' +
          entry.desc +
          "</p>" +
          "</a>"
        );
      })
      .join("");
  }

  // Render Open-Source Stack grid
  var stackGrid = document.getElementById("stack-grid");
  if (stackGrid && Array.isArray(cfg.techStack)) {
    stackGrid.innerHTML = cfg.techStack
      .map(function (item, idx) {
        return (
          '<div class="card">' +
          '<span class="font-mono" style="font-size:10px;color:var(--ember);letter-spacing:0.18em;">0' +
          (idx + 1) +
          " // STACK</span>" +
          '<h4 class="font-display" style="margin:8px 0 4px;font-size:18px;text-transform:uppercase;">' +
          item.name +
          "</h4>" +
          '<p style="margin:0;font-size:13px;color:var(--fg-muted);">' +
          item.role +
          "</p>" +
          "</div>"
        );
      })
      .join("");
  }

  // Optional live GitHub public API lookup (fails gracefully offline)
  if (github.owner && github.repo && typeof window.fetch === "function") {
    window
      .fetch("https://api.github.com/repos/" + github.owner + "/" + github.repo)
      .then(function (resp) {
        return resp.ok ? resp.json() : null;
      })
      .then(function (data) {
        if (!data) return;
        setText("gh-stars", data.stargazers_count != null ? String(data.stargazers_count) : "0");
        setText("gh-forks", data.forks_count != null ? String(data.forks_count) : "0");
        setText("gh-issues", data.open_issues_count != null ? String(data.open_issues_count) : "0");
      })
      .catch(function () {
        // Offline / rate-limited fallback stays clean
      });
  }
})();
