(() => {
  const data = window.BLOG || {};
  data.author ||= "博客作者";
  data.name ||= "我的博客";
  data.tagline ||= "记录所思所做。";
  data.description ||= "个人文章与技术记录。";
  data.posts ||= [];

  const app = document.getElementById("app");
  const $ = (selector, root = document) => root.querySelector(selector);
  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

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
  const postUrl = (post) => `/posts/${encodeURIComponent(post.slug)}/`;

  let cleanupArticleEffects = null;
  const runCleanup = () => {
    if (typeof cleanupArticleEffects === "function") {
      cleanupArticleEffects();
      cleanupArticleEffects = null;
    }
  };

  const tagPillsMarkup = (tags = [], limit = tags.length) => {
    const shown = tags.slice(0, limit);
    if (!shown.length) return "";
    return `<div class="tag-list">${shown.map((tag) => `<a class="tag-pill" href="${tagUrl(tag)}">${escapeHtml(tag)}</a>`).join("")}</div>`;
  };

  const postCardMarkup = (post) => {
    const sInfo = getSeriesInfo(post);
    const badge = sInfo
      ? `<span class="badge badge-series">系列 · 第 ${sInfo.index + 1}/${sInfo.total} 篇</span>`
      : post.tags?.length
        ? `<a class="badge badge-tag" href="${tagUrl(post.tags[0])}">${escapeHtml(post.tags[0])}</a>`
        : `<span class="badge badge-tag">文章</span>`;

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
        <h3 class="post-card-title"><a href="${postUrl(post)}">${escapeHtml(post.title)}</a></h3>
        ${post.excerpt ? `<p class="post-card-excerpt">${escapeHtml(post.excerpt)}</p>` : ""}
        <div class="post-card-foot">
          ${tagPillsMarkup(post.tags, 3)}
          <a class="read-more" href="${postUrl(post)}" aria-label="阅读《${escapeHtml(post.title)}》">阅读 <span aria-hidden="true">→</span></a>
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
            ${sInfo ? `<span class="badge badge-series badge-sm">${escapeHtml(sInfo.name)} · ${sInfo.index + 1}/${sInfo.total}</span>` : ""}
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

  function renderHome() {
    const stats = [
      { label: "文章", value: orderedPosts.length },
      ...(seriesList.length ? [{ label: "系列", value: seriesList.length }] : []),
      { label: "主题", value: allTags.length }
    ];

    app.innerHTML = `
      <section class="hero-panel">
        <div class="hero-copy">
          <span class="hero-eyebrow">${escapeHtml(data.author)} · 技术与实践笔记</span>
          <h1>${escapeHtml(data.tagline)}</h1>
          <p>${escapeHtml(data.description)}</p>
        </div>
        <dl class="hero-stats" aria-label="博客统计">
          ${stats.map((item) => `<div class="stat-item"><dt>${escapeHtml(item.label)}</dt><dd>${item.value}</dd></div>`).join("")}
        </dl>
      </section>

      ${seriesList.length ? `
        <section class="home-section" aria-labelledby="sec-series">
          <div class="section-head">
            <div>
              <h2 id="sec-series">系列专栏</h2>
              <p class="section-desc">按完整脉络组织的多篇专题，推荐从第一篇顺读。</p>
            </div>
          </div>
          <div class="series-grid">${seriesList.map(seriesCardMarkup).join("")}</div>
        </section>` : ""}

      <section class="home-section" aria-labelledby="sec-posts">
        <div class="section-head">
          <div>
            <h2 id="sec-posts">全部文章</h2>
            <p class="section-desc">按发布时间排序，点击卡片进入完整正文。</p>
          </div>
          ${orderedPosts.length ? `<a class="section-link" href="/archive/">查看归档 <span aria-hidden="true">→</span></a>` : ""}
        </div>
        ${orderedPosts.length
          ? `<div class="card-grid">${orderedPosts.slice(0, 12).map(postCardMarkup).join("")}</div>`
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
  }

  function renderArchive() {
    if (!orderedPosts.length) {
      app.innerHTML = `${pageHead("按时间整理", "文章归档", "文章按发布日期整理。")}${emptyState("还没有发表文章。")}`;
      return;
    }
    const groups = orderedPosts.reduce((accumulator, post) => {
      const year = post.date.slice(0, 4);
      accumulator[year] ||= [];
      accumulator[year].push(post);
      return accumulator;
    }, {});
    const years = Object.keys(groups).sort((a, b) => Number(b) - Number(a));

    app.innerHTML = `
      ${pageHead("按时间整理", "文章归档", `共收录 ${orderedPosts.length} 篇文章${seriesList.length ? `，包含 ${seriesList.length} 个专题系列` : ""}。`)}
      <div class="archive-wrap">
        ${years.map((year) => `
          <section class="archive-group" aria-labelledby="year-${year}">
            <div class="archive-year-head">
              <h2 id="year-${year}">${year}</h2>
              <span>${groups[year].length} 篇</span>
            </div>
            <div class="archive-panel">${groups[year].map(archiveRowMarkup).join("")}</div>
          </section>`).join("")}
      </div>`;
  }

  function renderTags() {
    app.innerHTML = `
      ${pageHead("主题索引", "按主题浏览", "从感兴趣的话题进入相关文章。")}
      <section class="content-block">
        ${allTags.length
          ? `<div class="topic-grid">${allTags.map((tag) => `
              <a class="topic-card" href="${tagUrl(tag)}">
                <span class="topic-name"># ${escapeHtml(tag)}</span>
                <span class="topic-count">${tagCount(tag)} 篇</span>
              </a>`).join("")}</div>`
          : emptyState("暂时没有主题。")}
      </section>`;
  }

  function renderTag(route) {
    const tag = Object.entries(data.tagRoutes || {}).find(([, slug]) => slug === route)?.[0] || route;
    const posts = orderedPosts.filter((post) => (post.tags || []).includes(tag));
    if (!allTags.includes(tag)) return renderNotFound();
    app.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑导航">
        <a href="/">首页</a><span aria-hidden="true">/</span><a href="/tags/">主题</a><span aria-hidden="true">/</span><span>${escapeHtml(tag)}</span>
      </nav>
      ${pageHead("主题专栏", `# ${tag}`, `共 ${posts.length} 篇相关文章`)}
      <section class="content-block">
        <div class="card-grid">${posts.map(postCardMarkup).join("")}</div>
      </section>`;
  }

  function renderSearch() {
    const initial = new URLSearchParams(window.location.search).get("q") || "";
    app.innerHTML = `
      ${pageHead("站内检索", "搜索文章", "支持按标题、系列、主题与摘要即时筛选。")}
      <section class="search-shell">
        <form class="search-form" role="search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.7"></circle><path d="m16 16 4.5 4.5"></path></svg>
          <input id="search-input" type="search" name="q" value="${escapeHtml(initial)}" placeholder="输入关键词，例如：工作流、AI应用、自动化…" autocomplete="off" aria-label="搜索文章标题、系列、主题和摘要" />
          <button class="clear-search" type="button" id="clear-search" aria-label="清除搜索" title="清除搜索" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"></path></svg>
          </button>
        </form>
        <p class="result-count" id="result-count" aria-live="polite"></p>
        <div id="search-results"></div>
      </section>`;

    const input = $("#search-input");
    const results = $("#search-results");
    const count = $("#result-count");
    const clear = $("#clear-search");
    $(".search-form").addEventListener("submit", (event) => event.preventDefault());

    const update = () => {
      const query = input.value.trim().toLocaleLowerCase("zh-CN");
      const matches = orderedPosts.filter((post) =>
        [post.title, post.series || "", post.excerpt || "", ...(post.tags || [])]
          .join(" ")
          .toLocaleLowerCase("zh-CN")
          .includes(query)
      );
      count.textContent = query ? `找到 ${matches.length} 篇相关文章` : `共 ${orderedPosts.length} 篇文章`;
      results.innerHTML = matches.length
        ? `<div class="card-grid">${matches.map(postCardMarkup).join("")}</div>`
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

  function renderArticle(post) {
    if (!post) return renderNotFound();
    const sInfo = getSeriesInfo(post);
    const orderedIndex = orderedPosts.findIndex((item) => item.slug === post.slug);
    const prevLink = sInfo
      ? (sInfo.prev ? { label: "← 系列上一篇", title: sInfo.prev.title, href: postUrl(sInfo.prev) } : { label: "← 返回目录", title: "查看全部文章归档", href: "/archive/" })
      : (orderedIndex > 0 ? { label: "← 上一篇", title: orderedPosts[orderedIndex - 1].title, href: postUrl(orderedPosts[orderedIndex - 1]) } : { label: "← 返回列表", title: "查看全部文章归档", href: "/archive/" });

    const nextLink = sInfo
      ? (sInfo.next ? { label: "系列下一篇 →", title: sInfo.next.title, href: postUrl(sInfo.next) } : { label: "返回首页 →", title: "浏览更多专栏与文章", href: "/" })
      : (orderedIndex >= 0 && orderedIndex < orderedPosts.length - 1 ? { label: "下一篇 →", title: orderedPosts[orderedIndex + 1].title, href: postUrl(orderedPosts[orderedIndex + 1]) } : { label: "返回首页 →", title: "浏览全部文章", href: "/" });

    const content = post.html || "";
    setPageMeta(`${post.title} | ${data.name}`, post.excerpt || data.description);

    app.innerHTML = `
      <nav class="breadcrumb" aria-label="面包屑导航">
        <a href="/">首页</a>
        <span aria-hidden="true">/</span>
        ${post.tags?.length ? `<a href="${tagUrl(post.tags[0])}">${escapeHtml(post.tags[0])}</a><span aria-hidden="true">/</span>` : ""}
        <span class="breadcrumb-current">${escapeHtml(sInfo ? sInfo.name : "正文")}</span>
      </nav>

      <div class="article-layout" id="article-layout">
        <article class="article-card">
          <header class="article-head">
            <div class="article-kicker-row">
              ${sInfo ? `<span class="badge badge-series">${escapeHtml(sInfo.name)} · 第 ${sInfo.index + 1}/${sInfo.total} 篇</span>` : ""}
              ${tagPillsMarkup(post.tags)}
            </div>
            <h1>${escapeHtml(post.title)}</h1>
            ${post.excerpt ? `<p class="article-standfirst">${escapeHtml(post.excerpt)}</p>` : ""}
            <div class="article-byline">
              <img class="article-avatar" src="/assets/avatar.jpg" alt="" aria-hidden="true" width="28" height="28" />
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

          ${seriesBannerMarkup(sInfo, post)}

          <div id="toc-mobile-slot"></div>

          <div class="article-body" id="article-body">${content}</div>

          ${sInfo ? `<div class="article-series-bottom">${seriesBannerMarkup(sInfo, post)}</div>` : ""}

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

        <aside class="toc-sidebar" id="toc-sidebar" aria-label="文章目录" hidden></aside>
      </div>`;

    // Build table of contents automatically from h2 & h3 headings
    const bodyEl = $("#article-body");
    const headings = [...bodyEl.querySelectorAll("h2, h3")].filter((el) => el.textContent.trim());
    const layoutEl = $("#article-layout");
    const sidebarEl = $("#toc-sidebar");
    const mobileSlot = $("#toc-mobile-slot");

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

      // Scroll-spy for desktop TOC
      const tocLinks = [...sidebarEl.querySelectorAll("a[data-toc-id]")];
      const setActive = (activeId) => {
        for (const link of tocLinks) {
          const matched = link.dataset.tocId === activeId;
          link.classList.toggle("active", matched);
          if (matched) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        }
      };

      const onScroll = () => {
        const offset = 120;
        let current = tocItems[0].id;
        for (const heading of headings) {
          if (heading.getBoundingClientRect().top <= offset) current = heading.id;
          else break;
        }
        setActive(current);
      };

      // Collapse mobile TOC after clicking an anchor
      const mobileDetails = mobileSlot.querySelector("details");
      if (mobileDetails) {
        mobileDetails.addEventListener("click", (event) => {
          if (event.target.closest("a[href^='#']")) mobileDetails.open = false;
        });
      }

      setActive(tocItems[0].id);
      window.addEventListener("scroll", onScroll, { passive: true });
      cleanupArticleEffects = () => window.removeEventListener("scroll", onScroll);
    }

    // Wrap tables so wide tables scroll cleanly inside the card
    for (const table of bodyEl.querySelectorAll("table")) {
      const wrapper = document.createElement("div");
      wrapper.className = "table-wrap";
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    }

    const copyBtn = $("#copy-link");
    if (copyBtn) {
      copyBtn.addEventListener("click", async (event) => {
        const label = $("span", event.currentTarget);
        try {
          await navigator.clipboard.writeText(window.location.href);
          label.textContent = "已复制链接";
        } catch {
          label.textContent = "复制失败";
        }
        window.setTimeout(() => { label.textContent = "复制链接"; }, 1800);
      });
    }
  }

  function renderAbout() {
    app.innerHTML = `
      ${pageHead("关于站点", "关于我", data.description)}
      <article class="about-card article-body">
        ${data.aboutHtml || "<p>欢迎来到我的个人技术博客。</p>"}
      </article>`;
  }

  function renderNotFound() {
    app.innerHTML = `
      ${pageHead("404", "没有找到这个页面", "链接可能已调整或这篇文章暂时不存在。")}
      <div class="empty-state">
        <p><a class="section-link" href="/">返回首页 →</a></p>
      </div>`;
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
      link.hash ||
      !/^\/(?:$|archive\/?$|tags(?:\/|$)|about\/?$|search\/?$|posts(?:\/|$))/.test(link.pathname)
    ) {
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
  route(false);
})();
