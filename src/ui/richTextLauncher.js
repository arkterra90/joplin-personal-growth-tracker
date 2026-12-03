(() => {
    const tableSelector = '.pgt-rich-source[data-pgt-tracker]';
    const controls = new WeakSet();

    function addLaunchers() {
        if (!document.body?.classList.contains('mce-content-body')) return;
        for (const table of document.querySelectorAll(tableSelector)) {
            const source = table.querySelector(':scope > .joplin-source');
            if (!source) continue;
            if (controls.has(table) && table.querySelector(':scope > .pgt-rich-launcher')) continue;
            controls.add(table);
            table.querySelector(':scope > .pgt-rich-launcher')?.remove();

            const launcher = document.createElement('div');
            launcher.className = 'pgt-rich-launcher';
            launcher.setAttribute('data-mce-bogus', 'all');
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Log today’s habits';
            const feedback = document.createElement('span');
            feedback.setAttribute('role', 'status');
            launcher.append(button, feedback);
            source.after(launcher);

            button.addEventListener('click', async event => {
                event.preventDefault();
                event.stopPropagation();
                button.disabled = true;
                feedback.textContent = '';
                try {
                    const opened = await window.webviewApi.postMessage('pgt-rich-text', {
                        action: 'open-today',
                        trackerId: table.dataset.pgtTracker,
                    });
                    if (!opened) throw new Error('Panel unavailable');
                } catch {
                    feedback.textContent = 'Open Today’s Habits from the Personal Growth Tracker menu.';
                } finally {
                    button.disabled = false;
                }
            });
        }
    }

    document.addEventListener('joplin-noteDidUpdate', addLaunchers);
    addLaunchers();
})();
