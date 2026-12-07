import axios from 'axios';
import * as vscode from 'vscode';
import { extensionResource, getExtensionUri, readExtensionTextCached } from './extensionResource';
import { IconService } from '../service/icon/iconService';

export interface InitialOfficeOpenPayload {
    ext: string;
    path: string;
    fileName: string;
    documentCacheId: string;
    readOnly: boolean;
}

export interface ViewOption {
    route: string;
    fileName?: string;
    gitHistoryInit?: import('../gitHistory/util/gitHistoryInitPayload').GitHistoryEmbeddedInit;
    gitHistorySettings?: { quickSyncButton?: boolean };
    initialOpen?: InitialOfficeOpenPayload;
    preloadFetchUrls?: string[];
}

interface ViteManifestEntry {
    file: string;
    css?: string[];
    imports?: string[];
}

type ViteManifest = Record<string, ViteManifestEntry>;

const ROUTES_WITH_FILE_ICONS = new Set(['zip', 'gitHistory']);

const ROUTE_MANIFEST_ENTRIES: Record<string, string[]> = {
    audio: ['src/react/view/audio/AudioViewer.tsx'],
    image: ['src/react/view/image/Image.tsx'],
    svg: ['src/react/AntdShell.tsx', 'src/react/view/svg/SvgViewer.tsx'],
    excel: ['src/react/AntdShell.tsx', 'src/react/view/excel/Excel.tsx'],
    zip: ['src/react/AntdShell.tsx', 'src/react/view/compress/Zip.tsx'],
    word: ['src/react/AntdShell.tsx', 'src/react/view/word/Word.tsx'],
    ppt: ['src/react/AntdShell.tsx', 'src/react/view/powerpoint/PowerPoint.tsx'],
    font: ['src/react/AntdShell.tsx', 'src/react/view/fontViewer/FontViewer.tsx'],
    epub: ['src/react/AntdShell.tsx', 'src/react/view/epub/Epub.tsx'],
    icns: ['src/react/AntdShell.tsx', 'src/react/view/icns/IcnsViewer.tsx'],
    psd: ['src/react/AntdShell.tsx', 'src/react/view/psd/PsdViewer.tsx'],
    xmind: ['src/react/AntdShell.tsx', 'src/react/view/xmind/XmindViewer.tsx'],
    parquet: ['src/react/AntdShell.tsx', 'src/react/view/parquet/Parquet.tsx'],
    gitHistory: ['src/react/AntdShell.tsx', 'src/react/view/gitHistory/GitHistory.tsx'],
    webUnsupported: ['src/react/view/WebUnsupported.tsx'],
};

