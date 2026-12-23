import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from '@babel/parser';

// dev/build/exportSettingsIcons.mjs
// Export the same installed Lucide geometry as the settings source, including renamed aliases.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const target = path.join(root, 'android/app/src/main/res/raw/native_page_icons.json');
const definitions = JSON.parse(fs.readFileSync(target, 'utf8'));
const files = [];
function scan(directory) {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
        const file = `${directory}/${entry.name}`;
        if (entry.isDirectory()) scan(file);
        else if (file.endsWith('.tsx')) files.push(file);
    }
}
for (const directory of ['src/components/modal', 'src/components/visualizer', 'src/components/shared']) scan(directory);
files.push('src/components/panelTab/ThemeQuickEditor.tsx');
const names = new Set(['Layers', 'Shuffle', 'CircleCheck', 'LocateFixed', 'MessageSquareQuote', 'ListMusic', 'ListPlus', 'ListChecks', 'ListFilter', 'FolderPlus', 'ChevronsUpDown', 'Pencil', 'Download', 'Upload', 'Copy', 'Trash2', 'Check', 'Plus', 'EllipsisVertical', 'CheckCircle2', 'AlertCircle', 'AlertTriangle', 'Image', 'Calendar', 'Radio', 'Heart', 'ChartNoAxesColumn', 'GripVertical', 'RefreshCw', 'Compass', 'FolderCog', 'Monitor', 'Car', 'ArrowUpDown', 'LayoutGrid', 'List', 'Captions', 'Search', 'SlidersHorizontal', 'Settings', 'Blocks', 'Plug', 'FileText', 'History', 'ShieldCheck', 'Clock', 'Smartphone', 'Cast', 'Square', 'ChevronUp', 'ChevronDown', 'ChevronRight']);
for (const file of files) {
    const ast = parse(fs.readFileSync(path.join(root, file), 'utf8'), { sourceType: 'module', plugins: ['typescript', 'jsx'] });
    for (const item of ast.program.body) if (item.type === 'ImportDeclaration' && item.source.value === 'lucide-react') {
        for (const specifier of item.specifiers) if (specifier.type === 'ImportSpecifier' && specifier.importKind !== 'type') names.add(specifier.imported.name);
    }
}
for (const name of [...names].sort()) {
    const kebab = name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Za-z])(\d)/g, '$1-$2').toLowerCase();
    const file = path.join(root, 'node_modules/lucide-react/dist/esm/icons', `${kebab}.mjs`);
    if (!fs.existsSync(file)) continue; // Types (LucideIcon etc.) have no geometry.
    let moduleFile = file;
    let data;
    for (let depth=0; depth<4; depth++) {
        data = (await import(pathToFileURL(moduleFile).href)).__iconData;
        if(data)break;
        const alias = fs.readFileSync(moduleFile,'utf8').match(/from ['"](\.\/[^'"]+)['"]/);
        if(!alias)break;
        moduleFile = path.resolve(path.dirname(moduleFile),alias[1]);
    }
    if (!data?.node) throw Error(`Missing Lucide geometry: ${name}`);
    const geom = data.node.map(([kind, attributes]) => [kind, Object.fromEntries(Object.entries(attributes).filter(([key]) => key !== 'key'))]);
    definitions[data.name] = geom;
    if (kebab !== data.name) definitions[kebab] = geom;
}
// Expand compact SVG arc flags (e.g. `a1.5 1.5 0 00-2.474` or `a.5.5 0 01.471.666`) so
// AndroidX `PathParser.createPathFromPathData` never throws `Error in parsing`.
function normalizeSvgPathForAndroid(d) {
    return String(d).replace(/([Aa])([^AaMmLlHhVvCcSsQqTtZz]*)/g, (_match, cmd, rawArgs) => {
        const tokens = [];
        let i = 0;
        const n = rawArgs.length;
        const skipSep = () => { while (i < n && /[\s,]/.test(rawArgs[i])) i++; };
        const readNumber = () => {
            skipSep();
            const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(rawArgs.slice(i));
            if (!m) return null;
            i += m[0].length;
            return m[0];
        };
        const readFlag = () => {
            skipSep();
            if (i < n && (rawArgs[i] === '0' || rawArgs[i] === '1')) {
                return rawArgs[i++];
            }
            return null;
        };
        while (i < n) {
            skipSep();
            if (i >= n) break;
            const rx = readNumber();
            const ry = readNumber();
            const rot = readNumber();
            const large = readFlag();
            const sweep = readFlag();
            const x = readNumber();
            const y = readNumber();
            if (!rx || !ry || !rot || !large || !sweep || !x || !y) {
                return `${cmd}${rawArgs}`;
            }
            tokens.push(rx, ry, rot, large, sweep, x, y);
        }
        return tokens.length ? `${cmd}${tokens.join(' ')}` : `${cmd}${rawArgs}`;
    });
}

for (const geom of Object.values(definitions)) {
    for (const node of geom) {
        if (node[0] === 'path' && node[1]?.d) {
            node[1].d = normalizeSvgPathForAndroid(node[1].d);
        }
    }
}
fs.writeFileSync(target, `${JSON.stringify(definitions)}\n`);
console.log(`Exported ${Object.keys(definitions).length} native Lucide definitions`);
