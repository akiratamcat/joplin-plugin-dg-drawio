/* Spike V-03: show draw.io SVG blocks (```drawio) in Joplin.
 *
 * Plain JavaScript, no build step. Load this folder as a development plugin.
 * It registers:
 * - a Markdown-it content script that turns ```drawio blocks into a
 *   sanitised SVG (contentScript/markdownItPlugin.js);
 * - two settings: the sanitising mode (keep HTML labels or not) and the info
 *   line under each diagram;
 * - commands that insert test diagrams at the cursor of the Markdown editor:
 *   the samples in samples/ (made by tools/make-samples.cjs) and the diagram
 *   saved by the V-01 spike (last-saved.svg in its data folder).
 *
 * See docs/verification/V-03.ja.md.
 */

const fs = joplin.require('fs-extra');
const joinPath = (...parts) => parts.map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, '') : p.replace(/^[\\/]+|[\\/]+$/g, ''))).join('/');
const dirName = (p) => p.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '');

const LOG_PREFIX = '[spike-drawio-v03]';
const CONTENT_SCRIPT_ID = 'spikeDrawioV03Block';
const V01_ID = 'io.github.akiratamcat.spike-drawio-v01';

// A fence that does not occur in the SVG (C-05 of the requirements).
const fenceFor = (text) => {
	let fence = '```';
	while (text.includes(fence)) fence += '`';
	return fence;
};

const blockOf = (svg, id) => {
	const body = svg.trim();
	const fence = fenceFor(body);
	return `${fence}drawio id=${id}\n${body}\n${fence}\n`;
};

joplin.plugins.register({
	onStart: async function () {
		const installDir = await joplin.plugins.installationDir();
		const dataDir = await joplin.plugins.dataDir();
		const samplesDir = joinPath(installDir, 'samples');

		await joplin.settings.registerSection('spikeV03', {
			label: 'Spike V-03 (draw.io)',
			iconName: 'fas fa-flask',
		});
		await joplin.settings.registerSettings({
			'spikeV03.sanitizeMode': {
				section: 'spikeV03',
				public: true,
				type: 2, // SettingItemType.String
				isEnum: true,
				options: {
					fo: 'fo: keep HTML labels (foreignObject)',
					nofo: 'nofo: remove foreignObject (plain text fallback)',
				},
				value: 'fo',
				label: 'Sanitising mode',
				description: 'How drawio blocks are sanitised. Open another note and come back to see the change. Default: fo',
			},
			'spikeV03.showInfo': {
				section: 'spikeV03',
				public: true,
				type: 3, // SettingItemType.Bool
				value: true,
				label: 'Show the V-03 info line under each diagram',
				description: 'Default: on',
			},
		});

		await joplin.contentScripts.register(
			'markdownItPlugin', // ContentScriptType.MarkdownItPlugin
			CONTENT_SCRIPT_ID,
			'./contentScript/markdownItPlugin.js',
		);

		const insert = async (text) => {
			await joplin.commands.execute('insertText', text);
		};

		await joplin.commands.register({
			name: 'spikeDrawioV03.insertSamples',
			label: 'Spike V-03: insert the sample diagrams',
			execute: async () => {
				const files = (await fs.readdir(samplesDir)).filter((f) => f.endsWith('.svg')).sort();
				let text = '';
				for (const file of files) {
					const svg = await fs.readFile(joinPath(samplesDir, file), 'utf8');
					const name = file.replace(/\.svg$/, '');
					text += `\n## ${name}\n\n` + blockOf(svg, name) + '\n';
				}
				await insert(text);
				console.info(LOG_PREFIX, `inserted ${files.length} samples`);
			},
		});

		await joplin.commands.register({
			name: 'spikeDrawioV03.insertV01',
			label: 'Spike V-03: insert the diagram saved by the V-01 spike',
			execute: async () => {
				const file = joinPath(dirName(dataDir), V01_ID, 'last-saved.svg');
				if (!(await fs.pathExists(file))) {
					await joplin.views.dialogs.showMessageBox(`No diagram saved by the V-01 spike:\n${file}`);
					return;
				}
				const svg = await fs.readFile(file, 'utf8');
				await insert('\n## V-01 last-saved\n\n' + blockOf(svg, 'v01-last-saved') + '\n');
			},
		});

		await joplin.views.menus.create('spikeDrawioV03Menu', 'Spike V-03 (draw.io)', [
			{ commandName: 'spikeDrawioV03.insertSamples' },
			{ commandName: 'spikeDrawioV03.insertV01' },
		], 'tools');

		console.info(LOG_PREFIX, `started. installDir=${installDir}`);
	},
});
