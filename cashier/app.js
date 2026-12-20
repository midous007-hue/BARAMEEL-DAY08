---
layout: null
permalink: /cashier/app.js
---
(() => {
  const API = String(window.BARAMEEL_API_BASE || "").replace(/\/$/, "") + "/cashier-auth";
  const PUBLIC_KEY = String(window.BARAMEEL_SUPABASE_PUBLISHABLE_KEY || "");
  const SESSION_KEY = "barameel.cashier.session.v1";

  async function request(payload, token = "") {
    const headers = { "Content-Type": "application/json", apikey: PUBLIC_KEY };
    if (token) headers.Authorization = "Bearer " + token;
    const response = await fetch(API, {
      method: "POST", headers, body: JSON.stringify(payload), cache: "no-store"
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      const error = new Error(result.message || result.code || "REQUEST_FAILED");
      error.code = result.code || "REQUEST_FAILED";
      error.status = response.status;
      throw error;
    }
    return result;
  }

  const form = document.getElementById("loginForm");
  if (form) {
    const codeField = document.getElementById("cashierCode");
    const pinField = document.getElementById("pin");
    const button = document.getElementById("loginButton");
    const error = document.getElementById("loginError");
    document.getElementById("togglePin").addEventListener("click", () => {
      const visible = pinField.type === "password";
      pinField.type = visible ? "text" : "password";
      document.getElementById("togglePin").setAttribute("aria-label", visible ? "Hide PIN" : "Show PIN");
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      error.textContent = "";
      button.disabled = true;
      button.querySelector("span").textContent = "CHECKING...";
      try {
        const result = await request({
          action: "login",
          cashier_code: codeField.value.trim().toLowerCase(),
          pin: pinField.value.trim()
        });
        sessionStorage.setItem(SESSION_KEY, result.session_token);
        location.replace("./workspace.html");
      } catch (e) {
        error.textContent = e.code === "RATE_LIMITED"
          ? "TOO MANY ATTEMPTS. TRY AGAIN IN 15 MINUTES."
          : e.code === "INVALID_CREDENTIALS"
            ? "INCORRECT CODE / PIN OR CASHIER IS DISABLED."
            : "LOGIN COULD NOT BE COMPLETED. CHECK YOUR CONNECTION.";
        pinField.value = "";
        pinField.focus();
      } finally {
        button.disabled = false;
        button.querySelector("span").textContent = "LOG IN";
      }
    });
    codeField.focus({ preventScroll: true });
  }

  const name = document.getElementById("cashierName");
  if (name) {
    const token = sessionStorage.getItem(SESSION_KEY);
    if (!token) { location.replace("./index.html"); return; }
    request({ action: "me" }, token).then(result => {
      name.textContent = result.cashier.name;
      document.getElementById("cashierCode").textContent = "CASHIER CODE: " + result.cashier.code.toUpperCase();
    }).catch(() => {
      sessionStorage.removeItem(SESSION_KEY);
      location.replace("./index.html?expired=1");
    });
    document.getElementById("logoutButton").addEventListener("click", async () => {
      const button = document.getElementById("logoutButton");
      button.disabled = true;
      try { await request({ action: "logout" }, token); } catch {}
      sessionStorage.removeItem(SESSION_KEY);
      location.replace("./index.html");
    });
  }
})();