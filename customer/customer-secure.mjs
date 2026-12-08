"use strict";

const LIVE_LOGIN_ENABLED = true;

const CONFIG = Object.freeze({
    supabaseUrl:
        "https://njrgdzpjyhnmkkrqmuug.supabase.co",
    publishableKey: "sb_publishable_6ZtWL1oIFVdSBSvXtuUJwg_WuLMjWUP",
    loginEndpoint: "https://fymb-customer-login-v1.scott-garbutt79.workers.dev/public-customer-login"
});

let session = null;
const storageKey = 'fymb.customer.public.session.v1';
function persist() { try { if(session) globalThis.sessionStorage.setItem(storageKey, JSON.stringify(session)); else globalThis.sessionStorage.removeItem(storageKey); } catch {} }
function clearSession() { session = null; persist(); }
async function restoreSession() {
    requireLive();
    let saved;
    try { saved = JSON.parse(globalThis.sessionStorage.getItem(storageKey)); } catch { clearSession(); return null; }
    if (!saved) return null;
    try { acceptSession(saved, true); return await loadDashboard(); }
    catch (error) { try { await logout(); } catch {} throw error; }
}
let generation = 0;
let refreshTask = null;
let countdown = null;

function requireLive() {
    if (!LIVE_LOGIN_ENABLED ||
        !CONFIG.publishableKey ||
        !CONFIG.loginEndpoint) {
        throw new Error("Live customer login is disabled.");
    }
}

async function request(url, options) {
    const response = await fetch(url, {
        ...options,
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(100000)
    });

    if (!response.ok) {
        throw new Error("Secure request unsuccessful.");
    }

    return response.json();
}

function acceptSession(value, restoring = false) {
    if (!value ||
        typeof value.access_token !== "string" ||
        typeof value.refresh_token !== "string" ||
        !value.access_token ||
        !value.refresh_token) {
        throw new Error("Invalid customer session.");
    }

    const expiresAt = Number(
        value.expires_at ||
        Math.floor(Date.now() / 1000) +
        Number(value.expires_in)
    );

    if (!Number.isFinite(expiresAt) ||
        expiresAt <= 0 || (!restoring && expiresAt <= Date.now() / 1000)) {
        throw new Error("Invalid session expiration.");
    }

    session = {
        access_token: value.access_token,
        refresh_token: value.refresh_token,
        expires_at: expiresAt
    };
    persist();
}

async function login(apiKey, challenge) {
    requireLive();

    if (!/^[A-Za-z0-9]{16}$/.test(apiKey)) {
        throw new Error("Invalid Torn API key format.");
    }

    if (typeof challenge !== "string" || !challenge || challenge.length > 2048) throw new Error("Complete security verification.");
    const attempt = ++generation;
    refreshTask = null;
    clearSession();

    const result = await request(
        CONFIG.loginEndpoint,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({key: apiKey, challenge})
        }
    );

    if (attempt !== generation) {
        throw new Error("Login cancelled.");
    }

    acceptSession(result);
    return loadDashboard();
}

async function accessToken() {
    requireLive();

    if (!session) {
        throw new Error("Customer login required.");
    }

    if (session.expires_at >
        Date.now() / 1000 + 60) {
        return session.access_token;
    }

    if (refreshTask) return refreshTask;

    const attempt = generation;
    const refreshToken = session.refresh_token;

    const task = (async () => {
        try {
            const result = await request(
                CONFIG.supabaseUrl +
                "/auth/v1/token?grant_type=refresh_token",
                {
                    method: "POST",
                    headers: {
                        apikey: CONFIG.publishableKey,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        refresh_token: refreshToken
                    })
                }
            );

            if (attempt !== generation) {
                throw new Error("Session cancelled.");
            }

            acceptSession(result);
            return session.access_token;
        } catch (error) {
            if (attempt === generation) {
                clearSession();
            }
            throw error;
        }
    })();

    refreshTask = task;

    try {
        return await task;
    } finally {
        if (refreshTask === task) {
            refreshTask = null;
        }
    }
}

async function loadDashboard() {
    const attempt = generation;
    const token = await accessToken();

    const data = await request(
        CONFIG.supabaseUrl +
        "/rest/v1/rpc/fymb_customer_dashboard_v1",
        {
            method: "POST",
            headers: {
                apikey: CONFIG.publishableKey,
                Authorization: "Bearer " + token,
                "Content-Type": "application/json"
            },
            body: "{}"
        }
    );

    if (attempt !== generation) {
        throw new Error("Session cancelled.");
    }

    if (!data || !data.profile ||
        !Array.isArray(data.policies) ||
        !Array.isArray(data.payouts) ||
        !Array.isArray(data.historical_purchases) ||
        !Array.isArray(data.historical_payouts)) {
        throw new Error("Customer dashboard unavailable.");
    }

    return {...data, session_expires_at: session.expires_at * 1000};
}

