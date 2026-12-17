
function resolveApiUrl() {
    const normalize = (url) => url.trim().replace(/\/+$/, '');

    if (typeof window !== 'undefined') {
        const configUrl = window.CONNECTLY_CONFIG && typeof window.CONNECTLY_CONFIG.API_URL === 'string'
            ? normalize(window.CONNECTLY_CONFIG.API_URL)
            : '';
        if (configUrl) {
            return configUrl;
        }
    }

    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        const metaEl = document.querySelector('meta[name="connectly-api-url"]');
        const metaUrl = metaEl && typeof metaEl.getAttribute === 'function'
            ? normalize(metaEl.getAttribute('content') || '')
            : '';
        if (metaUrl) {
            return metaUrl;
        }
    }

    if (typeof window !== 'undefined' && window.location) {
        const { protocol, hostname, origin } = window.location;
        const isLocal =
            protocol === 'file:' ||
            hostname === 'localhost' ||
            hostname === '127.0.0.1' ||
            hostname === '';

        if (isLocal) {
            return 'http://localhost:5000/api';
        }

        if (origin && origin !== 'null') {
            return `${normalize(origin)}/api`;
        }
    }

    return 'http://localhost:5000/api';
}

const API_URL = resolveApiUrl();

const STORAGE_KEYS = {
    USER_ID: 'connectly_user_id',
    USER: 'connectly_user',
    TOKEN: 'connectly_token'
};

let activeAuthView = 'login';
let activeMainView = 'feed';
let activeProfileUserId = null;
let activeProfileData = null;
let lastSearchQuery = '';
let notificationPollTimer = null;
let toastHideTimer = null;

function showToast(message, type = 'success') {
    const toast = document.getElementById('toastMessage');
    if (!toast) return;

    toast.textContent = message;
    toast.classList.remove('hidden', 'success', 'error');
    toast.classList.add(type === 'error' ? 'error' : 'success');

    if (toastHideTimer !== null && typeof clearTimeout === 'function') {
        clearTimeout(toastHideTimer);
    }
    if (typeof setTimeout === 'function') {
        toastHideTimer = setTimeout(() => {
            toast.classList.add('hidden');
        }, 3500);
    }
}

function getCurrentUser() {
    try {
        const rawUser = localStorage.getItem(STORAGE_KEYS.USER);
        return rawUser ? JSON.parse(rawUser) : null;
    } catch (error) {
        return null;
    }
}

function getAuthToken() {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    return typeof token === 'string' && token.trim() ? token.trim() : null;
}

function getAuthHeaders(includeContentType = false) {
    const headers = {};
    if (includeContentType) {
        headers['Content-Type'] = 'application/json';
    }
    const token = getAuthToken();
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }
    return headers;
}

async function safeParseJson(response) {
    if (typeof response.text === 'function') {
        const text = await response.text();
        if (!text) return {};
        try {
            return JSON.parse(text);
        } catch (_) {
            return {};
        }
    }
    if (typeof response.json === 'function') {
        try {
            return await response.json();
        } catch (_) {
            return {};
        }
    }
    return {};
}

function handleUnauthorizedResponse(response) {
    if (response && response.status === 401) {
        clearLoggedInUser();
        stopNotificationPolling();
        closeNotificationsDropdown();
        updateNotificationBadge(0);
        switchAuthView('login');
        showAuthMessage('Your session expired. Please log in again.', 'error');
        showToast('Your session expired. Please log in again.', 'error');
        updateAuthUI();
        return true;
    }
    return false;
}

function getCurrentUserId() {
    if (!getAuthToken()) {
        return null;
    }
    const user = getCurrentUser();
    const rawId = user && user.user_id !== undefined
        ? user.user_id
        : localStorage.getItem(STORAGE_KEYS.USER_ID);
    const parsedId = Number(rawId);
    return Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
}

function saveLoggedInUser(user, token) {
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    localStorage.setItem(STORAGE_KEYS.USER_ID, String(user.user_id));
    if (typeof token === 'string' && token.trim()) {
        localStorage.setItem(STORAGE_KEYS.TOKEN, token.trim());
    }
}

function clearLoggedInUser() {
    localStorage.removeItem(STORAGE_KEYS.USER);
    localStorage.removeItem(STORAGE_KEYS.USER_ID);
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
}

function showSectionMessage(elementId, message, type) {
    const messageEl = document.getElementById(elementId);
    if (!messageEl) return;

    messageEl.textContent = message;
    messageEl.classList.remove('hidden', 'success', 'error');
    messageEl.classList.add(type === 'success' ? 'success' : 'error');
}

function clearSectionMessage(elementId) {
    const messageEl = document.getElementById(elementId);
    if (!messageEl) return;

    messageEl.textContent = '';
    messageEl.classList.add('hidden');
    messageEl.classList.remove('success', 'error');
}

function showAuthMessage(message, type) {
    showSectionMessage('authMessage', message, type);

    const authSection = document.getElementById('authSection');
    if (authSection) {
        authSection.classList.remove('hidden');
    }
}

function clearAuthMessage() {
    clearSectionMessage('authMessage');
}

