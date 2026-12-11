import { type ReactNode } from 'react';

interface FieldProps {
    label: string;
    htmlFor: string;
    required?: boolean;
    hint?: string;
    error?: string;
    children: ReactNode;
}

export function Field({ label, htmlFor, required, hint, error, children }: FieldProps) {
    return (
        <div className="space-y-1.5">
            <label htmlFor={htmlFor} className="block text-label font-medium text-ink-dim">
                {label}
                {required && <span className="text-danger-ink ml-0.5">*</span>}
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
