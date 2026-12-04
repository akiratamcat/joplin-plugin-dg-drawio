/* Pre-check for V-01, outside Joplin (Playwright + installed Edge).
 *
 * Runs plugin/dialog/host.js in a page that imitates the Joplin dialog
 * (a stub webviewApi), with draw.io in an iframe, and checks the embed
 * protocol: init -> load -> export (xmlsvg) -> load the saved SVG again.
 *
 * Every request is intercepted. Files under plugin/ are served from disk
 * as https://spike.invalid/...; any other request is aborted and reported
 * (no network at all).
 *
 * This does NOT replace the check in Joplin: the URL scheme
 * (joplin-content://), Joplin's dialog and its CSP are not reproduced.
 *
 * Usage: node tools/precheck.cjs <path to playwright-core>
 */
'use strict';

const fs = require('fs');
const path = require('path');

const playwrightPath = process.argv[2];
if (!playwrightPath) {
	console.error('usage: node tools/precheck.cjs <path to playwright-core>');
	process.exit(2);
}
const { chromium } = require(playwrightPath);

const ROOT = path.resolve(__dirname, '..');
const PLUGIN = path.join(ROOT, 'plugin');
const OUT = path.join(ROOT, 'test-output');
const ORIGIN = 'https://spike.invalid';
const PARAMS = 'embed=1&proto=json&spin=1&stealth=1&lang=ja&noExitBtn=0&saveAndExit=0';
const LABEL = 'V01-RECT';

const SAMPLE_XML = '<mxfile><diagram id="d1" name="Page-1"><mxGraphModel><root>'
	+ '<mxCell id="0"/><mxCell id="1" parent="0"/>'
	+ `<mxCell id="2" value="${LABEL}" style="rounded=0;whiteSpace=wrap;html=1;" vertex="1" parent="1">`
	+ '<mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell>'
	+ '</root></mxGraphModel></diagram></mxfile>';

const TYPES = {
	'.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
	'.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg',
	'.json': 'application/json', '.txt': 'text/plain', '.xml': 'application/xml',
	'.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
};

