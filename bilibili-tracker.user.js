// ==UserScript==
// @name         Bilibili Manga - Show Chapter Release Dates
// @namespace    https://manga.bilibili.com/
// @version      1.2.0
// @description  Displays the publication/release date for each manga chapter on Bilibili Manga (manga.bilibili.com)
// @author       Antigravity
// @match        https://manga.bilibili.com/*
// @icon         https://www.bilibili.com/favicon.ico
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // Prevent duplicate initialization
  if (window.__BILI_DATE_INITIALIZED__) return;
  window.__BILI_DATE_INITIALIZED__ = true;

  // Chapter data storage
  window.__BILI_EP_MAP_ID__ = window.__BILI_EP_MAP_ID__ || new Map();
  window.__BILI_EP_MAP_NORM__ = window.__BILI_EP_MAP_NORM__ || new Map();
  window.__BILI_EP_LIST__ = window.__BILI_EP_LIST__ || [];

  function normalize(str) {
    if (!str) return '';
    return String(str).replace(/[第话話\s_#]/g, '').trim().toLowerCase();
  }

  function storeEpisodes(epList) {
    if (!Array.isArray(epList) || epList.length === 0) return;
    window.__BILI_EP_LIST__ = epList;

    for (const ep of epList) {
      if (!ep) continue;
      if (ep.id) {
        window.__BILI_EP_MAP_ID__.set(Number(ep.id), ep);
      }
      const sTitle = normalize(ep.short_title);
      const title = normalize(ep.title);
      if (sTitle && title) {
        window.__BILI_EP_MAP_NORM__.set(`${sTitle}|${title}`, ep);
      }
      if (sTitle && !window.__BILI_EP_MAP_NORM__.has(sTitle)) {
        window.__BILI_EP_MAP_NORM__.set(sTitle, ep);
      }
      if (title && !window.__BILI_EP_MAP_NORM__.has(title)) {
        window.__BILI_EP_MAP_NORM__.set(title, ep);
      }
    }

    scheduleRender();
  }

  // 1. Hook JSON.parse to capture data immediately after Bilibili decrypts the payload
  const _origJSONParse = JSON.parse;
  JSON.parse = function (text, reviver) {
    const data = _origJSONParse.apply(this, arguments);
    try {
      if (data && typeof data === 'object') {
        const epList = data.data?.ep_list || data.ep_list || (data.data?.detail?.ep_list);
        if (Array.isArray(epList) && epList.length > 0 && epList[0].pub_time !== undefined) {
          storeEpisodes(epList);
        }
      }
    } catch (e) {}
    return data;
  };

  // 2. Fallback: Scan Vue Component tree if the page was served from cache
  function scanVueData() {
    if (window.__BILI_EP_MAP_ID__.size > 0) return;

    const all = document.querySelectorAll('*');
    for (const el of all) {
      const v = el.__vue__;
      if (!v) continue;

      const candidates = [
        v.seasonData?.episodeList,
        v.seasonData?.ep_list,
        v.episodeList,
        v.epList,
        v.episodes,
        v.$data?.seasonData?.episodeList,
        v.$data?.episodeList
      ];

      for (const list of candidates) {
        if (Array.isArray(list) && list.length > 0) {
          storeEpisodes(list);
          return;
        }
      }
    }
  }

  // 3. Inject CSS styles for clean chapter card alignment
  function injectStyles() {
    if (document.getElementById('bili-manga-date-style')) return;
    const style = document.createElement('style');
    style.id = 'bili-manga-date-style';
    style.textContent = `
      .list-item.bili-with-date {
        display: grid !important;
        grid-template-columns: auto 1fr auto !important;
        grid-template-rows: auto auto !important;
        align-items: center !important;
        height: 52px !important;
        padding: 4px 12px !important;
        box-sizing: border-box !important;
      }

      .list-item.bili-with-date .short-title {
        grid-column: 1 !important;
        grid-row: 1 !important;
        padding-right: 6px !important;
      }

      .list-item.bili-with-date .title {
        grid-column: 2 !important;
        grid-row: 1 !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
      }

      .list-item.bili-with-date .tag,
      .list-item.bili-with-date .icon,
      .list-item.bili-with-date svg {
        grid-column: 3 !important;
        grid-row: 1 !important;
      }

      /* Release date badge */
      .bili-pub-date {
        grid-column: 1 / -1 !important;
        grid-row: 2 !important;
        font-size: 11px !important;
        font-weight: 500 !important;
        color: #00a1d6 !important;
        margin-top: 2px !important;
        line-height: 1.2 !important;
        display: flex !important;
        align-items: center !important;
        gap: 4px !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        user-select: none !important;
        cursor: pointer !important;
      }

      .bili-pub-date:hover {
        text-decoration: underline !important;
      }

      .bili-pub-date-icon {
        font-size: 10px !important;
      }

      /* Dark Mode support */
      .theme-dark .bili-pub-date {
        color: #23ade5 !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // 4. Match DOM elements with chapter records
  function matchEpisode(el) {
    let id = el.getAttribute('episode-id') || el.getAttribute('data-episode-id') || el.getAttribute('data-id');
    if (!id && el.__vue__) {
      const v = el.__vue__;
      id = v.episodeId || v.id || v.item?.id || v.episode?.id;
    }
    if (!id) {
      const a = el.querySelector('a') || (el.tagName === 'A' ? el : null);
      if (a && a.href) {
        const m = a.href.match(/\/mc\d+\/(\d+)/);
        if (m) id = m[1];
      }
    }
    if (id && window.__BILI_EP_MAP_ID__.has(Number(id))) {
      return window.__BILI_EP_MAP_ID__.get(Number(id));
    }

    const sTitleEl = el.querySelector('.short-title');
    const titleEl = el.querySelector('.title');
    const sNorm = normalize(sTitleEl ? sTitleEl.textContent : '');
    const tNorm = normalize(titleEl ? titleEl.textContent : '');

    if (sNorm && tNorm && window.__BILI_EP_MAP_NORM__.has(`${sNorm}|${tNorm}`)) {
      return window.__BILI_EP_MAP_NORM__.get(`${sNorm}|${tNorm}`);
    }
    if (sNorm && window.__BILI_EP_MAP_NORM__.has(sNorm)) {
      return window.__BILI_EP_MAP_NORM__.get(sNorm);
    }
    if (tNorm && window.__BILI_EP_MAP_NORM__.has(tNorm)) {
      return window.__BILI_EP_MAP_NORM__.get(tNorm);
    }

    return null;
  }

  // 5. Render dates into chapter cards
  function renderDates() {
    injectStyles();

    if (window.__BILI_EP_MAP_ID__.size === 0) {
      scanVueData();
      if (window.__BILI_EP_MAP_ID__.size === 0) return;
    }

    const items = document.querySelectorAll(
      '.episode-list .list-item, ' +
      '.episode-list-component .list-item, ' +
      '.list-data .list-item, ' +
      '[class*="episode-list"] .list-item, ' +
      '.manga-detail .list-item'
    );

    if (items.length === 0) return;

    items.forEach(itemEl => {
      const ep = matchEpisode(itemEl);
      if (!ep) return;

      const pubTime = ep.pub_time || ep.pubTime || ep.publish_time || ep.release_time || '';
      if (!pubTime) return;

      const dateOnly = String(pubTime).split(' ')[0];
      const fullTime = String(pubTime);

      itemEl.classList.add('bili-with-date');

      let dateEl = itemEl.querySelector('.bili-pub-date');
      if (!dateEl) {
        dateEl = document.createElement('div');
        dateEl.className = 'bili-pub-date';
        itemEl.appendChild(dateEl);
      }

      dateEl.title = `Published: ${fullTime}`;
      dateEl.innerHTML = `<span class="bili-pub-date-icon">📅</span><span>${dateOnly}</span>`;
    });
  }

  let timer = null;
  function scheduleRender() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(renderDates, 80);
  }

  // 6. DOM Mutation Observer & Polling fallback
  const observer = new MutationObserver((mutations) => {
    let hasAdded = false;
    for (const m of mutations) {
      if (m.addedNodes && m.addedNodes.length > 0) {
        hasAdded = true;
        break;
      }
    }
    if (hasAdded) {
      scheduleRender();
    }
  });

  function init() {
    injectStyles();
    observer.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true
    });
    scheduleRender();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  setInterval(renderDates, 1000);
})();
