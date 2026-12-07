import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { normalizeRepoPath } from '../util/repoPath';
import type { GitExecutor } from './gitExecutor';

const DEFAULT_MAX_DEPTH = 2;

interface GitRepository {
    rootUri: vscode.Uri;
}

interface GitApi {
    repositories: ReadonlyArray<GitRepository>;
    onDidOpenRepository: vscode.Event<GitRepository>;
    onDidCloseRepository: vscode.Event<GitRepository>;
}

interface GitExtensionExports {
    getAPI(version: 1): GitApi;
}

async function getGitApi(): Promise<GitApi | null> {
    const extension = vscode.extensions.getExtension<GitExtensionExports>('vscode.git');
    if (!extension) {
        return null;
    }
    if (!extension.isActive) {
        try {
            await extension.activate();
        } catch {
            return null;
        }
    }
    return extension.exports?.getAPI(1) ?? null;
}

async function pathExists(target: string): Promise<boolean> {
    try {
        await fs.promises.access(target);
        return true;
    } catch {
        return false;
    }
}

async function isGitRepo(dir: string, executor: GitExecutor): Promise<string | null> {
    const gitDir = path.join(dir, '.git');
    if (!await pathExists(gitDir)) {
        return null;
    }
    return executor.repoRoot(dir);
}

async function searchReposInFolder(
    folder: string,
    executor: GitExecutor,
    maxDepth: number,
    depth = 0,
): Promise<string[]> {
    const root = await isGitRepo(folder, executor);
    if (root) {
        return [root];
    }
    if (depth >= maxDepth) {
        return [];
    }

    let entries: fs.Dirent[];
    try {
        entries = await fs.promises.readdir(folder, { withFileTypes: true });
    } catch {
        return [];
    }

    const subDirs = entries
        .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git')
        .map((entry) => path.join(folder, entry.name));

    if (subDirs.length === 0) {
        return [];
    }

    const nested = await Promise.all(
        subDirs.map((subPath) => searchReposInFolder(subPath, executor, maxDepth, depth + 1)),
    );
    const seen = new Set<string>();
    const repos: string[] = [];
    for (const subRepos of nested) {
        for (const repo of subRepos) {
            if (!seen.has(repo)) {
                seen.add(repo);
                repos.push(repo);
            }
        }
    }
    return repos;
}

function addRepo(found: Map<string, string>, repoPath: string): void {
    const key = normalizeRepoPath(repoPath);
    if (!found.has(key)) {
        found.set(key, repoPath);
    }
}

export class RepoDiscovery {
    private repos: string[] = [];
    private discovered = false;
    private inFlightDiscover: Promise<string[]> | null = null;
    private readonly reposChangedListeners: Array<(repos: string[]) => void> = [];

    constructor(private readonly executor: GitExecutor) { }

    bindToContext(context: vscode.ExtensionContext): void {
        context.subscriptions.push(
            vscode.workspace.onDidChangeWorkspaceFolders(() => {
                void this.refreshAndNotify();
            }),
        );
        void this.bindGitApi(context);
    }

    subscribe(listener: (repos: string[]) => void): vscode.Disposable {
        this.reposChangedListeners.push(listener);
        return new vscode.Disposable(() => {
            const index = this.reposChangedListeners.indexOf(listener);
            if (index >= 0) {
                this.reposChangedListeners.splice(index, 1);
            }
        });
    }

    private async bindGitApi(context: vscode.ExtensionContext): Promise<void> {
        const gitApi = await getGitApi();
        if (!gitApi) {
            return;
        }
        context.subscriptions.push(
            gitApi.onDidOpenRepository(() => { void this.refreshAndNotify(); }),
            gitApi.onDidCloseRepository(() => { void this.refreshAndNotify(); }),
        );
    }

    private async refreshAndNotify(): Promise<string[]> {
        const repos = await this.discover();
        for (const listener of this.reposChangedListeners) {
            listener(repos);
        }
        return repos;
    }

    hasDiscovered(): boolean {
        return this.discovered;
    }

    ensureDiscovered(): Promise<string[]> {
        if (this.discovered) {
            return Promise.resolve(this.getRepos());
        }
        return this.discover();
    }

    discover(): Promise<string[]> {
        if (this.inFlightDiscover) {
            return this.inFlightDiscover;
        }
        const pending = this.runDiscover().finally(() => {
            if (this.inFlightDiscover === pending) {
                this.inFlightDiscover = null;
            }
        });
        this.inFlightDiscover = pending;
        return pending;
    }

    private async runDiscover(): Promise<string[]> {
        const found = new Map<string, string>();
        const folders = vscode.workspace.workspaceFolders ?? [];
        const [gitApi, folderResults] = await Promise.all([
            getGitApi(),
            Promise.all(
                folders.map((folder) => searchReposInFolder(
                    folder.uri.fsPath,
                    this.executor,
                    DEFAULT_MAX_DEPTH,
                )),
            ),
        ]);
        if (gitApi) {
            for (const repository of gitApi.repositories) {
                if (repository.rootUri.scheme === 'file') {
                    addRepo(found, repository.rootUri.fsPath);
                }
            }
        }
        for (const repos of folderResults) {
            for (const repo of repos) {
                addRepo(found, repo);
            }
        }

        this.repos = [...found.values()].sort();
        this.discovered = true;
        return this.getRepos();
    }

    getRepos(): string[] {
        return [...this.repos];
    }

    getRepoForFile(filePath: string): string | null {
        const normalized = normalizeRepoPath(filePath);
        let best: string | null = null;
        let bestLength = -1;
        for (const repo of this.repos) {
            const repoNorm = normalizeRepoPath(repo);
            if (normalized === repoNorm || normalized.startsWith(`${repoNorm}/`)) {
                if (repoNorm.length > bestLength) {
                    best = repo;
                    bestLength = repoNorm.length;
                }
            }
        }
        return best;
    }

    resolveRepo(repoPath: string): string | null {
        const key = normalizeRepoPath(repoPath);
        for (const repo of this.repos) {
            if (normalizeRepoPath(repo) === key) {
                return repo;
            }
        }
        return this.getRepoForFile(repoPath);
    }

    getInitialRepo(): string | null {
        const activePath = vscode.window.activeTextEditor?.document.uri.fsPath;
        if (activePath) {
            const repo = this.getRepoForFile(activePath);
            if (repo) {
                return repo;
            }
        }
        return this.repos[0] ?? null;
    }
}