function escapeHtmlAttr(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function collectManifestPreloads(
    manifest: ViteManifest,
    entryKeys: readonly string[],
): { scripts: string[]; styles: string[] } {
    const visited = new Set<string>();
    const scripts = new Set<string>();
    const styles = new Set<string>();

    const walk = (key: string) => {
        if (visited.has(key)) return;
        visited.add(key);
        const entry = manifest[key];
        if (!entry) return;
        if (entry.file) scripts.add(entry.file);
        if (entry.css) {
            for (const cssFile of entry.css) {
                styles.add(cssFile);
            }
        }
        if (entry.imports) {
            for (const dep of entry.imports) {
                walk(dep);
            }
        }
    };

    for (const key of entryKeys) {
        walk(key);
    }

    return { scripts: [...scripts], styles: [...styles] };
}

export class ReactApp {

    private static context: vscode.ExtensionContext;
    private static webviewUri: vscode.Uri;
    private static manifestPromise: Promise<ViteManifest | null> | null = null;
    private static routePreloadCache = new Map<string, string>();
    public static IS_DEV = false;

    public static init(context: vscode.ExtensionContext) {
        this.context = context;
        this.webviewUri = extensionResource(context, 'out', 'webview');
        this.IS_DEV = context.extensionMode == vscode.ExtensionMode.Development;
        this.manifestPromise = null;
        this.routePreloadCache.clear();
    }

    public static async view(webview: vscode.Webview, option: ViewOption) {
        const [html, preloadTags] = await Promise.all([
            this.readContent(),
            this.buildRoutePreloadTags(option.route),
        ]);
        const baseUrl = ReactApp.getBaseUrl(webview);
        const needsIcons = ROUTES_WITH_FILE_ICONS.has(option.route);
        const iconMapsUrl = needsIcons ? `${baseUrl}/icon-maps.json` : undefined;
        const iconConfig = needsIcons
            ? {
                iconBaseUrl: IconService.getInstance().getIconBaseUrl(this.context, webview),
                iconMapsUrl,
            }
            : {};

        const extraPreloads: string[] = [];
        if (preloadTags) {
            extraPreloads.push(preloadTags);
        }
        if (iconMapsUrl) {
            extraPreloads.push(`<link rel="preload" href="${escapeHtmlAttr(iconMapsUrl)}" as="fetch" crossorigin>`);
        }
        if (option.preloadFetchUrls?.length) {
            for (const url of option.preloadFetchUrls) {
                extraPreloads.push(`<link rel="preload" href="${escapeHtmlAttr(url)}" as="fetch" crossorigin>`);
            }
        }

        const { preloadFetchUrls: _unusedPreloads, ...serializableOption } = option;
        const configJson = escapeHtmlAttr(JSON.stringify({
            ...serializableOption,
            ...iconConfig,
            language: vscode.env.language,
        }));

        let output = this.buildPath(html, webview);
        if (extraPreloads.length > 0) {
            output = output.replace('</head>', () => `${extraPreloads.join('')}</head>`);
        }
        webview.html = output.replace(`{{configs}}`, () => configJson);
    }

    private static async readContent(): Promise<string> {
        if (this.IS_DEV) {
            const devServerUrl = 'http://127.0.0.1:5739';
            const data: string = (await axios.get(`${devServerUrl}/index.html`, { transformResponse: [] })).data;
            return data.replace(/(["'])\/(?=(?:@|src\/|index\.html\?))/g, `$1${devServerUrl}/`);
        }
        return readExtensionTextCached(this.context, 'out', 'webview', 'index.html');
    }

    private static async getManifest(): Promise<ViteManifest | null> {
        if (this.IS_DEV) {
            return null;
        }
        if (!this.manifestPromise) {
            this.manifestPromise = readExtensionTextCached(this.context, 'out', 'webview', '.vite', 'manifest.json')
                .then((raw) => JSON.parse(raw) as ViteManifest)
                .catch(() => null);
        }
        return this.manifestPromise;
    }

    private static async buildRoutePreloadTags(route: string): Promise<string> {
        if (this.IS_DEV) {
            return '';
        }
        const cached = this.routePreloadCache.get(route);
        if (cached !== undefined) {
            return cached;
        }
        const manifest = await this.getManifest();
        const entryKeys = ROUTE_MANIFEST_ENTRIES[route];
        if (!manifest || !entryKeys) {
            return '';
        }
        const { scripts, styles } = collectManifestPreloads(manifest, entryKeys);
        const tags = [
            ...styles.map((href) => `<link rel="stylesheet" href="./${escapeHtmlAttr(href)}">`),
            ...scripts.map((href) => `<link rel="modulepreload" href="./${escapeHtmlAttr(href)}">`),
        ].join('');
        this.routePreloadCache.set(route, tags);
        return tags;
    }

    private static buildPath(data: string, webview: vscode.Webview): string {
        const baseUrl = ReactApp.getBaseUrl(webview);
        return data.replace('<base href="/">', () => `<base href="${baseUrl}/">`);
    }

    private static getBaseUrl(webview: vscode.Webview) {
        if (this.IS_DEV) {
            return `http://127.0.0.1:5739`;
        }
        return webview.asWebviewUri(this.webviewUri).toString();
    }

    public static getExtensionUri(): vscode.Uri {
        return getExtensionUri(this.context);
    }

}
