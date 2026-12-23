import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"

const WALINE_SERVER_URL = (process.env.WALINE_SERVER_URL ?? "").trim().replace(/\/+$/, "")
// Keep the CSS and browser module on the same pinned client release. The
// deploy workflow copies these files into versioned same-origin static paths.
const WALINE_CLIENT_VERSION = "3.16.3"
const WALINE_CLIENT_BASE = `/static/waline-client/${WALINE_CLIENT_VERSION}`
const WALINE_CLIENT_CSS = `${WALINE_CLIENT_BASE}/waline.css`
const WALINE_CLIENT_MODULE = `${WALINE_CLIENT_BASE}/waline.js`

const walineClientScript = WALINE_SERVER_URL
  ? `const serverURL = ${JSON.stringify(WALINE_SERVER_URL)};
const clientModuleURL = ${JSON.stringify(WALINE_CLIENT_MODULE)};
const clientCssURL = ${JSON.stringify(WALINE_CLIENT_CSS)};
const state = window.__tawnyFlorWaline ?? (window.__tawnyFlorWaline = {
  instance: null,
  target: null,
  currentPath: null,
  handler: null,
  preNavHandler: null,
  clientPromise: null,
  pendingKey: null,
  pendingPath: null,
  startObserver: null,
  stylesheetPromise: null,
  avatarObserver: null,
  avatarObserverRoot: null,
  loadingObserver: null,
  initFunction: null,
  requestedPage: null,
  commentPage: 1,
  totalCommentPages: 1,
  commentSort: "latest",
  paginationRun: 0,
  originalFetch: null,
  fetchInterceptorInstalled: false,
});

state.target ??= null;
state.currentPath ??= null;
state.clientPromise ??= null;
state.pendingKey ??= null;
state.pendingPath ??= null;
state.preNavHandler ??= null;
state.startObserver ??= null;
state.stylesheetPromise ??= null;
state.initFunction ??= null;
state.requestedPage ??= null;
state.commentPage ??= 1;
state.totalCommentPages ??= 1;
state.commentSort ??= "latest";
state.paginationRun ??= 0;

if (!state.fetchInterceptorInstalled) {
  state.originalFetch = window.fetch.bind(window);
  window.fetch = async (input, options) => {
    const request = input instanceof Request ? input : null;
    const requestUrl = request ? request.url : String(input);
    const method = String(options?.method || request?.method || "GET").toUpperCase();
    let url;
    try {
      url = new URL(requestUrl, window.location.href);
    } catch {
      return state.originalFetch(input, options);
    }

    const isCommentList =
      method === "GET" &&
      url.origin === new URL(serverURL).origin &&
      url.pathname.endsWith("/api/comment") &&
      url.searchParams.has("path");

    if (isCommentList && state.requestedPage !== null) {
      url.searchParams.set("page", String(state.requestedPage));
      url.searchParams.set("pageSize", "10");
      state.requestedPage = null;

      if (request) {
        input = new Request(url.toString(), request);
      } else {
        input = url.toString();
      }
    }

    const response = await state.originalFetch(input, options);
    if (isCommentList && url.searchParams.get("path") === state.currentPath) {
      response.clone().json().then((payload) => {
        const pages = Number(payload?.data?.totalPages);
        if (Number.isFinite(pages) && pages >= 0) {
          state.totalCommentPages = Math.max(1, pages);
          state.updateWalinePagination?.();
        }
      }).catch(() => {});
    }
    return response;
  };
  state.fetchInterceptorInstalled = true;
}

if (!state.feelingHandler) {
  state.feelingHandler = (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("[data-waline-feeling]");
    if (!button) return;
    const feeling = button.getAttribute("data-waline-feeling");
    const textarea = document.querySelector("#waline-comments-mount textarea");
    if (!textarea || !feeling) return;
    document.querySelectorAll("[data-waline-feeling]").forEach((chip) => {
      chip.setAttribute("aria-pressed", chip === button ? "true" : "false");
    });
    const existing = textarea.value.trim();
    if (!existing.startsWith(feeling)) {
      textarea.value = existing ? feeling + " — " + existing : feeling + " — ";
    }
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.focus();
  };
  document.addEventListener("click", state.feelingHandler);
}

const chiikawaAvatarFiles = [
  "chiikawa.svg",
  "hachiware.svg",
  "usagi.svg",
  "momonga.svg",
  "kurimanju.svg",
  "shisa.svg",
];

function applyChiikawaAvatars() {
  const root = document.getElementById("waline-comments-mount");
  if (!root) return;

  root.querySelectorAll("img.wl-avatar, .wl-avatar img, .wl-user img").forEach((avatar) => {
    if (!(avatar instanceof HTMLImageElement) || avatar.dataset.chiikawaAvatar === "true") return;

    const comment = avatar.closest(".wl-card, .wl-card-item, .wl-item, .wl-comment")
      || avatar.parentElement?.parentElement
      || root;
    const nickname = comment.querySelector(".wl-nick")?.textContent?.trim()
      || comment.querySelector(".wl-user")?.textContent?.trim()
      || avatar.getAttribute("alt")?.trim()
      || "little visitor";

    let hash = 2166136261;
    for (let i = 0; i < nickname.length; i++) {
      hash ^= nickname.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const chosen = chiikawaAvatarFiles[(hash >>> 0) % chiikawaAvatarFiles.length];
    avatar.dataset.chiikawaAvatar = "true";
    avatar.src = "https://tawnyflor.neocities.org/static/waline-avatars/" + chosen;
    avatar.alt = nickname + " profile avatar";
    avatar.loading = "lazy";
  });
}

function watchChiikawaAvatars() {
  const root = document.getElementById("waline-comments-mount");
  if (!root) return;

  if (state.avatarObserverRoot !== root) {
    state.avatarObserver?.disconnect();
    applyChiikawaAvatars();
    state.avatarObserver = new MutationObserver(() => applyChiikawaAvatars());
    state.avatarObserver.observe(root, { childList: true, subtree: true });
    state.avatarObserverRoot = root;
    return;
  }
  applyChiikawaAvatars();
}

function setWalineStatus(target, message, visible = true) {
  const status = target?.closest(".waline-comments")?.querySelector(".waline-loading-status");
  if (!status) return;
  status.textContent = message;
  status.hidden = !visible;
}


function enhanceWalinePagination(target) {
  if (!target) return;
  const root = target.querySelector("[data-waline]");
  const list = root?.querySelector(".wl-cards");
  if (!root || !list) return;

  let pager = target.__walinePagination;
  if (!pager) {
    pager = { root: null, navigation: null, observer: null, navigating: false, sortHandler: null };
    target.__walinePagination = pager;
  }

  if (pager.root !== root) {
    pager.observer?.disconnect();
    pager.observer = null;
    pager.root = root;
    pager.navigation = null;
    pager.sortHandler = null;
    pager.sortHandlerRoot = null;
    pager.navigating = false;
  }

  let navigation = root.querySelector(".waline-page-navigation");
  if (!navigation) {
    navigation = document.createElement("nav");
    navigation.className = "waline-page-navigation";
    navigation.setAttribute("aria-label", "Comment pages");
    navigation.innerHTML =
      '<button type="button" class="waline-page-button" data-page="first" aria-label="First comment page" title="First page">⇤</button>' +
      '<button type="button" class="waline-page-button" data-page="previous" aria-label="Previous comment page" title="Previous page">←</button>' +
      '<span class="waline-page-indicator" aria-live="polite">Page 1 of 1</span>' +
      '<button type="button" class="waline-page-button" data-page="next" aria-label="Next comment page" title="Next page">→</button>' +
      '<button type="button" class="waline-page-button" data-page="last" aria-label="Last comment page" title="Last page">⇥</button>';
    list.insertAdjacentElement("afterend", navigation);
  }
  pager.navigation = navigation;

  const update = () => {
    const totalPages = Math.max(1, Number(state.totalCommentPages) || 1);
    state.commentPage = Math.max(1, Math.min(Number(state.commentPage) || 1, totalPages));
    const indicator = navigation.querySelector(".waline-page-indicator");
    const pageLabel = "Page " + state.commentPage + " of " + totalPages;
    // Avoid replacing the same text node on every observer callback. This
    // observer watches the Waline subtree, including the pagination label;
    // unconditional textContent writes would retrigger it forever and hang
    // the browser renderer (Chrome RESULT_CODE_HUNG).
    if (indicator && indicator.textContent !== pageLabel) {
      indicator.textContent = pageLabel;
    }
    const shouldHideNavigation = totalPages <= 1;
    if (navigation.hidden !== shouldHideNavigation) {
      navigation.hidden = shouldHideNavigation;
    }

    navigation.querySelectorAll("button[data-page]").forEach((button) => {
      const value = button.getAttribute("data-page");
      button.disabled = pager.navigating
        || ((value === "first" || value === "previous") && state.commentPage <= 1)
        || ((value === "next" || value === "last") && state.commentPage >= totalPages);
      button.setAttribute("aria-disabled", button.disabled ? "true" : "false");
    });

    // Hide Waline's built-in "Load More" control. The arrows request a fresh
    // server page instead of appending another batch to the current list.
    const moreOperation = Array.from(root.querySelectorAll(".wl-operation > .wl-btn"))
      .find((button) => !/refresh/i.test(button.textContent || ""))
      ?.closest(".wl-operation");
    if (moreOperation) moreOperation.hidden = true;
  };

  state.updateWalinePagination = update;

  if (!navigation.dataset.listenerAttached) {
    navigation.addEventListener("click", (event) => {
      const button = event.target instanceof Element
        ? event.target.closest("button[data-page]")
        : null;
      if (!button || pager.navigating || button.disabled) return;

      const value = button.getAttribute("data-page");
      const totalPages = Math.max(1, Number(state.totalCommentPages) || 1);
      const targetPage = value === "first"
        ? 1
        : value === "previous"
          ? state.commentPage - 1
          : value === "next"
            ? state.commentPage + 1
            : totalPages;

      if (targetPage >= 1 && targetPage <= totalPages && targetPage !== state.commentPage) {
        void navigateWalinePage(target, targetPage, pager);
      }
    });
    navigation.dataset.listenerAttached = "true";
  }

  if (pager.sortHandlerRoot !== root) {
    pager.sortHandler = (event) => {
      if (!(event.target instanceof Element)) return;
      const item = event.target.closest(".wl-sort li");
      if (!item) return;
      const sorting = item.textContent?.trim().toLowerCase();
      if (["latest", "oldest", "hottest"].includes(sorting)) {
        state.commentSort = sorting;
        state.commentPage = 1;
        update();
      }
    };
    pager.sortHandlerRoot = root;
    root.addEventListener("click", pager.sortHandler, true);
  }

  if (!pager.observer) {
    pager.observer = new MutationObserver(update);
    pager.observer.observe(root, { childList: true, subtree: true });
  }

  update();
}

function captureWalineDraft(target) {
  return {
    fields: Array.from(target.querySelectorAll(".wl-header-item input")).map((input) => input.value),
    comment: target.querySelector("textarea")?.value || "",
  };
}

function restoreWalineDraft(target, draft) {
  if (!draft || (!draft.comment && !draft.fields.some(Boolean))) return;

  const apply = () => {
    const fields = Array.from(target.querySelectorAll(".wl-header-item input"));
    const textarea = target.querySelector("textarea");
    if (!fields.length && !textarea) return false;

    fields.forEach((input, index) => {
      if (draft.fields[index]) {
        input.value = draft.fields[index];
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    if (textarea && draft.comment) {
      textarea.value = draft.comment;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return true;
  };

  const observer = new MutationObserver(() => {
    if (apply()) observer.disconnect();
  });
  observer.observe(target, { childList: true, subtree: true });
  if (apply()) observer.disconnect();
}

function mountWalinePage(target, path, page, draft = null) {
  if (!state.initFunction || !target?.isConnected) return;

  state.requestedPage = page;
  state.commentPage = page;
  state.target = target;
  state.currentPath = path;
  // The page itself is already visible. Keep the comment mount quiet while
  // its deferred client and API request complete.
  setWalineStatus(target, "", false);

  state.instance = state.initFunction({
    el: target,
    serverURL,
    path,
    lang: "en",
    dark: false,
    login: "enable",
    meta: ["nick", "mail", "link"],
    requiredMeta: ["nick"],
    commentSorting: state.commentSort || "latest",
    pageSize: 10,
    placeholder: "Leave a kind little note. Be gentle and keep it friendly ♡",
    // No custom emoji option: Waline falls back to its own default emoji
    // preset, which has higher quality artwork than the old pixel set.
    // au by KDDI Type F (2012) reaction artwork.
    reaction: [
      "https://em-content.zobj.net/source/au-kddi/190/sparkles_2728.png",
      "https://em-content.zobj.net/source/au-kddi/190/heavy-black-heart_2764.png",
      "https://em-content.zobj.net/source/au-kddi/190/astonished-face_1f632.png",
      "https://em-content.zobj.net/source/au-kddi/190/crying-face_1f622.png",
      "https://em-content.zobj.net/source/au-kddi/190/face-with-tears-of-joy_1f602.png",
    ],
    locale: {
      login: "Login",
      refresh: "",
      reactionTitle: "How does this page make you feel?",
      reaction0: "Superb",
      reaction1: "Love",
      reaction2: "Wow",
      reaction3: "Sad",
      reaction4: "Laugh",
    },
  });

  watchChiikawaAvatars();
  watchWalineReady(target);
  restoreWalineDraft(target, draft);
}

async function navigateWalinePage(target, targetPage, pager) {
  const totalPages = Math.max(1, Number(state.totalCommentPages) || 1);
  if (pager.navigating || targetPage < 1 || targetPage > totalPages || targetPage === state.commentPage) return;

  const run = ++state.paginationRun;
  pager.navigating = true;
  state.commentPage = targetPage;
  state.updateWalinePagination?.();

  const draft = captureWalineDraft(target);
  state.loadingObserver?.disconnect();
  state.loadingObserver = null;
  state.avatarObserver?.disconnect();
  state.avatarObserver = null;
  state.avatarObserverRoot = null;
  pager.observer?.disconnect();
  state.updateWalinePagination = null;

  state.instance?.destroy();
  state.instance = null;
  target.replaceChildren();

  // A new Waline instance receives one API request with the selected page and
  // pageSize=10. This replaces the old comments rather than appending to them.
  if (run !== state.paginationRun) return;
  mountWalinePage(target, window.location.pathname, targetPage, draft);
  pager.navigating = false;
}
function watchWalineReady(target) {
  state.loadingObserver?.disconnect();
  state.loadingObserver = null;
  const markReady = () => {
    if (!target.isConnected) {
      state.loadingObserver?.disconnect();
      state.loadingObserver = null;
      return true;
    }

    const walineRoot = target.querySelector("[data-waline]");
    if (!walineRoot) return false;
    enhanceWalinePagination(target);

    // Waline renders this button only when its comment request fails.
    // Remove only the Refresh retry control; never remove Load More or Submit.
    const refreshButton = [...walineRoot.querySelectorAll(".wl-operation > .wl-btn")]
      .find((button) => {
        const label = button.textContent?.trim().toLowerCase() ?? "";
        return label === "refresh" || label === "";
      });

    if (refreshButton) {
      refreshButton.remove();
      setWalineStatus(target, "Comments are temporarily unavailable. Please try again later.", true);
      return false;
    }

    // A comment card or the empty-state message means the request completed.
    if (walineRoot.querySelector(".wl-card, .wl-empty")) {
      setWalineStatus(target, "", false);
      state.loadingObserver?.disconnect();
      state.loadingObserver = null;
      return true;
    }

    return false;
  };
  if (!markReady()) {
    state.loadingObserver = new MutationObserver(markReady);
    state.loadingObserver.observe(target, { childList: true, subtree: true });
  }
}

function destroyWaline() {
  state.paginationRun += 1;
  state.startObserver?.disconnect();
  state.startObserver = null;
  state.requestedPage = null;
  state.updateWalinePagination = null;
  state.loadingObserver?.disconnect();
  state.loadingObserver = null;
  state.avatarObserver?.disconnect();
  state.avatarObserver = null;
  state.avatarObserverRoot = null;
  if (state.target?.__walinePagination?.observer) {
    state.target.__walinePagination.observer.disconnect();
    delete state.target.__walinePagination;
  }
  state.instance?.destroy();
  state.instance = null;
  state.target = null;
  state.currentPath = null;
}

function loadWalineStyles() {
  const existing = document.getElementById("tawny-flor-waline-css");

  // Quartz's SPA router replaces ordinary <head> links during navigation.
  // Keep the stylesheet link persistent, and recover if another script or
  // navigation ever detached it so the next page cannot render unstyled.
  if (state.stylesheetPromise && existing?.isConnected) {
    return state.stylesheetPromise;
  }
  if (!existing?.isConnected) {
    state.stylesheetPromise = null;
  }

  if (existing?.dataset.loaded === "true" && existing.isConnected) {
    state.stylesheetPromise = Promise.resolve(true);
    return state.stylesheetPromise;
  }

  state.stylesheetPromise = new Promise((resolve) => {
    const sources = [
      clientCssURL,
      "https://cdn.jsdelivr.net/npm/@waline/client@3.16.3/dist/waline.css",
      "https://unpkg.com/@waline/client@3.16.3/dist/waline.css",
    ];

    let sourceIndex = 0;
    const tryNextSource = () => {
      if (sourceIndex >= sources.length) {
        state.stylesheetPromise = null;
        console.error("[Waline] All stylesheet sources failed to load.");
        resolve(false);
        return;
      }

      const link = document.createElement("link");
      link.id = "tawny-flor-waline-css";
      link.rel = "stylesheet";
      link.href = sources[sourceIndex++];
      link.dataset.walineStylesheet = "true";
      // Quartz preserves head elements carrying data-persist across SPA swaps.
      link.setAttribute("data-persist", "");

      let settled = false;
      const finish = (loaded) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (loaded) {
          link.dataset.loaded = "true";
          resolve(true);
        } else {
          link.remove();
          tryNextSource();
        }
      };

      // If the local asset is temporarily unreachable, move to the pinned
      // jsDelivr/unpkg copies instead of leaving Waline half-styled forever.
      const timeout = window.setTimeout(() => finish(false), 5000);
      link.onload = () => finish(true);
      link.onerror = () => finish(false);
      document.head.append(link);
    };

    existing?.remove();
    tryNextSource();
  });

  return state.stylesheetPromise;
}

function mountWaline() {
  const target = document.getElementById("waline-comments-mount");
  const path = window.location.pathname;

  if (!target) {
    destroyWaline();
    state.pendingKey = null;
    return;
  }

  // A new page may reuse the same DOM mount. Re-create Waline when its path
  // changes so the form and comment list immediately belong to the new page.
  if (state.target === target && state.instance && state.currentPath === path) {
    watchChiikawaAvatars();
    return;
  }

  if (state.pendingKey === target && state.pendingPath === path) return;

  // Do not show a loading banner: the page renders independently of Waline.
  setWalineStatus(target, "", false);

  // Load the local, versioned stylesheet and the matching client module in
  // parallel, but initialise only after styling is ready. This prevents a
  // flash of raw/unformatted reactions and form controls on page entry.
  const stylesPromise = loadWalineStyles();
  state.clientPromise ??= import(clientModuleURL)
    .then(({ init }) => init)
    .catch((error) => {
      state.clientPromise = null;
      throw error;
    });

  state.pendingKey = target;
  state.pendingPath = path;

  Promise.all([state.clientPromise, stylesPromise])
    .then(([init, stylesLoaded]) => {
      if (!stylesLoaded) {
        throw new Error("Waline stylesheet could not be loaded from any source.");
      }
      // Ignore a stale page if another navigation happened while the module loaded.
      if (
        document.getElementById("waline-comments-mount") !== target
        || window.location.pathname !== path
        || state.pendingKey !== target
        || state.pendingPath !== path
      ) return;

      destroyWaline();
      state.initFunction = init;
      state.commentPage = 1;
      state.totalCommentPages = 1;
      state.commentSort = "latest";
      mountWalinePage(target, path, 1);
    })
    .catch((error) => {
      setWalineStatus(target, "Comments are temporarily unavailable.", true);
      console.error("[Waline] The comment form could not be initialized.", error);
    })
    .finally(() => {
      if (state.pendingKey === target && state.pendingPath === path) {
        state.pendingKey = null;
        state.pendingPath = null;
      }
    });
}

// Mount as soon as the component exists. The script and stylesheet are both
// requested asynchronously, so this does not block the page's first render.
// A one-shot observer covers Quartz SPA transitions where the component is
// inserted just after the navigation event.
function scheduleWalineMount() {
  state.startObserver?.disconnect();
  state.startObserver = null;

  const mountWhenPresent = () => {
    const target = document.getElementById("waline-comments-mount");
    if (!target) return false;

    state.startObserver?.disconnect();
    state.startObserver = null;
    mountWaline();
    return true;
  };

  if (mountWhenPresent()) return;

  if (document.documentElement) {
    const observer = new MutationObserver(() => {
      if (mountWhenPresent()) observer.disconnect();
    });
    state.startObserver = observer;
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Close the small gap between the first lookup and observer registration.
    if (mountWhenPresent()) observer.disconnect();
  }
}

// On phones, Waline's Login button leaves this page, and only the admin account
// is sent back. Open sign-in in a separate window instead, so everyone stays
// here and returns to the comment box.
if (!state.loginClickHandler) {
  state.loginClickHandler = (event) => {
    const button = event.target instanceof Element
      ? event.target.closest("#waline-comments-mount button.wl-btn")
      : null;
    if (!button || button.textContent.trim() !== "Login") return;

    state.loginWindow = window.open(serverURL + "/ui/login?lng=en&back=" + encodeURIComponent(location.href), "_blank", "width=1024,height=600");
    if (!state.loginWindow) return; // Window blocked: leave Waline's own behaviour.

    event.preventDefault();
    event.stopImmediatePropagation();
  };
  document.addEventListener("click", state.loginClickHandler, true);

  window.addEventListener("message", (event) => {
    if (!state.loginWindow || event.source !== state.loginWindow) return;
    if (event.origin !== new URL(serverURL).origin) return;
    const user = event.data?.type === "userInfo" ? event.data.data : null;
    if (!user?.token) return;

    const saved = JSON.stringify(user);
    localStorage.setItem("WALINE_USER", saved);
    // Tell Waline, already running on this page, that the user changed.
    window.dispatchEvent(new StorageEvent("storage", {
      key: "WALINE_USER", newValue: saved, storageArea: localStorage,
    }));
    state.loginWindow.close();
    state.loginWindow = null;

    setTimeout(() => {
      const textarea = state.target?.querySelector("textarea");
      textarea?.scrollIntoView({ block: "center" });
      textarea?.focus({ preventScroll: true });
    }, 300);
  });
}

// Quartz fires "prenav" before it morphs the current page's DOM. Destroy
// Waline at this point, rather than waiting until the next page has replaced
// the mount element. This prevents stale forms, comment lists, observers and
// late module-import callbacks from leaking into the next page.
if (!state.preNavHandler) {
  state.preNavHandler = () => {
    destroyWaline();
    state.pendingKey = null;
    state.pendingPath = null;
    state.commentPage = 1;
    state.totalCommentPages = 1;
    state.commentSort = "latest";
  };
  document.addEventListener("prenav", state.preNavHandler);
}

// The nav event is Quartz's SPA lifecycle hook. Re-arm the one-shot DOM
// observer after every in-site navigation and initialise immediately on load.
if (!state.handler) {
  state.handler = () => scheduleWalineMount();
  document.addEventListener("nav", state.handler);
}

scheduleWalineMount();`
  : ""