function switchAuthView(view) {
    activeAuthView = view === 'register' ? 'register' : 'login';

    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const loginTabBtn = document.getElementById('loginTabBtn');
    const registerTabBtn = document.getElementById('registerTabBtn');
    const showLoginNavBtn = document.getElementById('showLoginNavBtn');
    const showRegisterNavBtn = document.getElementById('showRegisterNavBtn');

    const isLogin = activeAuthView === 'login';

    if (loginForm) loginForm.classList.toggle('hidden', !isLogin);
    if (registerForm) registerForm.classList.toggle('hidden', isLogin);

    if (loginTabBtn) {
        loginTabBtn.classList.toggle('active', isLogin);
        loginTabBtn.setAttribute('aria-selected', String(isLogin));
    }
    if (registerTabBtn) {
        registerTabBtn.classList.toggle('active', !isLogin);
        registerTabBtn.setAttribute('aria-selected', String(!isLogin));
    }
    if (showLoginNavBtn) showLoginNavBtn.classList.toggle('active', isLogin);
    if (showRegisterNavBtn) showRegisterNavBtn.classList.toggle('active', !isLogin);
}

function setMainView(view) {
    activeMainView = ['feed', 'profile', 'discover'].includes(view) ? view : 'feed';

    const postSection = document.getElementById('postSection');
    const feedSection = document.getElementById('feedSection');
    const profileSection = document.getElementById('profileSection');
    const discoverSection = document.getElementById('discoverSection');

    const navFeedBtn = document.getElementById('navFeedBtn');
    const navProfileBtn = document.getElementById('navProfileBtn');
    const navDiscoverBtn = document.getElementById('navDiscoverBtn');

    if (postSection) postSection.classList.toggle('hidden', activeMainView !== 'feed');
    if (feedSection) feedSection.classList.toggle('hidden', activeMainView !== 'feed');
    if (profileSection) profileSection.classList.toggle('hidden', activeMainView !== 'profile');
    if (discoverSection) discoverSection.classList.toggle('hidden', activeMainView !== 'discover');

    if (navFeedBtn) navFeedBtn.classList.toggle('active', activeMainView === 'feed');
    if (navProfileBtn) navProfileBtn.classList.toggle('active', activeMainView === 'profile');
    if (navDiscoverBtn) navDiscoverBtn.classList.toggle('active', activeMainView === 'discover');
}

function updateAuthUI() {
    const user = getCurrentUser();
    const userId = getCurrentUserId();
    const isLoggedIn = Boolean(userId);

    const authSection = document.getElementById('authSection');
    const authTabs = document.querySelector('.auth-tabs');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const authMessage = document.getElementById('authMessage');
    const loggedInUserLabel = document.getElementById('loggedInUserLabel');
    const navProfileBtn = document.getElementById('navProfileBtn');
    const notificationWrapper = document.getElementById('notificationWrapper');
    const showLoginNavBtn = document.getElementById('showLoginNavBtn');
    const showRegisterNavBtn = document.getElementById('showRegisterNavBtn');
    const logoutButton = document.getElementById('logoutButton');
    const postAuthHint = document.getElementById('postAuthHint');

    if (isLoggedIn) {
        const displayName = user && user.username ? user.username : `User #${userId}`;
        if (loggedInUserLabel) {
            loggedInUserLabel.textContent = `Signed in as ${displayName}`;
            loggedInUserLabel.classList.remove('hidden');
        }
        if (navProfileBtn) navProfileBtn.classList.remove('hidden');
        if (notificationWrapper) notificationWrapper.classList.remove('hidden');
        if (showLoginNavBtn) showLoginNavBtn.classList.add('hidden');
        if (showRegisterNavBtn) showRegisterNavBtn.classList.add('hidden');
        if (logoutButton) logoutButton.classList.remove('hidden');
        if (postAuthHint) postAuthHint.classList.add('hidden');

        if (authTabs) authTabs.classList.add('hidden');
        if (loginForm) loginForm.classList.add('hidden');
        if (registerForm) registerForm.classList.add('hidden');
        if (authSection) {
            const hasMessage = authMessage && !authMessage.classList.contains('hidden');
            authSection.classList.toggle('hidden', !hasMessage);
        }

        startNotificationPolling();
        loadNotifications({ markAsRead: false });
    } else {
        if (loggedInUserLabel) {
            loggedInUserLabel.textContent = '';
            loggedInUserLabel.classList.add('hidden');
        }
        if (navProfileBtn) navProfileBtn.classList.add('hidden');
        if (notificationWrapper) notificationWrapper.classList.add('hidden');
        if (showLoginNavBtn) showLoginNavBtn.classList.remove('hidden');
        if (showRegisterNavBtn) showRegisterNavBtn.classList.remove('hidden');
        if (logoutButton) logoutButton.classList.add('hidden');
        if (postAuthHint) postAuthHint.classList.remove('hidden');

        if (authSection) authSection.classList.remove('hidden');
        if (authTabs) authTabs.classList.remove('hidden');
        stopNotificationPolling();
        closeNotificationsDropdown();
        updateNotificationBadge(0);
        switchAuthView(activeAuthView);
    }

    setMainView(activeMainView);
}