const HOST_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/dialog/host.css">
<script src="/__stub.js"></script>
</head><body><div id="joplin-plugin-content"><div id="spike-root"></div></div>
<script src="/dialog/host.js"></script></body></html>`;

// Imitates the webviewApi of a Joplin dialog.
const STUB_JS = `window.webviewApi = { postMessage: (m) => window.__pwMessage(m) };`;

const main = async () => {
	fs.mkdirSync(OUT, { recursive: true });
	const external = [];
	const notFound = [];
	const consoleLines = [];
	let currentInitial = SAMPLE_XML;
	let saved = null;
	const pluginLog = [];

	const browser = await chromium.launch({ channel: 'msedge', headless: true });
	const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });

	await context.route('**/*', async (route) => {
		const url = route.request().url();
		if (!url.startsWith(ORIGIN + '/')) {
			external.push(url);
			return route.abort();
		}
		const pathname = decodeURIComponent(new URL(url).pathname);
		if (pathname === '/__host.html') return route.fulfill({ contentType: 'text/html', body: HOST_HTML });
		if (pathname === '/__stub.js') return route.fulfill({ contentType: 'application/javascript', body: STUB_JS });
		const file = path.join(PLUGIN, pathname);
		if (!file.startsWith(PLUGIN) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
			notFound.push(pathname);
			return route.fulfill({ status: 404, body: 'not found' });
		}
		const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
		return route.fulfill({ contentType: type, body: fs.readFileSync(file) });
	});

	const page = await context.newPage();
	page.on('console', (m) => consoleLines.push(`[${m.type()}] ${m.text()}`));
	page.on('pageerror', (e) => consoleLines.push(`[pageerror] ${e.message}`));
	await page.exposeFunction('__pwMessage', async (m) => {
		switch (m && m.type) {
			case 'getInit':
				return { drawioUrl: `${ORIGIN}/drawio/index.html?${PARAMS}`, variant: 'precheck', initialSvg: currentInitial };
			case 'log':
				pluginLog.push(m.text);
				return true;
			case 'saved':
				saved = m.svg;
				return { ok: true, chars: m.svg.length };
			default:
				return true;
		}
	});

	const results = [];
	const check = (name, ok, detail) => {
		results.push({ name, ok, detail });
		console.log(`${ok ? 'OK' : 'NG'}: ${name}${detail ? ' - ' + detail : ''}`);
	};

	const waitFor = async (expr, timeout) => {
		try {
			await page.waitForFunction(expr, null, { timeout });
			return true;
		} catch (error) {
			return false;
		}
	};

	// Round 1: start with the sample XML, then export as xmlsvg.
	let t0 = Date.now();
	await page.goto(`${ORIGIN}/__host.html`);
	check('round 1: init received', await waitFor('window.__spikeV01 && window.__spikeV01.state.init', 60000), `${Date.now() - t0} ms`);
	check('round 1: load event received', await waitFor('window.__spikeV01.state.load', 30000));
	await page.waitForTimeout(1500);
	await page.screenshot({ path: path.join(OUT, 'round1-editor.png') });
	await page.evaluate(() => window.__spikeV01.send({ action: 'export', format: 'xmlsvg' }));
	check('round 1: export (xmlsvg) with content attribute', await waitFor('window.__spikeV01.state.exportOk', 30000));
	check('round 1: SVG handed to the plugin', saved !== null, saved ? `${saved.length} chars` : '');
	if (saved) fs.writeFileSync(path.join(OUT, 'round1.svg'), saved);
	check('round 1: label in the SVG', !!saved && saved.includes(LABEL));

	// Round 2: open again with the saved SVG (as the plugin does), export again.
	if (saved) {
		currentInitial = saved;
		saved = null;
		t0 = Date.now();
		await page.goto(`${ORIGIN}/__host.html?round=2`);
		check('round 2: init received', await waitFor('window.__spikeV01 && window.__spikeV01.state.init', 60000), `${Date.now() - t0} ms`);
		check('round 2: load event received', await waitFor('window.__spikeV01.state.load', 30000));
		await page.waitForTimeout(1500);
		await page.screenshot({ path: path.join(OUT, 'round2-editor.png') });
		await page.evaluate(() => window.__spikeV01.send({ action: 'export', format: 'xmlsvg' }));
		await waitFor('window.__spikeV01.state.exportOk', 30000);
		check('round 2: saved SVG loaded again and the label is kept', !!saved && saved.includes(LABEL));
		if (saved) fs.writeFileSync(path.join(OUT, 'round2.svg'), saved);
	}

	// ---- V-02 ----
	// Round 3: a fresh editor. Exports in other formats and a sweep of the
	// menus and dialogs, then the network logger must have nothing to report.
	currentInitial = SAMPLE_XML;
	saved = null;
	const externalBefore = external.length;
	await page.goto(`${ORIGIN}/__host.html?round=3`);
	check('V-02: init received', await waitFor('window.__spikeV01 && window.__spikeV01.state.load', 60000));
	check('V-02: network logger is running in the draw.io iframe', await waitFor('window.__spikeV01.state.netlogReady', 10000));
	for (const format of ['png', 'xmlpng', 'svg', 'xmlsvg']) {
		await page.evaluate((fmt) => window.__spikeV01.send({ action: 'export', format: fmt }), format);
		await page.waitForTimeout(1500);
	}
	const editor = page.frameLocator('#spike-frame');
	const sweep = [];
	const tryStep = async (name, fn) => {
		try {
			await fn();
			sweep.push(name + ': done');
		} catch (error) {
			sweep.push(name + ': skipped (' + String(error.message).split('\n')[0].substring(0, 80) + ')');
		}
		await page.keyboard.press('Escape').catch(() => {});
		await page.waitForTimeout(500);
	};
	for (const menu of ['ファイル', '編集', '表示', '配置', 'その他', 'ヘルプ']) {
		await tryStep('menu ' + menu, async () => {
			await editor.locator('.geMenubar a', { hasText: menu }).first().click({ timeout: 5000 });
			await page.waitForTimeout(800);
		});
	}
	await tryStep('dialog その他の図形', async () => {
		await editor.getByText('その他の図形').first().click({ timeout: 5000 });
		await page.waitForTimeout(1500);
	});
	await tryStep('select the shape and open the style tab', async () => {
		await editor.getByText(LABEL).first().click({ timeout: 5000 });
		await editor.getByText('スタイル').first().click({ timeout: 5000 });
		await page.waitForTimeout(800);
	});
	await page.screenshot({ path: path.join(OUT, 'round3-sweep.png') });
	await page.waitForTimeout(5500); // let the logger send its counts
	const net3 = await page.evaluate(() => ({ events: window.__spikeV01.state.netEvents, counts: window.__spikeV01.state.netCounts }));
	console.log('  sweep: ' + sweep.join(' / '));
	console.log('  netlog counts: ' + JSON.stringify(net3.counts));
	check('V-02: no external load, CSP block or navigation reported', net3.events.length === 0, JSON.stringify(net3.events).substring(0, 300));
	check('V-02: no request left the browser in round 3', external.length === externalBefore);

	// Round 4: self-test of the logger. Try to reach outside on purpose
	// from inside the draw.io iframe; the logger must report each attempt and
	// nothing may leave the browser.
	await page.goto(`${ORIGIN}/__host.html?round=4`);
	await waitFor('window.__spikeV01 && window.__spikeV01.state.load && window.__spikeV01.state.netlogReady', 60000);
	const drawioFrame = page.frames().find((fr) => fr.url().includes('/drawio/index.html'));
	await drawioFrame.evaluate(() => {
		fetch('https://example.invalid/fetch').catch(() => {});
		const img = new Image();
		img.src = 'https://example.invalid/image.png';
		window.open('https://example.invalid/window');
		const a = document.createElement('a');
		a.href = 'https://example.invalid/link';
		a.textContent = 'x';
		document.body.appendChild(a);
		a.click();
	});
	await page.waitForTimeout(2000);
	const kinds = await page.evaluate(() => window.__spikeV01.state.netEvents.map((e) => e.kind));
	console.log('  self-test reports: ' + JSON.stringify(kinds));
	for (const kind of ['external-call', 'csp-blocked', 'window-open-blocked', 'link-blocked']) {
		check('V-02 self-test: logger reports ' + kind, kinds.includes(kind));
	}
	check('V-02 self-test: still nothing left the browser', external.length === externalBefore);

	const csp = consoleLines.filter((l) => /Content Security Policy|Refused to/i.test(l));
	check('no request to anywhere but the plugin files', external.length === 0, `${external.length} blocked`);

	const report = { results, external, notFound, csp, console: consoleLines, pluginLog };
	fs.writeFileSync(path.join(OUT, 'precheck-report.json'), JSON.stringify(report, null, 2));
	console.log(`\nblocked external requests: ${external.length}`);
	for (const u of [...new Set(external)]) console.log('  ' + u);
	console.log(`404 (missing files): ${notFound.length}`);
	for (const u of [...new Set(notFound)]) console.log('  ' + u);
	console.log(`CSP messages: ${csp.length}`);
	for (const l of [...new Set(csp)].slice(0, 20)) console.log('  ' + l.substring(0, 300));
	console.log(`report: ${path.join(OUT, 'precheck-report.json')}`);

	await browser.close();
	process.exit(results.every((r) => r.ok) ? 0 : 1);
};

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
