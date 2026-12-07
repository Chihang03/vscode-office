import * as vscode from 'vscode';
import { ReactApp } from '../../common/reactApp';
import { getExtensionResourceRoots } from '../../common/extensionResource';
import type { CommitService } from '../service/commitService';
import type { DevLogExportService } from '../service/devLogExportService';
import type { GitActions } from '../service/gitActions';
import type { RepoDiscovery } from '../service/repoDiscovery';
import type { GitActionHandler } from './gitActionHandler';
import { MessageRouter } from './messageRouter';
import { PanelHandler } from './panelHandler';
import { buildGitHistoryInitPayload } from '../util/gitHistoryInitPayload';
import { Global } from '@/common/global';

export const GIT_HISTORY_SCM_VIEW_TYPE = 'kieranDocumentStudio.gitHistoryScmView';

/**
 * Hosts the git history webview as a view inside the source control container,
 * next to VS Code's own panels. It is the same React view as the editor panel;
 * the view measures its own width and switches to a compact layout, so it works
 * in a 300px sidebar as well as when dragged somewhere wider.
 *
 * The view is only contributed when
 * `kieran-document-studio.gitHistory.scmView` is turned on, and VS Code does not
 * let an extension hide its built-in Source Control Graph view, so the two sit
 * side by side until the user hides one of them.
 */
export class GitHistoryScmViewProvider implements vscode.WebviewViewProvider {
    constructor(
        private readonly context: vscode.ExtensionContext,
        private readonly commitService: CommitService,
        private readonly repoDiscovery: RepoDiscovery,
        private readonly gitActions: GitActions,
        private readonly gitActionHandler: GitActionHandler,
        private readonly devLogExportService: DevLogExportService,
    ) { }

    async resolveWebviewView(view: vscode.WebviewView): Promise<void> {
        view.webview.options = {
            enableScripts: true,
            localResourceRoots: getExtensionResourceRoots(this.context),
        };

        const handler = PanelHandler.bind(view);
        const router = new MessageRouter(
            handler,
            this.commitService,
            this.repoDiscovery,
            this.gitActions,
            {},
            this.gitActionHandler,
            this.context,
            this.devLogExportService,
        );
        router.bind();

        await this.repoDiscovery.ensureDiscovered();
        const gitHistoryInit = buildGitHistoryInitPayload(this.context, this.repoDiscovery, {});
        if (gitHistoryInit.initialRepo) {
            router.warmupRepository(gitHistoryInit.initialRepo);
        }

        await ReactApp.view(view.webview, {
            route: 'gitHistory',
            gitHistoryInit,
            gitHistorySettings: {
                quickSyncButton: Global.getConfig<boolean>('gitHistory.quickSyncButton', false),
            },
        });
    }
}