async function handleRegister(event) {
    event.preventDefault();
    clearAuthMessage();

    const usernameInput = document.getElementById('registerUsername');
    const emailInput = document.getElementById('registerEmail');
    const passwordInput = document.getElementById('registerPassword');
    const submitBtn = document.getElementById('registerSubmitBtn');

    const username = usernameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!username || !email || !password) {
        showAuthMessage('Username, email, and password are required.', 'error');
        return;
    }

    if (username.length < 3 || username.length > 50) {
        showAuthMessage('Username must be between 3 and 50 characters.', 'error');
        return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showAuthMessage('Please enter a valid email address.', 'error');
        return;
    }

    if (password.length < 6) {
        showAuthMessage('Password must be at least 6 characters long.', 'error');
        return;
    }

    submitBtn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/auth/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                username,
                email,
                password
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Registration failed.');
        }

        document.getElementById('registerForm').reset();
        switchAuthView('login');

        const loginEmailInput = document.getElementById('loginEmail');
        const loginPasswordInput = document.getElementById('loginPassword');
        if (loginEmailInput) {
            loginEmailInput.value = (data.user && data.user.email) || email;
        }
        if (loginPasswordInput) {
            loginPasswordInput.focus();
        }

        showAuthMessage(
            data.message || 'User registered successfully. Please log in.',
            'success'
        );
    } catch (error) {
        showAuthMessage(error.message || 'Could not complete registration.', 'error');
    } finally {
        submitBtn.disabled = false;
    }
}

async function handleLogin(event) {
    event.preventDefault();
    clearAuthMessage();

    const emailInput = document.getElementById('loginEmail');
    const passwordInput = document.getElementById('loginPassword');
    const submitBtn = document.getElementById('loginSubmitBtn');

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
        showAuthMessage('Email and password are required.', 'error');
        return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showAuthMessage('Please enter a valid email address.', 'error');
        return;
    }

    submitBtn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                email,
                password
            })
        });

        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Invalid email or password.');
        }

        if (!data.user || !data.user.user_id || !data.token) {
            throw new Error('Login response did not include authentication credentials.');
        }

        saveLoggedInUser(data.user, data.token);
        document.getElementById('loginForm').reset();
        showAuthMessage(data.message || 'Login successful.', 'success');
        updateAuthUI();
        loadPosts();
    } catch (error) {
        showAuthMessage(error.message || 'Could not log in.', 'error');
    } finally {
        submitBtn.disabled = false;
    }
}

function handleLogout() {
    clearLoggedInUser();
    stopNotificationPolling();
    closeNotificationsDropdown();
    updateNotificationBadge(0);
    clearSectionMessage('postMessage');
    activeProfileUserId = null;
    activeProfileData = null;
    activeMainView = 'feed';
    switchAuthView('login');
    showAuthMessage('You have been logged out.', 'success');
    updateAuthUI();
    loadPosts();
}

function updateNotificationBadge(unreadCount) {
    const badge = document.getElementById('notificationUnreadBadge');
    if (!badge) return;

    const count = Number(unreadCount) || 0;
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.classList.toggle('hidden', count <= 0);
}

function closeNotificationsDropdown() {
    const dropdown = document.getElementById('notificationsDropdown');
    const bellBtn = document.getElementById('navNotificationsBtn');
    if (dropdown) dropdown.classList.add('hidden');
    if (bellBtn) bellBtn.setAttribute('aria-expanded', 'false');
}

function formatNotificationTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    return Number.isNaN(date.getTime()) ? String(timestamp) : date.toLocaleString();
}

function renderNotifications(notifications) {
    const listEl = document.getElementById('notificationsList');
    if (!listEl) return;

    listEl.innerHTML = '';

    if (!Array.isArray(notifications) || notifications.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'notifications-empty';
        empty.textContent = 'No notifications yet.';
        listEl.appendChild(empty);
        return;
    }

    notifications.forEach((notification) => {
        const item = document.createElement('div');
        item.className = `notification-item${notification.is_read ? '' : ' unread'}`;

        const avatarImg = document.createElement('img');
        avatarImg.className = 'mini-avatar hidden';
        const avatarFallback = document.createElement('div');
        avatarFallback.className = 'mini-avatar-fallback';
        renderAvatar(avatarImg, avatarFallback, {
            username: notification.actor_username,
            profile_image: notification.actor_profile_image
        });

        const content = document.createElement('div');
        content.className = 'notification-content';

        const text = document.createElement('div');
        text.className = 'notification-text';
        const actorStrong = document.createElement('strong');
        actorStrong.textContent = notification.actor_username || 'Someone';
        text.appendChild(actorStrong);
        text.appendChild(document.createTextNode(` ${notification.message || ''}`));
        content.appendChild(text);

        if (notification.post_content) {
            const snippet = document.createElement('div');
            snippet.className = 'notification-snippet';
            snippet.textContent = `"${notification.post_content}"`;
            content.appendChild(snippet);
        }

        const timeEl = document.createElement('div');
        timeEl.className = 'notification-time';
        timeEl.textContent = formatNotificationTime(notification.created_at);
        content.appendChild(timeEl);

        item.appendChild(avatarImg);
        item.appendChild(avatarFallback);
        item.appendChild(content);

        item.addEventListener('click', () => {
            closeNotificationsDropdown();
            if (notification.type === 'follow' && notification.actor_id) {
                openUserProfile(notification.actor_id);
            } else {
                setMainView('feed');
                loadPosts();
            }
        });

        listEl.appendChild(item);
    });
}

async function markAllNotificationsRead(userId) {
    try {
        const response = await fetch(`${API_URL}/notifications/read`, {
            method: 'PUT',
            headers: getAuthHeaders(true),
            body: JSON.stringify({ user_id: userId })
        });

        if (handleUnauthorizedResponse(response)) return;

        if (response.ok) {
            const data = await safeParseJson(response);
            updateNotificationBadge(data.unread_count ?? 0);
        }
    } catch (error) {
        console.error('Failed to mark notifications as read:', error);
    }
}

