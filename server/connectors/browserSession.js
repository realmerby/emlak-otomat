import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { CHROME_PROFILE_DIR, DEBUG_DIR, ensureDirectories } from '../store.js';

const execFileAsync = promisify(execFile);

const CDP_PORT = Number(process.env.CHROME_CDP_PORT) || 9333;
const CDP_URL = `http://127.0.0.1:${CDP_PORT}`;
const IS_WIN = process.platform === 'win32';

let browserInstance = null;
let persistentContext = null;
let lockChain = Promise.resolve();

function psSingleQuote(value) {
  return String(value).replace(/'/g, "''");
}

function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe')
      : null,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function isCdpReady() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${CDP_URL}/json/version`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function cleanupStaleProfileChrome() {
  if (!IS_WIN) return;
  const escapedDir = psSingleQuote(CHROME_PROFILE_DIR);
  const script = `
    $target = '${escapedDir}';
    Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -and $_.CommandLine.Contains($target) } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  `;
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      timeout: 8000
    });
    await new Promise((r) => setTimeout(r, 600));
  } catch {
    // best-effort cleanup
  }
}

async function launchVisibleChrome(initialUrl) {
  ensureDirectories();
  const executable = findChromeExecutable();
  if (!executable) {
    throw new Error(
      'Bilgisayarda Google Chrome veya Microsoft Edge bulunamadı. Lütfen Chrome kurun veya CHROME_PATH ortam değişkenini ayarlayın.'
    );
  }

  const startUrl = initialUrl || 'about:blank';
  const chromeArgs = [
    `--user-data-dir="${CHROME_PROFILE_DIR}"`,
    `--remote-debugging-port=${CDP_PORT}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-notifications',
    '--force-device-scale-factor=1',
    '--window-size=1366,860',
    '--new-window',
    startUrl
  ];

  const argListPs = chromeArgs.map((a) => `'${psSingleQuote(a)}'`).join(', ');
  const exePs = psSingleQuote(executable);
  const script = `Start-Process -FilePath '${exePs}' -ArgumentList @(${argListPs}) -WindowStyle Normal`;

  await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 10000
  });

  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await isCdpReady()) {
      return;
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  throw new Error(
    `Chrome başlatıldı ancak uzaktan kontrol bağlantısı (${CDP_URL}) 15 saniye içinde hazır olmadı.`
  );
}

async function bringChromeToFront() {
  if (!IS_WIN) return;
  const escapedDir = psSingleQuote(CHROME_PROFILE_DIR);
  const script = `
    Add-Type -TypeDefinition @"
      using System;
      using System.Runtime.InteropServices;
      public class WinFocus {
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
      }
"@ -ErrorAction SilentlyContinue;
    $target = '${escapedDir}';
    $procs = Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -and $_.CommandLine.Contains($target) };
    foreach ($p in $procs) {
      $gp = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue;
      if ($gp -and $gp.MainWindowHandle -ne 0) {
        [WinFocus]::ShowWindow($gp.MainWindowHandle, 9) | Out-Null;
        [WinFocus]::SetForegroundWindow($gp.MainWindowHandle) | Out-Null;
        break;
      }
    }
  `;
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      timeout: 6000
    });
  } catch {
    // non-fatal
  }
}

async function getContext(initialUrl = 'about:blank') {
  ensureDirectories();

  if (!IS_WIN) {
    if (persistentContext) {
      try {
        persistentContext.pages();
        return { ctx: persistentContext, justLaunched: false };
      } catch {
        persistentContext = null;
      }
    }
    persistentContext = await chromium.launchPersistentContext(CHROME_PROFILE_DIR, {
      channel: 'chrome',
      headless: false,
      viewport: { width: 1366, height: 860 },
      args: [
        '--disable-notifications',
        '--no-first-run',
        '--no-default-browser-check',
        '--force-device-scale-factor=1'
      ]
    });
    persistentContext.on('close', () => {
      persistentContext = null;
    });
    return { ctx: persistentContext, justLaunched: true };
  }

  // Windows: reuse live connected CDP browser if available
  if (browserInstance?.isConnected()) {
    const existingCtx = browserInstance.contexts()[0];
    if (existingCtx) {
      return { ctx: existingCtx, justLaunched: false };
    }
  } else {
    browserInstance = null;
  }

  let justLaunched = false;
  if (!(await isCdpReady())) {
    await cleanupStaleProfileChrome();
    await launchVisibleChrome(initialUrl);
    justLaunched = true;
  }

  browserInstance = await chromium.connectOverCDP(CDP_URL, { timeout: 15000 });
  browserInstance.on('disconnected', () => {
    browserInstance = null;
  });

  const ctx = browserInstance.contexts()[0];
  if (!ctx) {
    throw new Error('Chrome CDP bağlantısı kuruldu ancak aktif tarayıcı oturumu bulunamadı.');
  }
  return { ctx, justLaunched };
}

function enqueue(task) {
  const run = lockChain.then(task, task);
  lockChain = run.catch(() => {});
  return run;
}

export async function openLoginWindow(targetUrl, label = 'Oturum') {
  return enqueue(async () => {
    const { ctx, justLaunched } = await getContext(targetUrl);

    let page;
    if (justLaunched && ctx.pages().length > 0) {
      page = ctx.pages()[0];
      const currentUrl = page.url();
      if (!currentUrl || currentUrl === 'about:blank') {
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      }
    } else {
      page = await ctx.newPage();
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    }

    await page.bringToFront().catch(() => {});
    await bringChromeToFront();

    return {
      ok: true,
      message: `${label} için görünür Chrome penceresi açıldı! Hesabınıza bir kez giriş yapın; sonraki paylaşımlar aynı oturumu otomatik kullanır.`
    };
  });
}

