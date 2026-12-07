import { getConfigs } from './vscodeConfig';

export interface OfficeOpenPayload {
    path?: string;
    buffer?: number[];
    error?: string;
}

const prefetchedBuffers = new Map<string, Promise<ArrayBuffer>>();

function startInitialPrefetch(): void {
    try {
        const initialPath = getConfigs()?.initialOpen?.path as string | undefined;
        if (!initialPath || prefetchedBuffers.has(initialPath)) {
            return;
        }
        const pending = fetch(initialPath)
            .then((response) => {
                if (!response.ok) {
                    throw new Error(`Failed to fetch (${response.status})`);
                }
                return response.arrayBuffer();
            })
            .catch((error) => {
                prefetchedBuffers.delete(initialPath);
                throw error;
            });
        // Prevent unhandled rejection if the view doesn't consume this buffer.
        pending.catch(() => { });
        prefetchedBuffers.set(initialPath, pending);
    } catch {
        // Ignore in non-DOM/test environments without office-configs.
    }
}

startInitialPrefetch();

export function arrayBufferFromPayload(payload: OfficeOpenPayload): ArrayBuffer {
    if (payload.error) {
        throw new Error(payload.error);
    }
    if (!payload.buffer?.length) {
        throw new Error('Empty file content');
    }
    const bytes = new Uint8Array(payload.buffer.length);
    for (let i = 0; i < payload.buffer.length; i++) {
        bytes[i] = payload.buffer[i];
    }
    return bytes.buffer;
}

export async function loadOfficeBuffer(payload: OfficeOpenPayload): Promise<ArrayBuffer> {
    if (payload.buffer) {
        return arrayBufferFromPayload(payload);
    }
    if (!payload.path) {
        throw new Error(payload.error ?? 'No file path');
    }
    const prefetched = prefetchedBuffers.get(payload.path);
    if (prefetched) {
        prefetchedBuffers.delete(payload.path);
        return prefetched;
    }
    const response = await fetch(payload.path);
    if (!response.ok) {
        throw new Error(`Failed to fetch (${response.status})`);
    }
    return response.arrayBuffer();
}
