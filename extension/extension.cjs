const vscode = require('vscode');
const path = require('node:path');
const { readLocal, readGitHub } = require('./sources.cjs');

function activate(context) {
    const channel = vscode.window.createOutputChannel('Blobby Work Stats');
    context.subscriptions.push(channel, vscode.commands.registerCommand('blobby.preview', async () => {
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
