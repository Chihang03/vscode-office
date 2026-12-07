import { Handler } from '@/common/handler';
import { shouldSkipFileChange } from '@/provider/compress/commonHandler';
import { readUriText } from '@/provider/handlers/officeContent';
import { extname } from 'path';
import { type Uri } from 'vscode';

export function handleSvg(handler: Handler, uri: Uri) {
    let warmupPromise: Promise<string> | null = readUriText(uri);
    warmupPromise.catch(() => { });

    const send = async (allowWarmup: boolean) => {
        if (shouldSkipFileChange(uri)) {
            return;
        }
        const now = Date.now();
        try {
            const pending = allowWarmup && warmupPromise ? warmupPromise : readUriText(uri);
            warmupPromise = null;
            const content = await pending;
            handler.emit('open', {
                ext: extname(uri.fsPath),
                path: uri.fsPath,
                scheme: uri.scheme,
                content,
                nonce: now,
            });
        } catch (error) {
            warmupPromise = null;
            handler.emit('open', {
                ext: extname(uri.fsPath),
                path: uri.fsPath,
                scheme: uri.scheme,
                content: '',
                error: error instanceof Error ? error.message : 'Failed to read SVG',
                nonce: now,
            });
        }
    };
    handler.on('init', () => send(true)).on('fileChange', () => send(false));
}