async function loadNotifications(options = {}) {
    const { markAsRead = false } = options;
    const userId = getCurrentUserId();
    if (!userId) {
        updateNotificationBadge(0);
        return;
    }

    clearSectionMessage('notificationsMessage');

    try {
        const response = await fetch(`${API_URL}/notifications?user_id=${encodeURIComponent(userId)}`, {
            headers: getAuthHeaders(false)
        });
        if (handleUnauthorizedResponse(response)) return;
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Unable to load notifications.');
        }

        const notifications = Array.isArray(data.notifications) ? data.notifications : [];
        const unreadCount = Number(data.unread_count) || 0;
        updateNotificationBadge(unreadCount);

        const dropdown = document.getElementById('notificationsDropdown');
        const isDropdownOpen = dropdown && !dropdown.classList.contains('hidden');
        if (markAsRead || isDropdownOpen) {
            renderNotifications(notifications);
        }

        if (markAsRead && unreadCount > 0) {
            await markAllNotificationsRead(userId);
        }
    } catch (error) {
        showSectionMessage(
            'notificationsMessage',
            error.message || 'Could not load notifications.',
            'error'
        );
    }
}

async function toggleNotificationsDropdown() {
    const userId = requireLoggedInUserId();
    if (!userId) return;

    const dropdown = document.getElementById('notificationsDropdown');
    const bellBtn = document.getElementById('navNotificationsBtn');
    if (!dropdown) return;

    const willOpen = dropdown.classList.contains('hidden');
    if (willOpen) {
        dropdown.classList.remove('hidden');
        if (bellBtn) bellBtn.setAttribute('aria-expanded', 'true');
        await loadNotifications({ markAsRead: true });
    } else {
        closeNotificationsDropdown();
    }
}

function startNotificationPolling() {
    stopNotificationPolling();
    if (typeof setInterval === 'function') {
        notificationPollTimer = setInterval(() => {
            if (getCurrentUserId()) {
                loadNotifications({ markAsRead: false });
            }
        }, 30000);
    }
}

function stopNotificationPolling() {
    if (notificationPollTimer !== null && typeof clearInterval === 'function') {
        clearInterval(notificationPollTimer);
        notificationPollTimer = null;
    }
}

function renderAvatar(imgEl, fallbackEl, user) {
    const username = (user && user.username) ? user.username : 'User';
    const initial = username.trim().charAt(0).toUpperCase() || 'U';
    fallbackEl.textContent = initial;

    const imageUrl = user && typeof user.profile_image === 'string' ? user.profile_image.trim() : '';
    const isSafeImageUrl = imageUrl && /^https?:\/\//i.test(imageUrl);
    if (isSafeImageUrl) {
        imgEl.src = imageUrl;
        imgEl.alt = `${username}'s profile image`;
        imgEl.classList.remove('hidden');
        fallbackEl.classList.add('hidden');
        imgEl.onerror = () => {
            imgEl.classList.add('hidden');
            fallbackEl.classList.remove('hidden');
        };
    } else {
        imgEl.removeAttribute('src');
        imgEl.classList.add('hidden');
        fallbackEl.classList.remove('hidden');
    }
}

