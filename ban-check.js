// ==================================================
// フレンドチャット共通BAN・メンテナンスチェック
// 管理者パネル以外の全HTMLから読み込む
// ==================================================

const FRIEND_CHAT_SUPABASE_URL =
  "https://yxonmqdyekwenyzekjwj.supabase.co";
const FRIEND_CHAT_SUPABASE_KEY =
  "sb_publishable_IuQ6r_4vbGC9PP7cWJ9YRQ_Ai7tAfTJ";

const friendChatSupabase = window.supabase.createClient(
  FRIEND_CHAT_SUPABASE_URL,
  FRIEND_CHAT_SUPABASE_KEY
);

let friendChatBanChecked = false;
let friendChatBanResult = false;
let friendChatBanCheckPromise = null;
let friendChatMaintenanceChecked = false;
let friendChatMaintenanceBlocked = false;
let friendChatBlockType = "";

const friendChatInertStates = new WeakMap();


// =========================
// 画面ロック
// =========================

function friendChatSetPageLocked(locked) {
  if (!document.body) return;

  Array.from(document.body.children).forEach((el) => {
    if (el.id === "friend-chat-access-overlay") return;

    if (locked) {
      if (!friendChatInertStates.has(el)) {
        friendChatInertStates.set(el, {
          inert: el.inert,
          ariaHidden: el.getAttribute("aria-hidden")
        });
      }
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
    } else {
      const old = friendChatInertStates.get(el);
      if (!old) return;
      el.inert = old.inert;
      if (old.ariaHidden === null) el.removeAttribute("aria-hidden");
      else el.setAttribute("aria-hidden", old.ariaHidden);
      friendChatInertStates.delete(el);
    }
  });

  if (locked) {
    document.body.style.setProperty("overflow", "hidden", "important");
    document.documentElement.style.setProperty("overflow", "hidden", "important");
  } else {
    document.body.style.removeProperty("overflow");
    document.documentElement.style.removeProperty("overflow");
  }
}


