/* ============================================================
   OLR INDIA - CHAT ENGINE (Firestore real-time)
   Shared by product page (start chat), user chat page,
   and vendor chat page.
   Requires: firebase-config.js loaded first (window.db, fsX fns,
   window.signInFirebaseWithCustomToken), api.js (apiRequest).
   ============================================================ */

let chatRole = null;        // 'user' | 'vendor'
let chatMyId = null;        // numeric id
let chatMyUid = null;       // 'user_123' / 'vendor_45'
let chatUnsubMessages = null;
let chatUnsubConvo = null;
let chatUnsubListLive = null;
let chatUnsubUnread = null;
let typingTimeout = null;
let typingActive = false;
let lastTypingWriteAt = 0;
let activeConvId = null;
let activeConvExists = false;   // true once the open conversation doc exists in Firestore

// ── Wait for firebase-config.js to finish its async IIFE ────────
function waitForFirebaseReady() {
  return new Promise(resolve => {
    if (window.firebaseReady) return resolve(true);
    const iv = setInterval(() => {
      if (window.firebaseReady) { clearInterval(iv); resolve(true); }
    }, 100);
    setTimeout(() => { clearInterval(iv); resolve(!!window.firebaseReady); }, 8000);
  });
}

// ── Sign into Firebase using our backend-minted custom token ────
let chatAuthPromise = null;

async function initChatAuth(role) {
  // Already authenticated as this exact role - no work needed
  if (chatRole === role && chatMyUid) return true;

  // An auth attempt is already in-flight - wait for that one instead of
  // starting a second, racing sign-in (this was causing permission errors)
  if (chatAuthPromise) return chatAuthPromise;

  chatAuthPromise = (async () => {
    await waitForFirebaseReady();
    if (!window.firebaseReady) {
      toastError('Chat failed to load. Please refresh.');
      return false;
    }
    chatRole = role;

    const res = await apiRequest(`/auth/${role}/firebase-token`, 'POST');
    if (!res.success) {
      if (res.httpStatus === 401) {
        toastError('Your session has expired. Please log in again.');
        clearSessionAccount(role);
        sessionStorage.setItem('olr_return_after_login', window.location.href);
        setTimeout(() => {
          window.location.href = role === 'vendor' ? '/vendor/login' : '/user/login';
        }, 1200);
      } else {
        toastError(res.message || 'Could not connect to chat.');
      }
      return false;
    }
    chatMyUid = res.uid;
    chatMyId = parseInt(res.uid.split('_')[1]);

    const ok = await window.signInFirebaseWithCustomToken(res.firebase_token);
    if (!ok) {
      toastError('Could not connect to chat. Please refresh.');
      return false;
    }
    for (let i = 0; i < 20; i++) {
      if (window.getFirebaseCurrentUser()?.uid === res.uid) break;
      await new Promise(r => setTimeout(r, 50));
    }

    return true;
  })();

  const result = await chatAuthPromise;
  chatAuthPromise = null;
  return result;
}

// ── Conversation list (real-time) ────────────────────────────────
function listenToMyConversations(onUpdate) {
  if (chatUnsubListLive) chatUnsubListLive();

  const field = chatRole === 'user' ? 'user_uid' : 'vendor_uid';
  const convRef = window.fsCollection(window.db, 'conversations');
  const q = window.fsQuery(convRef, window.fsWhere(field, '==', chatMyUid), window.fsOrderBy('last_message_at', 'desc'));

  chatUnsubListLive = window.fsOnSnapshot(q, snap => {
    const list = [];
    snap.forEach(doc => list.push({ id: doc.id, ...doc.data() }));
    onUpdate(list);
  }, error => {
    console.warn('Chat list listener error:', error.message);
  });
}

// ── Conversation ID (deterministic - same thread on reopen) ─────
function buildConvId(userId, vendorId) {
  return `u${userId}_v${vendorId}`;
}

