(() => {
  const data = window.BLOG || {};
  data.author ||= "博客作者";
  data.name ||= "我的博客";
  data.tagline ||= "记录所思所做。";
  data.description ||= "个人文章与技术记录。";
  data.posts ||= [];
  data.profile ||= {};

  const app = document.getElementById("app");
  const progressBar = document.getElementById("reading-progress");
  const backToTopBtn = document.getElementById("back-to-top");
  const $ = (selector, root = document) => root.querySelector(selector);

  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const highlightText = (raw, tokens = []) => {
    const clean = String(raw || "");
    const uniq = [...new Set(tokens.filter(Boolean))].sort((a, b) => b.length - a.length);
    if (!uniq.length) return escapeHtml(clean);
    const regex = new RegExp(uniq.map(escapeRegExp).join("|"), "gi");
    let out = "";
    let last = 0;
    for (const match of clean.matchAll(regex)) {
      const idx = match.index ?? 0;
      if (idx > last) out += escapeHtml(clean.slice(last, idx));
      out += `<mark>${escapeHtml(match[0])}</mark>`;
      last = idx + match[0].length;
    }
    if (last < clean.length) out += escapeHtml(clean.slice(last));
    return out;
  };

  const copyText = async (text) => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  };

  const formatDate = (date) => {
    const parsed = new Date(`${date}T00:00:00`);
    return Number.isNaN(parsed.getTime())
      ? date
      : new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric" }).format(parsed);
  };

  const formatDateCompact = (date) => String(date || "").replace(/-/g, "/");

  const compareSeriesMembers = (a, b) => {
    const orderA = Number.isInteger(a.seriesOrder) ? a.seriesOrder : Number.MAX_SAFE_INTEGER;
    const orderB = Number.isInteger(b.seriesOrder) ? b.seriesOrder : Number.MAX_SAFE_INTEGER;
    return orderA - orderB || a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "zh-CN");
  };

  // Sort posts for card grids: newest date first; within the same date & series, show Part 1 before Part 2.
  const orderedPosts = [...data.posts].sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate !== 0) return byDate;
    if (a.series && a.series === b.series) return compareSeriesMembers(a, b);
    return a.title.localeCompare(b.title, "zh-CN");
  });

  const seriesMap = new Map();
  for (const post of data.posts) {
    if (!post.series) continue;
    if (!seriesMap.has(post.series)) seriesMap.set(post.series, []);
    seriesMap.get(post.series).push(post);
  }
  const seriesList = [...seriesMap.entries()]
    .map(([name, items]) => {
      const sorted = [...items].sort(compareSeriesMembers);
      const latestDate = sorted.reduce((latest, item) => (item.date > latest ? item.date : latest), "");
      const tags = [...new Set(sorted.flatMap((item) => item.tags || []))];
      return { name, items: sorted, latestDate, tags };
    })
    .sort((a, b) => b.latestDate.localeCompare(a.latestDate) || a.name.localeCompare(b.name, "zh-CN"));

  const getSeriesInfo = (post) => {
    if (!post?.series) return null;
    const group = seriesList.find((item) => item.name === post.series);
    if (!group) return null;
    const index = group.items.findIndex((item) => item.slug === post.slug);
    if (index === -1) return null;
    return {
      name: group.name,
      items: group.items,
      index,
      total: group.items.length,
      prev: index > 0 ? group.items[index - 1] : null,
      next: index < group.items.length - 1 ? group.items[index + 1] : null
    };
  };

  const allTags = [...new Set(data.posts.flatMap((post) => post.tags || []))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const tagCount = (tag) => data.posts.filter((post) => (post.tags || []).includes(tag)).length;
  const tagUrl = (tag) => `/tags/${encodeURIComponent(data.tagRoutes?.[tag] || tag)}/`;
  const columnUrl = (name) => `/columns/${encodeURIComponent(data.columnRoutes?.[name] || name)}/`;
  const postUrl = (post) => `/posts/${encodeURIComponent(post.slug)}/`;

  const configuredColumns = Array.isArray(data.columns) ? data.columns : [];
  const columnDescMap = new Map(configuredColumns.map((item) => [item.name, item.description || ""]));
  const columnOrder = [
    ...configuredColumns.map((item) => item.name),
    ...[...new Set(orderedPosts.map((post) => post.category).filter((name) => name && !columnDescMap.has(name)))].sort((a, b) => a.localeCompare(b, "zh-CN"))
  ];
  const columnList = columnOrder.map((name) => {
    const items = orderedPosts.filter((post) => post.category === name);
    const latestDate = items.reduce((latest, item) => (item.date > latest ? item.date : latest), "");
    const tags = [...new Set(items.flatMap((item) => item.tags || []))];
    return { name, description: columnDescMap.get(name) || "", items, latestDate, tags };
  });
  const activeColumns = columnList.filter((col) => col.items.length > 0);

  const plainTextCache = new Map();
  const getPostPlainText = (post) => {
    if (plainTextCache.has(post.slug)) return plainTextCache.get(post.slug);
    const tpl = document.createElement("template");
    tpl.innerHTML = post.html || "";
    const text = (tpl.content.textContent || "").replace(/\s+/g, " ").trim();
    plainTextCache.set(post.slug, text);
    return text;
  };

  let cleanupPageEffects = [];
  const addCleanup = (fn) => {
    if (typeof fn === "function") cleanupPageEffects.push(fn);
  };
  const runCleanup = () => {
    while (cleanupPageEffects.length) {
      const fn = cleanupPageEffects.pop();
      try { fn(); } catch {}
    }
    if (progressBar) {
      progressBar.classList.remove("is-active");
      progressBar.style.transform = "scaleX(0)";
    }
  };

  const tagPillsMarkup = (tags = [], limit = tags.length) => {
    const shown = tags.slice(0, limit);
    if (!shown.length) return "";
    return `<div class="tag-list">${shown.map((tag) => `<a class="tag-pill" href="${tagUrl(tag)}">${escapeHtml(tag)}</a>`).join("")}</div>`;
  };

  const matchExistingColumn = (label) => {
    const normalized = String(label || "").replace(/\s+/g, "").toLocaleLowerCase("zh-CN");
    return activeColumns.find((col) => col.name.replace(/\s+/g, "").toLocaleLowerCase("zh-CN") === normalized)?.name || null;
  };

  const matchExistingTag = (label) => {
    const normalized = String(label || "").replace(/\s+/g, "").toLocaleLowerCase("zh-CN");
    return allTags.find((tag) => tag.replace(/\s+/g, "").toLocaleLowerCase("zh-CN") === normalized) || null;
  };

  const AVATAR_VIDEO = "/assets/avatar.mp4?v=2";
  const AVATAR_POSTER = "/assets/avatar.jpg?v=2";
  const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const avatarMediaMarkup = (className, size, alt = "") => {
    if (prefersReducedMotion()) {
      return `<img class="${className}" src="${AVATAR_POSTER}" alt="${escapeHtml(alt)}" width="${size}" height="${size}" />`;
    }
    return `<video class="${className}" data-avatar-video src="${AVATAR_VIDEO}" poster="${AVATAR_POSTER}" autoplay loop muted playsinline preload="auto" disablepictureinpicture disableremoteplayback${alt ? ` aria-label="${escapeHtml(alt)}"` : ' aria-hidden="true"'} width="${size}" height="${size}"></video>`;
  };

  const swapVideoToPosterImg = (video) => {
    if (!video || !video.isConnected || !video.parentNode) return;
    const img = document.createElement("img");
    img.className = video.className;
    img.src = video.getAttribute("poster") || AVATAR_POSTER;
    img.alt = video.getAttribute("aria-label") || "";
    if (!img.alt) img.setAttribute("aria-hidden", "true");
    if (video.hasAttribute("width")) img.width = Number(video.getAttribute("width"));
    if (video.hasAttribute("height")) img.height = Number(video.getAttribute("height"));
    video.replaceWith(img);
  };

  const activateAvatarVideos = (root = document) => {
    for (const video of root.querySelectorAll("video[data-avatar-video]")) {
      if (prefersReducedMotion()) {
        swapVideoToPosterImg(video);
        continue;
      }
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      if (!video.dataset.avatarWired) {
        video.dataset.avatarWired = "1";
        video.addEventListener("error", () => swapVideoToPosterImg(video), { once: true });
      }
      const playPromise = video.play?.();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch((error) => {
          if (error?.name === "AbortError") return;
          swapVideoToPosterImg(video);
        });
      }
    }
  };

  const profileCardMarkup = ({ isHome = false } = {}) => {
    const profile = data.profile || {};
    const bio = profile.bio || data.description;
    const focusList = Array.isArray(profile.focus) ? profile.focus.filter(Boolean) : [];
    const githubUrl = profile.github || "";
    const githubHandle = githubUrl
      ? githubUrl.replace(/\/+$/, "").split("/").pop() || data.author
      : "";
    const email = profile.email || "";
    const nameTag = isHome ? "h1" : "div";

    const stats = [
      { label: "文章", value: orderedPosts.length, href: "/archive/" },
      ...(activeColumns.length
        ? [{ label: "专栏", value: activeColumns.length, href: "/columns/" }]
        : (seriesList.length ? [{ label: "系列", value: seriesList.length, href: "/#sec-series" }] : [])),
      { label: "主题", value: allTags.length, href: "/tags/" }
    ];

    return `
      <section class="profile-card">
        <div class="profile-head">
          <button class="avatar-zoom" type="button" data-zoom-src="${AVATAR_VIDEO}" data-zoom-poster="${AVATAR_POSTER}" data-zoom-alt="${escapeHtml(data.author)} 的头像" aria-label="放大查看头像" title="点击放大头像">
            ${avatarMediaMarkup("profile-avatar", 76)}
          </button>
          <div class="profile-identity">
            <${nameTag} class="profile-name">${escapeHtml(data.author)}</${nameTag}>
            <p class="profile-tagline">${escapeHtml(data.tagline)}</p>
          </div>
        </div>

        <p class="profile-bio">${escapeHtml(bio)}</p>

        ${focusList.length ? `
          <div class="profile-focus" aria-label="关注方向">
            ${focusList.map((item) => {
              const matchedCol = matchExistingColumn(item);
              if (matchedCol) return `<a class="focus-chip focus-chip-link" href="${columnUrl(matchedCol)}">${escapeHtml(item)}</a>`;
              const matchedTag = matchExistingTag(item);
              return matchedTag
                ? `<a class="focus-chip focus-chip-link" href="${tagUrl(matchedTag)}">${escapeHtml(item)}</a>`
                : `<span class="focus-chip">${escapeHtml(item)}</span>`;
            }).join("")}
          </div>` : ""}

        <div class="profile-stats profile-stats-${stats.length}" aria-label="博客统计">
          ${stats.map((item) => `
            <a class="profile-stat" href="${item.href}">
              <strong>${item.value}</strong>
              <span>${escapeHtml(item.label)}</span>
            </a>`).join("")}
        </div>

        ${(githubUrl || email) ? `
          <div class="profile-contacts">
            <div class="profile-block-title">联系方式</div>
            <div class="contact-list">
              ${githubUrl ? `
                <a class="contact-item" href="${escapeHtml(githubUrl)}" target="_blank" rel="noopener noreferrer">
                  <span class="contact-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24"><path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"></path></svg>
                  </span>
                  <span class="contact-body">
                    <span class="contact-label">GitHub</span>
                    <span class="contact-value">@${escapeHtml(githubHandle)}</span>
                  </span>
                  <span class="contact-arrow" aria-hidden="true">↗</span>
                </a>` : ""}
              ${email ? `
                <div class="contact-item contact-item-email">
                  <div class="contact-email-top">
                    <span class="contact-email-meta">
                      <span class="contact-icon contact-icon-sm" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"></rect><path d="m3 7 9 6 9-6"></path></svg>
                      </span>
                      <span class="contact-label">Email</span>
                    </span>
                    <span class="contact-email-actions">
                      <button class="contact-mini-btn" type="button" data-copy-email="${escapeHtml(email)}" aria-label="复制邮箱 ${escapeHtml(email)}" title="复制邮箱">
                        <span data-copy-state>复制</span>
                      </button>
                      <a class="contact-mini-btn" href="mailto:${escapeHtml(email)}" aria-label="发送邮件给 ${escapeHtml(email)}" title="使用邮件客户端发信">发信 ↗</a>
                    </span>
                  </div>
                  <button class="contact-email-address" type="button" data-copy-email="${escapeHtml(email)}" title="点击复制邮箱">${escapeHtml(email)}</button>
                </div>` : ""}
            </div>
          </div>` : ""}

        <div class="profile-foot">
          <a class="profile-foot-link" href="/about/">关于我</a>
          <span class="meta-sep" aria-hidden="true">·</span>
          <a class="profile-foot-link" href="/feed.xml" target="_blank" rel="noopener noreferrer">RSS 订阅</a>
        </div>
      </section>`;
  };

  const wireProfileCard = (root = app) => {
    for (const button of root.querySelectorAll("[data-copy-email]")) {
      button.addEventListener("click", async () => {
        const email = button.dataset.copyEmail;
        const card = button.closest(".contact-item-email");
        const badge = card?.querySelector("[data-copy-state]");
        const ok = await copyText(email);
        if (badge) {
          badge.textContent = ok ? "已复制" : "失败";
          badge.closest(".contact-mini-btn")?.classList.toggle("is-copied", ok);
          window.setTimeout(() => {
            badge.textContent = "复制";
            badge.closest(".contact-mini-btn")?.classList.remove("is-copied");
          }, 1800);
        }
      });
    }
  };

  const renderShell = (mainHtml, { isHome = false } = {}) => {
    app.innerHTML = `
      <div class="shell-layout${isHome ? " is-home" : ""}">
        <aside class="profile-sidebar" aria-label="个人信息与联系方式">
          ${profileCardMarkup({ isHome })}
        </aside>
        <div class="shell-main">
          ${mainHtml}
        </div>
      </div>`;
    wireProfileCard(app);
  };

  const postCardMarkup = (post, { queryTokens = [], snippetHtml = "", bodyMatch = false } = {}) => {
    const sInfo = getSeriesInfo(post);
    const badge = post.category
      ? `<a class="badge badge-series" href="${columnUrl(post.category)}">${escapeHtml(post.category)}</a>`
      : sInfo
        ? `<span class="badge badge-series">系列 · 第 ${sInfo.index + 1}/${sInfo.total} 篇</span>`
        : post.tags?.length
          ? `<a class="badge badge-tag" href="${tagUrl(post.tags[0])}">${escapeHtml(post.tags[0])}</a>`
          : `<span class="badge badge-tag">文章</span>`;

    const titleHtml = queryTokens.length ? highlightText(post.title, queryTokens) : escapeHtml(post.title);
    const excerptMarkup = snippetHtml
      ? `<p class="post-card-excerpt${bodyMatch ? " search-snippet" : ""}">${bodyMatch ? '<span class="snippet-badge">正文命中</span>' : ""}${snippetHtml}</p>`
      : (post.excerpt ? `<p class="post-card-excerpt">${escapeHtml(post.excerpt)}</p>` : "");

    return `
      <article class="post-card">
        <div class="post-card-top">
          ${badge}
          <div class="card-meta">
            <time datetime="${escapeHtml(post.date)}">${formatDateCompact(post.date)}</time>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${post.reading || 1} 分钟</span>
          </div>
        </div>
        <h3 class="post-card-title"><a href="${postUrl(post)}">${titleHtml}</a></h3>
        ${excerptMarkup}
        <div class="post-card-foot">
          ${tagPillsMarkup(post.tags, 3)}
          <a class="read-more" href="${postUrl(post)}" aria-label="阅读《${escapeHtml(post.title)}》">阅读 <span aria-hidden="true">→</span></a>
        </div>
      </article>`;
  };

  const columnCardMarkup = (column, { maxItems = 4 } = {}) => {
    const shown = column.items.slice(0, maxItems);
    return `
      <article class="series-card column-card">
        <div class="series-card-head">
          <a class="badge badge-series" href="${columnUrl(column.name)}">专栏</a>
          <span class="series-count">共 ${column.items.length} 篇 · 更新于 ${formatDateCompact(column.latestDate)}</span>
        </div>
        <h3 class="series-card-title"><a href="${columnUrl(column.name)}">${escapeHtml(column.name)}</a></h3>
        ${column.description ? `<p class="column-desc">${escapeHtml(column.description)}</p>` : ""}
        <ul class="series-outline">
          ${shown.map((item) => `
            <li>
              <a href="${postUrl(item)}">
                <span class="column-date">${formatDateCompact(item.date)}</span>
                <span class="series-step-title">${escapeHtml(item.title)}</span>
                <span class="series-step-meta">${item.reading || 1} 分钟</span>
              </a>
            </li>`).join("")}
        </ul>
        <div class="series-card-foot">
          ${column.tags.length ? tagPillsMarkup(column.tags, 3) : ""}
          <a class="column-more" href="${columnUrl(column.name)}">查看全部 ${column.items.length} 篇 <span aria-hidden="true">→</span></a>
        </div>
      </article>`;
  };

  const seriesCardMarkup = (series) => `
    <article class="series-card">
      <div class="series-card-head">
        <span class="badge badge-series">专题系列</span>
        <span class="series-count">共 ${series.items.length} 篇 · 更新于 ${formatDateCompact(series.latestDate)}</span>
      </div>
      <h3 class="series-card-title">${escapeHtml(series.name)}</h3>
      <ol class="series-outline">
        ${series.items.map((item, idx) => `
          <li>
            <a href="${postUrl(item)}">
              <span class="series-step">${String(idx + 1).padStart(2, "0")}</span>
              <span class="series-step-title">${escapeHtml(item.title)}</span>
              <span class="series-step-meta">${item.reading || 1} 分钟</span>
            </a>
          </li>`).join("")}
      </ol>
      ${series.tags.length ? `<div class="series-card-foot">${tagPillsMarkup(series.tags, 4)}</div>` : ""}
    </article>`;

  const archiveRowMarkup = (post) => {
    const sInfo = getSeriesInfo(post);
    return `
      <article class="archive-row">
        <time class="archive-date" datetime="${escapeHtml(post.date)}">${formatDateCompact(post.date)}</time>
        <div class="archive-main">
          <div class="archive-title-line">
            <a class="archive-title" href="${postUrl(post)}">${escapeHtml(post.title)}</a>
            ${post.category ? `<a class="badge badge-series badge-sm" href="${columnUrl(post.category)}">${escapeHtml(post.category)}</a>` : ""}
            ${sInfo && sInfo.total > 1 ? `<span class="badge badge-tag badge-sm">${escapeHtml(sInfo.name)} · ${sInfo.index + 1}/${sInfo.total}</span>` : ""}
          </div>
          ${post.excerpt ? `<p class="archive-excerpt">${escapeHtml(post.excerpt)}</p>` : ""}
        </div>
        <div class="archive-side">${post.reading || 1} 分钟</div>
      </article>`;
  };

  const setPageMeta = (title, description) => {
    document.title = title;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.content = description || data.description;
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.content = title;
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.content = description || data.description;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = `${window.location.origin}${window.location.pathname}`;
  };

  const pageHead = (kicker, title, description = "") => {
    setPageMeta(`${title} | ${data.name}`, description);
    return `
      <header class="page-header">
        <span class="page-kicker">${escapeHtml(kicker)}</span>
        <h1>${escapeHtml(title)}</h1>
        ${description ? `<p class="page-subtitle">${escapeHtml(description)}</p>` : ""}
      </header>`;
  };

  const emptyState = (message) => `<div class="empty-state"><p>${escapeHtml(message)}</p></div>`;

  function wireCodeBlocks(container) {
    for (const pre of container.querySelectorAll("pre")) {
      const code = pre.querySelector("code");
      const rawText = code ? code.textContent : pre.textContent;
      const langMatch = code?.className?.match(/language-([\w+-]+)/i);
      const lang = langMatch ? langMatch[1].toUpperCase() : "CODE";

      const wrapper = document.createElement("div");
      wrapper.className = "code-block";

      const bar = document.createElement("div");
      bar.className = "code-block-bar";
      bar.innerHTML = `
        <span class="code-lang">${escapeHtml(lang)}</span>
        <button class="code-copy-btn" type="button" aria-label="复制代码">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"></path></svg>
          <span>复制</span>
        </button>`;

      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(bar);
      wrapper.appendChild(pre);

      const btn = bar.querySelector(".code-copy-btn");
      btn.addEventListener("click", async () => {
        const label = btn.querySelector("span");
        const ok = await copyText(rawText || "");
        label.textContent = ok ? "已复制" : "失败";
        btn.classList.toggle("is-copied", ok);
        window.setTimeout(() => {
          label.textContent = "复制";
          btn.classList.remove("is-copied");
        }, 1800);
      });
    }
  }

  let activeLightbox = null;
  let lightboxReturnFocus = null;

  const closeLightbox = () => {
    if (!activeLightbox) return;
    activeLightbox.remove();
    activeLightbox = null;
    document.body.style.overflow = "";
    const target = lightboxReturnFocus;
    lightboxReturnFocus = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
  };

  const openLightbox = (src, alt = "", { caption = alt, variant = "", poster = "" } = {}) => {
    closeLightbox();
    lightboxReturnFocus = document.activeElement;
    const isVideo = /\.mp4(?:$|[?#])/i.test(src) && !prefersReducedMotion();
    const mediaHtml = isVideo
      ? `<video data-avatar-video src="${escapeHtml(src)}"${poster ? ` poster="${escapeHtml(poster)}"` : ""} autoplay loop muted playsinline preload="auto" disablepictureinpicture disableremoteplayback aria-label="${escapeHtml(alt)}"></video>`
      : `<img src="${escapeHtml(/\.mp4(?:$|[?#])/i.test(src) ? (poster || AVATAR_POSTER) : src)}" alt="${escapeHtml(alt)}" />`;
    const modal = document.createElement("div");
    modal.className = `lightbox${variant ? ` lightbox-${variant}` : ""}`;
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", alt ? `预览：${alt}` : "图片预览");
    modal.innerHTML = `
      <button class="lightbox-close" type="button" aria-label="关闭预览">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"></path></svg>
      </button>
      <figure class="lightbox-figure">
        ${mediaHtml}
        ${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ""}
      </figure>`;
    modal.addEventListener("click", (event) => {
      if (event.target === modal || event.target.closest(".lightbox-close")) closeLightbox();
    });
    modal.addEventListener("keydown", (event) => {
      // Keep keyboard focus inside the dialog: the close button is its only control.
      if (event.key === "Tab") {
        event.preventDefault();
        modal.querySelector(".lightbox-close")?.focus();
      }
    });
    document.body.appendChild(modal);
    document.body.style.overflow = "hidden";
    activeLightbox = modal;
    if (isVideo) activateAvatarVideos(modal);
    modal.querySelector(".lightbox-close")?.focus();
  };

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activeLightbox) closeLightbox();
  });

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest?.("[data-zoom-src]");
    if (!trigger) return;
    event.preventDefault();
    openLightbox(trigger.dataset.zoomSrc, trigger.dataset.zoomAlt || "", {
      caption: data.author,
      variant: "avatar",
      poster: trigger.dataset.zoomPoster || ""
    });
  });

  function wireImageLightbox(container) {
    const images = [...container.querySelectorAll("img")];
    if (!images.length) return;
    addCleanup(closeLightbox);
    for (const img of images) {
      img.classList.add("zoomable-img");
      img.setAttribute("title", img.getAttribute("title") || "点击放大查看");
      img.addEventListener("click", () => openLightbox(img.currentSrc || img.src, img.alt || ""));
    }
  }

  function renderHome() {
    const topSection = activeColumns.length
      ? `
        <section class="home-section" aria-labelledby="sec-columns">
          <div class="section-head">
            <div>
              <h2 id="sec-columns">专栏分类</h2>
              <p class="section-desc">按内容方向整理的固定专栏，方便按兴趣直接进入。</p>
            </div>
            <a class="section-link" href="/columns/">全部专栏 <span aria-hidden="true">→</span></a>
          </div>
          <div class="series-grid">${activeColumns.map((col) => columnCardMarkup(col, { maxItems: 4 })).join("")}</div>
        </section>`
      : (seriesList.length ? `
        <section class="home-section" aria-labelledby="sec-series">
          <div class="section-head">
            <div>
              <h2 id="sec-series">系列专栏</h2>
              <p class="section-desc">按完整脉络组织的多篇专题，推荐从第一篇顺读。</p>
            </div>
          </div>
          <div class="series-grid">${seriesList.map(seriesCardMarkup).join("")}</div>
        </section>` : "");

    const mainHtml = `
      ${topSection}

      <section class="home-section" aria-labelledby="sec-posts">
        <div class="section-head">
          <div>
            <h2 id="sec-posts">全部文章</h2>
            <p class="section-desc">按发布时间排序，点击卡片进入完整正文。</p>
          </div>
          ${orderedPosts.length ? `<a class="section-link" href="/archive/">查看归档 <span aria-hidden="true">→</span></a>` : ""}
        </div>
        ${orderedPosts.length
          ? `<div class="card-grid">${orderedPosts.slice(0, 12).map((post) => postCardMarkup(post)).join("")}</div>`
          : emptyState("还没有发表文章，新的记录会出现在这里。")}
      </section>

      ${allTags.length ? `
        <section class="home-section" aria-labelledby="sec-topics">
          <div class="section-head">
            <div>
              <h2 id="sec-topics">主题索引</h2>
              <p class="section-desc">按技术方向和话题快速筛选。</p>
            </div>
            <a class="section-link" href="/tags/">全部主题 <span aria-hidden="true">→</span></a>
          </div>
          <div class="topic-grid">
            ${allTags.map((tag) => `
              <a class="topic-card" href="${tagUrl(tag)}">
                <span class="topic-name"># ${escapeHtml(tag)}</span>
                <span class="topic-count">${tagCount(tag)} 篇</span>
              </a>`).join("")}
          </div>
        </section>` : ""}`;

    renderShell(mainHtml, { isHome: true });
  }

  function renderArchive() {
    if (!orderedPosts.length) {
      renderShell(`${pageHead("按时间整理", "文章归档", "文章按发布日期整理。")}${emptyState("还没有发表文章。")}`);
      return;
    }
    const groups = orderedPosts.reduce((accumulator, post) => {
      const year = post.date.slice(0, 4);
      accumulator[year] ||= [];
      accumulator[year].push(post);
      return accumulator;
    }, {});
    const years = Object.keys(groups).sort((a, b) => Number(b) - Number(a));

    renderShell(`
      ${pageHead("按时间整理", "文章归档", `共收录 ${orderedPosts.length} 篇文章${activeColumns.length ? `，分布在 ${activeColumns.length} 个专栏` : (seriesList.length ? `，包含 ${seriesList.length} 个专题系列` : "")}。`)}
      <div class="archive-wrap">
        ${years.map((year) => `
          <section class="archive-group" aria-labelledby="year-${year}">
            <div class="archive-year-head">
              <h2 id="year-${year}">${year}</h2>
              <span>${groups[year].length} 篇</span>
            </div>
            <div class="archive-panel">${groups[year].map(archiveRowMarkup).join("")}</div>
          </section>`).join("")}
      </div>`);
  }

  function renderColumns() {
    renderShell(`
      ${pageHead("内容分类", "专栏分类", "按固定方向归类文章，每个专栏收录该方向下的全部文章。")}
      <section class="content-block">
        ${activeColumns.length
          ? `<div class="series-grid">${activeColumns.map((col) => columnCardMarkup(col, { maxItems: 6 })).join("")}</div>`
          : emptyState("暂时还没有已发布的专栏文章。")}
      </section>`);
  }

  function renderColumn(route) {
    const name = Object.entries(data.columnRoutes || {}).find(([, slug]) => slug === route)?.[0] || route;
    const column = columnList.find((item) => item.name === name);
    if (!column) return renderNotFound();
    const subtitle = column.description
      ? `${column.description}（共 ${column.items.length} 篇）`
      : `共 ${column.items.length} 篇文章`;
    renderShell(`
      <nav class="breadcrumb" aria-label="面包屑导航">
        <a href="/">首页</a><span aria-hidden="true">/</span><a href="/columns/">专栏</a><span aria-hidden="true">/</span><span>${escapeHtml(column.name)}</span>
      </nav>
      ${pageHead("专栏", column.name, subtitle)}
      <section class="content-block">
        ${column.items.length
          ? `<div class="card-grid">${column.items.map((post) => postCardMarkup(post)).join("")}</div>`
          : emptyState("这个专栏暂时还没有文章。")}
      </section>`);
  }

  function renderTags() {
    renderShell(`
      ${pageHead("主题索引", "按主题浏览", "从感兴趣的话题进入相关文章。")}
      <section class="content-block">
        ${allTags.length
          ? `<div class="topic-grid">${allTags.map((tag) => `
              <a class="topic-card" href="${tagUrl(tag)}">
                <span class="topic-name"># ${escapeHtml(tag)}</span>
                <span class="topic-count">${tagCount(tag)} 篇</span>
              </a>`).join("")}</div>`
          : emptyState("暂时没有主题。")}
      </section>`);
  }

  function renderTag(route) {
    const tag = Object.entries(data.tagRoutes || {}).find(([, slug]) => slug === route)?.[0] || route;
    const posts = orderedPosts.filter((post) => (post.tags || []).includes(tag));
    if (!allTags.includes(tag)) return renderNotFound();
    renderShell(`
      <nav class="breadcrumb" aria-label="面包屑导航">
        <a href="/">首页</a><span aria-hidden="true">/</span><a href="/tags/">主题</a><span aria-hidden="true">/</span><span>${escapeHtml(tag)}</span>
      </nav>
      ${pageHead("主题专栏", `# ${tag}`, `共 ${posts.length} 篇相关文章`)}
      <section class="content-block">
        <div class="card-grid">${posts.map((post) => postCardMarkup(post)).join("")}</div>
      </section>`);
  }

  function buildSearchSnippet(post, tokens) {
    const bodyText = getPostPlainText(post);
    const bodyLower = bodyText.toLocaleLowerCase("zh-CN");
    let firstIdx = -1;
    for (const token of tokens) {
      const idx = bodyLower.indexOf(token);
      if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) firstIdx = idx;
    }
    if (firstIdx !== -1) {
      const start = Math.max(0, firstIdx - 34);
      const end = Math.min(bodyText.length, firstIdx + 106);
      const prefix = start > 0 ? "…" : "";
      const suffix = end < bodyText.length ? "…" : "";
      return {
        bodyMatch: true,
        snippetHtml: `${prefix}${highlightText(bodyText.slice(start, end), tokens)}${suffix}`
      };
    }
    return {
      bodyMatch: false,
      snippetHtml: highlightText(post.excerpt || "", tokens)
    };
  }

  function renderSearch() {
    const initial = new URLSearchParams(window.location.search).get("q") || "";
    renderShell(`
      ${pageHead("站内检索", "搜索文章", "支持检索标题、专栏、主题以及文章正文，多个关键词用空格分隔。")}
      <section class="search-shell">
        <form class="search-form" role="search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.7"></circle><path d="m16 16 4.5 4.5"></path></svg>
          <input id="search-input" type="search" name="q" value="${escapeHtml(initial)}" placeholder="输入关键词搜索标题、专栏或正文，例如：工作流、智能工位、AI 应用…" autocomplete="off" aria-label="搜索文章标题、专栏、主题和正文" />
          <button class="clear-search" type="button" id="clear-search" aria-label="清除搜索" title="清除搜索" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"></path></svg>
          </button>
        </form>
        ${allTags.length ? `
          <div class="search-hints" id="search-hints">
            <span class="search-hints-label">快捷词：</span>
            ${allTags.slice(0, 6).map((tag) => `<button class="hint-chip" type="button" data-search-term="${escapeHtml(tag)}"># ${escapeHtml(tag)}</button>`).join("")}
          </div>` : ""}
        <p class="result-count" id="result-count" aria-live="polite"></p>
        <div id="search-results"></div>
      </section>`);

    const input = $("#search-input");
    const results = $("#search-results");
    const count = $("#result-count");
    const clear = $("#clear-search");
    const hints = $("#search-hints");
    $(".search-form").addEventListener("submit", (event) => event.preventDefault());

    if (hints) {
      hints.addEventListener("click", (event) => {
        const btn = event.target.closest("[data-search-term]");
        if (!btn) return;
        input.value = btn.dataset.searchTerm;
        input.focus();
        update();
      });
    }

    const update = () => {
      const rawQuery = input.value.trim();
      const tokens = rawQuery.toLocaleLowerCase("zh-CN").split(/\s+/).filter(Boolean);
      const matchedEntries = [];

      for (const post of orderedPosts) {
        if (!tokens.length) {
          matchedEntries.push({ post, score: 0, snippetHtml: "", bodyMatch: false });
          continue;
        }
        const metaHaystack = [post.title, post.category || "", post.series || "", post.excerpt || "", ...(post.tags || [])]
          .join(" ")
          .toLocaleLowerCase("zh-CN");
        const bodyHaystack = getPostPlainText(post).toLocaleLowerCase("zh-CN");
        const combined = `${metaHaystack} ${bodyHaystack}`;

        if (!tokens.every((token) => combined.includes(token))) continue;
        const metaHits = tokens.filter((token) => metaHaystack.includes(token)).length;
        const { bodyMatch, snippetHtml } = buildSearchSnippet(post, tokens);
        matchedEntries.push({ post, score: metaHits, snippetHtml, bodyMatch: bodyMatch && metaHits < tokens.length });
      }

      if (tokens.length) {
        matchedEntries.sort((a, b) => b.score - a.score);
      }

      count.textContent = tokens.length ? `找到 ${matchedEntries.length} 篇相关文章` : `共 ${orderedPosts.length} 篇文章`;
      results.innerHTML = matchedEntries.length
        ? `<div class="card-grid">${matchedEntries.map((entry) =>
            postCardMarkup(entry.post, {
              queryTokens: tokens,
              snippetHtml: tokens.length ? entry.snippetHtml : "",
              bodyMatch: entry.bodyMatch
            })
          ).join("")}</div>`
        : emptyState(orderedPosts.length ? "没有找到匹配的文章，可以换一个关键词试试。" : "还没有文章可以搜索。");

      clear.hidden = !input.value;
      const url = new URL(window.location.href);
      if (input.value) url.searchParams.set("q", input.value);
      else url.searchParams.delete("q");
      window.history.replaceState({}, "", `${url.pathname}${url.search}`);
    };

    input.addEventListener("input", update);
    clear.addEventListener("click", () => {
      input.value = "";
      input.focus();
      update();
    });
    if (!initial && orderedPosts.length) requestAnimationFrame(() => input.focus({ preventScroll: true }));
    update();
  }

  function seriesBannerMarkup(sInfo, post) {
    if (!sInfo) return "";
    return `
      <nav class="series-box" aria-label="系列文章导航">
        <div class="series-box-head">
          <span class="series-box-title">
            <span class="badge badge-series">系列导航</span>
            <strong>${escapeHtml(sInfo.name)}</strong>
          </span>
          <span class="series-box-progress">第 ${sInfo.index + 1} / ${sInfo.total} 篇</span>
        </div>
        <ol class="series-box-list">
          ${sInfo.items.map((item, idx) => {
            const isCurrent = item.slug === post.slug;
            return `
              <li class="${isCurrent ? "is-current" : ""}">
                ${isCurrent
                  ? `<span class="series-box-item"><span class="series-step">${String(idx + 1).padStart(2, "0")}</span><span class="series-step-title">${escapeHtml(item.title)}</span><span class="current-pill">当前阅读</span></span>`
                  : `<a class="series-box-item" href="${postUrl(item)}"><span class="series-step">${String(idx + 1).padStart(2, "0")}</span><span class="series-step-title">${escapeHtml(item.title)}</span><span class="series-step-meta">前往阅读 →</span></a>`}
              </li>`;
          }).join("")}
        </ol>
      </nav>`;
  }

  const getGiscusTheme = () =>
    document.documentElement.classList.contains("dark") ? "noborder_dark" : "noborder_light";

  const syncGiscusTheme = () => {
    const frame = document.querySelector("iframe.giscus-frame");
    if (!frame?.contentWindow) return;
    frame.contentWindow.postMessage(
      { giscus: { setConfig: { theme: getGiscusTheme() } } },
      "https://giscus.app"
    );
  };

  function mountGiscus(slot) {
    const cfg = data.comments;
    if (!slot || cfg?.provider !== "giscus" || !cfg.repo || !cfg.repoId || !cfg.categoryId) return;
    const script = document.createElement("script");
    script.src = "https://giscus.app/client.js";
    script.async = true;
    script.crossOrigin = "anonymous";
    script.setAttribute("data-repo", cfg.repo);
    script.setAttribute("data-repo-id", cfg.repoId);
    script.setAttribute("data-category", cfg.category || "Announcements");
    script.setAttribute("data-category-id", cfg.categoryId);
    script.setAttribute("data-mapping", cfg.mapping || "pathname");
    script.setAttribute("data-strict", "0");
    script.setAttribute("data-reactions-enabled", "1");
    script.setAttribute("data-emit-metadata", "0");
    script.setAttribute("data-input-position", "top");
    script.setAttribute("data-theme", getGiscusTheme());
    script.setAttribute("data-lang", cfg.lang || "zh-CN");
    script.setAttribute("data-loading", "lazy");
    slot.appendChild(script);
  }

  function getCommentProvider() {
    const cfg = data.comments;
    if (cfg?.provider === "giscus" && cfg.repo && cfg.repoId && cfg.categoryId) return "giscus";
    if (cfg?.provider === "twikoo" && cfg.envId) return "twikoo";
    return "";
  }

  const TWIKOO_SCRIPT = "/assets/vendor/twikoo.min.js";
  let twikooLoader = null;
  const loadTwikoo = () => {
    twikooLoader ||= new Promise((resolve, reject) => {
      if (window.twikoo) return resolve(window.twikoo);
      const script = document.createElement("script");
      script.src = TWIKOO_SCRIPT;
      script.async = true;
      script.onload = () => (window.twikoo ? resolve(window.twikoo) : reject(new Error("twikoo missing")));
      script.onerror = () => { twikooLoader = null; reject(new Error("twikoo load failed")); };
      document.head.appendChild(script);
    });
    return twikooLoader;
  };

  const NICK_MIN = 2;
  const NICK_MAX = 20;
  const normalizeNick = (value) => String(value || "").replace(/\s+/g, "").toLocaleLowerCase("zh-CN");
  const reservedNicks = () => {
    const extra = Array.isArray(data.comments?.reservedNames) ? data.comments.reservedNames : [];
    return new Set([data.author, "博主", "站长", "管理员", "作者", "admin", "administrator", ...extra]
      .filter(Boolean).map(normalizeNick));
  };

  // A stable, friendly default for visitors who leave the nickname blank.
  const randomVisitorNick = () => {
    const bytes = new Uint8Array(2);
    (window.crypto || {}).getRandomValues?.(bytes);
    const tag = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("") || Math.random().toString(16).slice(2, 6);
    return `路过的读者·${tag}`;
  };

  const isDefaultVisitorNick = (nick) => /^路过的读者·[0-9a-f]{4}$/.test(String(nick || "").trim());

  // A visitor may pick their own nickname once; after the first comment
  // posted with it, the nickname is fixed in this browser.
  const LOCKED_NICK_KEY = "blog-comment-nick";
  const getLockedNick = () => {
    try { return String(localStorage.getItem(LOCKED_NICK_KEY) || "").trim(); } catch { return ""; }
  };
  const lockNick = (nick) => {
    try { localStorage.setItem(LOCKED_NICK_KEY, String(nick).trim()); } catch {}
  };

  const seedVisitorNick = () => {
    try {
      const saved = JSON.parse(localStorage.getItem("twikoo") || "{}") || {};
      const locked = getLockedNick();
      if (locked) {
        if (saved.nick !== locked) localStorage.setItem("twikoo", JSON.stringify({ mail: "", link: "", ...saved, nick: locked }));
      } else if (!String(saved.nick || "").trim()) {
        localStorage.setItem("twikoo", JSON.stringify({ mail: "", link: "", ...saved, nick: randomVisitorNick() }));
      }
    } catch {}
  };

  // Twikoo hands every visitor an access token, so holding one proves nothing;
  // ask the server whether the token belongs to the logged-in blogger.
  let adminCheck = { token: null, promise: null };
  let knownAdmin = false;
  const checkTwikooAdmin = (envId) => {
    let token = "";
    try { token = localStorage.getItem("twikoo-access-token") || ""; } catch {}
    if (!token) return Promise.resolve((knownAdmin = false));
    if (adminCheck.token !== token) {
      adminCheck = {
        token,
        promise: fetch(envId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ event: "GET_CONFIG", accessToken: token, envId })
        })
          .then((res) => res.json())
          .then((body) => body?.config?.IS_ADMIN === true)
          .catch(() => false)
      };
    }
    return adminCheck.promise.then((isAdmin) => (knownAdmin = isAdmin));
  };

  const checkNick = (nick) => {
    const trimmed = String(nick || "").trim();
    const length = Array.from(trimmed).length;
    if (length < NICK_MIN || length > NICK_MAX) return `昵称需要 ${NICK_MIN}–${NICK_MAX} 个字。`;
    if (reservedNicks().has(normalizeNick(trimmed))) return "这个昵称是博主专用的，换一个吧。";
    return "";
  };

  // Nicknames already used by other commenters (latest 100 comments and replies,
  // the most the Twikoo server returns in one call).
  const takenNicks = async (twikoo, envId) => {
    const list = await twikoo.getRecentComments({ envId, pageSize: 100, includeReply: true });
    return new Set((Array.isArray(list) ? list : []).map((item) => normalizeNick(item?.nick)).filter(Boolean));
  };

  function mountTwikoo(slot, notice) {
    const cfg = data.comments;
    if (!slot || !cfg?.envId) return;
    slot.innerHTML = `<div class="comments-loading">评论加载中…</div>`;

    const showNotice = (text) => {
      if (!notice) return;
      notice.textContent = text;
      notice.hidden = !text;
    };

    const setNickInput = (input, value) => {
      if (!input || input.value === value) return;
      input.value = value;
      // Twikoo copies the field into its own state on "change".
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };

    // Once a nickname is fixed, show it read-only (Twikoo may re-render the form).
    const applyNickLock = () => {
      const nickInput = slot.querySelector('input[name="nick"]');
      const locked = knownAdmin ? "" : getLockedNick();
      if (!nickInput) return;
      if (locked) {
        setNickInput(nickInput, locked);
        if (!nickInput.readOnly) {
          nickInput.readOnly = true;
          nickInput.title = "昵称设置后不能再修改";
          nickInput.classList.add("tk-nick-locked");
        }
      } else if (nickInput.classList.contains("tk-nick-locked")) {
        nickInput.readOnly = false;
        nickInput.removeAttribute("title");
        nickInput.classList.remove("tk-nick-locked");
      }
    };
    const lockObserver = new MutationObserver(applyNickLock);
    lockObserver.observe(slot, { childList: true, subtree: true });
    addCleanup(() => lockObserver.disconnect());

    // Runs right before Twikoo sends a comment; throwing cancels the send.
    // Client-side nickname rules, run right before Twikoo sends a comment;
    // throwing cancels the send. The server's own limits still apply.
    const reject = (message) => {
      showNotice(message);
      slot.querySelector('input[name="nick"]')?.focus();
      throw new Error(message);
    };
    const onSubmit = async (comment) => {
      showNotice("");
      if (await checkTwikooAdmin(cfg.envId)) {
        applyNickLock();
        return;
      }
      const locked = getLockedNick();
      if (locked) {
        comment.nick = locked;
        return;
      }
      const nick = String(comment.nick || "").trim();
      const message = checkNick(nick);
      if (message) reject(message);
      let taken;
      try {
        taken = await takenNicks(window.twikoo, cfg.envId);
      } catch {
        reject("暂时无法确认昵称是否被占用，请稍后再试。");
      }
      if (taken.has(normalizeNick(nick))) reject(`昵称「${nick}」已经有人用了，换一个吧。`);
      // The random default doesn't use up the one-time choice.
      if (!isDefaultVisitorNick(nick)) {
        lockNick(nick);
        applyNickLock();
      }
    };

    slot.addEventListener("click", (event) => {
      if (!event.target.closest?.(".tk-send")) return;
      const nickInput = slot.querySelector('input[name="nick"]');
      applyNickLock();
      if (nickInput && !nickInput.value.trim()) {
        // Blank nickname: give the visitor a friendly default instead of "匿名".
        setNickInput(nickInput, randomVisitorNick());
      }
    }, true);

    const start = () => {
      seedVisitorNick();
      loadTwikoo()
        .then((twikoo) => {
          if (!slot.isConnected) return;
          slot.innerHTML = `<div id="twikoo-mount"></div>`;
          return twikoo.init({
            envId: cfg.envId,
            el: "#twikoo-mount",
            path: window.location.pathname,
            lang: cfg.lang || "zh-CN",
            onSubmit
          });
        })
        .then(() => checkTwikooAdmin(cfg.envId))
        .then(() => { if (slot.isConnected) applyNickLock(); })
        .catch(() => {
          if (slot.isConnected) slot.innerHTML = `<div class="comments-loading">评论暂时加载失败，请稍后刷新重试。</div>`;
        });
    };

    if (!("IntersectionObserver" in window)) return start();
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        start();
      }
    }, { rootMargin: "600px 0px" });
    observer.observe(slot);
    addCleanup(() => observer.disconnect());
  }

  const authorCardMarkup = () => {
    const bio = data.profile?.bio || data.description;
    return `
      <aside class="author-card" aria-label="关于作者">
        <button class="avatar-zoom" type="button" data-zoom-src="${AVATAR_VIDEO}" data-zoom-poster="${AVATAR_POSTER}" data-zoom-alt="${escapeHtml(data.author)} 的头像" aria-label="放大查看作者头像" title="点击放大头像">
          ${avatarMediaMarkup("author-card-avatar", 56)}
        </button>
        <div class="author-card-body">
          <div class="author-card-kicker">作者</div>
          <div class="author-card-name">${escapeHtml(data.author)}</div>
          ${bio ? `<p class="author-card-bio">${escapeHtml(bio)}</p>` : ""}
        </div>
        <a class="author-card-link" href="/about/">关于我 →</a>
      </aside>`;
  };

  function renderArticle(post) {
    if (!post) return renderNotFound();
    const sInfo = getSeriesInfo(post);
    const hasMultiSeries = Boolean(sInfo && sInfo.total > 1);
    const orderedIndex = orderedPosts.findIndex((item) => item.slug === post.slug);
    const prevLink = hasMultiSeries
      ? (sInfo.prev ? { label: "← 系列上一篇", title: sInfo.prev.title, href: postUrl(sInfo.prev) } : { label: "← 返回目录", title: "查看全部文章归档", href: "/archive/" })
      : (orderedIndex > 0 ? { label: "← 上一篇", title: orderedPosts[orderedIndex - 1].title, href: postUrl(orderedPosts[orderedIndex - 1]) } : { label: "← 返回列表", title: "查看全部文章归档", href: "/archive/" });

    const nextLink = hasMultiSeries
      ? (sInfo.next ? { label: "系列下一篇 →", title: sInfo.next.title, href: postUrl(sInfo.next) } : { label: "返回首页 →", title: "浏览更多专栏与文章", href: "/" })
      : (orderedIndex >= 0 && orderedIndex < orderedPosts.length - 1 ? { label: "下一篇 →", title: orderedPosts[orderedIndex + 1].title, href: postUrl(orderedPosts[orderedIndex + 1]) } : { label: "返回首页 →", title: "浏览全部文章", href: "/" });

    const commentProvider = getCommentProvider();
    const hasComments = Boolean(commentProvider);
    const discussionsUrl = commentProvider === "giscus" ? `https://github.com/${data.comments.repo}/discussions` : "";

    const content = post.html || "";
    setPageMeta(`${post.title} | ${data.name}`, post.excerpt || data.description);

    app.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑导航">
        <a href="/">首页</a>
        <span aria-hidden="true">/</span>
        ${post.category
          ? `<a href="${columnUrl(post.category)}">${escapeHtml(post.category)}</a><span aria-hidden="true">/</span>`
          : (post.tags?.length ? `<a href="${tagUrl(post.tags[0])}">${escapeHtml(post.tags[0])}</a><span aria-hidden="true">/</span>` : "")}
        <span class="breadcrumb-current">正文</span>
      </nav>

      <div class="article-layout" id="article-layout">
        <div class="article-main-col">
          <article class="article-card">
            <header class="article-head">
              <div class="article-kicker-row">
                ${post.category ? `<a class="badge badge-series" href="${columnUrl(post.category)}">${escapeHtml(post.category)}</a>` : ""}
                ${hasMultiSeries ? `<span class="badge badge-tag">${escapeHtml(sInfo.name)} · 第 ${sInfo.index + 1}/${sInfo.total} 篇</span>` : ""}
                ${tagPillsMarkup(post.tags)}
              </div>
              <h1>${escapeHtml(post.title)}</h1>
              ${post.excerpt ? `<p class="article-standfirst">${escapeHtml(post.excerpt)}</p>` : ""}
              <div class="article-byline">
                <button class="avatar-zoom avatar-zoom-sm" type="button" data-zoom-src="${AVATAR_VIDEO}" data-zoom-poster="${AVATAR_POSTER}" data-zoom-alt="${escapeHtml(data.author)} 的头像" aria-label="放大查看作者头像" title="点击放大头像">
                  ${avatarMediaMarkup("article-avatar", 28)}
                </button>
                <span class="byline-author">${escapeHtml(data.author)}</span>
                <span class="meta-sep" aria-hidden="true">·</span>
                <time datetime="${escapeHtml(post.date)}">${formatDate(post.date)}</time>
                <span class="meta-sep" aria-hidden="true">·</span>
                <span>预计阅读 ${post.reading || 1} 分钟</span>
                <button class="copy-button" id="copy-link" type="button">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"></path></svg>
                  <span>复制链接</span>
                </button>
              </div>
            </header>

            ${hasMultiSeries ? seriesBannerMarkup(sInfo, post) : ""}

            <div id="toc-mobile-slot"></div>

            <div class="article-body" id="article-body">${content}</div>

            ${hasMultiSeries ? `<div class="article-series-bottom">${seriesBannerMarkup(sInfo, post)}</div>` : ""}

            <nav class="article-pager" aria-label="相邻文章导航">
              <a class="pager-card" href="${prevLink.href}">
                <span class="pager-label">${escapeHtml(prevLink.label)}</span>
                <span class="pager-title">${escapeHtml(prevLink.title)}</span>
              </a>
              <a class="pager-card pager-card-next" href="${nextLink.href}">
                <span class="pager-label">${escapeHtml(nextLink.label)}</span>
                <span class="pager-title">${escapeHtml(nextLink.title)}</span>
              </a>
            </nav>
          </article>

          ${authorCardMarkup()}

          ${hasComments ? `
            <section class="comments-card" id="comments-section" aria-labelledby="comments-heading">
              <div class="comments-head">
                <div>
                  <h2 id="comments-heading">评论与交流</h2>
                  <p>${commentProvider === "twikoo"
                    ? "无需登录，填个昵称就能留言。昵称不能和别人重名，设定后不能再改。邮箱选填，只用于显示头像和接收回复提醒，不会公开。"
                    : "登录 GitHub 即可留言讨论，内容同步保存在仓库 Discussions。"}</p>
                </div>
                ${discussionsUrl ? `<a class="comments-repo-link" href="${escapeHtml(discussionsUrl)}" target="_blank" rel="noopener noreferrer">全部讨论 ↗</a>` : ""}
              </div>
              <p class="comments-notice" id="comments-notice" role="alert" hidden></p>
              <div class="${commentProvider === "twikoo" ? "twikoo-slot" : "giscus-slot"}" id="comments-slot"></div>
            </section>` : ""}
        </div>

        <aside class="toc-sidebar" id="toc-sidebar" aria-label="文章目录" hidden></aside>
      </div>`;

    const bodyEl = $("#article-body");
    const headings = [...bodyEl.querySelectorAll("h2, h3")].filter((el) => el.textContent.trim());
    const layoutEl = $("#article-layout");
    const sidebarEl = $("#toc-sidebar");
    const mobileSlot = $("#toc-mobile-slot");

    let tocScrollUpdater = null;

    if (headings.length >= 2) {
      const tocItems = headings.map((heading, idx) => {
        const id = heading.id || `sec-${idx + 1}`;
        heading.id = id;
        return {
          id,
          level: heading.tagName.toLowerCase(),
          text: heading.textContent.trim()
        };
      });

      const tocListHtml = (listClass) => `
        <ol class="${listClass}">
          ${tocItems.map((item) => `
            <li class="toc-item toc-${item.level}">
              <a href="#${escapeHtml(item.id)}" data-toc-id="${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>
            </li>`).join("")}
        </ol>`;

      mobileSlot.innerHTML = `
        <details class="toc-mobile">
          <summary>
            <span>文章目录（${tocItems.length} 节）</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>
          </summary>
          ${tocListHtml("toc-list")}
        </details>`;

      sidebarEl.innerHTML = `
        <div class="toc-card">
          <div class="toc-title">文章目录</div>
          ${tocListHtml("toc-list")}
          <a class="toc-back-top" href="#main">回到顶部 ↑</a>
        </div>`;
      sidebarEl.hidden = false;
      layoutEl.classList.add("has-toc");

      const tocLinks = [...sidebarEl.querySelectorAll("a[data-toc-id]")];
      const setActive = (activeId) => {
        for (const link of tocLinks) {
          const matched = link.dataset.tocId === activeId;
          link.classList.toggle("active", matched);
          if (matched) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        }
      };

      tocScrollUpdater = () => {
        const offset = 120;
        let current = tocItems[0].id;
        for (const heading of headings) {
          if (heading.getBoundingClientRect().top <= offset) current = heading.id;
          else break;
        }
        setActive(current);
      };

      const mobileDetails = mobileSlot.querySelector("details");
      if (mobileDetails) {
        mobileDetails.addEventListener("click", (event) => {
          if (event.target.closest("a[href^='#']")) mobileDetails.open = false;
        });
      }

      setActive(tocItems[0].id);
    }

    // Reading progress bar + TOC scroll-spy combined into one rAF-throttled listener
    const updateScrollState = () => {
      if (progressBar) {
        const articleCard = $(".article-card");
        const maxScroll = articleCard
          ? Math.max(1, articleCard.offsetTop + articleCard.offsetHeight - window.innerHeight * 0.75)
          : Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
        progressBar.style.transform = `scaleX(${ratio})`;
      }
      if (tocScrollUpdater) tocScrollUpdater();
    };

    if (progressBar) progressBar.classList.add("is-active");
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        updateScrollState();
      });
    };
    updateScrollState();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    addCleanup(() => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    });

    // Enhance tables, code blocks, and zoomable images
    for (const table of bodyEl.querySelectorAll("table")) {
      const wrapper = document.createElement("div");
      wrapper.className = "table-wrap";
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    }
    wireCodeBlocks(bodyEl);
    wireImageLightbox(bodyEl);

    if (commentProvider === "giscus") mountGiscus($("#comments-slot"));
    if (commentProvider === "twikoo") mountTwikoo($("#comments-slot"), $("#comments-notice"));

    const copyBtn = $("#copy-link");
    if (copyBtn) {
      copyBtn.addEventListener("click", async (event) => {
        const label = $("span", event.currentTarget);
        const ok = await copyText(window.location.href);
        label.textContent = ok ? "已复制链接" : "复制失败";
        window.setTimeout(() => { label.textContent = "复制链接"; }, 1800);
      });
    }
  }

  function renderAbout() {
    renderShell(`
      ${pageHead("关于站点", "关于我", data.description)}
      <article class="about-card article-body" id="about-body">
        ${data.aboutHtml || "<p>欢迎来到我的个人技术博客。</p>"}
      </article>`);
    const aboutBody = $("#about-body");
    if (aboutBody) {
      wireCodeBlocks(aboutBody);
      wireImageLightbox(aboutBody);
    }
  }

  function renderNotFound() {
    renderShell(`
      ${pageHead("404", "没有找到这个页面", "链接可能已调整或这篇文章暂时不存在。")}
      <div class="empty-state">
        <p><a class="section-link" href="/">返回首页 →</a></p>
      </div>`);
  }

  function route(focusMain = true) {
    runCleanup();
    const path = window.location.pathname.replace(/\/+$/, "") || "/";
    document.querySelectorAll("[data-nav]").forEach((link) => {
      const active =
        (link.dataset.nav === "home" && path === "/") ||
        link.dataset.nav === path.slice(1) ||
        path.startsWith(`/${link.dataset.nav}/`);
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    if (path === "/") {
      setPageMeta(`${data.name} | ${data.tagline}`, data.description);
      renderHome();
    } else if (path === "/columns") {
      renderColumns();
    } else if (path.startsWith("/columns/")) {
      renderColumn(decodeURIComponent(path.slice("/columns/".length)));
    } else if (path === "/archive") {
      renderArchive();
    } else if (path === "/tags") {
      renderTags();
    } else if (path === "/search") {
      renderSearch();
    } else if (path === "/about") {
      renderAbout();
    } else if (path.startsWith("/tags/")) {
      renderTag(decodeURIComponent(path.slice("/tags/".length)));
    } else if (path.startsWith("/posts/")) {
      const slug = decodeURIComponent(path.slice("/posts/".length));
      renderArticle(data.posts.find((post) => post.slug === slug));
    } else {
      renderNotFound();
    }

    activateAvatarVideos(app);
    if (focusMain) document.getElementById("main").focus({ preventScroll: true });
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (
      !link ||
      link.target ||
      link.hasAttribute("download") ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      link.origin !== window.location.origin ||
      !/^\/(?:$|columns(?:\/|$)|archive\/?$|tags(?:\/|$)|about\/?$|search\/?$|posts(?:\/|$))/.test(link.pathname)
    ) {
      return;
    }
    if (link.hash) {
      if (link.pathname === window.location.pathname) return;
      event.preventDefault();
      window.history.pushState({}, "", `${link.pathname}${link.search}${link.hash}`);
      route();
      const target = document.getElementById(link.hash.slice(1));
      if (target) target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      return;
    }
    event.preventDefault();
    if (link.href === window.location.href) return;
    window.history.pushState({}, "", link.href);
    route();
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  });

  window.addEventListener("popstate", () => route(false));

  document.addEventListener("keydown", (event) => {
    if (
      event.key !== "/" ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)
    ) {
      return;
    }
    event.preventDefault();
    if (window.location.pathname.replace(/\/+$/, "") !== "/search") {
      window.history.pushState({}, "", "/search/");
      route();
    }
  });

  // Global floating back-to-top button
  if (backToTopBtn) {
    const syncBackToTop = () => {
      backToTopBtn.classList.toggle("is-visible", window.scrollY > 340);
    };
    syncBackToTop();
    window.addEventListener("scroll", syncBackToTop, { passive: true });
    backToTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
  }

  // Theme toggle + live Giscus theme sync
  const themeToggle = document.getElementById("theme-toggle");
  const syncThemeUI = () => {
    const isDark = document.documentElement.classList.contains("dark");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = isDark ? "#0b1120" : "#ffffff";
    if (themeToggle) {
      const label = isDark ? "切换浅色主题" : "切换深色主题";
      themeToggle.setAttribute("aria-label", label);
      themeToggle.title = label;
    }
    syncGiscusTheme();
  };
  try {
    const savedTheme = localStorage.getItem("notes-theme");
    if (savedTheme === "dark" || (!savedTheme && matchMedia("(prefers-color-scheme: dark)").matches)) {
      document.documentElement.classList.add("dark");
    } else if (savedTheme === "light") {
      document.documentElement.classList.remove("dark");
    }
  } catch {}
  syncThemeUI();
  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      const isDark = document.documentElement.classList.toggle("dark");
      try { localStorage.setItem("notes-theme", isDark ? "dark" : "light"); } catch {}
      syncThemeUI();
    });
  }

  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
  activateAvatarVideos(document);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !prefersReducedMotion()) activateAvatarVideos(document);
  });
  route(false);
})();
