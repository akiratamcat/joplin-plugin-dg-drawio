/* V-02: record every network request of a running Joplin from outside,
 * with the Chrome DevTools Protocol (CDP).
 *
 * Independent of the logger inside the draw.io iframe (drawio-netlog):
 * it attaches to every page, iframe (also out-of-process ones) and worker of
 * the Electron app and records Network.requestWillBeSent and
 * Network.webSocketCreated.
 *
 * Usage:
 *   1. Quit Joplin. Start it with a debugging port, for example:
 *        "%LOCALAPPDATA%\Programs\Joplin\Joplin.exe" --remote-debugging-port=9222
 *      (a test profile without sync is better: add --profile <folder>)
 *   2. node tools/cdp-netlog.cjs [port] [--seconds N]
 *   3. Do the operations. Press Ctrl+C to stop (or wait N seconds).
 *   4. The report is written to test-output/cdp-netlog-<time>.json.
 *
 * The port is only on 127.0.0.1. Restart Joplin without the option after
 * the test.
 *
 * Node 22 or later (global fetch and WebSocket). No dependencies.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
let port = 9222;
let seconds = 0;
for (let i = 0; i < args.length; i++) {
	if (args[i] === '--seconds') seconds = Number(args[++i]);
	else if (/^\d+$/.test(args[i])) port = Number(args[i]);
}

const OUT = path.resolve(__dirname, '..', 'test-output');

// Schemes that stay inside the application.
const LOCAL_SCHEMES = ['file:', 'joplin-content:', 'joplin-plugin-content:', 'data:', 'blob:', 'about:', 'devtools:', 'chrome:', 'chrome-extension:', 'chrome-error:'];
const isLocal = (url) => {
	try {
		return LOCAL_SCHEMES.includes(new URL(url).protocol);
	} catch (error) {
		return false;
	}
};

const main = async () => {
	const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
	console.log(`connected to ${version.Browser} (${version['User-Agent'] || ''})`.substring(0, 160));

	const ws = new WebSocket(version.webSocketDebuggerUrl);
	await new Promise((resolve, reject) => {
		ws.addEventListener('open', resolve, { once: true });
		ws.addEventListener('error', reject, { once: true });
	});

	let nextId = 1;
	const pending = new Map();
	const send = (method, params = {}, sessionId) => {
		const id = nextId++;
		const msg = { id, method, params };
		if (sessionId) msg.sessionId = sessionId;
		ws.send(JSON.stringify(msg));
		return new Promise((resolve) => pending.set(id, resolve));
	};

	const sessions = new Map(); // sessionId -> targetInfo
	const attachedTargets = new Set();
	const requests = [];
	const startedAt = new Date();

	// A target can be attached twice (auto-attach and attachToTarget), so the
	// same request can arrive twice. Keep one per target and request ID.
	const seenRequests = new Set();
	const record = (sessionId, url, extra) => {
		const target = sessions.get(sessionId) || { type: 'browser', url: '' };
		const key = (target.targetId || sessionId) + ' ' + extra.requestId;
		if (extra.requestId && seenRequests.has(key)) return;
		seenRequests.add(key);
		const entry = {
			time: new Date().toISOString(),
			url,
			local: isLocal(url),
			targetType: target.type,
			targetUrl: target.url,
			...extra,
		};
		requests.push(entry);
		if (!entry.local) {
			console.log(`EXTERNAL ${entry.time} ${url}\n         from ${entry.documentURL || entry.targetUrl}`);
		}
	};

	const setUpSession = async (sessionId) => {
		await send('Network.enable', {}, sessionId);
		await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId);
		await send('Runtime.runIfWaitingForDebugger', {}, sessionId);
	};

	ws.addEventListener('message', (event) => {
		const msg = JSON.parse(event.data);
		if (msg.id && pending.has(msg.id)) {
			pending.get(msg.id)(msg.result || msg.error);
			pending.delete(msg.id);
			return;
		}
		const p = msg.params || {};
		switch (msg.method) {
			case 'Target.attachedToTarget':
				sessions.set(p.sessionId, p.targetInfo);
				attachedTargets.add(p.targetInfo.targetId);
				console.log(`attached: ${p.targetInfo.type} ${p.targetInfo.url.substring(0, 140)}`);
				void setUpSession(p.sessionId);
				break;
			case 'Target.targetInfoChanged':
				for (const [sid, info] of sessions) {
					if (info.targetId === p.targetInfo.targetId) sessions.set(sid, p.targetInfo);
				}
				break;
			case 'Target.targetCreated':
				if (!attachedTargets.has(p.targetInfo.targetId) && p.targetInfo.type !== 'browser') {
					void send('Target.attachToTarget', { targetId: p.targetInfo.targetId, flatten: true });
				}
				break;
			case 'Network.requestWillBeSent':
				record(msg.sessionId, p.request.url, {
					requestId: p.requestId,
					method: p.request.method,
					resourceType: p.type,
					documentURL: p.documentURL,
					frameId: p.frameId,
				});
				break;
			case 'Network.webSocketCreated':
				record(msg.sessionId, p.url, { requestId: p.requestId, resourceType: 'WebSocket' });
				break;
			default:
				break;
		}
	});

	await send('Target.setDiscoverTargets', { discover: true });
	await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
	const { targetInfos } = await send('Target.getTargets');
	for (const info of targetInfos || []) {
		if (info.type !== 'browser' && !attachedTargets.has(info.targetId)) {
			await send('Target.attachToTarget', { targetId: info.targetId, flatten: true });
		}
	}
	console.log(seconds > 0 ? `recording for ${seconds} s ...` : 'recording ... press Ctrl+C to stop');

	const finish = () => {
		const external = requests.filter((r) => !r.local);
		const byScheme = {};
		for (const r of requests) {
			let scheme = 'invalid';
			try {
				scheme = new URL(r.url).protocol;
			} catch (error) {
				// keep 'invalid'
			}
			byScheme[scheme] = (byScheme[scheme] || 0) + 1;
		}
		const fromDrawio = external.filter((r) => /\/drawio\//.test(r.documentURL || '') || /\/drawio\//.test(r.targetUrl || ''));
		const report = {
			startedAt: startedAt.toISOString(),
			endedAt: new Date().toISOString(),
			browser: version.Browser,
			targets: [...sessions.values()].map((t) => ({ type: t.type, url: t.url })),
			total: requests.length,
			byScheme,
			externalCount: external.length,
			externalFromDrawio: fromDrawio.length,
			external,
			requests,
		};
		fs.mkdirSync(OUT, { recursive: true });
		const file = path.join(OUT, `cdp-netlog-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`);
		fs.writeFileSync(file, JSON.stringify(report, null, 2));
		console.log('\n==== summary ====');
		console.log(`requests: ${requests.length}  by scheme: ${JSON.stringify(byScheme)}`);
		console.log(`external (http/https/ws/...): ${external.length}  of which from draw.io: ${fromDrawio.length}`);
		for (const r of external) console.log(`  ${r.url}\n    from ${r.documentURL || r.targetUrl}`);
		console.log(`report: ${file}`);
		ws.close();
		process.exit(0);
	};

	process.on('SIGINT', finish);
	if (seconds > 0) setTimeout(finish, seconds * 1000);
};

main().catch((error) => {
	console.error('cannot connect or record:', error.message || error);
	console.error(`Is Joplin running with --remote-debugging-port=${port}?`);
	process.exit(1);
});