// ── Pending meta for brand-new conversations ─────────────────────
// A conversation doc is only created when the first message is sent.
// Until then we keep its details in memory AND in sessionStorage, so
// they survive the redirect from the product page to /user/chat.
function loadPendingConvMeta(convId) {
  window._pendingConvMeta = window._pendingConvMeta || {};
  if (!window._pendingConvMeta[convId]) {
    try {
      const raw = sessionStorage.getItem('olr_pending_conv_' + convId);
      if (raw) window._pendingConvMeta[convId] = JSON.parse(raw);
    } catch (_) {}
  }
  return window._pendingConvMeta[convId] || null;
}

// ── Get or create conversation ───────────────────────────────────
async function getOrCreateConversation({ userId, vendorId, productId, userName, userPhoto, vendorName, vendorPhoto, productName }) {
  const convId = buildConvId(userId, vendorId);
  const ref = window.fsDoc(window.db, 'conversations', convId);
  const snap = await window.fsGetDoc(ref).catch(() => null);

  if (snap && snap.exists()) {
    const updates = { current_product_id: productId, current_product_name: productName || '' };
    if (chatRole === 'user') {
      updates.user_name = userName || '';
      updates.user_photo = userPhoto || null;
    } else {
      updates.vendor_name = vendorName || '';
      updates.vendor_photo = vendorPhoto || null;
    }
    await window.fsUpdateDoc(ref, updates);
  }

  // Store meta for when the first message is sent
  const meta = { userId, vendorId, productId, userName, userPhoto, vendorName, vendorPhoto, productName };
  window._pendingConvMeta = window._pendingConvMeta || {};
  window._pendingConvMeta[convId] = meta;
  try {
    sessionStorage.setItem('olr_pending_conv_' + convId, JSON.stringify(meta));
  } catch (_) {}

  return convId;
}

async function refreshMyIdentityInConversations(name, photo) {
  const convos = await getMyConversations();
  const field = chatRole === 'user'
    ? { user_name: name || '', user_photo: photo || null }
    : { vendor_name: name || '', vendor_photo: photo || null };
  await Promise.all(convos.map(c => {
    const ref = window.fsDoc(window.db, 'conversations', c.id);
    return window.fsUpdateDoc(ref, field);
  }));
}

// Ensures Firestore auth is ready, then pushes updated name/photo to all
// conversations this person is part of. Safe to call even if chat was
// never opened this session - it silently authenticates first.
async function pushIdentityUpdate(role, name, photo) {
  try {
    if (!chatRole || !chatMyUid) {
      const ok = await initChatAuth(role);
      if (!ok) {
        await new Promise(r => setTimeout(r, 1000));
        const retryOk = await initChatAuth(role);
        if (!retryOk) {
          console.error('pushIdentityUpdate: chat auth failed after retry, aborting.');
          return false;
        }
      }
    }
    await refreshMyIdentityInConversations(name, photo);
    return true;
  } catch (e) {
    console.error('Identity push failed:', e);
    return false;
  }
}

