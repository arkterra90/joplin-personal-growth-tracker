(() => {
    const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const updateTitle = form => {
        const title = form.elements.namedItem('title');
        const month = form.elements.namedItem('month');
        const year = form.elements.namedItem('year');
        if (title && month && year) title.placeholder = `${names[Number(month.value) - 1]} ${year.value} | Personal Growth Tracker`;
    };
    document.addEventListener('input', event => {
        if (event.target.name === 'year' || event.target.name === 'month') updateTitle(event.target.form);
    });
})();