function renderPostCard(post, options = {}) {
    const { allowAuthorProfileClick = true } = options;
    const card = document.createElement('div');
    card.className = 'post-card';

    const cardHeader = document.createElement('div');
    cardHeader.className = 'post-card-header';

    const avatarImg = document.createElement('img');
    avatarImg.className = 'mini-avatar hidden';
    const avatarFallback = document.createElement('div');
    avatarFallback.className = 'mini-avatar-fallback';
    renderAvatar(avatarImg, avatarFallback, {
        username: post.username,
        profile_image: post.profile_image
    });

    const authorMeta = document.createElement('div');
    authorMeta.className = 'post-author-meta';

    if (allowAuthorProfileClick && post.user_id) {
        const authorBtn = document.createElement('button');
        authorBtn.type = 'button';
        authorBtn.className = 'post-author-btn';
        authorBtn.textContent = post.username || 'User';
        authorBtn.addEventListener('click', () => openUserProfile(post.user_id));
        authorMeta.appendChild(authorBtn);
    } else {
        const authorName = document.createElement('span');
        authorName.className = 'post-author-name';
        authorName.textContent = post.username || 'User';
        authorMeta.appendChild(authorName);
    }

    if (post.created_at) {
        const meta = document.createElement('div');
        meta.className = 'post-meta';
        const parsedDate = new Date(post.created_at);
        meta.textContent = Number.isNaN(parsedDate.getTime())
            ? String(post.created_at)
            : parsedDate.toLocaleString();
        authorMeta.appendChild(meta);
    }

    cardHeader.appendChild(avatarImg);
    cardHeader.appendChild(avatarFallback);
    cardHeader.appendChild(authorMeta);

    const content = document.createElement('p');
    content.className = 'post-body-text';
    content.textContent = post.content;

    card.appendChild(cardHeader);
    card.appendChild(content);

    if (post.post_id) {
        const actions = document.createElement('div');
        actions.className = 'post-actions';

        const isLiked = Boolean(post.is_liked);
        const likeCount = Number(post.like_count) || 0;
        const commentCount = Number(post.comment_count) || 0;

        const likeBtn = document.createElement('button');
        likeBtn.type = 'button';
        likeBtn.className = isLiked ? 'post-action-btn like-action-btn liked' : 'post-action-btn like-action-btn';
        likeBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="${isLiked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg><span>${isLiked ? 'Liked' : 'Like'} (${likeCount})</span>`;
        likeBtn.addEventListener('click', () => {
            if (isLiked) {
                unlikePost(post.post_id);
            } else {
                likePost(post.post_id);
            }
        });

        const commentsBtn = document.createElement('button');
        commentsBtn.type = 'button';
        commentsBtn.className = 'post-action-btn';
        commentsBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg><span>Comments (${commentCount})</span>`;

        const commentsBox = document.createElement('div');
        commentsBox.className = 'post-comments-box hidden';

        const commentsList = document.createElement('div');
        commentsList.className = 'post-comments-list';

        const commentForm = document.createElement('form');
        commentForm.className = 'comment-form';

        const commentInput = document.createElement('input');
        commentInput.type = 'text';
        commentInput.placeholder = 'Write a comment...';

        const commentSubmit = document.createElement('button');
        commentSubmit.type = 'submit';
        commentSubmit.textContent = 'Comment';

        commentForm.appendChild(commentInput);
        commentForm.appendChild(commentSubmit);
        commentsBox.appendChild(commentsList);
        commentsBox.appendChild(commentForm);

        async function loadPostCommentsList() {
            commentsList.innerHTML = '<p>Loading comments...</p>';
            try {
                const res = await fetch(`${API_URL}/posts/${post.post_id}/comments`);
                const comments = await res.json();
                commentsList.innerHTML = '';
                if (!Array.isArray(comments) || comments.length === 0) {
                    commentsList.innerHTML = '<p>No comments yet.</p>';
                } else {
                    comments.forEach(c => {
                        const item = document.createElement('div');
                        item.className = 'comment-item';
                        const author = document.createElement('strong');
                        author.textContent = `${c.username || 'User'}: `;
                        item.appendChild(author);
                        item.appendChild(document.createTextNode(c.comment_text || ''));
                        commentsList.appendChild(item);
                    });
                }
                commentsBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg><span>Comments (${Array.isArray(comments) ? comments.length : commentCount})</span>`;
            } catch (err) {
                commentsList.innerHTML = '<p>Could not load comments.</p>';
            }
        }

        commentsBtn.addEventListener('click', async () => {
            const willOpen = commentsBox.classList.contains('hidden');
            commentsBox.classList.toggle('hidden', !willOpen);
            if (willOpen) {
                await loadPostCommentsList();
            }
        });

        commentForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const ok = await addComment(post.post_id, commentInput.value, { skipFeedReload: true });
            if (ok) {
                commentInput.value = '';
                await loadPostCommentsList();
            }
        });

        actions.appendChild(likeBtn);
        actions.appendChild(commentsBtn);
        card.appendChild(actions);
        card.appendChild(commentsBox);
    }

    return card;
}

// Load all posts
async function loadPosts() {
    const container = document.getElementById('postsContainer');
    const viewerId = getCurrentUserId();
    const queryString = viewerId ? `?viewer_id=${encodeURIComponent(viewerId)}` : '';

    try {
        const response = await fetch(`${API_URL}/posts${queryString}`, {
            headers: getAuthHeaders(false)
        });

        if (!response.ok) {
            throw new Error('Unable to load posts');
        }
        const data = await response.json();
        const posts = Array.isArray(data)
            ? data
            : (data && Array.isArray(data.posts) ? data.posts : []);

        container.innerHTML = '';

        if (posts.length === 0) {
            container.innerHTML = '<p class="empty-state">No posts yet. Create the first post!</p>';
            return;
        }

        posts.forEach(post => {
            container.appendChild(renderPostCard(post));
        });

    } catch (error) {
        console.error(error);
        container.textContent = 'Could not load posts. Please try again.';
    }
}

function toggleBioEditor(show) {
    const editBioForm = document.getElementById('editBioForm');
    const bioInput = document.getElementById('bioInput');
    if (!editBioForm) return;

    if (show) {
        const currentBio = (activeProfileData && activeProfileData.user && activeProfileData.user.bio) || '';
        if (bioInput) {
            bioInput.value = currentBio;
            bioInput.focus();
        }
        editBioForm.classList.remove('hidden');
    } else {
        editBioForm.classList.add('hidden');
    }
}

