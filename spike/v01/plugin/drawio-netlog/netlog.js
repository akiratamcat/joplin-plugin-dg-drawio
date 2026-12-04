/* Spike V-02: network logger inside the draw.io iframe.
 *
 * tools/import-drawio.sh loads this file first in drawio/index.html (before
 * any draw.io script). It records every way the page could reach outside and
 * reports it to the host page (dialog/host.js) with postMessage:
 *
 * - resource loads (PerformanceObserver "resource": scripts, styles, images,
 *   fonts, fetch, XHR ...) whose URL is not local
 * - attempts blocked by the CSP (securitypolicyviolation)
 * - calls of fetch / XMLHttpRequest / WebSocket / EventSource / sendBeacon /
 *   serviceWorker.register with a non-local URL (recorded before the CSP
 *   decides)
 * - window.open and clicks on links / form submits that would leave the page.
 *   These are BLOCKED here, so that no external browser window is opened
 *   during the test. The CSP cannot block navigations.
 *
 * "Local" means the origin of this page (joplin-content://plugin-webview in
 * Joplin), data: and blob:.
 *
 * Spike only. Not for the product as is.
 */
(function () {
	'use strict';

	const origin = window.location.origin;
	const counts = { localLoads: 0, external: 0, cspBlocked: 0, navigationsBlocked: 0 };
	const seen = new Set();

	const isLocal = (url) => {
		if (!url) return true;
		let u;
		try {
			u = new URL(String(url), window.location.href);
		} catch (error) {
			return false;
		}
		if (u.protocol === 'data:' || u.protocol === 'blob:' || u.protocol === 'about:') return true;
		if (u.protocol === 'javascript:') return true;
		return u.origin === origin;
	};

	const report = (kind, detail) => {
		const key = kind + ' ' + JSON.stringify(detail);
		if (seen.has(key)) return;
		seen.add(key);
		try {
			window.parent.postMessage(JSON.stringify({ spikeNetlog: { kind, detail, counts } }), '*');
		} catch (error) {
			// ignore
		}
	};

	// 1. Resource loads that really happened.
	try {
		const po = new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				if (isLocal(entry.name)) {
					counts.localLoads++;
				} else {
					counts.external++;
					report('external-load', { url: entry.name, type: entry.initiatorType });
				}
			}
		});
		po.observe({ type: 'resource', buffered: true });
	} catch (error) {
		report('logger-error', { where: 'PerformanceObserver', message: String(error) });
	}

	// 2. Attempts blocked by the CSP.
	document.addEventListener('securitypolicyviolation', (e) => {
		counts.cspBlocked++;
		report('csp-blocked', {
			url: e.blockedURI,
			directive: e.effectiveDirective || e.violatedDirective,
			source: (e.sourceFile || '').replace(origin, '') + ':' + e.lineNumber,
		});
	});

	// 3. API calls with a non-local URL (logged, then passed on: the CSP blocks them).
	const note = (api, url) => {
		if (!isLocal(url)) report('external-call', { api, url: String(url) });
	};

	const origFetch = window.fetch;
	if (origFetch) {
		window.fetch = function (input, init) {
			note('fetch', input && input.url ? input.url : input);
			return origFetch.apply(this, arguments);
		};
	}

	const origOpen = XMLHttpRequest.prototype.open;
	XMLHttpRequest.prototype.open = function (method, url) {
		note('XMLHttpRequest', url);
		return origOpen.apply(this, arguments);
	};

	for (const name of ['WebSocket', 'EventSource']) {
		const Orig = window[name];
		if (!Orig) continue;
		const Wrapped = function (url, opts) {
			note(name, url);
			return new Orig(url, opts);
		};
		Wrapped.prototype = Orig.prototype;
		window[name] = Wrapped;
	}

	if (navigator.sendBeacon) {
		const origBeacon = navigator.sendBeacon.bind(navigator);
		navigator.sendBeacon = function (url, data) {
			note('sendBeacon', url);
			return origBeacon(url, data);
		};
	}

	if (navigator.serviceWorker && navigator.serviceWorker.register) {
		const origRegister = navigator.serviceWorker.register.bind(navigator.serviceWorker);
		navigator.serviceWorker.register = function (url, opts) {
			report('service-worker-register', { url: String(url) });
			return origRegister(url, opts);
		};
	}

	// 4. Leaving the page: window.open, links, forms. Blocked and logged.
	const origWindowOpen = window.open;
	window.open = function (url) {
		if (url && !isLocal(url)) {
			counts.navigationsBlocked++;
			report('window-open-blocked', { url: String(url) });
			return null;
		}
		return origWindowOpen.apply(this, arguments);
	};

	document.addEventListener('click', (e) => {
		const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
		if (a && !isLocal(a.href)) {
			e.preventDefault();
			e.stopImmediatePropagation();
			counts.navigationsBlocked++;
			report('link-blocked', { url: a.href });
		}
	}, true);

	document.addEventListener('submit', (e) => {
		const form = e.target;
		if (form && form.action && !isLocal(form.action)) {
			e.preventDefault();
			counts.navigationsBlocked++;
			report('form-blocked', { url: form.action });
		}
	}, true);

	// Periodic summary, so that the host always has the latest counts.
	setInterval(() => {
		try {
			window.parent.postMessage(JSON.stringify({ spikeNetlog: { kind: 'counts', detail: null, counts } }), '*');
		} catch (error) {
			// ignore
		}
	}, 5000);

	report('logger-ready', { origin });
})();
