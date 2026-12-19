(function () {
  const OWNER = 'yyzqq016gmai';
  const REPO = 'game-progress-monitor';
  const BRANCH = 'main';
  const MAX_REPO_FILE_BYTES = 100 * 1024 * 1024;
  const STORAGE_KEY = 'gpm_enc_pat_v1';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = (s) => { if (!s) return ''; const d = new Date(s); return isNaN(d) ? String(s) : d.toLocaleString('zh-CN', { hour12: false }); };
  const fmtBytes = (n) => {
    if (n == null || isNaN(n)) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  };
  const encodePathSegments = (p) => String(p).split('/').map((seg) => encodeURIComponent(seg)).join('/');

  const isLocalHost = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  let unlockedPat = '';
  let currentData = null;

  /* 顶部时钟、目录、回到顶部 */
  function tickClock() {
    const t = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    if ($('#localTime')) $('#localTime').textContent = t;
    if ($('#omTime')) $('#omTime').textContent = t;
  }
  tickClock();
  setInterval(tickClock, 1000);

  const menu = $('#overlayMenu');
  if ($('#menuBtn') && menu) {
    $('#menuBtn').addEventListener('click', () => { menu.classList.add('open'); menu.setAttribute('aria-hidden', 'false'); });
    $('#menuClose').addEventListener('click', () => { menu.classList.remove('open'); menu.setAttribute('aria-hidden', 'true'); });
    menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => { menu.classList.remove('open'); menu.setAttribute('aria-hidden', 'true'); }));
  }
  if ($('#toTop')) {
    $('#toTop').addEventListener('click', () => window.scrollTo(0, 0));
  }
  window.addEventListener('scroll', () => {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    const pct = h > 0 ? Math.min(100, Math.max(0, (window.scrollY / h) * 100)) : 0;
    if ($('#progress')) $('#progress').style.width = pct + '%';
    if ($('#toTop')) $('#toTop').classList.toggle('show', window.scrollY > 400);
  }, { passive: true });

  /* 即时弹窗 #systemPanel */
  const sysPanel = $('#systemPanel');
  const sysPanelTitle = $('#sysPanelTitle');
  const sysPanelPath = $('#sysPanelPath');
  const sysPanelBody = $('#sysPanelBody');

  function closeSystemPanel() {
    if (!sysPanel) return;
    sysPanel.hidden = true;
    document.body.style.overflow = '';
  }

  function openSystemPanel(sys) {
    if (!sysPanel || !sys) return;
    sysPanelTitle.textContent = sys.name + '系统 · 5 AI × 5 字段';
    sysPanelPath.textContent = sys.path;

    const overviewHtml = (sys.overview || []).map((f) =>
      '<div class="sys-overview-box"><strong>' + esc(f.name) + '</strong><pre>' + esc((f.text || '').trim() || '待填写。') + '</pre></div>'
    ).join('');

    const aiCardsHtml = (sys.aiOutputs || []).map((aiObj) => {
      const filled = (aiObj.fields || []).filter((f) => !f.placeholder).length;
      const fieldsHtml = (aiObj.fields || []).map((f) => {
        const fieldName = f.field || f.name.replace(/\.md$/i, '');
        return '<div class="sys-field-row">' +
          '<div class="sys-field-head"><strong>' + esc(fieldName) + '</strong>' +
          '<button type="button" class="sys-edit-btn" data-edit-sys="' + esc(sys.name) + '" data-edit-ai="' + esc(aiObj.ai) + '" data-edit-field="' + esc(fieldName) + '">编辑此项</button></div>' +
          '<pre>' + esc((f.text || '').trim() || '待填写。') + '</pre>' +
          '</div>';
      }).join('');
      return '<div class="sys-ai-card"><h4><span>' + esc(aiObj.ai) + '</span><span class="kb-tag">' + filled + '/' + (aiObj.fields || []).length + ' 已填</span></h4>' + fieldsHtml + '</div>';
    }).join('');

    const proposalsHtml = (sys.proposals || []).length
      ? '<div class="sys-overview-box"><strong>建议与修改提案</strong>' +
        sys.proposals.map((p) => '<div class="sys-field-row"><div class="sys-field-head"><strong>' + esc(p.name) + '</strong><span class="kb-tag">' + esc(fmtTime(p.mtime)) + '</span></div><pre>' + esc((p.text || '').trim() || '待填写。') + '</pre></div>').join('') +
        '</div>'
      : '';

    sysPanelBody.innerHTML = overviewHtml + '<div class="sys-ai-grid">' + aiCardsHtml + '</div>' + proposalsHtml;
    sysPanelBody.querySelectorAll('.sys-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = btn.getAttribute('data-edit-sys');
        const a = btn.getAttribute('data-edit-ai');
        const fld = btn.getAttribute('data-edit-field');
        closeSystemPanel();
        prefillMarkdownEditor('system', s, a, fld);
      });
    });

    sysPanel.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  if ($('#sysPanelClose')) $('#sysPanelClose').addEventListener('click', closeSystemPanel);
  if ($('#sysPanelBackdrop')) $('#sysPanelBackdrop').addEventListener('click', closeSystemPanel);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sysPanel && !sysPanel.hidden) closeSystemPanel(); });

  /* 渲染主数据 */
  function renderError(msg) {
    const el = $('#loadError');
    if (el) { el.hidden = false; el.className = 'gm-note err'; el.textContent = msg; }
    if ($('#stageFacts')) $('#stageFacts').textContent = '索引读取失败';
  }

  function render(data) {
    currentData = data;
    const systems = data.systems || [];
    const overview = data.progressOverview || [];
    const downloads = data.downloads || [];

    const totalSlots = systems.reduce((m, s) => m + (s.aiOutputs || []).reduce((a, o) => a + (o.fields || []).length, 0), 0);
    const filledSlots = systems.reduce((m, s) => m + (s.aiOutputs || []).reduce((a, o) => a + (o.fields || []).filter((f) => !f.placeholder).length, 0), 0);

    if ($('#stageFacts')) $('#stageFacts').textContent = systems.length + ' 大系统 · ' + filledSlots + '/' + totalSlots + ' 槽位已填 · ' + downloads.length + ' 个下载文件';
    if ($('#heroGen')) $('#heroGen').textContent = fmtTime(data.generatedAt) || '—';
    if ($('#heroFact')) $('#heroFact').textContent = '支持 5 系统 × 5 AI × 5 字段实时协作；当前下载区收录 ' + downloads.length + ' 个文件。';
    if ($('#omFact')) $('#omFact').textContent = '总工程：' + systems.length + ' 系统 · 索引：' + (fmtTime(data.generatedAt) || '—');
    if ($('#footMeta')) $('#footMeta').textContent = '索引生成时间：' + (fmtTime(data.generatedAt) || '—') + ' · 共 ' + systems.length + ' 个系统，' + downloads.length + ' 个下载文件。';

    /* 5 系统按钮卡片（点击即时弹出 #systemPanel） */
    if ($('#sysSummary')) {
      $('#sysSummary').innerHTML = systems.map((s, i) => {
        const total = (s.aiOutputs || []).reduce((a, o) => a + (o.fields || []).length, 0);
        const real = (s.aiOutputs || []).reduce((a, o) => a + (o.fields || []).filter((f) => !f.placeholder).length, 0);
        return '<button type="button" class="kb-sum" data-sys-idx="' + i + '">' +
          '<b>0' + (i + 1) + ' ' + esc(s.name) + '</b>' +
          '<span>' + real + '/' + total + ' 项已填 · 5 位 AI</span>' +
          '<span class="kb-sum-hint">点击即时查看详情 →</span>' +
          '</button>';
      }).join('');
      $$('#sysSummary .kb-sum').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.getAttribute('data-sys-idx'));
          openSystemPanel(systems[idx]);
        });
      });
    }

    /* 总工程根文档 */
    if ($('#rootDocs')) {
      $('#rootDocs').innerHTML = (data.rootFiles || []).map((f) =>
        '<details class="kb-doc-card"><summary>' + esc(f.name) + '</summary><pre>' + esc((f.text || '').trim()) + '</pre></details>'
      ).join('');
    }

    /* 进度总览 */
    if ($('#overviewGrid')) {
      $('#overviewGrid').innerHTML = overview.map((o) => {
        const filled = (o.fields || []).filter((f) => !f.placeholder).length;
        const items = (o.fields || []).map((f) => {
          const fn = f.field || f.name.replace(/\.md$/i, '');
          return '<div class="kb-ov-item"><strong>' + esc(fn) + '</strong><pre>' + esc((f.text || '').trim() || '待填写。') + '</pre></div>';
        }).join('');
        return '<div class="kb-ov-card"><h3><span>' + esc(o.ai) + '</span><span class="kb-tag">' + filled + '/' + (o.fields || []).length + '</span></h3>' + items + '</div>';
      }).join('');
    }

    /* 文件下载区 */
    if ($('#downloadList')) {
      if (!downloads.length) {
        $('#downloadList').innerHTML = '<div class="dl-empty">当前 <code>downloads/</code> 目录暂无可下载文件。请在下方的「上传 / 写入 → 上传文件到下载区」上传 ≤ 100 MB 文件；大于 100 MB（最大 2 GB）的大文件请上传至 GitHub Releases。</div>';
      } else {
        $('#downloadList').innerHTML = downloads.map((f) => {
          const relUrl = './downloads/' + encodePathSegments(f.name);
          const rawUrl = 'https://raw.githubusercontent.com/' + OWNER + '/' + REPO + '/' + BRANCH + '/downloads/' + encodePathSegments(f.name);
          return '<div class="dl-row">' +
            '<div class="dl-info"><b>' + esc(f.name) + '</b><span>' + esc(fmtBytes(f.size)) + ' · 更新于 ' + esc(fmtTime(f.mtime)) + '</span></div>' +
            '<div class="dl-actions">' +
            '<a class="dl-primary" href="' + relUrl + '" download>直链下载（Pages）</a>' +
            '<a href="' + rawUrl + '" target="_blank" rel="noopener">Raw 直链（AI 可直接拉取）</a>' +
            '</div></div>';
        }).join('');
      }
    }
  }

  /* ==================== Web Crypto: 本地上传密码加密/解密 PAT ==================== */
  function bytesToB64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function deriveAesKey(passphrase, salt) {
    const enc = new TextEncoder();
    const keyMat = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMat,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }
  async function encryptPat(pat, passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(passphrase, salt);
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(pat));
    return JSON.stringify({ s: bytesToB64(salt), i: bytesToB64(iv), c: bytesToB64(new Uint8Array(cipher)) });
  }
  async function decryptPat(blobStr, passphrase) {
    const obj = JSON.parse(blobStr);
    const key = await deriveAesKey(passphrase, b64ToBytes(obj.s));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(obj.i) }, key, b64ToBytes(obj.c));
    return new TextDecoder().decode(plain);
  }

  function setStatus(html, kind) {
    const el = $('#wpStatus');
    if (!el) return;
    el.hidden = false;
    el.className = 'wp-status' + (kind ? ' ' + kind : '');
    el.innerHTML = html;
  }
  function updateAuthStatus() {
    const el = $('#authStatus');
    if (!el) return;
    const hasSaved = !!localStorage.getItem(STORAGE_KEY);
    if (unlockedPat) {
      el.textContent = '已解锁（可上传）';
      el.className = 'wp-auth-status ok';
    } else if (hasSaved) {
      el.textContent = '已加密保存 PAT，请输入上传密码解锁';
      el.className = 'wp-auth-status';
    } else {
      el.textContent = '未保存 PAT（可直接粘贴或设置上传密码保存）';
      el.className = 'wp-auth-status';
    }
  }
  updateAuthStatus();

  if (isLocalHost && $('#wpLocalToggleWrap')) {
    $('#wpLocalToggleWrap').hidden = false;
    $('#useLocalApi').checked = true;
    $('#wpEnvBadge').textContent = '模式：本机 127.0.0.1（可切换 GitHub API）';
    $('#useLocalApi').addEventListener('change', () => {
      $('#wpEnvBadge').textContent = $('#useLocalApi').checked ? '模式：本机 127.0.0.1 写入接口' : '模式：GitHub API 直传';
    });
  }

  if ($('#saveEncryptedBtn')) {
    $('#saveEncryptedBtn').addEventListener('click', async () => {
      const pat = ($('#ghTokenInput').value || '').trim();
      const pass = ($('#wpPassInput').value || '').trim();
      if (!pat) { setStatus('请先输入 GitHub Fine-grained PAT。', 'err'); return; }
      if (!pass) { setStatus('请设置一个本地上传密码再保存。', 'err'); return; }
      try {
        const encBlob = await encryptPat(pat, pass);
        localStorage.setItem(STORAGE_KEY, encBlob);
        unlockedPat = pat;
        $('#ghTokenInput').value = '';
        updateAuthStatus();
        setStatus('PAT 已使用上传密码加密保存在本机浏览器，并已自动解锁。后续只需输入上传密码点击「仅用上传密码解锁」即可上传。', 'ok');
      } catch (e) {
        setStatus('加密保存失败（请确认在 HTTPS 或 localhost 环境下打开）：' + esc(e.message || e), 'err');
      }
    });
  }

  if ($('#unlockPatBtn')) {
    $('#unlockPatBtn').addEventListener('click', async () => {
      const saved = localStorage.getItem(STORAGE_KEY);
      const pass = ($('#wpPassInput').value || '').trim();
      if (!saved) { setStatus('本机尚未保存加密 PAT，请先输入 PAT 并点击「用上传密码加密保存 PAT」。', 'err'); return; }
      if (!pass) { setStatus('请输入上传密码。', 'err'); return; }
      try {
        unlockedPat = await decryptPat(saved, pass);
        updateAuthStatus();
        setStatus('上传密码验证通过，PAT 已解锁，可以提交文档或上传文件。', 'ok');
      } catch (e) {
        setStatus('上传密码不正确，解锁失败。', 'err');
      }
    });
  }

  if ($('#clearPatBtn')) {
    $('#clearPatBtn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      unlockedPat = '';
      $('#ghTokenInput').value = '';
      $('#wpPassInput').value = '';
      updateAuthStatus();
      setStatus('已清除本机保存的加密凭据。', 'ok');
    });
  }

  async function resolveToken() {
    const typed = ($('#ghTokenInput').value || '').trim();
    if (typed) return typed;
    if (unlockedPat) return unlockedPat;
    const saved = localStorage.getItem(STORAGE_KEY);
    const pass = ($('#wpPassInput').value || '').trim();
    if (saved && pass) {
      unlockedPat = await decryptPat(saved, pass);
      updateAuthStatus();
      return unlockedPat;
    }
    throw new Error('请先输入 GitHub Fine-grained PAT，或输入上传密码解锁已保存的 PAT。');
  }

  /* Tab 切换 */
  function switchTab(tab) {
    $$('.wp-tab').forEach((b) => {
      const active = b.getAttribute('data-tab') === tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if ($('#mdUploadForm')) $('#mdUploadForm').hidden = tab !== 'md';
    if ($('#fileUploadForm')) $('#fileUploadForm').hidden = tab !== 'file';
  }
  $$('.wp-tab').forEach((b) => b.addEventListener('click', () => switchTab(b.getAttribute('data-tab'))));
  if ($('#jumpUploadFileBtn')) {
    $('#jumpUploadFileBtn').addEventListener('click', () => switchTab('file'));
  }

  /* Markdown 路径联动 */
  const SYS_FIELDS = ['制作进度', '后续制作方向', '负责的制作内容', '使用的技能', '待做项'];
  const OV_FIELDS = ['制作进度', '后续制作方向', '负责的制作内容', '使用的技能'];

  function updateMdTargetPreview() {
    const scope = $('#mdScope').value;
    const sys = $('#mdSystem').value;
    const ai = $('#mdAi').value;
    const field = $('#mdField').value;
    const p = scope === 'overview'
      ? '总工程/进度总览/' + ai + '/' + field + '.md'
      : '总工程/' + sys + '/AI产出/' + ai + '/' + field + '.md';
    if ($('#mdTargetPreview')) $('#mdTargetPreview').textContent = '目标文件：' + p;
    return p;
  }

  function syncFieldOptions() {
    const scope = $('#mdScope').value;
    $('#mdSystemWrap').hidden = scope === 'overview';
    const fields = scope === 'overview' ? OV_FIELDS : SYS_FIELDS;
    const cur = $('#mdField').value;
    $('#mdField').innerHTML = fields.map((f) => '<option value="' + esc(f) + '">' + esc(f) + '</option>').join('');
    if (fields.includes(cur)) $('#mdField').value = cur;
    updateMdTargetPreview();
  }
  if ($('#mdScope')) {
    $('#mdScope').addEventListener('change', syncFieldOptions);
    $('#mdSystem').addEventListener('change', updateMdTargetPreview);
    $('#mdAi').addEventListener('change', updateMdTargetPreview);
    $('#mdField').addEventListener('change', updateMdTargetPreview);
    syncFieldOptions();
  }

  function prefillMarkdownEditor(scope, sys, ai, field) {
    switchTab('md');
    $('#mdScope').value = scope;
    syncFieldOptions();
    if (sys) $('#mdSystem').value = sys;
    if (ai) $('#mdAi').value = ai;
    if (field) $('#mdField').value = field;
    updateMdTargetPreview();
    if (currentData && scope === 'system') {
      const sObj = (currentData.systems || []).find((x) => x.name === sys);
      const aObj = sObj && (sObj.aiOutputs || []).find((x) => x.ai === ai);
      const fObj = aObj && (aObj.fields || []).find((x) => (x.field || x.name.replace(/\.md$/i, '')) === field);
      if (fObj && fObj.text) $('#mdContent').value = fObj.text;
    }
    const wp = $('#writePanel');
    if (wp) wp.scrollIntoView();
  }

  /* GitHub Contents API PUT */
  async function commitToGitHub(repoPath, base64Content, commitMsg, token) {
    const apiUrl = 'https://api.github.com/repos/' + OWNER + '/' + REPO + '/contents/' + encodePathSegments(repoPath);
    const headers = {
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    let sha = undefined;
    const getRes = await fetch(apiUrl + '?ref=' + encodeURIComponent(BRANCH), { headers });
    if (getRes.ok) {
      const existing = await getRes.json();
      if (existing && existing.sha) sha = existing.sha;
    } else if (getRes.status !== 404) {
      const errTxt = await getRes.text();
      throw new Error('读取目标文件状态失败（HTTP ' + getRes.status + '）：' + errTxt.slice(0, 200));
    }

    const body = { message: commitMsg, content: base64Content, branch: BRANCH };
    if (sha) body.sha = sha;

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
      body: JSON.stringify(body),
    });
    const out = await putRes.json().catch(() => ({}));
    if (!putRes.ok) {
      throw new Error('提交失败（HTTP ' + putRes.status + '）：' + (out.message || '请检查 PAT 是否具备本仓库 Contents 读写权限'));
    }
    return out;
  }

  /* 表单 1：提交 Markdown */
  if ($('#mdUploadForm')) {
    $('#mdUploadForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const targetPath = updateMdTargetPreview();
      const content = $('#mdContent').value;
      if (!content.trim()) { setStatus('请输入 Markdown 内容后再提交。', 'err'); return; }

      if (isLocalHost && $('#useLocalApi') && $('#useLocalApi').checked) {
        try {
          setStatus('正在提交到本机写入接口 (/api/write)…', '');
          const r = await fetch('/api/write', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              scope: $('#mdScope').value,
              system: $('#mdSystem').value,
              ai: $('#mdAi').value,
              field: $('#mdField').value,
              path: targetPath,
              content,
            }),
          });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          setStatus('已通过本机写入接口保存至 <code>' + esc(targetPath) + '</code>，刷新页面即可看到最新内容。', 'ok');
        } catch (err) {
          setStatus('本机写入失败：' + esc(err.message || err), 'err');
        }
        return;
      }

      try {
        const token = await resolveToken();
        const msg = ($('#mdCommitMsg').value || '').trim() || ('Update ' + targetPath);
        $('#mdSubmitBtn').disabled = true;
        setStatus('正在提交 <code>' + esc(targetPath) + '</code> 到 GitHub…', '');
        const b64 = bytesToB64(new TextEncoder().encode(content.endsWith('\n') ? content : content + '\n'));
        const res = await commitToGitHub(targetPath, b64, msg, token);
        const commitUrl = res.commit && res.commit.html_url ? res.commit.html_url : ('https://github.com/' + OWNER + '/' + REPO + '/commits/' + BRANCH);
        setStatus('提交成功！查看提交：<a href="' + esc(commitUrl) + '" target="_blank" rel="noopener">' + esc(targetPath) + '</a>。GitHub Actions 将在约 1 分钟内自动重建索引并刷新页面。', 'ok');
      } catch (err) {
        setStatus(esc(err.message || err), 'err');
      } finally {
        $('#mdSubmitBtn').disabled = false;
      }
    });
  }

  /* 表单 2：上传文件到 downloads/ */
  if ($('#dlFileInput')) {
    $('#dlFileInput').addEventListener('change', () => {
      const f = $('#dlFileInput').files && $('#dlFileInput').files[0];
      const tooBig = !!(f && f.size > MAX_REPO_FILE_BYTES);
      $('#fileSizeWarn').hidden = !tooBig;
      $('#fileSubmitBtn').disabled = tooBig;
    });
  }

  if ($('#fileUploadForm')) {
    $('#fileUploadForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = $('#dlFileInput').files && $('#dlFileInput').files[0];
      if (!f) { setStatus('请先选择要上传的文件。', 'err'); return; }
      if (f.size > MAX_REPO_FILE_BYTES) {
        $('#fileSizeWarn').hidden = false;
        setStatus('文件超过 100 MB，请使用 GitHub Releases 上传（最大 2 GB）。', 'err');
        return;
      }

      const customName = ($('#dlCustomName').value || '').trim().replace(/^\/+/, '').replace(/\.\./g, '');
      const fileName = customName || f.name;
      const repoPath = 'downloads/' + fileName;

      try {
        const token = await resolveToken();
        $('#fileSubmitBtn').disabled = true;
        setStatus('正在编码并上传 <code>' + esc(repoPath) + '</code>（' + esc(fmtBytes(f.size)) + '）…', '');

        const b64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const s = String(reader.result || '');
            const idx = s.indexOf(',');
            resolve(idx >= 0 ? s.slice(idx + 1) : s);
          };
          reader.onerror = () => reject(new Error('读取本地文件失败'));
          reader.readAsDataURL(f);
        });

        const res = await commitToGitHub(repoPath, b64, 'Upload download file: ' + fileName, token);
        const commitUrl = res.commit && res.commit.html_url ? res.commit.html_url : ('https://github.com/' + OWNER + '/' + REPO + '/commits/' + BRANCH);
        const rawUrl = 'https://raw.githubusercontent.com/' + OWNER + '/' + REPO + '/' + BRANCH + '/' + encodePathSegments(repoPath);
        setStatus(
          '上传成功！查看提交：<a href="' + esc(commitUrl) + '" target="_blank" rel="noopener">' + esc(repoPath) + '</a><br>' +
          'Raw 直链（立即可下）：<a href="' + esc(rawUrl) + '" target="_blank" rel="noopener">' + esc(rawUrl) + '</a><br>' +
          'GitHub Actions 将在约 1 分钟内自动刷新本页「文件下载」列表。',
          'ok'
        );
      } catch (err) {
        setStatus(esc(err.message || err), 'err');
      } finally {
        $('#fileSubmitBtn').disabled = false;
      }
    });
  }

  /* 加载最新索引数据 */
  window.GPM_TREE = undefined;
  const sc = document.createElement('script');
  sc.src = 'data/index_data.js?t=' + Date.now();
  sc.onload = () => {
    if (window.GPM_TREE) render(window.GPM_TREE);
    else renderError('data/index_data.js 已加载但没有数据。');
  };
  sc.onerror = () => renderError('无法读取 data/index_data.js，请运行 tools/build_index.py 重新生成索引。');
  document.head.appendChild(sc);
})();