// ── Send a message (returns true on success, false on failure) ───
async function sendChatMessage(convId, text) {
  text = (text || '').trim();
  if (!text) return false;

  const convRef = window.fsDoc(window.db, 'conversations', convId);
  let convSnap = await window.fsGetDoc(convRef);

  // Create conversation only on first message
  if (!convSnap.exists()) {
    const meta = loadPendingConvMeta(convId);
    if (!meta || !meta.userId || !meta.vendorId) {
      console.error('Missing conversation details, cannot create conversation:', convId);
      toastError('Could not start this chat. Please go back to the product and try again.');
      return false;
    }
    await window.fsSetDoc(convRef, {
      user_id: meta.userId,
      vendor_id: meta.vendorId,
      user_uid: `user_${meta.userId}`,
      vendor_uid: `vendor_${meta.vendorId}`,
      user_name: meta.userName || '',
      user_photo: meta.userPhoto || null,
      vendor_name: meta.vendorName || '',
      vendor_photo: meta.vendorPhoto || null,
      current_product_id: meta.productId || null,
      current_product_name: meta.productName || '',
      last_message: '',
      last_message_at: window.fsServerTimestamp(),
      last_sender_role: null,
      unread_count_user: 0,
      unread_count_vendor: 0,
      user_typing: false,
      vendor_typing: false,
    });
    try { sessionStorage.removeItem('olr_pending_conv_' + convId); } catch (_) {}
    convSnap = await window.fsGetDoc(convRef);
  }

  const convData = convSnap.data();
  const messagesRef = window.fsCollection(window.db, 'conversations', convId, 'messages');
  await window.fsAddDoc(messagesRef, {
    sender_role: chatRole,
    sender_uid: chatMyUid,
    text,
    created_at: window.fsServerTimestamp(),
    status: 'sent',
    product_id: convData.current_product_id || null,
    product_name: convData.current_product_name || '',
  });

  const otherUnreadField = chatRole === 'user' ? 'unread_count_vendor' : 'unread_count_user';
  const currentUnread = convData[otherUnreadField] || 0;

  // Sending a message ends "typing"
  clearTimeout(typingTimeout);
  typingTimeout = null;
  typingActive = false;

  await window.fsUpdateDoc(convRef, {
    last_message: text,
    last_message_at: window.fsServerTimestamp(),
    last_sender_role: chatRole,
    [otherUnreadField]: currentUnread + 1,
    [`${chatRole}_typing`]: false,
  });

  try {
    await apiRequest(`/auth/${chatRole}/chat/notify`, 'POST', {
      conv_id: convId,
      text,
      sender_role: chatRole,
    });
  } catch (_) {}

  return true;
}

// ── Listen to messages in a conversation (real-time) ─────────────
function listenToMessages(convId, onUpdate) {
  if (chatUnsubMessages) chatUnsubMessages();

  const messagesRef = window.fsCollection(window.db, 'conversations', convId, 'messages');
  const q = window.fsQuery(messagesRef, window.fsOrderBy('created_at', 'asc'));

  chatUnsubMessages = window.fsOnSnapshot(q, snapshot => {
    const messages = [];
    snapshot.forEach(doc => messages.push({ id: doc.id, ...doc.data() }));
    onUpdate(messages);
  }, error => {
    console.warn('Chat listener error (likely auth transition):', error.message);
  });
}

// ── Listen to the conversation doc (typing indicator, unread) ────
function listenToConversation(convId, onUpdate) {
  if (chatUnsubConvo) chatUnsubConvo();

  const convRef = window.fsDoc(window.db, 'conversations', convId);
  let seenExisting = false;
  activeConvExists = false;

  chatUnsubConvo = window.fsOnSnapshot(convRef, snap => {
    if (!snap.exists()) {
      // Deleted after we had already seen it -> go back to the list
      if (seenExisting) {
        activeConvExists = false;
        backToChatList();
        return;
      }
      // Brand-new conversation (doc is created on the first message):
      // render the header from the pending meta and wait.
      const meta = loadPendingConvMeta(convId);
      if (meta) {
        onUpdate({
          user_name: meta.userName,
          user_photo: meta.userPhoto,
          vendor_name: meta.vendorName,
          vendor_photo: meta.vendorPhoto,
          current_product_name: meta.productName,
        });
      }
      return;
    }
    seenExisting = true;
    activeConvExists = true;
    onUpdate(snap.data());
  }, error => {
    console.warn('Chat listener error (likely auth transition):', error.message);
  });
}