const WalineComments: QuartzComponent = (_props: QuartzComponentProps) => {
  // Render the comment section on every page type, including the 404 page.
  return (
    <section class="waline-comments" aria-labelledby="waline-comments-title">
      <h2 id="waline-comments-title">Comments</h2>
      <p class="waline-comments-intro">
        A little corner to leave a note, share an idea, or say hello.
      </p>
      <div class="waline-feeling-prompt" aria-label="A few feelings to inspire your comment">
        <p class="waline-feeling-title">How do you feel about this?</p>
        <div class="waline-feeling-chips">
          <button type="button" class="waline-feeling-chip waline-feeling-pink" data-waline-feeling="♡ Love it" aria-pressed="false">♡ Love it</button>
          <button type="button" class="waline-feeling-chip waline-feeling-peach" data-waline-feeling="✿ Enjoyed it" aria-pressed="false">✿ Enjoyed it</button>
          <button type="button" class="waline-feeling-chip waline-feeling-lilac" data-waline-feeling="☆ Interesting" aria-pressed="false">☆ Interesting</button>
          <button type="button" class="waline-feeling-chip waline-feeling-mint" data-waline-feeling="↻ Still thinking" aria-pressed="false">↻ Still thinking</button>
        </div>
        <p class="waline-feeling-hint">Pick a feeling, then tell me what is on your mind.</p>
      </div>
      {WALINE_SERVER_URL ? (
        <>
          <p class="waline-loading-status" role="status" aria-live="polite" hidden></p>
          <div id="waline-comments-mount" />
          <p class="waline-login-note">
            <strong>About logging in:</strong> logging in is optional, and anyone can do it.
            Press Login, then register an account or use one of the sign-in options shown there.
            You can also skip it: just write a nickname and your message and press Submit.
            Replies with an orange star badge are from me, Flora.
          </p>
        </>
      ) : (
        <div class="waline-setup-notice" role="status">
          <span class="waline-setup-flower" aria-hidden="true">✿</span>
          <p>
            The comment garden is being prepared. Waline will appear here after
            its server is connected.
          </p>
        </div>
      )}
    </section>
  )
}