function renderUserProfile(user, posts) {
    const currentUserId = getCurrentUserId();
    const isOwnProfile = Boolean(currentUserId && Number(user.user_id) === Number(currentUserId));

    const profileImage = document.getElementById('profileImage');
    const profileAvatarFallback = document.getElementById('profileAvatarFallback');
    const profileUsername = document.getElementById('profileUsername');
    const profileEmail = document.getElementById('profileEmail');
    const profileBio = document.getElementById('profileBio');
    const followerCountEl = document.getElementById('profileFollowerCount');
    const followingCountEl = document.getElementById('profileFollowingCount');
    const editBioToggleBtn = document.getElementById('editBioToggleBtn');
    const followToggleBtn = document.getElementById('followToggleBtn');
    const backToMyProfileBtn = document.getElementById('backToMyProfileBtn');
    const profilePostsHeading = document.getElementById('profilePostsHeading');
    const profilePostsContainer = document.getElementById('profilePostsContainer');

    renderAvatar(profileImage, profileAvatarFallback, user);

    profileUsername.textContent = user.username || 'User';
    profileEmail.textContent = user.email || '';
    profileBio.textContent = user.bio && user.bio.trim() ? user.bio : 'No bio added yet.';
    followerCountEl.textContent = String(user.follower_count ?? 0);
    followingCountEl.textContent = String(user.following_count ?? 0);

    if (isOwnProfile) {
        editBioToggleBtn.classList.remove('hidden');
        followToggleBtn.classList.add('hidden');
        backToMyProfileBtn.classList.add('hidden');
        saveLoggedInUser({
            ...(getCurrentUser() || {}),
            user_id: user.user_id,
            username: user.username,
            email: user.email,
            bio: user.bio,
            profile_image: user.profile_image
        });
    } else {
        editBioToggleBtn.classList.add('hidden');
        toggleBioEditor(false);
        backToMyProfileBtn.classList.toggle('hidden', !currentUserId);
        followToggleBtn.classList.remove('hidden');
        const isFollowing = Boolean(user.is_following);
        followToggleBtn.textContent = isFollowing ? 'Unfollow' : 'Follow';
        followToggleBtn.classList.toggle('unfollow-btn', isFollowing);
    }

    profilePostsHeading.textContent = isOwnProfile
        ? 'Your Posts'
        : `${user.username || 'User'}'s Posts`;
    profilePostsContainer.innerHTML = '';

    if (!Array.isArray(posts) || posts.length === 0) {
        profilePostsContainer.innerHTML = '<p>No posts yet.</p>';
        return;
    }

    posts.forEach(post => {
        profilePostsContainer.appendChild(
            renderPostCard(post, { allowAuthorProfileClick: false })
        );
    });
}

async function loadUserProfile(targetUserId, options = {}) {
    const { preserveMessage = false } = options;
    if (!preserveMessage) {
        clearSectionMessage('profileMessage');
    }

    const viewerId = getCurrentUserId();
    const queryString = viewerId ? `?viewer_id=${encodeURIComponent(viewerId)}` : '';

    try {
        const response = await fetch(`${API_URL}/users/${targetUserId}${queryString}`, {
            headers: getAuthHeaders(false)
        });
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Unable to load user profile.');
        }

        if (!data.user) {
            throw new Error('User profile data is missing.');
        }

        activeProfileUserId = data.user.user_id;
        activeProfileData = {
            user: data.user,
            posts: Array.isArray(data.posts) ? data.posts : []
        };

        renderUserProfile(activeProfileData.user, activeProfileData.posts);
    } catch (error) {
        showSectionMessage('profileMessage', error.message || 'Could not load profile.', 'error');
    }
}

async function openUserProfile(targetUserId) {
    toggleBioEditor(false);
    setMainView('profile');
    await loadUserProfile(targetUserId);
}

async function handleSaveBio(event) {
    event.preventDefault();
    clearSectionMessage('profileMessage');

    const userId = requireLoggedInUserId();
    if (!userId) return;

    const bioInput = document.getElementById('bioInput');
    const saveBioBtn = document.getElementById('saveBioBtn');
    const bio = bioInput.value.trim();

    if (bio.length > 500) {
        showSectionMessage('profileMessage', 'Bio must be 500 characters or fewer.', 'error');
        return;
    }

    saveBioBtn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/users/${userId}`, {
            method: 'PUT',
            headers: getAuthHeaders(true),
            body: JSON.stringify({ bio })
        });

        if (handleUnauthorizedResponse(response)) return;
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Could not update bio.');
        }

        toggleBioEditor(false);
        showSectionMessage('profileMessage', data.message || 'Bio updated successfully.', 'success');
        await loadUserProfile(userId, { preserveMessage: true });
    } catch (error) {
        showSectionMessage('profileMessage', error.message || 'Could not update bio.', 'error');
    } finally {
        saveBioBtn.disabled = false;
    }
}

async function toggleFollowUser(targetUserId, currentlyFollowing, triggerBtn, messageElementId) {
    const followerId = requireLoggedInUserId();
    if (!followerId) return;

    if (Number(targetUserId) === Number(followerId)) {
        showSectionMessage(messageElementId, 'You cannot follow yourself.', 'error');
        return;
    }

    if (triggerBtn) triggerBtn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/users/${targetUserId}/follow`, {
            method: currentlyFollowing ? 'DELETE' : 'POST',
            headers: getAuthHeaders(true),
            body: JSON.stringify({
                follower_id: followerId
            })
        });

        if (handleUnauthorizedResponse(response)) return;
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Follow action failed.');
        }

        showSectionMessage(
            messageElementId,
            data.message || (currentlyFollowing ? 'User unfollowed successfully.' : 'User followed successfully.'),
            'success'
        );

        if (activeMainView === 'profile' && Number(activeProfileUserId) === Number(targetUserId)) {
            await loadUserProfile(targetUserId, { preserveMessage: true });
        } else if (activeMainView === 'discover') {
            await searchUsers(lastSearchQuery, { preserveMessage: true });
        }
    } catch (error) {
        showSectionMessage(messageElementId, error.message || 'Unable to update follow status.', 'error');
    } finally {
        if (triggerBtn) triggerBtn.disabled = false;
    }
}

