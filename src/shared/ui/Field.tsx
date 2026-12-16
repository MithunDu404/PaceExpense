import { type ReactNode } from 'react';

interface FieldProps {
    label: string;
    htmlFor: string;
    /** Most fields are needed, so only the ones that aren't say so. */
    optional?: boolean;
    hint?: string;
    error?: string;
    children: ReactNode;
}

export function Field({ label, htmlFor, optional, hint, error, children }: FieldProps) {
    return (
        <div className="space-y-1.5">
            <label htmlFor={htmlFor} className="block text-label font-medium text-ink-dim">
                {label}
                {optional && <span className="ml-1.5 font-normal text-ink-faint">optional</span>}
            </label>
            {children}
            {hint && !error && <p className="text-micro text-ink-faint">{hint}</p>}
            {error && (
                <p className="text-micro text-danger-ink" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
}
