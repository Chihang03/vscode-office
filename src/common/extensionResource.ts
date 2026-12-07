import * as vscode from 'vscode';

export function getExtensionUri(context: vscode.ExtensionContext): vscode.Uri {
    return context.extensionUri ?? vscode.Uri.file(context.extensionPath);
}

export function extensionResource(context: vscode.ExtensionContext, ...segments: string[]): vscode.Uri {
    return vscode.Uri.joinPath(getExtensionUri(context), ...segments);
}

const cachedExtensionText = new Map<string, Promise<string>>();

export async function readExtensionText(context: vscode.ExtensionContext, ...segments: string[]): Promise<string> {
    const bytes = await vscode.workspace.fs.readFile(extensionResource(context, ...segments));
    return new TextDecoder().decode(bytes);
}

export function readExtensionTextCached(context: vscode.ExtensionContext, ...segments: string[]): Promise<string> {
    const uri = extensionResource(context, ...segments);
    const key = uri.toString();
    let pending = cachedExtensionText.get(key);
    if (!pending) {
        pending = readExtensionText(context, ...segments).catch((error) => {
            cachedExtensionText.delete(key);
            throw error;
        });
        cachedExtensionText.set(key, pending);
    }
    return pending;
}

export function getExtensionResourceRoots(context: vscode.ExtensionContext): vscode.Uri[] {
    return [getExtensionUri(context)];
}
