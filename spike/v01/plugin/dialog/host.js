/* Spike V-01: host page inside the Joplin dialog webview.
 *
 * Relays between Joplin (webviewApi) and draw.io in an iframe (postMessage,
 * draw.io embed protocol with proto=json):
 *
 *   plugin (index.js) <-> webviewApi <-> this script <-> postMessage <-> draw.io iframe
 *
 * Every step is written to the log bar at the bottom and to the plugin log.
 */
(function () {
	'use strict';

	const INIT_TIMEOUT_MS = 30000;

	const state = {
		frameOnload: false,
		init: false,
		load: false,
		loadedCells: null,
		exportOk: false,
		savedChars: null,
		exit: false,
		origins: [],
		// V-02: reports of drawio-netlog/netlog.js
		netlogReady: false,
		netCounts: null,
		netEvents: [],
		initialSvg: null,
	};

	let frame = null;
	let logEl = null;
	let exitAfterSave = false;

	const post = (message) => {
		if (typeof webviewApi === 'undefined') return Promise.resolve(null);
		return webviewApi.postMessage(message);
	};

	const log = (text, kind) => {
		if (logEl) {
			const line = document.createElement('div');
			if (kind) line.className = kind;
			line.textContent = text;
			logEl.appendChild(line);
			logEl.scrollTop = logEl.scrollHeight;
		}
		void post({ type: 'log', text: (kind ? kind.toUpperCase() + ' ' : '') + text });
	};

	const send = (obj) => {
		if (!frame || !frame.contentWindow) return;
		// '*' only in this spike: the real origin is logged on every message so
		// that the product can use the exact value.
		frame.contentWindow.postMessage(JSON.stringify(obj), '*');
		log('-> draw.io: ' + obj.action);
	};

	// draw.io takes its XML (mxfile). Pull it out of an xmlsvg (the
	// `content` attribute of the root <svg>). Raw XML is passed as is.
	const xmlFromInitial = (text) => {
		if (!text) return '';
		const trimmed = text.trim();
		if (trimmed.startsWith('<svg') || trimmed.startsWith('<?xml')) {
			const doc = new DOMParser().parseFromString(trimmed, 'image/svg+xml');
			const content = doc.documentElement.getAttribute('content');
			if (!content) {
				log('initial SVG has no content attribute', 'ng');
				return '';
			}
			return content;
		}
		return trimmed;
	};

	const decodeDataUri = (dataUri) => {
		const comma = dataUri.indexOf(',');
		const header = dataUri.substring(0, comma);
		const body = dataUri.substring(comma + 1);
		if (header.endsWith(';base64')) {
			const bin = atob(body);
			const bytes = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
			return new TextDecoder('utf-8').decode(bytes);
		}
		return decodeURIComponent(body);
	};

	const summary = () => {
		const items = [
			['iframe loaded (onload)', state.frameOnload],
			['init received', state.init],
			['load event received', state.load],
			['export (xmlsvg) received', state.exportOk],
			['saved by plugin', state.savedChars !== null],
		];
		for (const [name, ok] of items) log(`${ok ? 'OK' : 'NG'}: ${name}`, ok ? 'ok' : 'ng');
		log('message origins seen: ' + JSON.stringify(state.origins));
		netSummary();
	};

	// V-02: one line per report of the network logger in the draw.io iframe.
	const onNetlog = (r) => {
		if (r.counts) state.netCounts = r.counts;
		if (r.kind === 'counts') return;
		if (r.kind === 'logger-ready') {
			state.netlogReady = true;
			log('netlog: ready in ' + r.detail.origin, 'ok');
			return;
		}
		state.netEvents.push({ kind: r.kind, detail: r.detail });
		log('netlog: ' + r.kind + ' ' + JSON.stringify(r.detail), 'ng');
	};

	const netSummary = () => {
		if (!state.netlogReady) {
			log('V-02: network logger did not report (netlog.js not loaded?)', 'ng');
			return;
		}
		const c = state.netCounts || {};
		const clean = state.netEvents.length === 0;
		log(`V-02: local loads ${c.localLoads}, external loads ${c.external}, CSP-blocked ${c.cspBlocked}, navigations blocked ${c.navigationsBlocked}, events ${state.netEvents.length}`, clean ? 'ok' : 'ng');
	};

	const onMessage = async (event) => {
		if (!frame || event.source !== frame.contentWindow) return;
		if (typeof event.data !== 'string') return;
		let msg;
		try {
			msg = JSON.parse(event.data);
		} catch (error) {
			return;
		}
		if (msg && msg.spikeNetlog) {
			onNetlog(msg.spikeNetlog);
			return;
		}
		if (!state.origins.includes(event.origin)) state.origins.push(event.origin);
		log('<- draw.io: ' + msg.event + (msg.event === 'init' ? ' (origin ' + event.origin + ')' : ''));

		switch (msg.event) {
			case 'init': {
				state.init = true;
				// The editor is up: hide Joplin's escape button so the editor
				// can use the whole window.
				await post({ type: 'hideButtons' });
				send({
					action: 'load',
					xml: xmlFromInitial(state.initialSvg),
					autosave: 1,
					title: 'V-01 test',
				});
				break;
			}
			case 'load': {
				state.load = true;
				const xml = msg.xml || '';
				state.loadedCells = (xml.match(/<mxCell /g) || []).length;
				log(`loaded: xml ${xml.length} chars`, 'ok');
				break;
			}
			case 'autosave':
				log(`autosave: xml ${(msg.xml || '').length} chars`);
				break;
			case 'save':
				exitAfterSave = !!msg.exit;
				send({ action: 'export', format: 'xmlsvg', spinKey: 'saving' });
				break;
			case 'export': {
				// Exports in other formats (V-02 checks) are only logged. Use the
				// format of the request (echoed back in msg.message): for xmlsvg,
				// draw.io answers with format "svg".
				const requested = (msg.message && msg.message.format) || msg.format;
				if (requested !== 'xmlsvg') {
					log(`export (${requested}): ${String(msg.data).length} chars`);
					break;
				}
				if (typeof msg.data !== 'string' || !msg.data.startsWith('data:image/svg+xml')) {
					log('export: unexpected data ' + String(msg.data).substring(0, 40), 'ng');
					break;
				}
				const svg = decodeDataUri(msg.data);
				const hasContent = /<svg[^>]*\scontent="/.test(svg);
				state.exportOk = hasContent;
				log(`export: svg ${svg.length} chars, content attribute: ${hasContent}`, hasContent ? 'ok' : 'ng');
				const result = await post({ type: 'saved', svg });
				if (result && result.ok) {
					state.savedChars = result.chars;
					log(`saved by plugin: ${result.chars} chars`, 'ok');
				} else {
					log('saved by plugin: no answer', 'ng');
				}
				send({ action: 'status', messageKey: 'allChangesSaved', modified: false });
				if (exitAfterSave) {
					exitAfterSave = false;
					await onExit(false);
				}
				break;
			}
			case 'exit':
				await onExit(!!msg.modified);
				break;
			default:
				break;
		}
	};

	const onExit = async (modified) => {
		state.exit = true;
		summary();
		frame.style.display = 'none';
		await post({ type: 'showCloseButton', title: modified ? 'Close (discard changes)' : 'Close' });
	};

	const start = async () => {
		const root = document.getElementById('spike-root');
		if (!root) {
			setTimeout(start, 50);
			return;
		}

		logEl = document.createElement('pre');
		logEl.id = 'spike-log';
		frame = document.createElement('iframe');
		frame.id = 'spike-frame';
		// draw.io copy/paste may use the async clipboard API.
		frame.allow = 'clipboard-read; clipboard-write';
		root.replaceChildren(frame, logEl);

		window.addEventListener('message', (event) => {
			void onMessage(event);
		});

		log('host page: location ' + window.location.href.substring(0, 80));
		const init = await post({ type: 'getInit' });
		if (!init) {
			log('no answer to getInit', 'ng');
			return;
		}
		state.initialSvg = init.initialSvg;
		log(`variant ${init.variant}; initial diagram: ${init.initialSvg ? init.initialSvg.length + ' chars' : 'none'}`);
		log('iframe src: ' + init.drawioUrl);

		frame.addEventListener('load', () => {
			state.frameOnload = true;
			log('iframe onload');
		});
		frame.src = init.drawioUrl;

		setTimeout(() => {
			if (!state.init) {
				log(`no init from draw.io within ${INIT_TIMEOUT_MS / 1000} s`, 'ng');
				summary();
			}
		}, INIT_TIMEOUT_MS);
	};

	// For tools/precheck.cjs only.
	window.__spikeV01 = { state, send, netSummary };

	void start();
})();