async function logout() {
    const previous = session;

    ++generation;
    clearSession();
    refreshTask = null;

    clearInterval(countdown);
    countdown = null;

    const input = document.getElementById("apiKey");
    if (input) input.value = "";

    if (!previous) return;

    try {
        const response = await fetch(
            CONFIG.supabaseUrl +
            "/auth/v1/logout?scope=local",
            {
                method: "POST",
                headers: {
                    apikey: CONFIG.publishableKey,
                    Authorization:
                        "Bearer " + previous.access_token
                },
                cache: "no-store",
                credentials: "omit",
                redirect: "error",
                signal: AbortSignal.timeout(10000)
            }
        );

        if (!response.ok) {
            throw new Error("Session revocation failed.");
        }
    } catch {
        throw new Error(
            "Local logout complete; server revocation unconfirmed."
        );
    }
}

function remaining(expiresAt, now = Date.now()) {
    const expiration = Date.parse(expiresAt);

    if (!Number.isFinite(expiration)) {
        return "Expiration unavailable";
    }

    let seconds = Math.max(
        0,
        Math.ceil((expiration - now) / 1000)
    );

    if (!seconds) return "Expired";

    const days = Math.floor(seconds / 86400);
    seconds %= 86400;

    const hours = Math.floor(seconds / 3600);
    seconds %= 3600;

    const minutes = Math.floor(seconds / 60);
    seconds %= 60;

    return (days ? days + "d " : "") +
        hours + "h " +
        minutes + "m " +
        seconds + "s";
}

function activePolicies(policies, now = Date.now()) {
    return policies.filter(policy =>
        String(policy.status).toLowerCase() === "active" &&
        Number.isFinite(Date.parse(policy.expires_at)) &&
        Date.parse(policy.expires_at) > now
    );
}

function renderDashboard(data, root) {
    clearInterval(countdown);
    root.replaceChildren();

    function element(tag, text, parent, className) {
        const node = document.createElement(tag);
        node.textContent = String(text ?? "");

        if (className) node.className = className;

        parent.appendChild(node);
        return node;
    }

    element(
        "h1",
        "Welcome, " + data.profile.customer_name,
        root
    );

    element(
        "p",
        "Torn ID: " + data.profile.torn_id,
        root
    );

    const summary = element("div", "", root, "grid");

    function stat(label, value) {
        const card = element("div", "", summary, "card");
        element("div", label, card, "muted");
        return element("div", value, card, "number");
    }

    const activeCount = stat("Active Policies", 0);

    stat(
        "Total Purchases",
        data.policies.length +
        data.historical_purchases.length
    );

    stat(
        "Payouts Received",
        data.payouts.length +
        data.historical_payouts.length
    );

    element("h2", "Active Coverage", root);

    const coverage = element("div", "", root);

    function updateCoverage() {
        const active = activePolicies(data.policies);
        activeCount.textContent = String(active.length);

        coverage.replaceChildren();

        if (!active.length) {
            element(
                "p",
                "No active insurance policies.",
                coverage,
                "notice"
            );
        }

        for (const policy of active) {
            const card = element(
                "div", "", coverage, "card"
            );

            element("h3", policy.policy_type, card);

            element(
                "p",
                "Insurance units: " + policy.units,
                card
            );

            element(
                "div",
                remaining(policy.expires_at),
                card,
                "number"
            );
        }
    }

    updateCoverage();
    countdown = setInterval(updateCoverage, 1000);

    element("h2", "Policy History", root);

    const history = [
        ...data.policies,
        ...data.historical_purchases
    ].sort((a,b) =>
        Date.parse(b.purchased_at) -
        Date.parse(a.purchased_at)
    );

    for (const policy of history) {
        const card = element("div", "", root, "card");

        element("h3", policy.policy_type, card);

        element(
            "p",
            policy.status || "Historical purchase",
            card
        );

        element(
            "p",
            policy.purchased_at,
            card,
            "muted"
        );
    }

    element("h2", "Payout History", root);

    const payouts = [
        ...data.payouts,
        ...data.historical_payouts
    ].sort((a,b) =>
        Date.parse(b.paid_at) -
        Date.parse(a.paid_at)
    );

    for (const payout of payouts) {
        const card = element("div", "", root, "card");

        const items = [
            [payout.xanax_paid, "Xanax"],
            [payout.edvds_paid, "EDVD"],
            [payout.ecstasy_paid, "Ecstasy"],
            [payout.candy_paid, "Candy"]
        ].filter(([amount]) => Number(amount) > 0);

        element(
            "h3",
            items.map(([amount,name]) =>
                amount + " " + name
            ).join(" + ") || "Recorded payout",
            card
        );

        element("p", payout.paid_at, card, "muted");
    }
}

function verifyLocalHelpers() {
    const now = Date.parse("2026-01-01T00:00:00Z");

    if (remaining("2026-01-01T01:00:00Z", now)
        !== "1h 0m 0s") {
        throw new Error("Countdown test failed.");
    }

    if (remaining("2025-12-31T23:00:00Z", now)
        !== "Expired") {
        throw new Error("Expiration test failed.");
    }

    if (activePolicies([
        {
            status: "active",
            expires_at: "2026-01-02T00:00:00Z"
        },
        {
            status: "active",
            expires_at: "2025-12-31T00:00:00Z"
        },
        {
            status: "paid",
            expires_at: "2026-01-02T00:00:00Z"
        }
    ], now).length !== 1) {
        throw new Error("Active policy test failed.");
    }

    return true;
}

verifyLocalHelpers();

export {
    login,
    restoreSession,
    logout,
    loadDashboard,
    renderDashboard,
    remaining,
    activePolicies
};