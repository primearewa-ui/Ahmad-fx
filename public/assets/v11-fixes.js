/* =====================================================================
   Socio v11 — FIXES
   - "new row violates row-level security…" is replaced by a clear message
     ("they blocked you", "they only accept messages from friends", "you are muted"…)
   - one story ring per person (the home feed showed the same story twice)
   - opening any story shows all of that person's stories; you can delete your own
   - "socio-app:slug" in a chat message becomes an Open app button
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio, $ = S.$;

  /* ---------- friendly errors ---------- */
  const _toast = toast;
  const WHY = {
    blocked_by: 'You can’t message @{u} — they have blocked you.',
    you_blocked: 'You blocked @{u}. Unblock them to send a message.',
    restricted: '@{u} has restricted your account, so you can’t message them.',
    nobody: '@{u} isn’t accepting messages right now.',
    friends: '@{u} only accepts messages from friends. Follow each other first.',
    banned: 'Your account is suspended — you can only watch Reels.',
    nouser: 'That person no longer exists.',
  };
  let lastExplain = 0;
  async function explainMessage() {
    if (Date.now() - lastExplain < 1500) return; lastExplain = Date.now();
    let key = ''; try { key = conversationKey(); } catch (e) { }
    if (key && !String(key).startsWith('group:')) {
      try { const { data } = await sb.rpc('message_block_reason', { uname: key }); if (data && WHY[data]) { _toast(WHY[data].replace('{u}', key)); return; } } catch (e) { }
    }
    _toast(window.__socioBanned ? WHY.banned : 'Your message couldn’t be sent — you may not be allowed to message this person.');
  }
  toast = function (m) {
    if (typeof m === 'string' && /row-level security|violates row|policy for table/i.test(m)) {
      if (/messages/i.test(m) && !/group_messages/i.test(m)) { explainMessage(); return; }
      if (/group_messages/i.test(m)) return _toast.call(this, window.__socioBanned ? WHY.banned : 'You can’t send messages in this group right now (you may be muted by the group bot or removed).');
      if (/post_comments/i.test(m)) return _toast.call(this, window.__socioBanned ? WHY.banned : 'You can’t comment on this post (comments are off, or the owner blocked or restricted you).');
      return _toast.call(this, window.__socioBanned ? WHY.banned : 'You don’t have permission to do that. You may be blocked, restricted or suspended.');
    }
    return _toast.apply(this, arguments);
  };

  /* ---------- stories ---------- */
  const norm = s => String(s || '').replace(/^@/, '').toLowerCase();
  function dedupeStories() {
    const strip = $('stories-strip'); if (!strip) return;
    const seen = new Set();
    strip.querySelectorAll('.user-story').forEach(b => { const n = b.querySelector('.story-name'); if (!n) return; seen.add(norm(n.textContent === 'Your story' ? (appData.profile || {}).username : n.textContent)); });
    strip.querySelectorAll('.net-story').forEach(b => { const n = b.querySelector('.story-name'); if (n && seen.has(norm(n.textContent))) b.remove(); });
  }
  let q1 = false; new MutationObserver(() => { if (q1) return; q1 = true; requestAnimationFrame(() => { q1 = false; dedupeStories(); chips(); }); }).observe(document.body, { childList: true, subtree: true });

  const _vs = viewStory;
  viewStory = function (name, media, caption, type, storyId) {
    try {
      const all = (appData.stories || []);
      const st = storyId != null ? all.find(s => String(s.id) === String(storyId)) : null;
      if (st && st.ownerUsername) {
        const owner = norm(st.ownerUsername), mine = owner === norm((appData.profile || {}).username);
        const list = all.filter(s => norm(s.ownerUsername) === owner && Date.now() - s.created < 172800000).sort((a, b) => a.created - b.created);
        const idx = Math.max(0, list.findIndex(s => String(s.id) === String(storyId)));
        const items = list.map(s => ({ id: s.id, url: s.media, type: s.type, caption: s.caption, created: s.created }));
        let who;
        if (mine) who = { id: S.uid(), username: owner, avatar: (appData.profile && /^https?:|^data:/.test(appData.profile.avatar || '')) ? appData.profile.avatar : st.ownerAvatar, mine: true };
        else { const p = (typeof profByName !== 'undefined' && profByName[owner]) || {}; who = { id: p.id, username: owner, avatar: st.ownerAvatar || (p.avatar_url || ''), mine: false }; }
        openStories(items, idx, who); return;
      }
    } catch (e) { console.warn('story viewer', e); }
    return _vs.apply(this, arguments);
  };

  /* ---------- Open-app buttons inside chat bubbles ---------- */
  function chips() {
    document.querySelectorAll('#dm-messages-container .msg-bubble:not([data-app])').forEach(b => {
      const m = b.textContent.match(/socio-app:([a-z0-9-]{3,30})/i); b.dataset.app = '1'; if (!m) return;
      const slug = m[1].toLowerCase();
      const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n; while ((n = walker.nextNode())) { if (n.nodeValue.includes('socio-app:')) { n.nodeValue = n.nodeValue.replace(/socio-app:[a-z0-9-]+/ig, '').trimEnd(); break; } }
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'app-chip'; btn.innerHTML = '<i class="fa-solid fa-rocket"></i> Open app'; btn.onclick = () => S.openApp && S.openApp(slug);
      b.appendChild(btn);
    });
  }
})();
