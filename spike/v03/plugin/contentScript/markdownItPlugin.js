/* Spike V-03: Markdown-it content script for ```drawio blocks.
 *
 * A drawio block holds a draw.io SVG with the diagram XML in its `content`
 * attribute (xmlsvg, method B of docs/study/02_engine-selection.ja.md). This
 * script sanitises the SVG and writes it into the note HTML at once, in the
 * Markdown-it rule (no viewer script). The same HTML is then used by the
 * viewer, the Rich Text editor and the PDF/HTML export.
 *
 * The HTML follows Joplin's structure for its own code blocks and Mermaid
 * (div.joplin-editable + pre.joplin-source), so that the Rich Text editor
 * keeps the source (same as dg-plantuml, src/contentScript/markdownItPlugin.ts).
 *
 * Settings (read on every block):
 *   spikeV03.sanitizeMode  'fo' (keep HTML labels) or 'nofo' (text fallback)
 *   spikeV03.showInfo      show a line under each diagram with what was done
 *
 * CommonJS, no build step. Spike only.
 */
'use strict';

const createDOMPurify = require('./vendor/purify.cjs.js');
const { sanitizeSvg } = require('./sanitize.js');

const escapeHtml = (s) => String(s)
	.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
	.replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const settingOf = (options, key, fallback) => {
	try {
		const v = options && typeof options.settingValue === 'function' ? options.settingValue(key) : undefined;
		return v === undefined || v === null || v === '' ? fallback : v;
	} catch (error) {
		return fallback;
	}
};

const isExporting = (options) => !!options && typeof options === 'object' && 'plainResourceRendering' in options;

// What the sanitiser took out, for the info line.
const count = (text, re) => (String(text).match(re) || []).length;
const PATTERNS = [
	['@import', /@import/gi],
	['url(http)', /url\s*\(\s*['"]?\s*https?:/gi],
	['foreignObject', /<foreignObject/gi],
	['script', /<script/gi],
	['image', /<image/gi],
];

const renderBlock = (token, options) => {
	const info = (token.info || '').trim();
	const source = token.content.replace(/\n$/, '');
	const mode = settingOf(options, 'spikeV03.sanitizeMode', 'fo') === 'nofo' ? 'nofo' : 'fo';
	const showInfo = settingOf(options, 'spikeV03.showInfo', true) !== false;
	const where = isExporting(options) ? 'export' : 'viewer/editor';

	let output;
	let note;
	if (typeof window === 'undefined') {
		output = '<div class="joplin-drawio-error">V-03: no window here, the SVG is not shown</div>';
		note = `V-03: ${where}, no window`;
	} else {
		const t0 = Date.now();
		let clean = '';
		try {
			clean = sanitizeSvg(source, createDOMPurify, window, mode);
		} catch (error) {
			clean = '';
			note = 'V-03: sanitiser error ' + String(error && error.message || error);
		}
		const ms = Date.now() - t0;
		output = clean || '<div class="joplin-drawio-error">V-03: nothing left after sanitising</div>';
		if (!note) {
			const changes = PATTERNS
				.map(([name, re]) => [name, count(source, re), count(clean, re)])
				.filter(([, before, after]) => before !== after)
				.map(([name, before, after]) => `${name} ${before}→${after}`);
			note = `V-03: ${where}, mode ${mode}, svg ${source.length}→${clean.length} chars, ${ms} ms`
				+ (changes.length ? ', removed: ' + changes.join(', ') : '');
		}
	}

	return [
		'<div class="joplin-editable joplin-drawio">',
		'<pre class="joplin-source"',
		` data-joplin-language="${escapeHtml(info)}"`,
		` data-joplin-source-open="${escapeHtml(token.markup + info)}&#10;"`,
		` data-joplin-source-close="&#10;${escapeHtml(token.markup)}">`,
		escapeHtml(source),
		'</pre>',
		`<div class="joplin-drawio-output">${output}</div>`,
		showInfo ? `<div class="joplin-drawio-info">${escapeHtml(note)}</div>` : '',
		'</div>\n',
	].join('');
};

module.exports = {
	default: function (_context) {
		return {
			plugin: function (markdownIt, pluginOptions) {
				const defaultRender = markdownIt.renderer.rules.fence || function (tokens, idx, options, env, self) {
					return self.renderToken(tokens, idx, options, env, self);
				};
				markdownIt.renderer.rules.fence = function (tokens, idx, options, env, self) {
					const token = tokens[idx];
					const language = (token.info || '').trim().split(/\s+/)[0].toLowerCase();
					if (language !== 'drawio') return defaultRender(tokens, idx, options, env, self);
					return renderBlock(token, pluginOptions);
				};
			},
			assets: function () {
				return [{ name: 'drawio.css' }];
			},
		};
	},
	// For tools/check-v03.cjs.
	renderBlock,
};
