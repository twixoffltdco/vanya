/**
 * Загрузка актуальной версии из GitHub Releases API
 * Никакого versions.json — просто создаёте Release с APK.
 */
(function () {
  const cfg = window.VANYA_CONFIG || {};
  const CACHE_KEY = 'vanya_gh_release';
  const CACHE_TS  = 'vanya_gh_ts';
  const CACHE_SEC = 180; // 3 минуты

  function formatSize(bytes) {
    if (bytes == null) return '—';
    const u = ['Б', 'КБ', 'МБ', 'ГБ'];
    let i = 0, n = Number(bytes);
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (Math.round(n * 100) / 100) + ' ' + u[i];
  }

  function formatDate(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch (e) { return iso; }
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function escapeAttr(s) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  async function fetchLatestRelease() {
    // кэш
    try {
      const ts = localStorage.getItem(CACHE_TS);
      if (ts && Date.now() - parseInt(ts, 10) < CACHE_SEC * 1000) {
        const c = localStorage.getItem(CACHE_KEY);
        if (c) return JSON.parse(c);
      }
    } catch (e) {}

    const repo = cfg.githubRepo;
    if (!repo || repo.includes('YOUR_USER')) {
      throw new Error('Укажите githubRepo в js/config.js');
    }

    const url = `https://api.github.com/repos/${repo}/releases/latest`;
    const res = await fetch(url, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!res.ok) {
      if (res.status === 404) throw new Error('Релизы не найдены. Создайте Release на GitHub.');
      throw new Error('GitHub API: ' + res.status);
    }
    const data = await res.json();

    // Ищем APK среди ассетов
    const filter = (cfg.apkNameContains || '.apk').toLowerCase();
    const asset = (data.assets || []).find(a =>
      a.name.toLowerCase().includes(filter) ||
      a.content_type === 'application/vnd.android.package-archive'
    );

    const result = {
      version: (data.tag_name || data.name || '').replace(/^v/i, ''),
      tag: data.tag_name,
      name: data.name,
      date: data.published_at || data.created_at,
      body: data.body,
      url: asset ? asset.browser_download_url : data.html_url,
      size: asset ? asset.size : null,
      hasApk: !!asset,
      htmlUrl: data.html_url
    };

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(result));
      localStorage.setItem(CACHE_TS, String(Date.now()));
    } catch (e) {}

    return result;
  }

  async function fetchAllReleases() {
    const repo = cfg.githubRepo;
    if (!repo || repo.includes('YOUR_USER')) return [];
    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=15`, {
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!res.ok) return [];
      const list = await res.json();
      const filter = (cfg.apkNameContains || '.apk').toLowerCase();
      return list.map(r => {
        const asset = (r.assets || []).find(a =>
          a.name.toLowerCase().includes(filter) ||
          a.content_type === 'application/vnd.android.package-archive'
        );
        return {
          version: (r.tag_name || r.name || '').replace(/^v/i, ''),
          date: r.published_at || r.created_at,
          url: asset ? asset.browser_download_url : r.html_url,
          size: asset ? asset.size : null,
          hasApk: !!asset
        };
      }).filter(r => r.hasApk);
    } catch (e) {
      return [];
    }
  }

  function renderHero(rel) {
    const el = document.getElementById('hero-version');
    if (!el) return;
    if (rel && rel.version) {
      el.innerHTML = `Актуальная версия: <strong>${escapeHtml(rel.version)}</strong> · ${formatDate(rel.date)}`;
    } else {
      el.textContent = 'Версия скоро появится';
    }
  }

  function renderDownloadCard(rel) {
    const card = document.getElementById('download-card');
    if (!card) return;

    if (!rel || !rel.hasApk) {
      card.innerHTML = `
        <h2 style="margin-bottom:12px;">APK пока не опубликован</h2>
        <p style="color:var(--muted);">Создайте Release с APK-файлом в репозитории GitHub — и он появится здесь автоматически.</p>
      `;
      return;
    }

    card.innerHTML = `
      <div class="badge">Версия ${escapeHtml(rel.version)}</div>
      <h2 style="margin-bottom:6px;font-size:1.4rem;">Ваня для Android</h2>
      <div class="download-meta">
        <span>📅 ${formatDate(rel.date)}</span>
        <span>📦 ${formatSize(rel.size)}</span>
      </div>
      <a href="${escapeAttr(rel.url)}" class="btn btn-primary btn-lg" style="width:100%;max-width:280px;" id="download-btn">
        Скачать APK
      </a>
      <p style="margin-top:20px;font-size:.85rem;color:var(--muted);">
        Package: <code>app.vanya</code><br>
        Android 7.0 и выше
      </p>
    `;
  }

  function renderVersionsTable(list, latestVersion) {
    const tbody = document.getElementById('versions-body');
    if (!tbody) return;
    if (!list || !list.length) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--muted);">Пока нет опубликованных версий</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(v => {
      const isLatest = v.version === latestVersion;
      return `<tr>
        <td><strong>${escapeHtml(v.version)}</strong>${isLatest ? ' <span class="badge" style="font-size:.7rem;padding:2px 8px;">актуальная</span>' : ''}</td>
        <td>${formatDate(v.date)}</td>
        <td>${formatSize(v.size)}</td>
        <td><a href="${escapeAttr(v.url)}">Скачать</a></td>
      </tr>`;
    }).join('');
  }

  async function init() {
    try {
      const latest = await fetchLatestRelease();
      renderHero(latest);
      renderDownloadCard(latest);

      // История — только если есть таблица
      if (document.getElementById('versions-body')) {
        const all = await fetchAllReleases();
        renderVersionsTable(all, latest.version);
      }

      window.VANYA_LATEST = latest;
    } catch (err) {
      console.error(err);
      const el = document.getElementById('hero-version');
      if (el) el.textContent = 'Укажите репозиторий в js/config.js';
      const card = document.getElementById('download-card');
      if (card) {
        card.innerHTML = `
          <h2 style="margin-bottom:12px;">Настройка</h2>
          <p style="color:var(--muted);margin-bottom:12px;">Откройте <code>js/config.js</code> и укажите ваш GitHub-репозиторий.</p>
          <p style="color:var(--muted);font-size:.9rem;">${escapeHtml(err.message)}</p>
        `;
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