function friendChatShowBlockScreen(type, message) {
  friendChatBlockType = type;

  if (!document.getElementById("friend-chat-access-style")) {
    const style = document.createElement("style");
    style.id = "friend-chat-access-style";
    style.textContent = `
      #friend-chat-access-overlay {
        position:fixed!important;inset:0!important;z-index:2147483647!important;
        display:flex!important;align-items:center!important;justify-content:center!important;
        box-sizing:border-box!important;width:100vw!important;height:100vh!important;
        height:100dvh!important;padding:24px!important;overflow:auto!important;
        background:#101827!important;color:#fff!important;text-align:center!important;
        font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;
        pointer-events:auto!important;user-select:text!important;
      }
      #friend-chat-access-overlay .fc-access-content {
        width:min(100%,480px)!important;padding:32px 24px!important;
        border:1px solid rgba(255,255,255,.16)!important;border-radius:18px!important;
        background:#1c293b!important;box-sizing:border-box!important;
        box-shadow:0 18px 60px rgba(0,0,0,.35)!important;
      }
      #friend-chat-access-overlay .fc-access-icon {
        margin-bottom:16px!important;font-size:48px!important;line-height:1!important;
      }
      #friend-chat-access-overlay h1 {
        margin:0 0 14px!important;color:#fff!important;font-size:24px!important;
      }
      #friend-chat-access-overlay p {
        margin:0!important;color:#d5deea!important;font-size:15px!important;
        line-height:1.8!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  const mount = document.body || document.documentElement;
  let overlay = document.getElementById("friend-chat-access-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "friend-chat-access-overlay";
    overlay.setAttribute("role", "alertdialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-live", "assertive");
    overlay.tabIndex = -1;
  }

  const checking = type === "checking";
  const maintenance = type === "maintenance";
  const icon = checking ? "⏳" : maintenance ? "🔧" : "🚫";
  const title = checking
    ? "利用状態を確認中..."
    : maintenance
      ? "メンテナンス中です"
      : "このアカウントはBANされています";
  const fallback = checking
    ? "しばらくお待ちください。"
    : maintenance
      ? "現在メンテナンス中です。しばらくお待ちください。"
      : "このアカウントではフレンドチャットを利用できません。";

  overlay.replaceChildren();
  const content = document.createElement("div");
  content.className = "fc-access-content";
  const iconEl = document.createElement("div");
  iconEl.className = "fc-access-icon";
  iconEl.textContent = icon;
  const heading = document.createElement("h1");
  heading.textContent = title;
  const text = document.createElement("p");
  text.textContent = message || fallback;
  content.append(iconEl, heading, text);
  overlay.appendChild(content);
  mount.appendChild(overlay);

  friendChatSetPageLocked(true);
  try { overlay.focus({ preventScroll: true }); } catch (_) {}
}


function friendChatHideBlockScreen() {
  document.getElementById("friend-chat-access-overlay")?.remove();
  friendChatSetPageLocked(false);
  friendChatBlockType = "";
}


// =========================
// メンテナンス確認
// =========================

async function checkFriendChatMaintenance(force = false) {
  if (friendChatMaintenanceChecked && !force) {
    return friendChatMaintenanceBlocked;
  }

  try {
    const { data, error } =
      await friendChatSupabase.rpc("get_site_maintenance");

    if (error) {
      console.error("メンテナンス確認エラー:", error);
      return friendChatMaintenanceBlocked;
    }

    friendChatMaintenanceBlocked =
      data?.maintenance_enabled === true;
    friendChatMaintenanceChecked = true;

    if (friendChatMaintenanceBlocked) {
      friendChatShowBlockScreen(
        "maintenance",
        data?.maintenance_message ||
          "現在メンテナンス中です。しばらくお待ちください。"
      );
    }

    return friendChatMaintenanceBlocked;
  } catch (error) {
    console.error("メンテナンス確認エラー:", error);
    return friendChatMaintenanceBlocked;
  }
}


// =========================
// BAN確認
// true = BANまたはメンテナンスで利用不可
// =========================

async function checkFriendChatBan(force = false) {
  if (friendChatBanChecked && !force) {
    return friendChatBanResult || friendChatMaintenanceBlocked;
  }
  if (friendChatBanCheckPromise) return await friendChatBanCheckPromise;

  friendChatBanCheckPromise = (async () => {
    try {
      if (await checkFriendChatMaintenance(force)) {
        friendChatBanChecked = true;
        return true;
      }

      const { data: sessionData, error: sessionError } =
        await friendChatSupabase.auth.getSession();

      if (sessionError) {
        console.error("ログイン確認エラー:", sessionError);
        return friendChatBanResult;
      }

      const session = sessionData?.session;
      if (!session) {
        friendChatBanResult = false;
        friendChatBanChecked = true;
        friendChatHideBlockScreen();
        return false;
      }

      const username = session.user.user_metadata?.username || "";
      if (!username) {
        friendChatBanResult = false;
        friendChatBanChecked = true;
        friendChatHideBlockScreen();
        return false;
      }

      const { data: banned, error } = await friendChatSupabase.rpc(
        "check_user_banned",
        { target_username: username }
      );

      if (error) {
        console.error("BAN確認エラー:", error);
        return friendChatBanResult;
      }

      friendChatBanResult = banned === true;
      friendChatBanChecked = true;

      if (friendChatBanResult) {
        friendChatShowBlockScreen(
          "ban",
          "このアカウントではフレンドチャットを利用できません。"
        );
        return true;
      }

      friendChatHideBlockScreen();
      return false;
    } catch (error) {
      console.error("BAN確認エラー:", error);
      return friendChatBanResult || friendChatMaintenanceBlocked;
    } finally {
      friendChatBanCheckPromise = null;
    }
  })();

  return await friendChatBanCheckPromise;
}


// =========================
// ページ読み込み時に自動確認
// =========================

function friendChatStartAccessCheck() {
  friendChatShowBlockScreen(
    "checking",
    "BAN状態とメンテナンス状態を確認しています。"
  );

  checkFriendChatBan(true).then((blocked) => {
    if (!blocked) friendChatHideBlockScreen();
  }).catch((error) => {
    console.error("アクセス確認エラー:", error);
    if (!friendChatBanResult && !friendChatMaintenanceBlocked) {
      friendChatHideBlockScreen();
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  if (friendChatBlockType) friendChatSetPageLocked(true);
}, { once: true });

friendChatStartAccessCheck();


// =========================
// アカウント切替・復帰時の再確認
// =========================

friendChatSupabase.auth.onAuthStateChange((event) => {
  if (["SIGNED_IN", "SIGNED_OUT", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) {
    friendChatBanChecked = false;
    friendChatBanResult = false;
    friendChatMaintenanceChecked = false;
    friendChatMaintenanceBlocked = false;
    window.setTimeout(() => checkFriendChatBan(true), 0);
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkFriendChatBan(true);
});
window.addEventListener("focus", () => checkFriendChatBan(true));

window.setInterval(() => {
  if (document.visibilityState === "visible") checkFriendChatBan(true);
}, 30000);


// =========================
// ブロック中の操作を遮断
// =========================

document.addEventListener("click", (event) => {
  if (!friendChatBlockType) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);

document.addEventListener("submit", (event) => {
  if (!friendChatBlockType) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);

document.addEventListener("keydown", (event) => {
  if (!friendChatBlockType) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