export async function withBrowserPage(fn) {
  return enqueue(async () => {
    const { ctx, justLaunched } = await getContext('about:blank');
    const existingPages = ctx.pages();
    const reuseBlank =
      justLaunched &&
      existingPages.length === 1 &&
      (!existingPages[0].url() || existingPages[0].url() === 'about:blank');
    const page = reuseBlank ? existingPages[0] : await ctx.newPage();
    let keepOpen = false;
    try {
      await bringChromeToFront();
      return await fn(page, () => {
        keepOpen = true;
      });
    } finally {
      if (!keepOpen) {
        await page.close().catch(() => {});
      }
    }
  });
}

export async function detectAuthOrCaptcha(page) {
  const url = page.url().toLowerCase();

  if (
    url.includes('/login') ||
    url.includes('/signin') ||
    url.includes('giris') ||
    url.includes('/checkpoint') ||
    url.includes('two_step_verification')
  ) {
    return {
      blocked: true,
      reason: 'Giriş veya 2FA doğrulama ekranı algılandı. Lütfen kalıcı Chrome penceresinden hesabınıza giriş yapın.'
    };
  }

  const domCheck = await page
    .evaluate(() => {
      const hasPassword = Boolean(document.querySelector('input[type="password"]'));
      const captchaFrames = Array.from(document.querySelectorAll('iframe')).some((frame) => {
        const src = (frame.getAttribute('src') || '').toLowerCase();
        return (
          src.includes('recaptcha') ||
          src.includes('hcaptcha') ||
          src.includes('turnstile') ||
          src.includes('captcha')
        );
      });
      const bodyText = (document.body?.innerText || '').toLowerCase().slice(0, 2000);
      const hasCaptchaText =
        bodyText.includes('verify you are human') ||
        bodyText.includes('insan olduğunuzu doğrulayın') ||
        bodyText.includes('robot olmadığınızı');
      return { hasPassword, captchaFrames, hasCaptchaText };
    })
    .catch(() => ({ hasPassword: false, captchaFrames: false, hasCaptchaText: false }));

  if (domCheck.captchaFrames || domCheck.hasCaptchaText) {
    return {
      blocked: true,
      reason: 'CAPTCHA / güvenlik doğrulaması algılandı. Sistem bunu atlatmaya çalışmaz; lütfen açık Chrome penceresinden manuel tamamlayın.'
    };
  }

  if (domCheck.hasPassword) {
    return {
      blocked: true,
      reason: 'Oturum açık değil (giriş formu algılandı). Lütfen Entegrasyonlar sekmesinden Chrome oturumunu açıp giriş yapın.'
    };
  }

  return { blocked: false };
}

const MAX_DEBUG_SNAPSHOTS = 20;

function pruneDebugSnapshots() {
  try {
    if (!fs.existsSync(DEBUG_DIR)) return;
    const pngs = fs
      .readdirSync(DEBUG_DIR)
      .filter((f) => f.endsWith('.png'))
      .map((name) => {
        const full = path.join(DEBUG_DIR, name);
        const stat = fs.statSync(full);
        return { name, full, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    if (pngs.length <= MAX_DEBUG_SNAPSHOTS) return;

    for (const stale of pngs.slice(MAX_DEBUG_SNAPSHOTS)) {
      fs.rmSync(stale.full, { force: true });
      const jsonSidecar = stale.full.replace(/\.png$/i, '.json');
      if (fs.existsSync(jsonSidecar)) {
        fs.rmSync(jsonSidecar, { force: true });
      }
    }
  } catch {
    // best-effort cleanup
  }
}

export async function captureDebugSnapshot(page, tag = 'error', extra = {}) {
  try {
    ensureDirectories();
    const safeTag = String(tag || 'error')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const baseName = `${stamp}-${safeTag || 'error'}`;
    const pngPath = path.join(DEBUG_DIR, `${baseName}.png`);
    const jsonPath = path.join(DEBUG_DIR, `${baseName}.json`);

    await page.screenshot({ path: pngPath, fullPage: false }).catch(() => {});

    const domSummary = await page
      .evaluate(() => {
        const visibleText = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        const isVisible = (el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        };

        const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'))
          .filter(isVisible)
          .map((d) => visibleText(d).slice(0, 300));

        const buttons = Array.from(
          document.querySelectorAll('button, div[role="button"], a.btn, input[type="submit"]')
        )
          .filter(isVisible)
          .map((b) => {
            const r = b.getBoundingClientRect();
            return {
              text: (b.value || visibleText(b) || b.getAttribute('aria-label') || '').slice(0, 60),
              x: Math.round(r.left),
              y: Math.round(r.top),
              w: Math.round(r.width),
              h: Math.round(r.height)
            };
          })
          .filter((b) => b.text)
          .slice(0, 40);

        return {
          title: document.title || '',
          viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
          activeDialogsCount: dialogs.length,
          dialogs,
          visibleButtons: buttons
        };
      })
      .catch(() => ({}));

    const payload = {
      capturedAt: new Date().toISOString(),
      tag: safeTag,
      url: page.url(),
      extra,
      domSummary
    };

    fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), 'utf8');
    pruneDebugSnapshots();
    return `data/debug/${baseName}.png`;
  } catch {
    return null;
  }
}
