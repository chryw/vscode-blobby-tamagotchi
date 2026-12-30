const vscode = require('vscode');
const path = require('node:path');
const { readLocal, readGitHub } = require('./sources.cjs');
const { validateSave, createGist } = require('./save.cjs');

async function exportSave() {
    const [file] = await vscode.window.showOpenDialog({
        canSelectMany: false, filters: { 'Blobby save': ['json'] }, openLabel: 'Review Blobby save',
    }) ?? [];
    if (!file) return;
    try {
        if ((await vscode.workspace.fs.stat(file)).size > 2048) throw new Error('That file is larger than a Blobby save.');
        const save = validateSave(await vscode.workspace.fs.readFile(file));
        const preview = await vscode.workspace.openTextDocument({
            language: 'json', content: JSON.stringify(save, null, 2) + '\n',
        });
        await vscode.window.showTextDocument(preview);
        const session = await vscode.authentication.getSession('github', ['gist'], { createIfNone: true });
        const choice = await vscode.window.showWarningMessage('Create an unlisted Blobby save gist?', {
            modal: true,
            detail: `GitHub account: ${session.account.label}\nAnyone with the gist link can read this save.`,
        }, 'Create Gist');
        if (choice !== 'Create Gist') return;
        const url = await createGist(save, session.accessToken);
        if (await vscode.window.showInformationMessage('Blobby save exported. The duck stayed put.', 'Open Gist') === 'Open Gist') {
            await vscode.env.openExternal(vscode.Uri.parse(url));
        }
    } catch (error) {
        vscode.window.showErrorMessage(`Blobby export failed: ${error.message}`);
    }
}

function activate(context) {
    const channel = vscode.window.createOutputChannel('Blobby Work Stats');
    context.subscriptions.push(channel, vscode.commands.registerCommand('blobby.exportSave', exportSave),
        vscode.commands.registerCommand('blobby.preview', async () => {
        const request = await vscode.window.showQuickPick([
            { label: 'Local Agent Host', detail: 'Read session statuses on this computer only.', value: 'local' },
            { label: 'Public GitHub repository', detail: 'Read your counts for one public repository.', value: 'github' },
        ], { placeHolder: 'Choose a read-only source to preview' });
        if (!request) return;
        try {
            let result;
            if (request.value === 'local') {
                const profile = path.parse(context.globalStorageUri.fsPath);
                let cursor = profile.dir;
                while (cursor !== profile.root && path.basename(cursor) !== 'User') cursor = path.dirname(cursor);
                if (path.basename(cursor) !== 'User') throw new Error('Cannot locate VS Code user data.');
                result = await readLocal(path.dirname(cursor));
            } else {
                const repo = await vscode.window.showInputBox({
                    prompt: 'Enter the public GitHub repository as owner/name',
                    validateInput: input => /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(input)
                        && !input.split('/').slice(1).some(name => name === '.' || name === '..')
                        ? undefined : 'Enter a GitHub owner/name.',
                });
                if (!repo) return;
                const session = await vscode.authentication.getSession('github', ['read:user', 'user:email'], {
                    createIfNone: true,
                });
                result = await readGitHub(repo, session.accessToken);
            }
            channel.clear();
            channel.appendLine(JSON.stringify(result, null, 2));
            channel.show(true);
        } catch (error) {
            vscode.window.showWarningMessage(`Blobby stats unavailable: ${error.message}`);
        }
    }));
}

module.exports = { activate };
