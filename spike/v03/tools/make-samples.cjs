/* Spike V-03: make the sample diagrams (plugin/samples/*.svg).
 *
 * Opens the bundled draw.io of the V-01 spike (../v01/plugin/drawio, made by
 * ../v01/tools/import-drawio.sh) in Edge with Playwright, the same way as
 * ../v01/tools/precheck.cjs, loads each sample XML below and exports it as
 * xmlsvg (the format the product stores in the note). No network: every
 * request outside the V-01 plugin folder is aborted and reported.
 *
 * Usage: node tools/make-samples.cjs <path to playwright-core>
 */
'use strict';

const fs = require('fs');
const path = require('path');

const playwrightPath = process.argv[2];
if (!playwrightPath) {
	console.error('usage: node tools/make-samples.cjs <path to playwright-core>');
	process.exit(2);
}
const { chromium } = require(playwrightPath);

const V01_PLUGIN = path.resolve(__dirname, '..', '..', 'v01', 'plugin');
const OUT = path.resolve(__dirname, '..', 'plugin', 'samples');
const ORIGIN = 'https://spike.invalid';
const PARAMS = 'embed=1&proto=json&spin=1&stealth=1&lang=ja&noExitBtn=0&saveAndExit=0';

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
const STUB_JS = `window.webviewApi = { postMessage: (m) => window.__pwMessage(m) };`;

// ---- samples ----
const model = (cells, attrs = '') => `<mxfile><diagram id="d1" name="Page-1"><mxGraphModel${attrs}><root>`
	+ '<mxCell id="0"/><mxCell id="1" parent="0"/>' + cells + '</root></mxGraphModel></diagram></mxfile>';
const v = (id, value, style, x, y, w, h) => `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="1">`
	+ `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell>`;
const e = (id, value, style, source, target) => `<mxCell id="${id}" value="${value}" style="${style}" edge="1" parent="1" source="${source}" target="${target}">`
	+ '<mxGeometry relative="1" as="geometry"/></mxCell>';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const basic = (html) => {
	const h = html ? 'html=1;whiteSpace=wrap;' : 'html=0;whiteSpace=wrap;';
	const edge = (html ? 'html=1;' : 'html=0;') + 'edgeStyle=orthogonalEdgeStyle;rounded=0;endArrow=classic;';
	return model(
		v('a', '開始', 'ellipse;' + h + 'fillColor=#dae8fc;strokeColor=#6c8ebf;', 40, 40, 120, 60)
		+ v('b', '入力を確認する', 'rounded=1;' + h + 'fillColor=#fff2cc;strokeColor=#d6b656;', 40, 150, 120, 60)
		+ v('c', 'OK?', 'rhombus;' + h, 60, 260, 80, 80)
		+ v('d', 'データベースに保存', 'shape=cylinder3;' + h + 'boundedLbl=1;size=12;', 240, 265, 120, 70)
		+ v('f', '終了', 'ellipse;' + h + 'fillColor=#f8cecc;strokeColor=#b85450;', 40, 400, 120, 60)
		+ e('e1', '', edge, 'a', 'b')
		+ e('e2', '', edge, 'b', 'c')
		+ e('e3', 'はい', edge, 'c', 'd')
		+ e('e4', 'いいえ', edge + 'dashed=1;', 'c', 'f')
		+ e('e5', '', edge + 'endArrow=block;endFill=1;', 'd', 'f'),
	);
};

const richText = model(
	v('a', esc('<b>太字</b>と<i>斜体</i>と<u>下線</u><br>2 行目: <font color="#ff0000">赤い文字</font>'),
		'rounded=0;html=1;whiteSpace=wrap;align=left;spacingLeft=8;', 40, 40, 260, 70)
	+ v('b', '長い日本語の文章が、図形の幅に合わせて自動で折り返されるかを確かめるためのラベルです。English words are mixed in too.',
		'rounded=0;html=1;whiteSpace=wrap;', 40, 140, 200, 100)
	+ v('c', '大きな文字', 'text;html=1;fontSize=28;fontStyle=1;align=center;verticalAlign=middle;', 280, 150, 180, 60)
	+ v('d', esc('<ul><li>箇条書き 1</li><li>箇条書き 2</li></ul>'), 'text;html=1;whiteSpace=wrap;align=left;verticalAlign=top;', 40, 270, 200, 80)
	+ v('f', '縦書きではない回転したラベル', 'rounded=0;html=1;whiteSpace=wrap;rotation=-20;', 280, 270, 180, 50),
);

