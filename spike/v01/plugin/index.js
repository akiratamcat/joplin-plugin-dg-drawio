/* Spike V-01: run the bundled draw.io inside a Joplin dialog.
 *
 * Plain JavaScript, no build step. `joplin` is the global that Joplin gives
 * to plugin scripts. Load this folder as a development plugin.
 *
 * What it checks (see ../README.md):
 * - The dialog webview can show plugin/drawio/index.html in an iframe.
 * - draw.io sends `init`, and `load` / `export` / `save` / `exit` go both ways.
 * - The saved SVG (xmlsvg) can be loaded again on the next open.
 */

const fs = joplin.require('fs-extra');
// Keep to plain string paths: the plugin sandbox may not provide require('path').
const joinPath = (...parts) => parts.map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, '') : p.replace(/^[\\/]+|[\\/]+$/g, ''))).join('/');

const LOG_PREFIX = '[spike-drawio-v01]';

// URL parameters for draw.io. stealth=1 turns off features that need
// external services. The CSP in drawio/index.html blocks the rest.
const DRAWIO_PARAMS = 'embed=1&proto=json&spin=1&stealth=1&lang=ja&noExitBtn=0&saveAndExit=0';

const toForwardSlashes = (p) => p.replace(/\\/g, '/');

const makeDrawioUrl = (installDir, variant) => {
	const p = encodeURI(toForwardSlashes(joinPath(installDir, 'drawio', 'index.html')));
	if (variant === 'file') {
		return `file:///${p.replace(/^\//, '')}?${DRAWIO_PARAMS}`;
	}
	// Same scheme/host that Joplin uses for the scripts of plugin webviews.
	return `joplin-content://plugin-webview/${p.replace(/^\//, '')}?${DRAWIO_PARAMS}`;
};

joplin.plugins.register({
	onStart: async function () {
		const dialogs = joplin.views.dialogs;
		const installDir = await joplin.plugins.installationDir();
		const dataDir = await joplin.plugins.dataDir();
		const lastSvgPath = joinPath(dataDir, 'last-saved.svg');
		const logPath = joinPath(dataDir, 'log.txt');

		const log = async (text) => {
			const line = `${new Date().toISOString()} ${text}`;
			console.info(LOG_PREFIX, line);
			try {
				await fs.appendFile(logPath, line + '\n');
			} catch (error) {
				console.warn(LOG_PREFIX, 'cannot write log', error);
			}
		};

		await log(`onStart. installDir=${installDir} dataDir=${dataDir}`);

		// Make the dialog take the whole window while the editor is shown.
		// The rule does not apply while Joplin's own buttons are visible, so
		// that they stay reachable (same idea as Freehand Drawing).
		await joplin.window.loadChromeCssFile(joinPath(installDir, 'dialog', 'fullscreen.css'));

		const handle = await dialogs.create('spikeDrawioV01Dialog');
		await dialogs.setFitToContent(handle, false);
		await dialogs.addScript(handle, './dialog/host.css');
		await dialogs.addScript(handle, './dialog/host.js');

		let variant = 'joplin-content';

		await joplin.views.panels.onMessage(handle, async (message) => {
			switch (message && message.type) {
				case 'getInit': {
					let initialSvg = null;
					if (await fs.pathExists(lastSvgPath)) {
						initialSvg = await fs.readFile(lastSvgPath, 'utf8');
					}
					const drawioUrl = makeDrawioUrl(installDir, variant);
					await log(`getInit: variant=${variant} url=${drawioUrl} initialSvg=${initialSvg ? initialSvg.length + ' chars' : 'none'}`);
					return { drawioUrl, variant, initialSvg };
				}
				case 'log':
					await log(`webview: ${message.text}`);
					return true;
				case 'saved': {
					await fs.writeFile(lastSvgPath, message.svg, 'utf8');
					await log(`saved: ${message.svg.length} chars -> ${lastSvgPath}`);
					return { ok: true, chars: message.svg.length };
				}
				case 'hideButtons':
					await dialogs.setButtons(handle, []);
					return true;
				case 'showCloseButton':
					await dialogs.setButtons(handle, [{ id: 'ok', title: message.title || 'Close' }]);
					return true;
				default:
					await log(`unknown message: ${JSON.stringify(message)}`);
					return false;
			}
		});

		const openDialog = async (v) => {
			variant = v;
			// Setting the HTML again reloads the webview, so each open starts
			// from a fresh draw.io.
			await dialogs.setHtml(handle, `<div id="spike-root" data-nonce="${Date.now()}"></div>`);
			// Escape hatch: if the editor does not load, this button closes the dialog.
			await dialogs.setButtons(handle, [{ id: 'cancel', title: 'Close (editor did not load)' }]);
			await log(`open dialog: variant=${v}`);
			const result = await dialogs.open(handle);
			await log(`dialog closed: ${JSON.stringify(result)}`);
		};

		await joplin.commands.register({
			name: 'spikeDrawioV01.open',
			label: 'Spike V-01: open draw.io (joplin-content://)',
			execute: () => openDialog('joplin-content'),
		});
		await joplin.commands.register({
			name: 'spikeDrawioV01.openFile',
			label: 'Spike V-01: open draw.io (file://)',
			execute: () => openDialog('file'),
		});
		await joplin.commands.register({
			name: 'spikeDrawioV01.clear',
			label: 'Spike V-01: delete the saved test diagram',
			execute: async () => {
				await fs.remove(lastSvgPath);
				await log('deleted last-saved.svg');
			},
		});

		await joplin.views.menus.create('spikeDrawioV01Menu', 'Spike V-01 (draw.io)', [
			{ commandName: 'spikeDrawioV01.open' },
			{ commandName: 'spikeDrawioV01.openFile' },
			{ commandName: 'spikeDrawioV01.clear' },
		], 'tools');
	},
});
