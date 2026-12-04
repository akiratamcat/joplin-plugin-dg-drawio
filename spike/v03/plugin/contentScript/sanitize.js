/* Spike V-03: sanitise a draw.io SVG (xmlsvg) before it goes into the note.
 *
 * Based on the sanitiser of dg-plantuml (src/contentScript/sanitize.ts, MIT,
 * same author), changed for draw.io:
 * - mode 'fo': keeps <foreignObject> and the HTML inside it (draw.io writes
 *   HTML labels there; <switch> holds a plain <text> fallback).
 * - mode 'nofo': removes <foreignObject>, so <switch> shows the fallback.
 * In both modes, nothing that can load a file is kept: no <script>, no on*
 * attributes, no javascript: URLs, no CSS url() to outside the document, no
 * @import (draw.io writes `@import url(https://fonts.googleapis.com/...)` for
 * web fonts), <image> only with data: images.
 *
 * Works as a CommonJS module (content script) and as a browser global
 * (tools/check-v03.cjs). The caller passes the DOMPurify factory and a window.
 *
 * Spike only. Not for the product as is.
 */
(function (root, factory) {
	if (typeof module === 'object' && module.exports) module.exports = factory();
	else root.spikeV03Sanitize = factory();
})(typeof self !== 'undefined' ? self : this, function () {
	'use strict';

	// url() that does not point inside the document (url(#id)). A backslash or a
	// comment opener together with "(" counts as external: CSS escapes or
	// comments could hide a url().
	const hasExternalUrl = (value) => {
		const re = /url\s*\(\s*(['"]?)([^)'"]*)/gi;
		let m;
		while ((m = re.exec(value)) !== null) {
			if (!/^#[A-Za-z0-9_.:-]*$/.test(m[2].trim())) return true;
		}
		return /\\|\/\*/.test(value) && /\(/.test(value);
	};

	// CSS functions that load nothing. draw.io (v32) also writes light-dark()
	// and var() for dark mode, and calc() in some labels.
	const SAFE_FUNCTIONS = new Set([
		'rgb', 'rgba', 'hsl', 'hsla', 'url', 'light-dark', 'var', 'calc',
		'matrix', 'translate', 'translatex', 'translatey', 'scale', 'scalex', 'scaley', 'rotate', 'skew', 'skewx', 'skewy',
	]);

	const isSafeCssValue = (value) => {
		if (hasExternalUrl(value) || /\\|\/\*/.test(value)) return false;
		const re = /([A-Za-z-]*)\s*\(/g;
		let m;
		while ((m = re.exec(value)) !== null) {
			if (!SAFE_FUNCTIONS.has(m[1].toLowerCase())) return false;
		}
		return true;
	};

	const cleanStyle = (value) => value.split(';').map((d) => d.trim())
		.filter((d) => /^[A-Za-z-]+\s*:/.test(d) && isSafeCssValue(d))
		.join(';');

	const isSafeCss = (css) => !/@import/i.test(css) && isSafeCssValue(css);

	const CSS_ATTRIBUTES = new Set(['fill', 'stroke', 'cursor', 'mask', 'filter', 'clip-path', 'marker-start', 'marker-mid', 'marker-end']);

	const LOADING_ATTRIBUTES = new Set(['href', 'xlink:href', 'src', 'poster', 'background', 'action', 'formaction', 'data']);

	const purifiers = new Map();

	const getPurifier = (createDOMPurify, win, mode) => {
		const cacheKey = mode;
		const cached = purifiers.get(cacheKey);
		if (cached && cached.win === win) return cached.p;
		const p = createDOMPurify(win);
		p.addHook('uponSanitizeAttribute', (node, data) => {
			const name = data.attrName;
			const value = String(data.attrValue);
			if (name === 'style') {
				const style = cleanStyle(value);
				if (style === '') data.keepAttr = false;
				else data.attrValue = style;
				return;
			}
			if (CSS_ATTRIBUTES.has(name) && !isSafeCssValue(value)) {
				if (name === 'fill' || name === 'stroke') data.attrValue = 'none';
				else data.keepAttr = false;
				return;
			}
			// Attributes that load a file: only data: images may stay. Links
			// (<a href>) stay: they load nothing until clicked (DOMPurify already
			// drops javascript: and similar). In mode 'fo' this also covers the
			// HTML inside <foreignObject> (<img src>, srcset ...).
			const tag = String(node.nodeName).toLowerCase();
			// References inside the document (#id, as in <use href="#MJX-...">
			// for formulas) load nothing and stay.
			if (LOADING_ATTRIBUTES.has(name) && tag !== 'a' && !/^data:image\//i.test(value.trim())
				&& !/^#[A-Za-z0-9_.:-]+$/.test(value.trim())) {
				data.keepAttr = false;
			}
			if (name === 'srcset') data.keepAttr = false;
		});
		p.addHook('uponSanitizeElement', (node, data) => {
			if (data.tagName === 'style' && !isSafeCss(node.textContent || '')) node.textContent = '';
		});
		purifiers.set(cacheKey, { win, p });
		return p;
	};

	/**
	 * Returns a sanitised copy of `svg` (a draw.io SVG as a string).
	 * mode: 'fo' (keep HTML labels) or 'nofo' (plain text fallback).
	 */
	const sanitizeSvg = (svg, createDOMPurify, win, mode) => {
		// The XML declaration and DOCTYPE of an exported file are not needed.
		const text = String(svg).replace(/^\s*<\?xml[^>]*\?>\s*/i, '').replace(/^\s*<!DOCTYPE[^>]*>\s*/i, '');
		const options = {
			USE_PROFILES: { svg: true, svgFilters: true, html: mode === 'fo' },
			ADD_ATTR: ['target'],
			// <use> draws a part defined elsewhere in the SVG (draw.io's formulas
			// use it). DOMPurify drops it by default because its href can point to
			// another file: the hook above keeps only references inside (#id).
			ADD_TAGS: ['use'],
		};
		if (mode === 'fo') {
			options.ADD_TAGS.push('foreignObject');
			// DOMPurify 3 keeps HTML inside SVG only under annotation-xml by
			// default and drops the HTML in <foreignObject>, which leaves draw.io
			// labels empty. foreignObject is an HTML integration point in the
			// HTML standard; the HTML inside is still sanitised as usual.
			options.HTML_INTEGRATION_POINTS = { 'annotation-xml': true, foreignobject: true };
		} else {
			options.FORBID_TAGS = ['foreignObject'];
		}
		return getPurifier(createDOMPurify, win, mode).sanitize(text, options);
	};

	return { sanitizeSvg, cleanStyle, isSafeCss, isSafeCssValue, hasExternalUrl };
});
