import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { MotionConfig } from 'motion/react';
import './index.css';

const toEnglishDigits = (value: string) =>
  value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });

const normalizeRenderedNumbers = (root: HTMLElement) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

  for (const node of textNodes) {
    const parent = node.parentElement;
    if (!parent || parent.closest('input, textarea, script, style, code, pre, [contenteditable="true"]')) continue;
    const normalized = toEnglishDigits(node.nodeValue ?? '');
    if (normalized !== node.nodeValue) node.nodeValue = normalized;
  }

  root.querySelectorAll<HTMLElement>('[placeholder], [title], [aria-label]').forEach((element) => {
    for (const attribute of ['placeholder', 'title', 'aria-label']) {
      const value = element.getAttribute(attribute);
      if (value) {
        const normalized = toEnglishDigits(value);
        if (normalized !== value) element.setAttribute(attribute, normalized);
      }
    }
  });
};

const appRoot = document.getElementById('root')!;
createRoot(appRoot).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>
);

normalizeRenderedNumbers(appRoot);
const numberObserver = new MutationObserver(() => normalizeRenderedNumbers(appRoot));
numberObserver.observe(appRoot, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['placeholder', 'title', 'aria-label'] });

// Recover once when an already-open tab requests a chunk from an older deployment.
// Vite emits this event when a lazy-loaded module URL no longer exists.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const recoveryKey = 'tolip:chunk-reload';
  if (sessionStorage.getItem(recoveryKey) === '1') return;
  sessionStorage.setItem(recoveryKey, '1');
  window.location.reload();
});

// Register the PWA worker and actively check for fresh production assets.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        updateViaCache: 'none',
      });

      // Ask the browser to check the worker script whenever the app starts.
      await registration.update().catch(() => undefined);

      // Check again whenever the installed app returns to the foreground.
      const checkForUpdate = () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => undefined);
        }
      };
      window.addEventListener('focus', checkForUpdate);
      document.addEventListener('visibilitychange', checkForUpdate);

      // A newly activated worker means new app files are ready; reload once
      // so the current view immediately uses the newly deployed version.
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    } catch (error) {
      console.error('Tolip service worker registration failed:', error);
    }
  });
}