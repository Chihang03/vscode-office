import { Handler } from '@/common/handler';
import { basename, extname } from 'path';
import * as vscode from 'vscode';
import { bytesToPayloadBuffer, isVirtualUri, readUriBytes } from '@/provider/handlers/officeContent';

const IMAGE_MIME: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.pjpeg': 'image/jpeg',
    '.pjp': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.apng': 'image/apng',
    '.bmp': 'image/bmp',
    '.ico': 'image/x-icon',
    '.cur': 'image/x-icon',
    '.tif': 'image/tiff',
    '.tiff': 'image/tiff',
    '.heic': 'image/heic',
    '.heif': 'image/heif',
    '.webp': 'image/webp',
};

function getImageMime(filePath: string): string {
    const ext = extname(filePath).toLowerCase();
    return IMAGE_MIME[ext] ?? 'application/octet-stream';
}

async function loadVirtualImage(uri: vscode.Uri): Promise<{ images: { title: string; ext: string; mime: string; buffer: number[] }[]; current: number }> {
    const data = await readUriBytes(uri);
    const ext = extname(uri.fsPath).toLowerCase();
    const mime = getImageMime(uri.fsPath);
    return {
        images: [{
            title: basename(uri.fsPath),
            ext,
            mime,
            buffer: bytesToPayloadBuffer(data),
        }],
        current: 0,
    };
}

async function loadFolderImages(uri: vscode.Uri, webview: vscode.Webview) {
    const folderPath = vscode.Uri.joinPath(uri, '..');
    const entries = await vscode.workspace.fs.readDirectory(folderPath);
    let current = 0;
    const currentFile = basename(uri.fsPath);
    const images: { src: string; title: string }[] = [];
    let index = 0;
    for (const [name, fileType] of entries) {
        if (fileType !== vscode.FileType.File || !isImage(name)) {
            continue;
        }
        if (currentFile === name) {
            current = index;
        }
        const resUri = vscode.Uri.joinPath(folderPath, name);
        const resource = webview.asWebviewUri(resUri).with({ query: `nonce=${Date.now().toString()}` }).toString();
        images.push({ src: resource, title: name });
        index++;
    }
    return { images, current };
}

export function isImage(fileName: string) {
    return /\.(jpg|png|gif|apng|bmp|ico|cur|jpeg|pjpeg|pjp|tif|tiff|heic|heif|webp)$/i.test(fileName);
}

export function handleImage(handler: Handler, uri: vscode.Uri, webview: vscode.Webview) {
    const loadImages = () => isVirtualUri(uri)
        ? loadVirtualImage(uri)
        : loadFolderImages(uri, webview);
    // Warm up folder/image scan in parallel while the webview boots.
    let warmupPromise: ReturnType<typeof loadImages> | null = loadImages();
    warmupPromise.catch(() => { });

    const sendImageList = async (allowWarmup: boolean) => {
        try {
            const pending = allowWarmup && warmupPromise ? warmupPromise : loadImages();
            warmupPromise = null;
            const images = await pending;
            handler.emit('images', images);
        } catch (error) {
            warmupPromise = null;
            handler.emit('images', {
                images: [],
                current: 0,
                error: error instanceof Error ? error.message : 'Failed to read image',
            });
        }
    };
    handler.on('images', () => { void sendImageList(true); });
    handler.on('fileChange', () => { void sendImageList(false); });
    handler.on('slideTitle', (title: string) => {
        handler.panel.title = title;
    });
}
