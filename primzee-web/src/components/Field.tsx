import type { InputHTMLAttributes, ReactNode } from "react";

/** A labelled input with its error below (role=alert) and help text, wired with aria-describedby. */
export function Field({
  id,
  label,
  error,
  help,
  required,
  children,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  error?: string;
  help?: string;
  children?: ReactNode;
}) {
  const describedBy = [error ? `${id}-err` : "", help ? `${id}-help` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}{" "}
        {required && (
          <span className="req" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children ?? (
        <input
          id={id}
          name={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...input}
        />
      )}
      {help && (
        <p className="field__help" id={`${id}-help`}>
          {help}
        </p>
      )}
      <p className="field__err" id={`${id}-err`} role="alert">
        {error}
      </p>
    </div>
  );
}