function renderUserSearchResults(users) {
    const container = document.getElementById('userSearchResults');
    const currentUserId = getCurrentUserId();
    container.innerHTML = '';

    if (!Array.isArray(users) || users.length === 0) {
        container.innerHTML = '<p>No matching users found.</p>';
        return;
    }

    users.forEach(user => {
        const card = document.createElement('div');
        card.className = 'user-result-card';

        const info = document.createElement('div');
        info.className = 'user-result-info';

        const avatarImg = document.createElement('img');
        avatarImg.className = 'mini-avatar hidden';
        const avatarFallback = document.createElement('div');
        avatarFallback.className = 'mini-avatar-fallback';
        renderAvatar(avatarImg, avatarFallback, user);

        const meta = document.createElement('div');
        meta.className = 'user-result-meta';

        const nameEl = document.createElement('h3');
        nameEl.textContent = user.username || 'User';

        const subEl = document.createElement('p');
        const bioSnippet = user.bio && user.bio.trim() ? ` • ${user.bio.trim()}` : '';
        subEl.textContent = `${user.follower_count ?? 0} Followers · ${user.following_count ?? 0} Following${bioSnippet}`;

        meta.appendChild(nameEl);
        meta.appendChild(subEl);
        info.appendChild(avatarImg);
        info.appendChild(avatarFallback);
        info.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'user-result-actions';

        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'secondary-btn';
        viewBtn.textContent = 'View Profile';
        viewBtn.addEventListener('click', () => openUserProfile(user.user_id));
        actions.appendChild(viewBtn);

        if (!currentUserId || Number(user.user_id) !== Number(currentUserId)) {
            const isFollowing = Boolean(user.is_following);
            const followBtn = document.createElement('button');
            followBtn.type = 'button';
            followBtn.className = isFollowing ? 'follow-btn unfollow-btn' : 'follow-btn';
            followBtn.textContent = isFollowing ? 'Unfollow' : 'Follow';
            followBtn.addEventListener('click', () => {
                toggleFollowUser(user.user_id, isFollowing, followBtn, 'discoverMessage');
            });
            actions.appendChild(followBtn);
        }

        card.appendChild(info);
        card.appendChild(actions);
        container.appendChild(card);
    });
}

async function searchUsers(query = '', options = {}) {
    const { preserveMessage = false } = options;
    if (!preserveMessage) {
        clearSectionMessage('discoverMessage');
    }

    lastSearchQuery = typeof query === 'string' ? query.trim() : '';
    const viewerId = getCurrentUserId();
    const params = new URLSearchParams();
    if (lastSearchQuery) {
        params.set('q', lastSearchQuery);
    }
    if (viewerId) {
        params.set('viewer_id', String(viewerId));
    }

    const querySuffix = params.toString() ? `?${params.toString()}` : '';

    try {
        const response = await fetch(`${API_URL}/users${querySuffix}`, {
            headers: getAuthHeaders(false)
        });
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Unable to search users.');
        }

        const users = Array.isArray(data.users) ? data.users : [];
        renderUserSearchResults(users);
    } catch (error) {
        showSectionMessage('discoverMessage', error.message || 'Failed to search users.', 'error');
    }
}
function requireLoggedInUserId() {
    const userId = getCurrentUserId();
    if (!userId) {
        switchAuthView('login');
        showAuthMessage('Please log in to continue.', 'error');
        updateAuthUI();
        showToast('Please log in first!', 'error');
        return null;
    }
    return userId;
}

async function refreshActivePostsView() {
    if (activeMainView === 'profile' && activeProfileUserId) {
        await loadUserProfile(activeProfileUserId, { preserveMessage: true });
    } else {
        await loadPosts();
    }
}

// Like a post
async function likePost(postId) {
    const userId = requireLoggedInUserId();
    if (!userId) return;

    try {
        const response = await fetch(
            `${API_URL}/posts/${postId}/like`,
            {
                method: 'POST',
                headers: getAuthHeaders(true),
                body: JSON.stringify({
                    user_id: userId
                })
            }
        );

        if (handleUnauthorizedResponse(response)) return;
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Unable to like post');
        }

        showToast(data.message || 'Post liked successfully!', 'success');
        await refreshActivePostsView();

    } catch (error) {
        showToast(error.message || 'Unable to like post.', 'error');
    }
}

// Unlike a post
async function unlikePost(postId) {
    const userId = requireLoggedInUserId();
    if (!userId) return;

    try {
        const response = await fetch(
            `${API_URL}/posts/${postId}/like`,
            {
                method: 'DELETE',
                headers: getAuthHeaders(true),
                body: JSON.stringify({
                    user_id: userId
                })
            }
        );

        if (handleUnauthorizedResponse(response)) return;
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Unable to unlike post');
        }

        showToast(data.message || 'Post unliked successfully!', 'success');
        await refreshActivePostsView();

    } catch (error) {
        showToast(error.message || 'Unable to unlike post.', 'error');
    }
}

