/* Spike V-03: pre-check outside Joplin.
 *
 * 1. Renders a note with every sample (plugin/samples/*.svg), an optional
 *    extra SVG (for example the diagram saved by the V-01 spike) and a
 *    hostile SVG through markdown-it + the content script
 *    (plugin/contentScript/markdownItPlugin.js), in Node with jsdom as the
 *    window, for both sanitising modes (fo, nofo). Checks:
 *    - the block keeps the Joplin structure and its source exactly
 *      (div.joplin-editable > pre.joplin-source, as the Rich Text editor needs);
 *    - nothing in the shown SVG can load a file (no @import, no url(http...),
 *      no src/href to http(s) except <a> links, no script, no on* attributes);
 *    - mode fo keeps <foreignObject>, mode nofo removes it.
 * 2. Opens the rendered HTML in Edge (Playwright), takes a screenshot per mode
 *    and checks that the page makes no request at all. The note viewer of
 *    Joplin has no CSP, so this matters.
 *
 * Usage: node tools/check-v03.cjs <node_modules with markdown-it, jsdom, playwright-core> [extra.svg]
 *
 * This does not replace the check in Joplin (jsdom and Edge are not Joplin's
 * viewer, Rich Text editor or export).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const nodeModules = process.argv[2];
const extraSvg = process.argv[3];
if (!nodeModules) {
	console.error('usage: node tools/check-v03.cjs <node_modules> [extra.svg]');
	process.exit(2);
}
const MarkdownIt = require(path.join(nodeModules, 'markdown-it'));
const { JSDOM } = require(path.join(nodeModules, 'jsdom'));
const { chromium } = require(path.join(nodeModules, 'playwright-core'));

const ROOT = path.resolve(__dirname, '..');
const PLUGIN = path.join(ROOT, 'plugin');
const OUT = path.join(ROOT, 'test-output');

// An SVG that tries every way to load a file or run code.
const HOSTILE = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="300" height="120" onload="alert(1)">
<style>@import url("https://fonts.googleapis.com/css?family=Recursive"); .x { fill: url(https://example.invalid/p.svg#a); }</style>
<script>fetch('https://example.invalid/script')</script>
<rect width="300" height="120" fill="#eee" style="fill: #eee; background-image: url('https://example.invalid/bg.png')"/>
<image x="10" y="10" width="20" height="20" xlink:href="https://example.invalid/image.png"/>
<image x="40" y="10" width="20" height="20" href="https://example.invalid/image2.png"/>
<a xlink:href="javascript:alert(1)"><text x="70" y="25">javascript link</text></a>
<a href="https://example.com/"><text x="70" y="45">normal link (kept)</text></a>
<foreignObject x="10" y="60" width="280" height="50"><div xmlns="http://www.w3.org/1999/xhtml" style="color: red; background: url(https://example.invalid/fo-bg.png)">HTML label
<img src="https://example.invalid/fo-img.png"/><iframe src="https://example.invalid/frame"></iframe><link rel="stylesheet" href="https://example.invalid/x.css"/></div></foreignObject>
<use xlink:href="https://example.invalid/sprite.svg#icon"/>
</svg>`;

const results = [];
const check = (name, ok, detail) => {
	results.push({ name, ok });
	console.log(`${ok ? 'OK' : 'NG'}: ${name}${detail ? ' - ' + detail : ''}`);
};

const blocks = [];
for (const file of fs.readdirSync(path.join(PLUGIN, 'samples')).filter((f) => f.endsWith('.svg')).sort()) {
	blocks.push([file.replace(/\.svg$/, ''), fs.readFileSync(path.join(PLUGIN, 'samples', file), 'utf8')]);
}
if (extraSvg) blocks.push(['extra-' + path.basename(extraSvg, '.svg'), fs.readFileSync(extraSvg, 'utf8')]);
blocks.push(['hostile', HOSTILE]);

const note = blocks.map(([name, svg]) => `## ${name}\n\n\`\`\`drawio id=${name}\n${svg.trim()}\n\`\`\`\n`).join('\n');

// Finds what could load a file in the shown part (pre.joplin-source removed).
const findLoaders = (doc) => {
	const found = [];
	for (const el of doc.querySelectorAll('*')) {
		const tag = el.localName.toLowerCase();
		if (tag === 'script' || tag === 'iframe' || tag === 'link' || tag === 'object' || tag === 'embed') found.push('<' + tag + '>');
		for (const attr of el.attributes) {
			const name = attr.name.toLowerCase();
			const value = attr.value;
			if (/^on/.test(name)) found.push(`${tag}@${name}`);
			if (/^\s*javascript:/i.test(value)) found.push(`${tag}@${name}=javascript:`);
			if ((name === 'src' || name === 'href' || name === 'xlink:href') && /^\s*(https?:)?\/\//i.test(value) && tag !== 'a') {
				found.push(`${tag}@${name}=${value.substring(0, 60)}`);
			}
			if (/url\s*\(\s*['"]?\s*(https?:)?\/\//i.test(value)) found.push(`${tag}@${name} url()`);
		}
		if (tag === 'style' && /@import|url\s*\(\s*['"]?\s*(https?:)?\/\//i.test(el.textContent)) found.push('<style> loads');
	}
	return found;
};

const render = (mode) => {
	const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
	global.window = dom.window;
	// Load the content script fresh, so that the purifier uses this window.
	for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(PLUGIN, 'contentScript'))) delete require.cache[k];
	const contentScript = require(path.join(PLUGIN, 'contentScript', 'markdownItPlugin.js'));
	const md = new MarkdownIt({ html: true });
	const settings = { 'spikeV03.sanitizeMode': mode, 'spikeV03.showInfo': true };
	contentScript.default({}).plugin(md, { settingValue: (k) => settings[k] });
	const html = md.render(note);
	delete global.window;
	return html;
};

const main = async () => {
	fs.mkdirSync(OUT, { recursive: true });
	const pages = {};
	for (const mode of ['fo', 'nofo']) {
		const html = render(mode);
		const doc = new JSDOM(`<!DOCTYPE html><html><body>${html}</body></html>`).window.document;
		const editables = doc.querySelectorAll('div.joplin-editable.joplin-drawio');
		check(`${mode}: one joplin-editable block per drawio block`, editables.length === blocks.length, `${editables.length}/${blocks.length}`);
		let sourcesOk = true;
		for (let i = 0; i < editables.length; i++) {
			const pre = editables[i].querySelector('pre.joplin-source');
			const open = pre && pre.getAttribute('data-joplin-source-open');
			const close = pre && pre.getAttribute('data-joplin-source-close');
			const rebuilt = pre ? open + pre.textContent + close : '';
			const expected = '```drawio id=' + blocks[i][0] + '\n' + blocks[i][1].trim() + '\n```';
			if (rebuilt !== expected) {
				sourcesOk = false;
				console.log(`  source differs in ${blocks[i][0]}`);
			}
		}
		check(`${mode}: open + source + close rebuilds each block exactly`, sourcesOk);
		for (const pre of doc.querySelectorAll('pre.joplin-source')) pre.remove();
		const loaders = findLoaders(doc);
		check(`${mode}: nothing in the shown SVG can load a file or run code`, loaders.length === 0, loaders.slice(0, 8).join(', '));
		const fo = doc.querySelectorAll('foreignObject, foreignobject').length;
		check(`${mode}: foreignObject ${mode === 'fo' ? 'kept' : 'removed'}`, mode === 'fo' ? fo > 0 : fo === 0, `${fo} left`);
		const links = [...doc.querySelectorAll('a')].map((a) => a.getAttribute('href') || a.getAttribute('xlink:href'));
		check(`${mode}: normal <a> link kept, javascript: link dropped`, links.includes('https://example.com/') && !links.some((h) => /javascript:/i.test(h || '')));
		for (const info of doc.querySelectorAll('.joplin-drawio-info')) console.log('  ' + info.textContent);

		const css = fs.readFileSync(path.join(PLUGIN, 'contentScript', 'drawio.css'), 'utf8');
		pages[mode] = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body { font-family: sans-serif; margin: 16px; max-width: 900px; }
.joplin-editable .joplin-source { display: none; }
${css}</style></head><body>${html}</body></html>`;
		fs.writeFileSync(path.join(OUT, `preview-${mode}.html`), pages[mode]);
	}

	// Rendering in Edge, with every request recorded.
	const browser = await chromium.launch({ channel: 'msedge', headless: true });
	for (const mode of ['fo', 'nofo']) {
		const context = await browser.newContext({ viewport: { width: 960, height: 900 } });
		const requests = [];
		const PAGE = 'https://preview.invalid/';
		await context.route('**/*', (route) => {
			const url = route.request().url();
			if (url === PAGE) return route.fulfill({ contentType: 'text/html', body: pages[mode] });
			requests.push(url);
			return route.abort();
		});
		const page = await context.newPage();
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); void d.dismiss(); });
		await page.goto(PAGE);
		await page.waitForTimeout(1500);
		await page.screenshot({ path: path.join(OUT, `preview-${mode}.png`), fullPage: true });
		check(`${mode}: Edge made no request while showing the note`, requests.length === 0, requests.slice(0, 5).join(', '));
		check(`${mode}: no script ran (no dialog, no page error)`, errors.length === 0, errors.join(' / '));
		await context.close();
	}
	await browser.close();
	console.log(`\npreview: ${path.join(OUT, 'preview-fo.png')} / preview-nofo.png`);
	process.exit(results.every((r) => r.ok) ? 0 : 1);
};

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