WalineComments.css = `
.waline-comments {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  margin-block: 2rem 1.5rem;
  padding-top: 1.15rem;
  border-top: 2px solid transparent;
  border-image: linear-gradient(90deg, #c7a6ef, #e7a6dc, #f0c4e8, #c9b5f2, #a9a5ee, #bda7ee, #d7a8e8) 1;
}
.waline-comments h2 {
  margin: 0 0 .35rem;
  padding-bottom: .45rem;
  border-bottom: 2px solid transparent;
  border-image: linear-gradient(90deg, #c7a6ef, #e7a6dc, #f0c4e8, #c9b5f2, #a9a5ee, #bda7ee, #d7a8e8) 1;
  font-family: "Nunito", "Trebuchet MS", sans-serif;
  color: #563a86;
}
.waline-comments-intro {
  margin: .25rem 0 1rem;
  color: #766b86;
  font-size: .95rem;
}
.waline-feeling-prompt {
  margin: 1rem 0 1.15rem;
  padding: 1rem 1.1rem;
  border: 2px solid transparent;
  background:
    linear-gradient(120deg, #fff8fb 0%, #fff9f0 17%, #fbfff2 34%, #f1fffb 51%, #f2f7ff 68%, #f8f2ff 84%, #fff4fb 100%) padding-box,
    linear-gradient(90deg, #f3b8c9, #f7d2a7, #f4e7a6, #c8e7bd, #b9e2e5, #c6c5f1, #e1c1ec) border-box;
  box-shadow: 0 2px 10px rgba(190, 160, 205, .08);
}
.waline-feeling-title {
  margin: 0 0 .7rem;
  width: fit-content;
  color: #8a6a9d;
  background: linear-gradient(90deg, #d783a7, #d99a65, #b7a34f, #79a978, #68a6ad, #8585c2, #ad7dbb);
  background-clip: text;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  font-family: "Nunito", "Trebuchet MS", sans-serif;
  font-size: 1.05rem;
  font-weight: 800;
}
.waline-feeling-chips {
  display: flex;
  flex-wrap: wrap;
  gap: .5rem;
}
.waline-feeling-chip {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: .3rem;
  padding: .4rem .76rem;
  border: 1.5px solid currentColor;
  border-radius: 999px;
  cursor: pointer;
  font-family: "Nunito", "Trebuchet MS", sans-serif;
  font-size: .88rem;
  font-weight: 700;
  line-height: 1.35;
}
.waline-feeling-pink {
  color: #a65f83;
  background: #fff0f5;
  border-color: #efbfd0;
}
.waline-feeling-peach {
  color: #a8754f;
  background: #fff4e9;
  border-color: #f1d0b1;
}
.waline-feeling-lilac {
  color: #7765a8;
  background: #f3efff;
  border-color: #d2c7f0;
}
.waline-feeling-mint {
  color: #638d78;
  background: #effaf2;
  border-color: #c6e5cd;
}
.waline-feeling-chip[aria-pressed="true"] {
  outline: 2px solid currentColor;
  outline-offset: 2px;
  box-shadow: 0 2px 8px rgba(150, 120, 170, .12);
}
.waline-feeling-chip:focus-visible {
  outline: 2px solid #9c78b5;
  outline-offset: 3px;
}
.waline-feeling-hint {
  margin: .7rem 0 0;
  color: #8c7d98;
  font-size: .82rem;
}
.waline-setup-notice {
  display: flex;
  align-items: center;
  gap: .8rem;
  padding: 1rem 1.1rem;
  border: 1px dashed #d7a8e8;
  background: linear-gradient(110deg, #fff8fb, #f4edff, #f1eaff);
  color: #634b83;
}
.waline-setup-notice p {
  margin: 0;
}
.waline-setup-flower {
  flex: 0 0 auto;
  color: #9564c2;
  font-size: 1.5rem;
}
.waline-loading-status {
  margin: .75rem 0;
  padding: .65rem .85rem;
  border: 1px dashed #cbb5e8;
  background: #f7f1ff;
  color: #70548f;
  font-family: "Nunito", "Trebuchet MS", sans-serif;
  font-size: .9rem;
}
.waline-loading-status[hidden] {
  display: none !important;
}
.waline-comments #waline-comments-mount {
  --waline-font-size: 15px;
  --waline-theme-color: #9b83c9;
  --waline-active-color: #6941a0;
  --waline-color: #554b62;
  --waline-bg-color: #fffaff;
  --waline-bg-color-light: #f8f3ff;
  --waline-bg-color-hover: #eee5fa;
  --waline-border-color: #d9c9ed;
  --waline-disable-bg-color: #f3edfa;
  --waline-disable-color: #9b8ba9;
  --waline-bq-color: #eee6fa;
  --waline-badge-color: #a9a5ee;
  --waline-info-bg-color: #f5efff;
  --waline-info-color: #796b8c;
  --waline-border: 2px solid var(--waline-border-color);
  --waline-avatar-radius: 0px;
  --waline-box-shadow: none;
  color: #554b62;
  font-family: "Source Serif 4", Georgia, serif;
}
.waline-comments #waline-comments-mount .wl-panel,
.waline-comments #waline-comments-mount .wl-card {
  border: 2px solid var(--waline-border-color) !important;
  box-shadow: none !important;
}

.waline-comments #waline-comments-mount input,
.waline-comments #waline-comments-mount textarea {
  border: 2px solid var(--waline-border-color) !important;
  box-shadow: none !important;
}
.waline-comments #waline-comments-mount button,
.waline-comments #waline-comments-mount input,
.waline-comments #waline-comments-mount textarea {
  font-family: "Nunito", "Trebuchet MS", sans-serif;
}
.waline-comments #waline-comments-mount .wl-panel {
  margin: 0 !important;
  padding: 1.25rem;
  border: 2px solid #e2d2f3 !important;
  background: linear-gradient(145deg, #faf6ff 0%, #fbf9ff 58%, #f2edff 100%);
}
.waline-comments #waline-comments-mount .wl-header {
  border-bottom: 1px dashed #e8d8e9;
}
.waline-comments #waline-comments-mount .wl-input,
.waline-comments #waline-comments-mount .wl-textarea,
.waline-comments #waline-comments-mount textarea,
.waline-comments #waline-comments-mount input {
  border: 2px solid #dfd0f0 !important;
  margin: .35rem 0 .8rem !important;
  background: #fdfaff !important;
  color: #58466d;
}
.waline-comments #waline-comments-mount .wl-input:focus,
.waline-comments #waline-comments-mount .wl-textarea:focus,
.waline-comments #waline-comments-mount textarea:focus,
.waline-comments #waline-comments-mount input:focus {
  border-color: #aa8bd6 !important;
  outline: 2px solid #e7d9f6;
  outline-offset: 1px;
  background: #fffaff !important;
}
.waline-comments #waline-comments-mount textarea {
  min-height: 120px;
  padding: .8rem;
  line-height: 1.65;
}
.waline-comments #waline-comments-mount .wl-btn,
.waline-comments #waline-comments-mount .wl-btn.primary {
  min-height: 2.45rem;
  padding: .48rem 1rem;
  border: 2px solid #cbb5e8 !important;
  border-radius: 0 !important;
  background: #eee5fb !important;
  color: #684c8a !important;
  font-weight: 800;
  letter-spacing: .01em;
  box-shadow: none !important;
  cursor: pointer;
}
.waline-comments #waline-comments-mount .wl-btn:hover,
.waline-comments #waline-comments-mount .wl-btn.primary:hover {
  border-color: #cbb5e8 !important;
  background: #f3edff !important;
  color: #694a91 !important;
  animation: none;
  transition: none;
}
.waline-comments #waline-comments-mount .wl-btn:active,
.waline-comments #waline-comments-mount .wl-btn.primary:active {
  transform: translate(1px, 1px);
}
.waline-comments #waline-comments-mount .wl-btn:focus-visible {
  outline: 3px solid #c7b2eb;
  outline-offset: 2px;
}
.waline-comments #waline-comments-mount .wl-card {
  padding: .75rem;
  background: #fdfaff;
}
.waline-comments #waline-comments-mount .wl-nick[href] {
  text-decoration-line: underline !important;
  text-decoration-style: solid !important;
  text-decoration-thickness: 1px !important;
  text-underline-offset: 3px !important;
}
.waline-comments #waline-comments-mount .waline-page-navigation {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: .4rem;
  padding: 1rem .25rem .25rem;
}
.waline-comments #waline-comments-mount .waline-page-navigation[hidden] {
  display: none !important;
}
.waline-comments #waline-comments-mount .waline-page-button {
  min-width: 2.25rem;
  padding: .4rem .55rem;
  border: 1.5px solid #d9c9ed;
  background: #f8f3ff;
  color: #684c8a;
  cursor: pointer;
  font-family: monospace;
  font-size: .9rem;
  font-weight: 700;
}
.waline-comments #waline-comments-mount .waline-page-indicator {
  padding: 0 .35rem;
  color: #796b8c;
  white-space: nowrap;
  font-size: .85rem;
}
.waline-comments #waline-comments-mount .waline-page-button:disabled {
  cursor: default;
  opacity: .4;
}

/* Replies use a single soft left rail instead of a full card border. */
.waline-comments #waline-comments-mount .wl-quote > .wl-card-item > .wl-card {
  border: 0 !important;
  border-left: 3px solid #cbb5e8 !important;
  border-radius: 0 !important;
  margin: .7rem 0 .7rem .65rem;
  padding: .25rem .8rem .35rem 1rem;
  background: transparent !important;
  box-shadow: none !important;
}
.waline-comments #waline-comments-mount .wl-quote {
  margin-top: .6rem;
  padding-left: .25rem;
}


/* Make the nickname, optional email / website, and message fields fill
   the available width of the Waline panel without overflowing it. */
.waline-comments #waline-comments-mount .wl-panel,
.waline-comments #waline-comments-mount .wl-header,
.waline-comments #waline-comments-mount .wl-header-item,
.waline-comments #waline-comments-mount .wl-editor,
.waline-comments #waline-comments-mount .wl-textarea-wrapper {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}
.waline-comments #waline-comments-mount .wl-header {
  padding: 0 !important;
  display: flex;
  flex-wrap: wrap;
  gap: .75rem;
  width: 100%;
}
.waline-comments #waline-comments-mount .wl-header-item {
  flex: 1 1 14rem;
  width: 100%;
}
.waline-comments #waline-comments-mount .wl-header-item input,
.waline-comments #waline-comments-mount .wl-input,
.waline-comments #waline-comments-mount input[type="text"],
.waline-comments #waline-comments-mount input[type="email"],
.waline-comments #waline-comments-mount input[type="url"],
.waline-comments #waline-comments-mount textarea,
.waline-comments #waline-comments-mount .wl-textarea {
  display: block;
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  box-sizing: border-box !important;
}
.waline-comments #waline-comments-mount .wl-editor,
.waline-comments #waline-comments-mount textarea {
  width: 100% !important;
}

.waline-comments #waline-comments-mount .wl-content {
  line-height: 1.7;
}
.waline-comments #waline-comments-mount .wl-meta {
  color: #81708f;
}
.waline-comments #waline-comments-mount img.wl-avatar,
.waline-comments #waline-comments-mount .wl-avatar img,
.waline-comments #waline-comments-mount .wl-user img {
  width: 2.7rem;
  height: 2.7rem;
  object-fit: contain;
  border: 2px solid #e2d2f3;
  border-radius: 0 !important;
  background: #fff8fc;
}
/* Waline emoji assets are original SVGs with a 24×24 viewBox and
   crispEdges geometry. Target the image itself (Waline renders .wl-emoji
   as the <img>, not as a wrapper) so popup, preview and posted emojis stay
   sharp at every device-pixel ratio. */
.waline-comments #waline-comments-mount img.wl-emoji,
.waline-comments #waline-comments-mount img.wl-emoji-preview {
  display: inline-block;
  max-width: none;
  object-fit: contain;
  vertical-align: middle;
}
.waline-comments #waline-comments-mount img.wl-emoji {
  width: 1.5rem;
  height: 1.5rem;
}
.waline-comments #waline-comments-mount img.wl-emoji-preview {
  width: 3rem;
  height: 3rem;
}

/* Waline toolbar controls use inline SVG icons, so keep them vector-scaled
   instead of applying pixel-art raster scaling to the icon artwork. */
.waline-comments #waline-comments-mount .wl-action svg {
  display: block;
  width: 1.25rem;
  height: 1.25rem;
  max-width: none;
  shape-rendering: geometricPrecision;
}

/* Keep Waline's native reaction layout; soften only the numeric count chips. */
.waline-comments #waline-comments-mount .wl-reaction .wl-reaction-count,
.waline-comments #waline-comments-mount .wl-reaction-count,
.waline-comments #waline-comments-mount .wl-reaction-item .wl-reaction-count,
.waline-comments #waline-comments-mount .wl-reaction-vote {
  border-radius: 50% !important;
  border-color: #cbb5e8 !important;
  background-color: #f3edff !important;
  color: #684c8a !important;
}

/* Pastel rainbow finish: keep Waline's familiar, compact native form layout,
   while bringing soft colour into the borders, labels, buttons and text. */
.waline-comments #waline-comments-mount {
  --waline-theme-color: #c5a4e8;
  --waline-active-color: #9874c7;
  --waline-color: #62566f;
  --waline-bg-color: #fff;
  --waline-bg-color-light: #fffafd;
  --waline-bg-color-hover: #fff4fa;
  --waline-border-color: #e5d9ed;
  --waline-disable-bg-color: #faf6fc;
  --waline-disable-color: #b2a5bc;
  --waline-bq-color: #f8effa;
  --waline-badge-color: #c7b2e8;
  --waline-info-bg-color: #fff8fc;
  --waline-info-color: #8a7b91;
  color: #62566f;
  font-family: Georgia, "Times New Roman", serif;
}
.waline-comments #waline-comments-mount .wl-panel {
  border: 1px solid #ded7e5 !important;
  border-radius: 0 !important;
  padding: .65rem !important;
  background: #fff !important;
}
.waline-comments #waline-comments-mount .wl-header {
  border-bottom: 1px dashed #e7dfe9 !important;
  gap: .45rem;
}
.waline-comments #waline-comments-mount .wl-header-item,
.waline-comments #waline-comments-mount .wl-header-item label,
.waline-comments #waline-comments-mount .wl-header-item input,
.waline-comments #waline-comments-mount .wl-input,
.waline-comments #waline-comments-mount textarea,
.waline-comments #waline-comments-mount .wl-textarea {
  font-family: Georgia, "Times New Roman", serif !important;
  color: #6d5b7d !important;
}
.waline-comments #waline-comments-mount .wl-header-item:nth-child(1) label,
.waline-comments #waline-comments-mount .wl-header-item:nth-child(1) input {
  color: #a77fc8 !important;
}
.waline-comments #waline-comments-mount .wl-header-item:nth-child(2) label,
.waline-comments #waline-comments-mount .wl-header-item:nth-child(2) input {
  color: #d28eae !important;
}
.waline-comments #waline-comments-mount .wl-header-item:nth-child(3) label,
.waline-comments #waline-comments-mount .wl-header-item:nth-child(3) input {
  color: #8e9fc9 !important;
}
.waline-comments #waline-comments-mount .wl-header-item input,
.waline-comments #waline-comments-mount textarea,
.waline-comments #waline-comments-mount .wl-textarea {
  border-color: #e6dce9 !important;
  background: #fff !important;
}
.waline-comments #waline-comments-mount textarea::placeholder,
.waline-comments #waline-comments-mount input::placeholder {
  color: #b49ebd !important;
  opacity: 1;
}
.waline-comments #waline-comments-mount .wl-btn,
.waline-comments #waline-comments-mount .wl-btn.primary {
  border: 1px solid #d9c9eb !important;
  background: #fff0f5 !important;
  color: #806493 !important;
  font-family: Georgia, "Times New Roman", serif !important;
  font-weight: 600;
}
.waline-comments #waline-comments-mount .wl-btn:hover,
.waline-comments #waline-comments-mount .wl-btn.primary:hover {
  border-color: #c8addf !important;
  background: #e2f1ff !important;
  color: #76558f !important;
  animation: none;
  transition: none;
}
.waline-comments #waline-comments-mount .wl-count,
.waline-comments #waline-comments-mount .wl-meta,
.waline-comments #waline-comments-mount .wl-sort {
  color: #9a87a8 !important;
  font-family: Georgia, "Times New Roman", serif !important;
}
.waline-comments #waline-comments-mount .wl-nick {
  color: #9873b7 !important;
}
.waline-comments #waline-comments-mount .wl-content {
  color: #65576f !important;
  font-family: Georgia, "Times New Roman", serif !important;
}
.waline-comments #waline-comments-mount .wl-reaction-count,
.waline-comments #waline-comments-mount .wl-reaction-vote,
.waline-comments #waline-comments-mount .wl-reaction-list .wl-reaction-votes {
  border: 1px solid #e2d3ed !important;
  border-radius: .5rem !important;
  background: linear-gradient(110deg, #f5edff, #fff0f6, #edf6ff) !important;
  color: #8a6ca4 !important;
}
.waline-comments #waline-comments-mount .wl-card {
  border-color: #e8deed !important;
  background: #fff !important;
  padding: .75rem !important; 
}
.waline-comments #waline-comments-mount .wl-quote > .wl-card-item > .wl-card {
  border-left-color: #d8c2eb !important;
}
.waline-comments #waline-comments-mount .wl-avatar img,
.waline-comments #waline-comments-mount img.wl-avatar,
.waline-comments #waline-comments-mount .wl-user img {
  border-color: #eadced !important;
  background: linear-gradient(135deg, #fff2f7, #f1edff, #edf7ff) !important;
}

/* Pastel feeling panel and its outline use matching soft corners. */
.waline-comments .waline-feeling-prompt {
  border-radius: .5rem !important;
}
.waline-comments .waline-feeling-chip {
  border-radius: .5rem !important;
}

/* Disable easing and transitions anywhere inside the comment box while hovered. */
.waline-comments #waline-comments-mount:hover,
.waline-comments #waline-comments-mount:hover * {
  transition: none !important;
  animation: none !important;
}

/* ===== Override Waline admin buttons with sticky-note style ===== */

.wl-admin-actions {
  display: flex !important;
  flex-wrap: nowrap !important;
  align-items: center !important;
  gap: 0.55rem !important;
  margin: 0.5rem 0 !important;
}

.wl-comment-status {
  display: flex !important;
  gap: 0.55rem !important;
  margin: 0 !important;
  padding: 0 !important;
}

/* Individual tilts */
.wl-comment-status .wl-btn:nth-child(1) { transform: rotate(-1.5deg) !important; }
.wl-comment-status .wl-btn:nth-child(2) { transform: rotate(1.1deg) !important; }
.wl-comment-status .wl-btn:nth-child(3) { transform: rotate(-0.8deg) !important; }
.wl-admin-actions .wl-sticky            { transform: rotate(1.4deg) !important; }

/* Optional admin login. Logged-in row: avatar, name, then a small square
   log-out button, all on one line. */
.waline-comments #waline-comments-mount .wl-login-info {
  display: flex !important;
  flex-direction: row !important;
  align-items: center !important;
  gap: .5rem !important;
  max-width: 100% !important;
  margin: 0 0 .75rem !important;
  text-align: left !important;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-avatar {
  display: contents !important;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-avatar > a {
  order: 1;
  display: block;
  line-height: 0;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-login-nick {
  order: 2;
  font-weight: 700;
  font-size: .85rem;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-logout-btn {
  position: static !important;
  order: 3;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: 1.6rem !important;
  height: 1.6rem !important;
  min-width: 1.6rem !important;
  margin: 0 0 0 .15rem !important;
  padding: 0 !important;
  border: 2px solid #e2d2f3 !important;
  background: #fff8fc !important;
  color: #81708f !important;
  cursor: pointer;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-logout-btn:hover {
  border-style: dotted !important;
  background: #f1edff !important;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-logout-btn svg {
  width: 12px;
  height: 12px;
}

/* Admin badge: Waline offsets it from its own avatar size, which is not this
   site's 2.7rem avatar, so it drifted on main comments and replies. Fix the
   avatar box and pin the badge to its bottom-right corner at every level. */
.waline-comments #waline-comments-mount .wl-card-item .wl-user {
  position: relative !important;
  width: 2.7rem !important;
  height: 2.7rem !important;
  flex: 0 0 2.7rem !important;
}
.waline-comments #waline-comments-mount .wl-card-item .wl-user > svg,
.waline-comments #waline-comments-mount .wl-card-item .wl-user .verified-icon {
  position: absolute !important;
  top: auto !important;
  left: auto !important;
  inset-inline-start: auto !important;
  right: -4px !important;
  bottom: -4px !important;
  z-index: 2 !important;
  display: block !important;
  width: 16px !important;
  height: 16px !important;
  margin: 0 !important;
  padding: 1px !important;
  box-sizing: content-box !important;
  transform: none !important;
  background: #fff !important;
}

/* Small explanation of the Login button under the comment box. */
.waline-comments .waline-login-note {
  margin: .75rem 0 0;
  color: #81708f;
  font-size: .7rem;
  line-height: 1.5;
}
.waline-comments .waline-login-note strong {
  color: #6b5a7a;
}

@media (max-width: 640px) {
  .waline-comments {
    margin-block: 1.5rem 1rem;
  }
  .waline-comments #waline-comments-mount {
    --waline-avatar-size: 2.7rem;
  }
}


/* FINAL WALINE SHAPE OVERRIDE:
   Absolutely every part of the comments section is square-cornered,
   including profile/avatar images. No circular avatar exception. */
.waline-comments,
.waline-comments *,
.waline-comments *::before,
.waline-comments *::after,
.waline-comments #waline-comments-mount,
.waline-comments #waline-comments-mount *,
.waline-comments #waline-comments-mount *::before,
.waline-comments #waline-comments-mount *::after,
.waline-comments .waline-feeling-prompt,
.waline-comments .waline-feeling-chip {
  border-radius: 0 !important;
}

.waline-comments #waline-comments-mount {
  --waline-avatar-radius: 0px;
}

/* Keep profile icons square and avoid clipping/circular masks. */
.waline-comments #waline-comments-mount .wl-avatar,
.waline-comments #waline-comments-mount img.wl-avatar,
.waline-comments #waline-comments-mount .wl-avatar img,
.waline-comments #waline-comments-mount .wl-user,
.waline-comments #waline-comments-mount .wl-user img {
  border-radius: 0 !important;
  overflow: visible !important;
  clip-path: none !important;
}

.waline-comments #waline-comments-mount img.wl-avatar,
.waline-comments #waline-comments-mount .wl-avatar img,
.waline-comments #waline-comments-mount .wl-user img {
  object-fit: contain !important;
}
/* Avatars get softly rounded corners (15px). This comes after the square-corner
   override above so it wins. */
.waline-comments #waline-comments-mount .wl-avatar img,
.waline-comments #waline-comments-mount img.wl-avatar,
.waline-comments #waline-comments-mount .wl-user img,
.waline-comments #waline-comments-mount .wl-login-info .wl-avatar > a {
  border-radius: 15px !important;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-avatar img {
  overflow: hidden !important;
}

/* Logged-in block: avatar, name and log-out button stacked in one centred
   column, with a sensible avatar size so the name no longer wraps. */
.waline-comments #waline-comments-mount .wl-login-info {
  flex-direction: column !important;
  align-items: center !important;
  justify-content: flex-start !important;
  gap: .4rem !important;
  width: 5rem !important;
  max-width: 5rem !important;
  margin: 0 .75rem .5rem 0 !important;
  text-align: center !important;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-avatar img {
  display: block !important;
  width: 3.5rem !important;
  height: 3.5rem !important;
  max-width: 3.5rem !important;
  object-fit: cover !important;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-login-nick {
  max-width: 100%;
  overflow-wrap: anywhere;
  white-space: normal;
  line-height: 1.25;
}
.waline-comments #waline-comments-mount .wl-login-info .wl-logout-btn {
  margin: 0 !important;
}

/* Avatars: no background fill behind the image. The box is sized to the
   avatar exactly, so the badge sits on its true bottom-right corner. */
.waline-comments #waline-comments-mount .wl-avatar img,
.waline-comments #waline-comments-mount img.wl-avatar,
.waline-comments #waline-comments-mount .wl-user img,
.waline-comments #waline-comments-mount .wl-user {
  background: none !important;
  background-color: transparent !important;
}
.waline-comments #waline-comments-mount .wl-card-item .wl-user {
  box-sizing: border-box !important;
}
.waline-comments #waline-comments-mount .wl-card-item .wl-user img {
  box-sizing: border-box !important;
  display: block !important;
  width: 100% !important;
  height: 100% !important;
}
.waline-comments #waline-comments-mount .wl-card-item .wl-user > svg,
.waline-comments #waline-comments-mount .wl-card-item .wl-user .verified-icon {
  right: -5px !important;
  bottom: -5px !important;
  border-radius: 50% !important;
}

/* A little room between Approved, Waiting and Spam. */
.waline-comments #waline-comments-mount .wl-comment-status {
  display: flex !important;
  flex-wrap: wrap !important;
  justify-content: flex-end !important;
}
.waline-comments #waline-comments-mount .wl-comment-status .wl-btn,
.waline-comments #waline-comments-mount .wl-btn.wl-approved,
.waline-comments #waline-comments-mount .wl-btn.wl-waiting,
.waline-comments #waline-comments-mount .wl-btn.wl-spam {
  margin: 0 !important;
}
.waline-comments #waline-comments-mount .wl-btn.wl-approved + .wl-btn,
.waline-comments #waline-comments-mount .wl-btn.wl-waiting + .wl-btn {
  margin-inline-start: 0 !important;
}

/* ===== Force sticky-note style (very high specificity) ===== */

.wl-card .wl-admin-actions,
.wl-admin-actions.wl-admin-actions {
  display: flex !important;
  flex-wrap: nowrap !important;
  align-items: center !important;
  gap: 8px !important;
  padding: 6px 0 !important;
  margin: 0.35rem 0 !important;
}

.wl-card .wl-comment-status,
.wl-comment-status {
  display: flex !important;
  gap: 8px !important;
  margin: 0 !important;
  padding: 0 !important;
}

/* Force every button to be small sticky notes */
.wl-card .wl-admin-actions button,
.wl-card .wl-admin-actions .wl-btn,
.wl-admin-actions button,
.wl-admin-actions .wl-btn,
.wl-comment-status button,
.wl-comment-status .wl-btn {
  all: unset !important;                     /* reset almost everything */
  display: inline-block !important;
  position: relative !important;
  box-sizing: border-box !important;

  min-width: 48px !important;
  min-height: 38px !important;
  padding: 8px 7px 5px !important;
  margin: 0 !important;

  border: none !important;
  border-radius: 2px 2px 10px 2px / 2px 2px 4px 2px !important;
  outline: none !important;

  font-family: "Comic Sans MS", "Segoe Print", cursive !important;
  font-size: 11px !important;
  font-weight: 600 !important;
  line-height: 1.15 !important;
  text-align: center !important;
  white-space: nowrap !important;
  cursor: pointer !important;

  box-shadow: 2px 3px 5px rgba(0, 0, 0, 0.18) !important;
  transition: transform 0.15s ease, box-shadow 0.15s ease !important;
}

/* Tape strip */
.wl-card .wl-admin-actions button::before,
.wl-admin-actions button::before,
.wl-comment-status button::before {
  content: "" !important;
  position: absolute !important;
  top: -4px !important;
  left: 50% !important;
  width: 24px !important;
  height: 9px !important;
  background: rgba(255, 255, 255, 0.7) !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12) !important;
  transform: translateX(-50%) rotate(2deg) !important;
  border-radius: 1px !important;
  pointer-events: none !important;
}

/* Individual colors + tilt */
.wl-card .wl-admin-actions .wl-approved,
.wl-admin-actions .wl-approved,
button.wl-approved {
  background: linear-gradient(175deg, #ffd6e7, #ffc2d9) !important;
  color: #9b3a6b !important;
  transform: rotate(-2.2deg) !important;
}

.wl-card .wl-admin-actions .wl-waiting,
.wl-admin-actions .wl-waiting,
button.wl-waiting {
  background: linear-gradient(175deg, #d4f5d8, #b8ebc0) !important;
  color: #2f6b3a !important;
  transform: rotate(1.8deg) !important;
}

.wl-card .wl-admin-actions .wl-spam,
.wl-admin-actions .wl-spam,
button.wl-spam {
  background: linear-gradient(175deg, #d6e8ff, #c0d9ff) !important;
  color: #2a4f8f !important;
  transform: rotate(-1.4deg) !important;
}

.wl-card .wl-admin-actions .wl-sticky,
.wl-admin-actions .wl-sticky,
button.wl-sticky {
  background: linear-gradient(175deg, #ffe8c2, #ffd9a0) !important;
  color: #8a5a1a !important;
  transform: rotate(2deg) !important;
}

/* Hover */
.wl-card .wl-admin-actions button:hover,
.wl-admin-actions button:hover,
.wl-comment-status button:hover {
  transform: rotate(0deg) translateY(-2px) !important;
  box-shadow: 3px 6px 10px rgba(0, 0, 0, 0.22) !important;
  z-index: 2 !important;
}

/* Disabled */
.wl-card .wl-admin-actions button:disabled,
.wl-admin-actions button:disabled {
  opacity: 0.55 !important;
  transform: none !important;
  cursor: default !important;
  box-shadow: 1px 2px 3px rgba(0, 0, 0, 0.1) !important;
}
/* ===== Force sticky-note style (very high specificity) ===== */


/* Pastel sticky-note fills for Waline moderation buttons.
   Match the status classes directly: Waline does not guarantee a .wl-btn class. */
.waline-comments #waline-comments-mount .wl-card .wl-admin-actions .wl-approved,
.waline-comments #waline-comments-mount .wl-admin-actions .wl-approved,
.waline-comments #waline-comments-mount .wl-comment-status .wl-approved,
.waline-comments #waline-comments-mount button.wl-approved,
.waline-comments #waline-comments-mount .wl-approved {
  background: linear-gradient(160deg, #fff0f5, #f9dce8) !important;
  background-color: #f9dce8 !important;
  color: #8c526b !important;
  border-color: #efbfd0 !important;
}
.waline-comments #waline-comments-mount .wl-card .wl-admin-actions .wl-waiting,
.waline-comments #waline-comments-mount .wl-admin-actions .wl-waiting,
.waline-comments #waline-comments-mount .wl-comment-status .wl-waiting,
.waline-comments #waline-comments-mount button.wl-waiting,
.waline-comments #waline-comments-mount .wl-waiting {
  background: linear-gradient(160deg, #f5f8df, #e7efc6) !important;
  background-color: #e7efc6 !important;
  color: #687546 !important;
  border-color: #d3dfad !important;
}
.waline-comments #waline-comments-mount .wl-card .wl-admin-actions .wl-spam,
.waline-comments #waline-comments-mount .wl-admin-actions .wl-spam,
.waline-comments #waline-comments-mount .wl-comment-status .wl-spam,
.waline-comments #waline-comments-mount button.wl-spam,
.waline-comments #waline-comments-mount .wl-spam {
  background: linear-gradient(160deg, #edf4ff, #dceaff) !important;
  background-color: #dceaff !important;
  color: #536f9d !important;
  border-color: #bfd4f2 !important;
}
.waline-comments #waline-comments-mount .wl-card .wl-admin-actions .wl-sticky,
.waline-comments #waline-comments-mount .wl-admin-actions .wl-sticky,
.waline-comments #waline-comments-mount .wl-comment-status .wl-sticky,
.waline-comments #waline-comments-mount button.wl-sticky,
.waline-comments #waline-comments-mount .wl-sticky {
  background: linear-gradient(160deg, #fff6df, #ffe9bd) !important;
  background-color: #ffe9bd !important;
  color: #8a6841 !important;
  border-color: #f0d39d !important;
}
`

WalineComments.afterDOMLoaded = walineClientScript

export default (() => WalineComments) satisfies QuartzComponentConstructor
