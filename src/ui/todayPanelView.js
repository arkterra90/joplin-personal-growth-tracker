(() => {
    let pending = false;

    async function send(message, control) {
        if (pending) {
            if (control) control.value = control.dataset.expected;
            return;
        }
        pending = true;
        const root = document.querySelector('.pgt-today');
        const hadFocus = control && control === document.activeElement;
        const controlId = control?.id;
        root?.setAttribute('aria-busy', 'true');
        try {
            const reply = await webviewApi.postMessage(message);
            const status = document.querySelector('.pgt-today .pgt-message');
            if (status) status.textContent = reply?.error ?? reply?.notice ?? '';
            if (!reply?.ok && control?.isConnected) control.value = control.dataset.expected;
        } catch {
            const status = document.querySelector('.pgt-today .pgt-message');
            if (status) status.textContent = 'The panel could not reach Joplin. Refresh and try again.';
            if (control?.isConnected) control.value = control.dataset.expected;
        } finally {
            root?.removeAttribute('aria-busy');
            pending = false;
            const tracker = document.querySelector('.pgt-today-note');
            if (hadFocus && tracker?.dataset.noteId === message.noteId) {
                document.getElementById(controlId)?.focus({ preventScroll: true });
            }
        }
    }

    document.addEventListener('click', event => {
        const button = event.target.closest('button[data-today-action]');
        if (button) void send({ action: button.dataset.todayAction, value: button.dataset.value });
    });
    document.addEventListener('change', event => {
        const control = event.target.closest('.pgt-today select[data-habit]');
        if (!control) return;
        const tracker = control.closest('[data-note-id]');
        const panel = control.closest('[data-date]');
        void send({
            action: 'change', noteId: tracker.dataset.noteId, trackerId: tracker.dataset.trackerId,
            date: panel.dataset.date, habitId: control.dataset.habit, expected: control.dataset.expected, status: control.value,
        }, control);
    });
    window.setInterval(() => void send({ action: 'clock' }), 60_000);
})();
