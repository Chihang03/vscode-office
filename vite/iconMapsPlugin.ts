import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { buildIconMaps, type MaterialIconThemeJson } from '../src/service/icon/iconTheme';

function buildIconMapsJson(cwd: string): string {
    const raw = readFileSync(resolve(cwd, 'theme/material-icons.json'), 'utf8');
    const theme = JSON.parse(raw) as MaterialIconThemeJson;
    return JSON.stringify(buildIconMaps(theme));
}

export function iconMapsPlugin(): Plugin {
    const cwd = process.cwd();
    let cachedJson: string | null = null;
    const getJson = () => {
        if (cachedJson === null) {
            cachedJson = buildIconMapsJson(cwd);
        }
        return cachedJson;
    };

    return {
        name: 'office-icon-maps',
        configureServer(server) {
            server.middlewares.use('/icon-maps.json', (_req, res) => {
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.setHeader('Cache-Control', 'public, max-age=3600');
                res.end(getJson());
            });
        },
        generateBundle() {
            this.emitFile({
                type: 'asset',
                fileName: 'icon-maps.json',
                source: getJson(),
            });
        },
    };
}