const libraries = model(
	v('a', 'Lambda', 'sketch=0;outlineConnect=0;fontColor=#232F3E;fillColor=#ED7100;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;aspect=fixed;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.lambda;', 40, 40, 78, 78)
	+ v('b', 'サーバー（画像）', 'image;html=1;image=img/lib/clip_art/computers/Database_128x128.png;verticalLabelPosition=bottom;verticalAlign=top;', 200, 40, 80, 80)
	+ v('c', esc('<b>Person</b><hr>name: string<br>age: number'), 'swimlane;fontStyle=0;childLayout=stackLayout;horizontal=1;startSize=0;html=1;whiteSpace=wrap;align=left;spacingLeft=6;verticalAlign=top;', 340, 40, 160, 90)
	+ v('d', 'Actor', 'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;html=1;', 60, 200, 30, 60)
	+ v('f', '雲', 'ellipse;shape=cloud;whiteSpace=wrap;html=1;', 200, 200, 120, 80)
	+ e('e1', '呼び出し', 'html=1;endArrow=open;dashed=1;', 'd', 'a'),
);

const math = model(
	v('a', '$$x^2 + y^2 = r^2$$', 'text;html=1;align=center;verticalAlign=middle;fontSize=18;', 40, 40, 220, 60)
	+ v('b', '`\\sum_{i=1}^{n} i`', 'rounded=0;html=1;whiteSpace=wrap;', 40, 130, 220, 60),
	' math="1"',
);

const SAMPLES = [
	['S-01-basic-html-labels', basic(true)],
	['S-02-basic-svg-text-labels', basic(false)],
	['S-03-rich-text', richText],
	['S-04-libraries-and-image', libraries],
	['S-05-math', math],
];

const main = async () => {
	if (!fs.existsSync(path.join(V01_PLUGIN, 'drawio', 'index.html'))) {
		console.error('draw.io is missing: run bash ../v01/tools/import-drawio.sh first');
		process.exit(1);
	}
	fs.mkdirSync(OUT, { recursive: true });
	const external = [];
	let currentInitial = '';
	let saved = null;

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
		const file = path.join(V01_PLUGIN, pathname);
		if (!file.startsWith(V01_PLUGIN) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
			return route.fulfill({ status: 404, body: 'not found' });
		}
		const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
		return route.fulfill({ contentType: type, body: fs.readFileSync(file) });
	});

	const page = await context.newPage();
	await page.exposeFunction('__pwMessage', async (m) => {
		switch (m && m.type) {
			case 'getInit':
				return { drawioUrl: `${ORIGIN}/drawio/index.html?${PARAMS}`, variant: 'samples', initialSvg: currentInitial };
			case 'saved':
				saved = m.svg;
				return { ok: true, chars: m.svg.length };
			default:
				return true;
		}
	});

	let ok = true;
	for (const [name, xml] of SAMPLES) {
		currentInitial = xml;
		saved = null;
		await page.goto(`${ORIGIN}/__host.html?sample=${name}`);
		await page.waitForFunction('window.__spikeV01 && window.__spikeV01.state.load', null, { timeout: 60000 });
		await page.waitForTimeout(2500); // stencils, images and MathJax
		await page.evaluate(() => window.__spikeV01.send({ action: 'export', format: 'xmlsvg' }));
		try {
			await page.waitForFunction('window.__spikeV01.state.exportOk', null, { timeout: 30000 });
		} catch (error) {
			// reported below
		}
		await page.waitForTimeout(300);
		if (!saved) {
			console.log(`NG: ${name}: no SVG`);
			ok = false;
			continue;
		}
		fs.writeFileSync(path.join(OUT, name + '.svg'), saved);
		const fo = (saved.match(/<foreignObject/g) || []).length;
		const images = (saved.match(/<image /g) || []).length;
		const imports = (saved.match(/@import/g) || []).length;
		console.log(`OK: ${name}.svg ${saved.length} chars, foreignObject ${fo}, image ${images}, @import ${imports}`);
		// The next export must wait for a fresh state.
		await page.evaluate(() => { window.__spikeV01.state.exportOk = false; });
	}
	console.log(`requests outside the plugin folder (aborted): ${external.length}`);
	for (const u of [...new Set(external)]) console.log('  ' + u);
	await browser.close();
	process.exit(ok && external.length === 0 ? 0 : 1);
};

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
