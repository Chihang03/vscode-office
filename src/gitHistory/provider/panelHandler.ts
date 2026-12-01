import { SimpleEventEmitter } from '../../common/simpleEventEmitter';
import { WebviewPanel, WebviewView } from 'vscode';

/**
 * The git history webview runs either as an editor panel or as a view in the
 * source control sidebar. Both expose the same messaging surface; only the
 * editor panel can be revealed in a view column.
 */
export type GitHistoryWebviewHost = WebviewPanel | WebviewView;

export function isWebviewPanelHost(host: GitHistoryWebviewHost): host is WebviewPanel {
    return 'reveal' in host && typeof (host as WebviewPanel).reveal === 'function';
}

export class PanelHandler {
    constructor(
        public readonly panel: GitHistoryWebviewHost,
        private readonly eventEmitter: SimpleEventEmitter
    ) { }

    on(event: string, callback: (content: unknown) => void | Promise<void>): this {
        if (event !== 'ready') {
            const listeners = this.eventEmitter.listeners(event);
            if (listeners.length >= 1) {
                this.eventEmitter.removeListener(event, listeners[0] as (...args: unknown[]) => void);
            }
        }
        this.eventEmitter.on(event, async (content: unknown) => {
            await callback(content);
        });
        return this;
    }

    emit(event: string, content?: unknown): this {
        this.panel.webview.postMessage({ type: event, content });
        return this;
    }

    static bind(panel: GitHistoryWebviewHost): PanelHandler {
        const eventEmitter = new SimpleEventEmitter();
        panel.onDidDispose(() => eventEmitter.emit('dispose'));
        panel.webview.onDidReceiveMessage((message: { type: string; content?: unknown }) => {
            eventEmitter.emit(message.type, message.content);
        });
        return new PanelHandler(panel, eventEmitter);
    }
}