// Add a comment to a post
async function addComment(postId, commentText, options = {}) {
    const { skipFeedReload = false } = options;
    const userId = requireLoggedInUserId();
    if (!userId) return false;

    if (!commentText || !commentText.trim()) {
        showToast('Please enter a comment!', 'error');
        return false;
    }

    try {
        const response = await fetch(
            `${API_URL}/posts/${postId}/comments`,
            {
                method: 'POST',
                headers: getAuthHeaders(true),
                body: JSON.stringify({
                    user_id: userId,
                    comment_text: commentText
                })
            }
        );

        if (handleUnauthorizedResponse(response)) return false;
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Unable to add comment');
        }

        showToast(data.message || 'Comment added successfully!', 'success');
        if (!skipFeedReload) {
            await refreshActivePostsView();
        }
        return true;

    } catch (error) {
        showToast(error.message || 'Unable to add comment.', 'error');
        return false;
    }
}

// Create a new post
async function createPost() {
    clearSectionMessage('postMessage');
    const userId = requireLoggedInUserId();
    if (!userId) return;

    const input = document.getElementById('postContent');
    const content = input.value.trim();

    if (!content) {
        showSectionMessage('postMessage', 'Please write something before sharing!', 'error');
        return;
    }

    try {
        const response = await fetch(`${API_URL}/posts`, {
            method: 'POST',
            headers: getAuthHeaders(true),
            body: JSON.stringify({
                user_id: userId,
                content: content
            })
        });

        if (handleUnauthorizedResponse(response)) return;
        const data = await safeParseJson(response);

        if (!response.ok) {
            throw new Error(data.error || data.message || 'Post creation failed');
        }

        input.value = '';
        showSectionMessage('postMessage', data.message || 'Post shared successfully!', 'success');
        await loadPosts();

    } catch (error) {
        console.error(error);
        showSectionMessage('postMessage', error.message || 'Post creation failed', 'error');
    }
}

// Navigation, profile, search & auth event listeners
document.getElementById('brandLogoLink')
    .addEventListener('click', (event) => {
        event.preventDefault();
        setMainView('feed');
        loadPosts();
    });

document.getElementById('navFeedBtn')
    .addEventListener('click', () => {
        setMainView('feed');
        loadPosts();
    });

document.getElementById('navProfileBtn')
    .addEventListener('click', () => {
        const userId = requireLoggedInUserId();
        if (userId) {
            openUserProfile(userId);
        }
    });

document.getElementById('navDiscoverBtn')
    .addEventListener('click', () => {
        setMainView('discover');
        const input = document.getElementById('userSearchInput');
        searchUsers(input ? input.value : '');
    });

document.getElementById('navNotificationsBtn')
    .addEventListener('click', (event) => {
        event.stopPropagation();
        toggleNotificationsDropdown();
    });

document.getElementById('refreshNotificationsBtn')
    .addEventListener('click', (event) => {
        event.stopPropagation();
        loadNotifications({ markAsRead: true });
    });

document.addEventListener('click', (event) => {
    const wrapper = document.getElementById('notificationWrapper');
    if (wrapper && typeof wrapper.contains === 'function' && !wrapper.contains(event.target)) {
        closeNotificationsDropdown();
    }
});

document.getElementById('userSearchForm')
    .addEventListener('submit', (event) => {
        event.preventDefault();
        const input = document.getElementById('userSearchInput');
        searchUsers(input ? input.value : '');
    });

document.getElementById('userSearchClearBtn')
    .addEventListener('click', () => {
        const input = document.getElementById('userSearchInput');
        if (input) input.value = '';
        searchUsers('');
    });

document.getElementById('editBioToggleBtn')
    .addEventListener('click', () => {
        clearSectionMessage('profileMessage');
        toggleBioEditor(true);
    });

document.getElementById('cancelBioBtn')
    .addEventListener('click', () => {
        toggleBioEditor(false);
    });

document.getElementById('editBioForm')
    .addEventListener('submit', handleSaveBio);

document.getElementById('followToggleBtn')
    .addEventListener('click', () => {
        if (!activeProfileData || !activeProfileData.user) return;
        const followBtn = document.getElementById('followToggleBtn');
        toggleFollowUser(
            activeProfileData.user.user_id,
            Boolean(activeProfileData.user.is_following),
            followBtn,
            'profileMessage'
        );
    });

document.getElementById('backToMyProfileBtn')
    .addEventListener('click', () => {
        const userId = requireLoggedInUserId();
        if (userId) {
            openUserProfile(userId);
        }
    });

document.getElementById('loginTabBtn')
    .addEventListener('click', () => {
        clearAuthMessage();
        switchAuthView('login');
    });

document.getElementById('registerTabBtn')
    .addEventListener('click', () => {
        clearAuthMessage();
        switchAuthView('register');
    });

document.getElementById('showLoginNavBtn')
    .addEventListener('click', () => {
        clearAuthMessage();
        switchAuthView('login');
    });

document.getElementById('showRegisterNavBtn')
    .addEventListener('click', () => {
        clearAuthMessage();
        switchAuthView('register');
    });

document.getElementById('switchToRegisterBtn')
    .addEventListener('click', () => {
        clearAuthMessage();
        switchAuthView('register');
    });

document.getElementById('switchToLoginBtn')
    .addEventListener('click', () => {
        clearAuthMessage();
        switchAuthView('login');
    });

document.getElementById('loginForm')
    .addEventListener('submit', handleLogin);

document.getElementById('registerForm')
    .addEventListener('submit', handleRegister);

document.getElementById('logoutButton')
    .addEventListener('click', handleLogout);

// Button event
document.getElementById('postButton')
    .addEventListener('click', createPost);

// Initialize auth UI and load posts when page opens
updateAuthUI();
loadPosts();
