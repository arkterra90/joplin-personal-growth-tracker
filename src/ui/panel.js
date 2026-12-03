(() => {
    let busy = false;
    const send = async (action, value) => {
        if (busy) return;
        busy = true;
        try {
            const result = await webviewApi.postMessage({ action, value });
            if (result?.ok === false) {
                const status = document.querySelector('.pgt-message');
                if (status) status.textContent = result.error;
            }
        } catch {
            const status = document.querySelector('.pgt-message');
            if (status) status.textContent = 'Joplin could not complete the dashboard action. Try again.';
        } finally {
            busy = false;
        }
    };
    document.addEventListener('click', event => {
        const button = event.target.closest('button[data-action]');
        if (button) void send(button.dataset.action, button.dataset.value ?? '');
    });
    document.addEventListener('change', event => {
        const control = event.target.closest('select[data-action]');
        if (control) void send(control.dataset.action, control.value);
    });
    document.addEventListener('submit', event => {
        const form = event.target.closest('form[data-year-form]');
        if (!form) return;
        event.preventDefault();
        void send('year', String(new FormData(form).get('year') ?? ''));
    });
})();
