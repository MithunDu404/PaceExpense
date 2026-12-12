export const PHOTO_TYPES = 'image/*';
export const STATEMENT_TYPES = '.csv,text/csv,.txt';

/** Opens the system file picker; must run inside a click so browsers allow it. */
export function pickFile(accept: string, onPick: (file: File) => void) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
        const file = input.files?.[0];
        if (file) onPick(file);
    };
    input.click();
}