// ── Mark messages from the other party as seen ────────────────────
async function markMessagesSeen(convId, messages) {
  const otherRole = chatRole === 'user' ? 'vendor' : 'user';
  const unseen = messages.filter(m => m.sender_role === otherRole && m.status !== 'seen');
  if (!unseen.length) return; // nothing to do - no Firestore reads/writes spent

  const convRef = window.fsDoc(window.db, 'conversations', convId);
  const convSnap = await window.fsGetDoc(convRef);
  if (!convSnap.exists()) return;

  await Promise.all(unseen.map(m => {
    const msgRef = window.fsDoc(window.db, 'conversations', convId, 'messages', m.id);
    return window.fsUpdateDoc(msgRef, { status: 'seen' });
  }));

  const myUnreadField = chatRole === 'user' ? 'unread_count_user' : 'unread_count_vendor';
  await window.fsUpdateDoc(convRef, { [myUnreadField]: 0 });
}

// ── Typing indicator (no reads; at most one write per 3s) ─────────
function notifyTyping(convId) {
  if (!activeConvExists) return; // don't create the doc just for typing
  const convRef = window.fsDoc(window.db, 'conversations', convId);
  const now = Date.now();

  if (now - lastTypingWriteAt > 3000) {
    lastTypingWriteAt = now;
    typingActive = true;
    window.fsUpdateDoc(convRef, { [`${chatRole}_typing`]: true }).catch(() => {});
  }

  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {
    typingActive = false;
    window.fsUpdateDoc(convRef, { [`${chatRole}_typing`]: false }).catch(() => {});
  }, 3000);
}

// ── Get all conversations for the current user/vendor ─────────────
async function getMyConversations() {
  const field = chatRole === 'user' ? 'user_uid' : 'vendor_uid';
  const convRef = window.fsCollection(window.db, 'conversations');
  const q = window.fsQuery(convRef, window.fsWhere(field, '==', chatMyUid), window.fsOrderBy('last_message_at', 'desc'));
  const snap = await window.fsGetDocs(q);
  const list = [];
  snap.forEach(doc => list.push({ id: doc.id, ...doc.data() }));
  return list;
}

// ── Cleanup listeners when leaving the chat screen ─────────────────
// NOTE: does NOT stop the nav unread-badge listener - that one should
// keep running for the whole page life.
function stopChatListeners() {
  // If we leave mid-typing, clear the "typing…" flag so it doesn't stick
  if (typingActive && activeConvId && activeConvExists && chatRole) {
    const convRef = window.fsDoc(window.db, 'conversations', activeConvId);
    window.fsUpdateDoc(convRef, { [`${chatRole}_typing`]: false }).catch(() => {});
  }
  typingActive = false;

  if (chatUnsubMessages) { chatUnsubMessages(); chatUnsubMessages = null; }
  if (chatUnsubConvo) { chatUnsubConvo(); chatUnsubConvo = null; }
  if (chatUnsubListLive) { chatUnsubListLive(); chatUnsubListLive = null; }
  if (typingTimeout) { clearTimeout(typingTimeout); typingTimeout = null; }
  activeConvId = null;
  activeConvExists = false;
}

// ── Live unread badge (nav tab) ─────────────────────────────────
function listenToUnreadBadge() {
  const field = chatRole === 'user' ? 'user_uid' : 'vendor_uid';
  const unreadField = chatRole === 'user' ? 'unread_count_user' : 'unread_count_vendor';
  const convRef = window.fsCollection(window.db, 'conversations');
  const q = window.fsQuery(convRef, window.fsWhere(field, '==', chatMyUid));

  if (chatUnsubUnread) chatUnsubUnread();
  chatUnsubUnread = window.fsOnSnapshot(q, snap => {
    let total = 0;
    snap.forEach(doc => { if ((doc.data()[unreadField] || 0) > 0) total += 1; });
    updateChatBadge(total);
  }, error => {
    console.warn('Chat listener error (likely auth transition):', error.message);
  });
}

function updateChatBadge(count) {
  ['chatUnreadCount', 'chatUnreadCountMobile'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.display = count > 0 ? 'inline' : 'none';
    el.textContent = count;
  });
}